import { dbGet, dbPut, STORES } from './db';
import { httpFetch } from './http';
import { clearAuth, isLoggedIn } from './api/account';
import { getApiBase } from './api/base';
import {
  getFollowTags,
  getSettings,
  onSettingsChange,
  saveSettings,
  setFollowTags,
  type FollowTag,
} from './settings';
import { applyRemoteData, getCollections, getTrylist, getTrylogs, onData } from './store';
import type { Collection, TryLog, TrylistEntry } from './types';

/**
 * 同步引擎（后台尽力而为）：
 * - 写本地先行，登录后防抖推送；失败静默降级，下次触发再试；
 * - 未登录零请求；合并由服务端完成（fast-forward 整包 / 分歧逐条并集 LWW）；
 * - 白名单字段见 SyncPayload，浏览行为/停留/AI 密钥/GitHub 令牌/屏蔽列表不同步。
 */

export interface SyncPayload {
  collections: Collection[];
  trylist: TrylistEntry[];
  trylogs: TryLog[];
  followTags: FollowTag[];
  prefs: { lastGroup: string };
}

interface SyncMeta {
  version: number;
  updatedAt: number;
}

const META_KEY = 'sync';
const DEBOUNCE_MS = 2000;

let meta: SyncMeta = { version: 0, updatedAt: 0 };
let timer: ReturnType<typeof setTimeout> | undefined;
let applying = false;

export function lastSyncAt(): number {
  return meta.updatedAt;
}

export function collectPayload(): SyncPayload {
  const s = getSettings();
  return {
    collections: getCollections(),
    trylist: getTrylist(),
    trylogs: getTrylogs(),
    followTags: getFollowTags(),
    prefs: { lastGroup: s.lastGroup },
  };
}

async function loadSyncMeta(): Promise<void> {
  const row = await dbGet<SyncMeta>(STORES.settings, META_KEY);
  if (row) meta = row;
}

/** 数据变更后防抖推送（登录态才生效） */
export function scheduleSync(): void {
  if (!isLoggedIn() || applying) return;
  clearTimeout(timer);
  timer = setTimeout(() => void syncNow(), DEBOUNCE_MS);
}

async function applySynced(payload: SyncPayload): Promise<void> {
  applying = true;
  try {
    await applyRemoteData({
      collections: payload.collections ?? [],
      trylist: payload.trylist ?? [],
      trylogs: payload.trylogs ?? [],
    });
    await setFollowTags(payload.followTags ?? []);
    if (payload.prefs?.lastGroup) await saveSettings({ lastGroup: payload.prefs.lastGroup });
  } finally {
    applying = false;
  }
}

/** 立即同步一轮：拉服务端版本 → 本地有数据则合并推送 → 应用合并结果 */
export async function syncNow(): Promise<'ok' | 'skip' | 'fail'> {
  if (!isLoggedIn()) return 'skip';
  clearTimeout(timer);
  try {
    const head = await httpFetch(`${getApiBase()}/sync`);
    if (head.status === 401) {
      await clearAuth(); // 会话过期：回本地模式
      return 'fail';
    }
    if (!head.ok) return 'fail';
    const serverDoc = (await head.json()) as { version: number; updated_at: number; payload: SyncPayload };

    const payload = collectPayload();
    const hasLocal =
      payload.collections.length + payload.trylist.length + payload.trylogs.length + payload.followTags.length > 0;

    let merged = serverDoc;
    if (hasLocal) {
      const res = await httpFetch(`${getApiBase()}/sync`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ base_version: serverDoc.version, updated_at: Date.now(), payload }),
      });
      if (!res.ok) return 'fail';
      merged = (await res.json()) as typeof serverDoc;
    }

    await applySynced(merged.payload);
    meta = { version: merged.version, updatedAt: Date.now() }; // 完成时刻用本地时间，服务端文档可能是空文档 0
    await dbPut(STORES.settings, META_KEY, meta);
    return 'ok';
  } catch {
    return 'fail'; // 静默降级，不打扰用户
  }
}

/** 开机接线：本地变更触发同步；登录态先拉一轮 */
export function initSync(): void {
  void loadSyncMeta();
  onData(() => scheduleSync());
  onSettingsChange(() => scheduleSync());
  if (isLoggedIn()) void syncNow();
}
