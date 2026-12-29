import { dbDel, dbGetAll, dbPut, STORES } from '../db';
import type { RepoItem } from '../types';

/**
 * 榜单数据层（F1 扩展）。
 *
 * GitHub API 只给当前 Star，没有历史。涨星榜的数据来自本机观测差分：
 * 每次渲染卡片时把当天星数记一条，日/周/月榜取「窗口起点前最近一条」与「最新一条」求差。
 * 观测跨度不足窗口的项目一律不参与该窗口（不外推、不估算），宁可空榜也不编数。
 * 新锐榜不需要历史：用「Star ÷ 项目年龄」的日均增速，纯当前数据可得。
 */

const KEEP_DAYS = 90;
const DAY = 86400_000;

/** 本地日期键（+8 等时区按本地日切分，避免 UTC 切天错位） */
function localDay(ts: number): string {
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export interface StarLog {
  repo_id: number;
  full_name: string;
  stars: number;
  seen_at: number;
  /** 观测时的卡片快照，榜单直接复用渲染 */
  item: RepoItem;
}

export type WindowKey = 'day' | 'week' | 'month';

export const WINDOWS: Record<WindowKey, { days: number; label: string; unit: string }> = {
  day: { days: 1, label: '日榜', unit: '/天' },
  week: { days: 7, label: '周榜', unit: '/周' },
  month: { days: 30, label: '月榜', unit: '/月' },
};

function dayKey(repoId: number, ts: number): string {
  return `${repoId}:${localDay(ts)}`;
}

/** 内存降级：IndexedDB 不可用（隐私模式/被占用）时，至少保住本次会话的观测 */
const memLogs = new Map<string, StarLog>();

// 当天已记录过的仓库，避免重复写事务
let recordedDay = '';
let recordedIds = new Set<number>();

/** 记录一批项目的当前星数（每仓库每天一条，不产生额外 API 请求） */
export async function recordStars(items: RepoItem[]): Promise<void> {
  if (!items.length) return;
  const now = Date.now();
  const day = localDay(now);
  if (recordedDay !== day) {
    recordedDay = day;
    const rows = await dbGetAll<StarLog & { __key: string }>(STORES.starLog);
    recordedIds = new Set(rows.filter((r) => r.__key.endsWith(`:${day}`)).map((r) => r.repo_id));
  }
  const pending = items.filter((it) => !recordedIds.has(it.id));
  if (!pending.length) return;
  await Promise.all(
    pending.map((it) => {
      recordedIds.add(it.id);
      const row: StarLog = {
        repo_id: it.id,
        full_name: it.full_name,
        stars: it.stars,
        seen_at: now,
        item: it,
      };
      memLogs.set(dayKey(it.id, now), row);
      return dbPut<StarLog>(STORES.starLog, dayKey(it.id, now), row);
    }),
  );
  void pruneOld(now);
}

/** 合并 IndexedDB 与内存降级缓存的观测（按仓库+日期去重） */
async function loadLogs(): Promise<(StarLog & { __key: string })[]> {
  const rows = await dbGetAll<StarLog & { __key: string }>(STORES.starLog);
  const merged = new Map<string, StarLog & { __key: string }>();
  for (const r of rows) merged.set(r.__key, r);
  for (const [key, row] of memLogs) {
    if (!merged.has(key)) merged.set(key, { ...row, __key: key });
  }
  return [...merged.values()];
}

/** 清理超过保留期的观测（每天最多一次，失败不影响主流程） */
let prunedDay = '';
async function pruneOld(now: number): Promise<void> {
  const day = localDay(now);
  if (prunedDay === day) return;
  prunedDay = day;
  const rows = await dbGetAll<StarLog & { __key: string }>(STORES.starLog);
  const cutoff = now - KEEP_DAYS * DAY;
  const stale = rows.filter((r) => r.seen_at < cutoff);
  if (!stale.length) return;
  await Promise.all(stale.map((r) => dbDel(STORES.starLog, r.__key)));
}

export interface RankStat {
  /** 已跟踪的项目数 */
  tracked: number;
  /** 最早一条观测距今天数（0 表示只有今天） */
  spanDays: number;
}

export interface RisingEntry {
  item: RepoItem;
  /** 窗口内新增星数 */
  delta: number;
  /** 日均涨幅（delta ÷ 观测跨度天数），排序与展示口径 */
  perDay: number;
  /** 实际观测跨度（天） */
  spanDays: number;
  /** 该仓库被观测到的天数 */
  onListDays: number;
}

/**
 * 涨星榜：只统计「观测跨度 ≥ 窗口」的项目，delta ≤ 0 不计入。
 * 排序按日均涨幅（delta ÷ spanDays）归一，观测间隔不同的项目公平比较；
 * spanDays 下限 1 天，避免同日两条观测把日均放大。
 * 返回空数组表示基线还没建立好，由 UI 提示还需等待多久。
 */
export async function computeRising(window: WindowKey): Promise<{ entries: RisingEntry[]; stat: RankStat }> {
  const { days } = WINDOWS[window];
  const rows = await loadLogs();
  const byRepo = new Map<number, (StarLog & { __key: string })[]>();
  for (const r of rows) {
    const arr = byRepo.get(r.repo_id) ?? [];
    arr.push(r);
    byRepo.set(r.repo_id, arr);
  }

  const now = Date.now();
  const cutoff = now - days * DAY;
  const entries: RisingEntry[] = [];

  for (const list of byRepo.values()) {
    list.sort((a, b) => a.seen_at - b.seen_at);
    const latest = list[list.length - 1];
    // 窗口起点前最近的一条；观测不足窗口则跳过（严格不外推）
    let base: (typeof list)[number] | null = null;
    for (const r of list) {
      if (r.seen_at <= cutoff) base = r;
      else break;
    }
    if (!base) continue;
    const delta = latest.stars - base.stars;
    if (delta <= 0) continue;
    const spanDays = Math.max((latest.seen_at - base.seen_at) / DAY, 1);
    const onListDays = new Set(list.map((r) => localDay(r.seen_at))).size;
    entries.push({
      item: { ...latest.item, stars: latest.stars },
      delta,
      perDay: delta / spanDays,
      spanDays,
      onListDays,
    });
  }

  entries.sort((a, b) => b.perDay - a.perDay || b.delta - a.delta || b.item.stars - a.item.stars);
  const firsts = rows.map((r) => r.seen_at);
  const stat: RankStat = {
    tracked: byRepo.size,
    spanDays: firsts.length ? Math.floor((now - Math.min(...firsts)) / DAY) : 0,
  };
  return { entries: entries.slice(0, 30), stat };
}

export interface YoungEntry {
  item: RepoItem;
  ageDays: number;
  perDay: number;
}

/**
 * 新锐榜：近一年创建 + Star ≥ 300 + 上线 ≥ 14 天的项目，按「Star ÷ 项目年龄」的日均增速排序。
 * 14 天门槛挡住「刚上线一天」的极端值；同速时上线更短者排前（更新的黑马）。
 * 口径统一（全部用当前数据可算），不混入本地观测，避免有的项目按观测、有的按均值。
 */
export function computeYoung(items: RepoItem[], limit = 30): YoungEntry[] {
  const now = Date.now();
  const out: YoungEntry[] = [];
  for (const it of items) {
    if (!it.created_at) continue;
    const ageDays = Math.max((now - new Date(it.created_at).getTime()) / DAY, 1);
    if (ageDays > 365 || ageDays < 14 || it.stars < 300) continue;
    out.push({ item: it, ageDays, perDay: it.stars / ageDays });
  }
  out.sort((a, b) => b.perDay - a.perDay || a.ageDays - b.ageDays);
  return out.slice(0, limit);
}
