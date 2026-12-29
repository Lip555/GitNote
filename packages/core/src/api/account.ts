import { dbDel, dbGet, dbPut, STORES } from '../db';
import { httpFetch } from '../http';
import { getApiBase } from './base';

/**
 * 账号态（本地优先）：
 * - 未登录零后端请求（连探测也没有），行为与纯本地模式完全一致；
 * - 只有本地存在登录标记、或 OAuth 回跳时才请求 /me；
 * - 登录成功后由 sync 引擎后台同步白名单数据，浏览行为等永不上传。
 */

export interface AccountUser {
  id: string;
  login: string;
  name: string;
  avatar_url: string;
}

interface AuthRow {
  user: AccountUser;
  loggedInAt: number;
}

const AUTH_KEY = 'auth';

/** GitHub Pages 静态镜像无后端：登录与云同步只在同源部署的在线版可用 */
export const IS_STATIC_MIRROR = location.host.endsWith('github.io');

let auth: AuthRow | null = null;
const authListeners = new Set<() => void>();

export function isLoggedIn(): boolean {
  return auth !== null;
}

export function currentUser(): AccountUser | null {
  return auth?.user ?? null;
}

export function onAuthChange(handler: () => void): () => void {
  authListeners.add(handler);
  return () => authListeners.delete(handler);
}

function emitAuth(): void {
  for (const fn of [...authListeners]) fn();
}

async function setAuth(row: AuthRow | null): Promise<void> {
  auth = row;
  if (row) await dbPut(STORES.settings, AUTH_KEY, row);
  else await dbDel(STORES.settings, AUTH_KEY);
  emitAuth();
}

/** 会话过期/登出后清本地标记（不发请求） */
export async function clearAuth(): Promise<void> {
  await setAuth(null);
}

/** GitHub 登录入口（全页跳转走 OAuth） */
export function githubLoginUrl(): string {
  return `${getApiBase()}/auth/github/start`;
}

/**
 * 启动时恢复登录态。
 * @param loginResult OAuth 回跳参数 gh_login 的值（null = 非回跳）
 */
export async function initAccount(loginResult: string | null): Promise<'ok' | 'error' | 'restored' | 'anonymous'> {
  const local = (await dbGet<AuthRow>(STORES.settings, AUTH_KEY)) ?? null;
  if (local) auth = local;
  if (!local && loginResult === null) return 'anonymous'; // 未登录：零后端请求
  try {
    const res = await httpFetch(`${getApiBase()}/me`);
    if (!res.ok) {
      if (local) await setAuth(null);
      return loginResult === 'ok' ? 'error' : 'anonymous';
    }
    const data = (await res.json()) as { user: AccountUser };
    await setAuth({ user: data.user, loggedInAt: Date.now() });
    return loginResult === 'error' ? 'error' : loginResult === 'ok' ? 'ok' : 'restored';
  } catch {
    return 'anonymous'; // 网络失败静默降级，本地标记下次再试
  }
}

/** 退出登录：清服务端会话 + 本地标记，回到本地模式（本机数据保留） */
export async function logout(): Promise<void> {
  if (!auth) return;
  try {
    await httpFetch(`${getApiBase()}/auth/logout`, { method: 'POST' });
  } catch {
    // 服务端清不掉不影响本地退出
  }
  await setAuth(null);
}
