import type { FeedFilters, RepoDetail, RepoItem } from '../types';
import { dbGet, dbPut, STORES } from '../db';
import { httpFetch } from '../http';
import { extractChineseBrief, extractPreviewImage, findChineseReadmePath } from '../lib/readme';
import { getGithubToken } from '../settings';
import { isLoggedIn } from './account';
import { getApiBase } from './base';

/**
 * GitHub API 层：匿名调用 + IndexedDB 缓存（搜索结果 10 分钟、详情 6 小时）+ 限额降级（PRD §9）。
 * 未认证搜索接口约 10 次/分钟、核心接口 60 次/小时；填了个人令牌后核心接口 5000 次/小时。
 */
const SEARCH_API = 'https://api.github.com/search/repositories';
const CACHE_TTL = 10 * 60 * 1000;
/** 详情与 README 变化慢，缓存久一点省额度 */
const DETAIL_TTL = 6 * 60 * 60 * 1000;

export class RateLimitError extends Error {
  constructor() {
    super('GitHub API 限额已用尽');
    this.name = 'RateLimitError';
  }
}

// ---- 限额信息（来自响应头，用于告诉用户多久后恢复） ----
let rateResetAt = 0;
let rateRemaining = -1;

export function rateLimitInfo(): { resetAt: number; remaining: number } {
  return { resetAt: rateResetAt, remaining: rateRemaining };
}

function authHeaders(): Record<string, string> {
  const headers: Record<string, string> = { Accept: 'application/vnd.github+json' };
  const token = getGithubToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  return headers;
}

/** 账号模式经服务端 /gh 代理（共享只读令牌，根治匿名 60 次/小时）；本地模式保持直连 */
function viaProxy(): boolean {
  return isLoggedIn();
}

function reqHeaders(): Record<string, string> {
  // 代理模式不携带用户令牌（服务端统一注入只读令牌）
  return viaProxy() ? { Accept: 'application/vnd.github+json' } : authHeaders();
}

function noteRate(res: Response): void {
  const reset = res.headers.get('x-ratelimit-reset');
  const remaining = res.headers.get('x-ratelimit-remaining');
  if (reset) rateResetAt = Number(reset) * 1000;
  if (remaining !== null) rateRemaining = Number(remaining);
}

// ---- 缓存：IndexedDB 为主，内存为降级（隐私模式等） ----

interface CacheEntry {
  at: number;
  value: SearchResult;
}

export interface SearchResult {
  items: RepoItem[];
  /** GitHub 搜索的 total_count（线上结果总数） */
  total: number;
}

const memoryCache = new Map<string, CacheEntry>();

async function cacheGet(key: string): Promise<SearchResult | null> {
  const mem = memoryCache.get(key);
  if (mem && Date.now() - mem.at < CACHE_TTL) return mem.value;
  const row = await dbGet<CacheEntry & { __key: string }>(STORES.cache, key);
  if (row && Date.now() - row.at < CACHE_TTL) {
    memoryCache.set(key, { at: row.at, value: row.value });
    return row.value;
  }
  return null;
}

async function cacheSet(key: string, value: SearchResult): Promise<void> {
  const entry: CacheEntry = { at: Date.now(), value };
  memoryCache.set(key, entry);
  await dbPut(STORES.cache, key, entry);
}

// ---- 查询构造（F1 筛选条） ----

export function buildQuery(filters: FeedFilters): string {
  const parts: string[] = [];
  if (filters.language) parts.push(`language:${filters.language}`);
  if (filters.topic) parts.push(`topic:${filters.topic}`);
  if (filters.updatedDays > 0) {
    const since = new Date(Date.now() - filters.updatedDays * 86400_000).toISOString().slice(0, 10);
    parts.push(`pushed:>=${since}`);
  }
  if (filters.minStars > 0) parts.push(`stars:>=${filters.minStars}`);
  if (filters.license) parts.push(`license:${filters.license}`);
  return parts.join(' ');
}

// ---- 搜索 ----

function toItem(raw: Record<string, unknown>): RepoItem {
  const license = (raw.license as { spdx_id?: string | null } | null)?.spdx_id;
  return {
    id: raw.id as number,
    full_name: raw.full_name as string,
    desc: (raw.description as string | null) ?? '',
    html_url: raw.html_url as string,
    topics: (raw.topics as string[] | null) ?? [],
    stars: raw.stargazers_count as number,
    language: (raw.language as string | null) ?? '',
    license: license && license !== 'NOASSERTION' ? license : '',
    pushed_at: raw.pushed_at as string,
    created_at: (raw.created_at as string | null) ?? undefined,
    cover_url: '',
    source: 'github',
  };
}

/**
 * 按查询搜索仓库（Star 降序，缓存 10 分钟）。
 * 限额耗尽时抛 RateLimitError，由上层降级到本地快照。
 */
export async function searchRepos(query: string, page: number): Promise<SearchResult> {
  const key = `search:${query}:${page}`;
  const cached = await cacheGet(key);
  if (cached) return cached;

  const url = viaProxy()
    ? `${getApiBase()}/gh/search?q=${encodeURIComponent(query)}&page=${page}`
    : `${SEARCH_API}?q=${encodeURIComponent(query)}&sort=stars&order=desc&per_page=24&page=${page}`;
  const res = await httpFetch(url, { headers: reqHeaders() });
  noteRate(res);
  if (res.status === 403 || res.status === 429) throw new RateLimitError();
  if (!res.ok) throw new Error(`GitHub API ${res.status}`);
  const data = (await res.json()) as { items: Record<string, unknown>[]; total_count?: number };
  const result: SearchResult = { items: data.items.map(toItem), total: data.total_count ?? 0 };
  await cacheSet(key, result);
  return result;
}

/** 新锐榜候选：近一年创建且已获基本认可（Star ≥ 300），按 Star 降序取 100 条 */
export async function searchYoungRepos(): Promise<RepoItem[]> {
  const key = 'young:v1';
  const cached = await jsonGet<RepoItem[]>(key, CACHE_TTL);
  if (cached) return cached;
  const since = new Date(Date.now() - 365 * 86400_000).toISOString().slice(0, 10);
  const q = `created:>=${since} stars:>=300`;
  const url = viaProxy()
    ? `${getApiBase()}/gh/search?q=${encodeURIComponent(q)}&page=1&per_page=100`
    : `${SEARCH_API}?q=${encodeURIComponent(q)}&sort=stars&order=desc&per_page=100&page=1`;
  const data = await ghJson<{ items: Record<string, unknown>[] }>(url);
  const items = data.items.map(toItem);
  await jsonSet(key, items);
  return items;
}

// ---- 详情与 README（F3） ----
interface JsonCache<T> {
  at: number;
  value: T;
}

const jsonMemory = new Map<string, JsonCache<unknown>>();

async function jsonGet<T>(key: string, ttl: number = DETAIL_TTL): Promise<T | null> {
  const mem = jsonMemory.get(key) as JsonCache<T> | undefined;
  if (mem && Date.now() - mem.at < ttl) return mem.value;
  const row = await dbGet<JsonCache<T> & { __key: string }>(STORES.cache, key);
  if (row && Date.now() - row.at < ttl) {
    jsonMemory.set(key, { at: row.at, value: row.value });
    return row.value;
  }
  return null;
}

async function jsonSet<T>(key: string, value: T): Promise<void> {
  const entry = { at: Date.now(), value };
  jsonMemory.set(key, entry);
  await dbPut(STORES.cache, key, entry);
}

async function ghJson<T>(url: string): Promise<T> {
  // 搜索接口偶发长时间不返回，加超时避免界面一直停在「正在读取」
  const res = await httpFetch(url, {
    headers: reqHeaders(),
    signal: AbortSignal.timeout(15_000),
  });
  noteRate(res);
  if (res.status === 403 || res.status === 429) throw new RateLimitError();
  if (!res.ok) throw new Error(`GitHub API ${res.status}`);
  return (await res.json()) as T;
}

export async function getRepoDetail(fullName: string): Promise<RepoDetail> {
  const key = `repo:${fullName}`;
  const cached = await jsonGet<RepoDetail>(key);
  if (cached) return cached;

  let repo: Record<string, unknown>;
  let hasRelease = false;
  if (viaProxy()) {
    // 代理一次返回详情与 release 探测结果（服务端缓存 6 小时）
    const d = await ghJson<{ repo: Record<string, unknown>; has_release: boolean }>(
      `${getApiBase()}/gh/repo/${fullName}`,
    );
    repo = d.repo;
    hasRelease = d.has_release;
  } else {
    repo = await ghJson<Record<string, unknown>>(`https://api.github.com/repos/${fullName}`);
    // release 探测失败（无 release / 网络）不阻塞详情
    try {
      const rel = await ghJson<unknown[]>(`https://api.github.com/repos/${fullName}/releases?per_page=1`);
      hasRelease = Array.isArray(rel) && rel.length > 0;
    } catch {
      hasRelease = false;
    }
  }

  const license = (repo.license as { spdx_id?: string | null } | null)?.spdx_id;
  const detail: RepoDetail = {
    full_name: repo.full_name as string,
    description: (repo.description as string | null) ?? null,
    html_url: repo.html_url as string,
    stars: repo.stargazers_count as number,
    forks: repo.forks_count as number,
    open_issues: repo.open_issues_count as number,
    language: (repo.language as string | null) ?? null,
    license: license && license !== 'NOASSERTION' ? license : '',
    pushed_at: repo.pushed_at as string,
    default_branch: (repo.default_branch as string) ?? 'main',
    has_release: hasRelease,
    homepage: (repo.homepage as string) ?? '',
  };
  await jsonSet(key, detail);
  return detail;
}

/** 读取 README 原文（GitHub 返回 base64）；404 视为无 README，限流/网络错误不缓存 */
export async function getReadme(fullName: string): Promise<string> {
  const key = `readme:v2:${fullName}`;
  const cached = await jsonGet<string>(key);
  if (cached !== null) return cached;
  const readmeUrl = viaProxy()
    ? `${getApiBase()}/gh/readme/${fullName}`
    : `https://api.github.com/repos/${fullName}/readme`;
  let res: Response;
  try {
    res = await httpFetch(readmeUrl, { headers: reqHeaders() });
  } catch {
    return ''; // 网络错误：不缓存，下次重试
  }
  noteRate(res);
  if (res.status === 403 || res.status === 429) throw new RateLimitError();
  if (res.status === 404) {
    await jsonSet(key, '');
    return '';
  }
  if (!res.ok) return '';
  const data = (await res.json()) as { content?: string; encoding?: string };
  if (data.encoding === 'base64' && data.content) {
    const text = new TextDecoder().decode(
      Uint8Array.from(atob(data.content.replace(/\n/g, '')), (c) => c.charCodeAt(0)),
    );
    await jsonSet(key, text);
    return text;
  }
  await jsonSet(key, '');
  return '';
}

/** 封面预览图：优先取 README 里的截图。走 raw CDN 不占 API 额度；无截图返回 null（回落 OG 图） */
export async function getPreviewImage(fullName: string): Promise<string | null> {
  const key = `preview:v4:${fullName}`;
  const cached = await jsonGet<string>(key);
  if (cached !== null) return cached || null;
  for (const name of ['README.md', 'readme.md']) {
    let res: Response;
    try {
      res = await httpFetch(`https://raw.githubusercontent.com/${fullName}/HEAD/${name}`, {
        signal: AbortSignal.timeout(8000),
      });
    } catch {
      return null; // 网络错误：不缓存，下次重试
    }
    if (!res.ok) continue;
    const url = extractPreviewImage(await res.text(), fullName);
    await jsonSet(key, url ?? '');
    return url;
  }
  await jsonSet(key, '');
  return null;
}

// ---- 卡片中文简介（README 中文选项页面优先） ----

/** raw CDN 拉取仓库文件：null=网络错误（不缓存），''=确认没有该文件 */
async function fetchRawText(fullName: string, path: string): Promise<string | null> {
  const p = path.replace(/^\.\//, '').split(/[?#]/)[0];
  if (!p) return '';
  let url: string;
  if (/^https?:\/\//i.test(p)) {
    const raw = p.match(/^https?:\/\/raw\.githubusercontent\.com\/([^/]+\/[^/]+)\/([^/]+)\/(.+)$/i);
    const blob = p.match(/^https?:\/\/github\.com\/([^/]+\/[^/]+)\/blob\/([^/]+)\/(.+)$/i);
    if (raw) url = `https://raw.githubusercontent.com/${raw[1]}/${raw[2]}/${raw[3]}`;
    else if (blob) url = `https://raw.githubusercontent.com/${blob[1]}/${blob[2]}/${blob[3]}`;
    else return ''; // 外站链接不算
  } else {
    url = `https://raw.githubusercontent.com/${fullName}/HEAD/${p}`;
  }
  let res: Response;
  try {
    res = await httpFetch(url, { signal: AbortSignal.timeout(8000) });
  } catch {
    return null;
  }
  if (!res.ok) return '';
  return await res.text();
}

/**
 * 卡片中文简介：优先项目 README 的中文选项页面（README.zh-CN.md、简体中文链接等），
 * 主 README 本身是中文也可直接用；走 raw CDN 不占 API 额度。
 * 无中文简介返回 null（含负缓存，瀑布流重复渲染不重复请求）；网络错误不缓存。
 */
export async function getReadmeZhBrief(fullName: string): Promise<string | null> {
  const key = `zh-brief:v2:${fullName}`;
  const cached = await jsonGet<string>(key);
  if (cached !== null) return cached || null;

  let main = '';
  for (const name of ['README.md', 'readme.md']) {
    const text = await fetchRawText(fullName, name);
    if (text === null) return null; // 网络错误：不缓存，下次重试
    if (text) {
      main = text;
      break;
    }
  }
  if (!main) {
    await jsonSet(key, '');
    return null;
  }

  let brief = '';
  const zhPath = findChineseReadmePath(main);
  if (zhPath) {
    const zh = await fetchRawText(fullName, zhPath);
    if (zh === null) return null; // 中文页网络错误：不缓存
    if (zh) brief = extractChineseBrief(zh);
  }
  if (!brief) brief = extractChineseBrief(main);
  await jsonSet(key, brief);
  return brief || null;
}
