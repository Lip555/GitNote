import { config } from './env.ts';
import { store, type GhCacheRow } from './store.ts';

/**
 * GitHub 限额代理（/gh/*）：服务端统一 GH_SERVICE_TOKEN（只读），
 * 全站共享 5000 次/小时，根治匿名 60 次/小时。
 * 缓存：搜索 5 分钟，详情/README 6 小时（gh_cache 集合）。
 */

const SEARCH_TTL = 5 * 60 * 1000;
const DETAIL_TTL = 6 * 60 * 60 * 1000;

export class UpstreamError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = 'UpstreamError';
    this.status = status;
  }
}

function cacheGet(key: string, ttl: number): unknown | null {
  const row = store.gh_cache[key] as GhCacheRow | undefined;
  if (row && Date.now() - row.at < ttl) return row.value;
  return null;
}

function cacheSet(key: string, value: unknown): void {
  store.gh_cache[key] = { at: Date.now(), value };
  store.save();
}

async function upstream(url: string): Promise<{ status: number; body: unknown }> {
  let res: Response;
  try {
    res = await fetch(url, {
      headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${config.ghServiceToken}` },
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    throw new UpstreamError(502, 'GitHub 网络不可达');
  }
  if (res.status === 403 || res.status === 429) throw new UpstreamError(429, 'GitHub 限额已用尽');
  if (res.status === 404) return { status: 404, body: null };
  if (!res.ok) throw new UpstreamError(502, `GitHub API ${res.status}`);
  return { status: 200, body: await res.json() };
}

/** 搜索仓库：保持与前端直连一致的默认参数（Star 降序、每页 24 条） */
export async function search(q: string, page: number, perPage = 24): Promise<unknown> {
  const key = `search:${q}:${page}:${perPage}`;
  const cached = cacheGet(key, SEARCH_TTL);
  if (cached !== null) return cached;
  const qs = new URLSearchParams({
    q,
    sort: 'stars',
    order: 'desc',
    per_page: String(Math.min(Math.max(perPage, 1), 100)),
    page: String(Math.max(page, 1)),
  });
  const { body } = await upstream(`https://api.github.com/search/repositories?${qs}`);
  cacheSet(key, body);
  return body;
}

/** 仓库详情 + 是否有 release（与前端直连口径一致） */
export async function repo(fullName: string): Promise<unknown> {
  const key = `repo:${fullName}`;
  const cached = cacheGet(key, DETAIL_TTL);
  if (cached !== null) return cached;
  const { body } = await upstream(`https://api.github.com/repos/${fullName}`);
  let hasRelease = false;
  try {
    const rel = await upstream(`https://api.github.com/repos/${fullName}/releases?per_page=1`);
    hasRelease = Array.isArray(rel.body) && rel.body.length > 0;
  } catch {
    hasRelease = false;
  }
  const value = { repo: body, has_release: hasRelease };
  cacheSet(key, value);
  return value;
}

/** README 原始响应（base64），404 原样返回，由前端按现有口径解码 */
export async function readme(fullName: string): Promise<{ status: number; body: unknown }> {
  const key = `readme:${fullName}`;
  const cached = cacheGet(key, DETAIL_TTL);
  if (cached !== null) return { status: 200, body: cached };
  const { status, body } = await upstream(`https://api.github.com/repos/${fullName}/readme`);
  if (status === 404) {
    cacheSet(key, null);
    return { status: 404, body: null };
  }
  cacheSet(key, body);
  return { status: 200, body };
}
