import { config, OAUTH_REDIRECT_URI } from './env.ts';
import { sign, uid, verify } from './util.ts';
import type { UserRow } from './store.ts';
import { store } from './store.ts';

/**
 * GitHub OAuth（只读授权）：
 * - scope 只申请 read:user，不申请 repo/star 等写权限；
 * - state 为「时间戳.随机数.签名」的无状态防 CSRF 令牌，10 分钟内有效。
 */

const STATE_TTL = 10 * 60 * 1000;

export function makeState(): string {
  return sign(`${Date.now()}.${uid(8)}`);
}

export function checkState(state: string): boolean {
  const payload = verify(state);
  if (!payload) return false;
  const ts = Number(payload.split('.')[0]);
  return Number.isFinite(ts) && Date.now() - ts <= STATE_TTL;
}

export function authorizeUrl(state: string): string {
  const qs = new URLSearchParams({
    client_id: config.ghClientId,
    redirect_uri: OAUTH_REDIRECT_URI,
    scope: 'read:user',
    state,
  });
  return `https://github.com/login/oauth/authorize?${qs}`;
}

interface GhUser {
  id: number;
  login: string;
  name: string | null;
  avatar_url: string;
}

/** 用 code 换 access token，再取用户资料 */
export async function exchangeCode(code: string): Promise<{ token: string; ghUser: GhUser }> {
  const tokenRes = await fetch('https://github.com/login/oauth/access_token', {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify({
      client_id: config.ghClientId,
      client_secret: config.ghClientSecret,
      code,
      redirect_uri: OAUTH_REDIRECT_URI,
    }),
    signal: AbortSignal.timeout(15_000),
  });
  const tokenData = (await tokenRes.json()) as { access_token?: string; error?: string };
  if (!tokenData.access_token) throw new Error(`OAuth 换取令牌失败：${tokenData.error ?? tokenRes.status}`);

  const userRes = await fetch('https://api.github.com/user', {
    headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${tokenData.access_token}` },
    signal: AbortSignal.timeout(15_000),
  });
  if (!userRes.ok) throw new Error(`获取 GitHub 用户失败：${userRes.status}`);
  const ghUser = (await userRes.json()) as GhUser;
  return { token: tokenData.access_token, ghUser };
}

/** 落库用户与账号绑定，返回会话 id */
export function upsertUser(ghUser: GhUser): string {
  const now = Date.now();
  const providerUid = String(ghUser.id);
  let user = store.users.find((u) =>
    store.accounts.some((a) => a.user_id === u.id && a.provider === 'github' && a.provider_uid === providerUid),
  );
  if (!user) {
    user = {
      id: uid(8),
      login: ghUser.login,
      name: ghUser.name ?? '',
      avatar_url: ghUser.avatar_url,
      created_at: now,
      last_login: now,
    };
    store.users.push(user);
    store.accounts.push({
      id: uid(8),
      user_id: user.id,
      provider: 'github',
      provider_uid: providerUid,
      unionid: null,
      created_at: now,
    });
  } else {
    user.login = ghUser.login;
    user.name = ghUser.name ?? '';
    user.avatar_url = ghUser.avatar_url;
    user.last_login = now;
  }
  store.save();
  return user.id;
}

export function createSession(userId: string): string {
  const id = uid(16);
  store.sessions.push({ id, user_id: userId, created_at: Date.now(), last_seen: Date.now() });
  store.save();
  return sign(id);
}

export function destroySession(token: string): void {
  const id = verify(token);
  if (!id) return;
  const i = store.sessions.findIndex((s) => s.id === id);
  if (i >= 0) {
    store.sessions.splice(i, 1);
    store.save();
  }
}

export function userOfToken(token: string): UserRow | null {
  const id = verify(token);
  if (!id) return null;
  const session = store.sessions.find((s) => s.id === id);
  if (!session) return null;
  session.last_seen = Date.now();
  store.save();
  return store.users.find((u) => u.id === session.user_id) ?? null;
}
