import { existsSync, readFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { config } from './env.ts';
import { authorizeUrl, checkState, createSession, destroySession, exchangeCode, makeState, upsertUser, userOfToken } from './oauth.ts';
import { store } from './store.ts';
import { emptyPayload, mergeSync, type SyncPayload } from './sync.ts';
import * as gh from './gh.ts';
import { clearCookie, cookies, json, readBody, redirect, sessionCookie } from './util.ts';

/**
 * GitNote 后端（Node20 云函数骨架，本地 node 直接跑）。
 * 路由：/health、/auth/github/*、/me、/auth/logout、/sync、/gh/*。
 * 隐私：未登录不接受任何数据写入；响应绝不含令牌与密钥。
 */

const SESSION_MAX_AGE = 30 * 24 * 3600;

/** 网页入口：在线版 index.html 与 server.js 同目录；本地开发回落到仓库 docs/（本地页面由 vite 提供） */
const here = dirname(fileURLToPath(import.meta.url));
const WEB_ENTRIES = [resolve(here, 'index.html'), resolve(here, '../../docs/index.html')];

function userFrom(req: IncomingMessage) {
  const token = cookies(req).gn_session;
  return token ? userOfToken(token) : null;
}

function requireUser(req: IncomingMessage, res: ServerResponse) {
  const user = userFrom(req);
  if (!user) {
    json(res, 401, { error: '未登录' });
    return null;
  }
  return user;
}

async function handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const url = new URL(req.url ?? '/', 'http://localhost');
  const path = url.pathname;
  const method = req.method ?? 'GET';

  // ---- 健康检查 ----
  if (path === '/health') {
    json(res, 200, { ok: true, service: 'gitnote-api' });
    return;
  }

  // ---- 网页入口（同源托管：登录会话 cookie 免跨域） ----
  if (path === '/' && method === 'GET') {
    const entry = WEB_ENTRIES.find((p) => existsSync(p));
    if (entry) {
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      res.end(readFileSync(entry));
      return;
    }
  }

  // ---- GitHub OAuth（只读 read:user） ----
  if (path === '/auth/github/start' && method === 'GET') {
    if (!config.ghClientId) {
      json(res, 503, { error: 'OAuth 未配置' });
      return;
    }
    redirect(res, authorizeUrl(makeState()));
    return;
  }
  if (path === '/auth/github/callback' && method === 'GET') {
    const state = url.searchParams.get('state') ?? '';
    const code = url.searchParams.get('code');
    const err = url.searchParams.get('error');
    if (err) {
      redirect(res, `${config.webBase}/?gh_login=error&reason=${encodeURIComponent(err)}`);
      return;
    }
    if (!checkState(state)) {
      json(res, 400, { error: 'state 无效或已过期（CSRF 防护）' });
      return;
    }
    if (!code) {
      json(res, 400, { error: '缺少 code' });
      return;
    }
    try {
      const { ghUser } = await exchangeCode(code);
      const userId = upsertUser(ghUser);
      const token = createSession(userId);
      res.setHeader('Set-Cookie', sessionCookie(token, SESSION_MAX_AGE));
      redirect(res, `${config.webBase}/?gh_login=ok`);
    } catch (e) {
      json(res, 502, { error: `OAuth 登录失败：${(e as Error).message}` });
    }
    return;
  }

  // ---- 会话 ----
  if (path === '/me' && method === 'GET') {
    const user = requireUser(req, res);
    if (user) json(res, 200, { user: { id: user.id, login: user.login, name: user.name, avatar_url: user.avatar_url } });
    return;
  }
  if (path === '/auth/logout' && method === 'POST') {
    const token = cookies(req).gn_session;
    if (token) destroySession(token);
    res.setHeader('Set-Cookie', clearCookie());
    json(res, 200, { ok: true });
    return;
  }

  // ---- 跨端同步（隐私白名单见 sync.ts） ----
  if (path === '/sync' && method === 'GET') {
    const user = requireUser(req, res);
    if (!user) return;
    const doc = store.sync[user.id];
    json(res, 200, doc ?? { version: 0, updated_at: 0, payload: emptyPayload() });
    return;
  }
  if (path === '/sync' && method === 'PUT') {
    const user = requireUser(req, res);
    if (!user) return;
    let body: { base_version?: number; updated_at?: number; payload?: SyncPayload };
    try {
      body = JSON.parse(await readBody(req)) as typeof body;
    } catch {
      json(res, 400, { error: '请求体不是合法 JSON' });
      return;
    }
    if (!body.payload || typeof body.base_version !== 'number') {
      json(res, 400, { error: '缺少 payload 或 base_version' });
      return;
    }
    const merged = mergeSync(store.sync[user.id] ?? null, {
      base_version: body.base_version,
      updated_at: body.updated_at ?? Date.now(),
      payload: body.payload,
    });
    store.sync[user.id] = { user_id: user.id, ...merged };
    store.save();
    json(res, 200, merged);
    return;
  }

  // ---- GitHub 限额代理（服务端令牌 + 缓存） ----
  if (path === '/gh/search' && method === 'GET') {
    const q = url.searchParams.get('q') ?? '';
    if (!q) {
      json(res, 400, { error: '缺少 q' });
      return;
    }
    try {
      const body = await gh.search(q, Number(url.searchParams.get('page') ?? 1), Number(url.searchParams.get('per_page') ?? 24));
      json(res, 200, body);
    } catch (e) {
      upstreamFail(res, e);
    }
    return;
  }
  const repoMatch = path.match(/^\/gh\/(repo|readme)\/([^/]+\/[^/]+)$/);
  if (repoMatch && method === 'GET') {
    const fullName = decodeURIComponent(repoMatch[2]);
    try {
      if (repoMatch[1] === 'repo') {
        json(res, 200, await gh.repo(fullName));
      } else {
        const { status, body } = await gh.readme(fullName);
        if (status === 404) json(res, 404, { error: '无 README' });
        else json(res, 200, body);
      }
    } catch (e) {
      upstreamFail(res, e);
    }
    return;
  }

  json(res, 404, { error: 'not found' });
}

function upstreamFail(res: ServerResponse, e: unknown): void {
  const err = e as gh.UpstreamError;
  const status = err.status ?? 502;
  json(res, status, { error: err.message ?? '上游失败' });
}

const server = createServer((req, res) => {
  console.log(`[req] ${req.method} ${req.url?.split('?')[0]}`); // 访问日志：核验未登录零请求
  handle(req, res).catch((e) => {
    console.error('[server]', e);
    if (!res.headersSent) json(res, 500, { error: '服务器内部错误' });
    else res.end();
  });
});

server.listen(config.port, '0.0.0.0', () => {
  console.log(`[gitnote-api] http://localhost:${config.port} （OAuth 回调：${config.publicBase}/auth/github/callback）`);
});
