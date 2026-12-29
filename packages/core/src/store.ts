import { dbDel, dbGetAll, dbPut, STORES } from './db';
import { recordActivity } from './activity';
import type {
  Block,
  Collection,
  ProjectRef,
  TrylistEntry,
  TryLog,
  TryStatus,
} from './types';

/**
 * 本地业务数据层（F5/F6/F7）。
 * 所有写操作完成后派发 gitnote:data 事件，UI 据此刷新；存储失败不阻断内存态。
 */
type DataListener = (kind: string) => void;
const listeners = new Set<DataListener>();

function emit(kind: string): void {
  for (const fn of [...listeners]) fn(kind);
}

function uid(): string {
  return globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function refOf(p: ProjectRef): ProjectRef {
  return {
    project_id: p.project_id,
    full_name: p.full_name,
    html_url: p.html_url,
    desc: p.desc,
    language: p.language,
    stars: p.stars,
  };
}

// ---- 内存镜像（启动时从 IndexedDB 载入） ----
let collections: Collection[] = [];
let trylist: TrylistEntry[] = [];
let trylogs: TryLog[] = [];
let blocks: Block[] = [];

export async function initStore(): Promise<void> {
  [collections, trylist, trylogs, blocks] = await Promise.all([
    dbGetAll<Collection>(STORES.collections),
    dbGetAll<TrylistEntry>(STORES.trylist),
    dbGetAll<TryLog>(STORES.trylog),
    dbGetAll<Block>(STORES.blocks),
  ]);
}

export function getCollections(): Collection[] {
  return [...collections].sort((a, b) => b.added_at - a.added_at);
}

export function getTrylist(): TrylistEntry[] {
  const rank: Record<string, number> = { week: 0, later: 1, maybe: 2 };
  return [...trylist].sort((a, b) => {
    if (a.status === 'done' || a.status === 'abandoned') {
      if (b.status !== 'done' && b.status !== 'abandoned') return 1;
      return b.updated_at - a.updated_at;
    }
    if (b.status === 'done' || b.status === 'abandoned') return -1;
    if (rank[a.priority] !== rank[b.priority]) return rank[a.priority] - rank[b.priority];
    return b.added_at - a.added_at;
  });
}

export function getTrylogs(): TryLog[] {
  return [...trylogs].sort((a, b) => b.created_at - a.created_at);
}

export function getBlocks(): Block[] {
  return blocks;
}

export function blockedIds(): Set<number> {
  return new Set(blocks.map((b) => b.project_id));
}

export function collectedIds(): Set<number> {
  return new Set(collections.map((c) => c.project_id));
}

export function inTrylistIds(): Set<number> {
  return new Set(trylist.filter((t) => t.status !== 'abandoned').map((t) => t.project_id));
}

// ---- 收藏（F5） ----

export async function toggleCollection(p: ProjectRef): Promise<boolean> {
  const existing = collections.find((c) => c.project_id === p.project_id);
  if (existing) {
    collections = collections.filter((c) => c.id !== existing.id);
    await dbDel(STORES.collections, existing.id);
    emit('collection');
    return false;
  }
  const row: Collection = { id: uid(), ...refOf(p), added_at: Date.now(), note: '' };
  collections.push(row);
  await dbPut(STORES.collections, row.id, row);
  recordActivity('collect', p.project_id);
  emit('collection');
  return true;
}

// ---- 屏蔽（F5） ----

export async function blockProject(p: ProjectRef): Promise<void> {
  if (blocks.some((b) => b.project_id === p.project_id)) return;
  const row: Block = { project_id: p.project_id, full_name: p.full_name, blocked_at: Date.now() };
  blocks.push(row);
  await dbPut(STORES.blocks, String(p.project_id), row);
  recordActivity('block', p.project_id);
  emit('block');
}

export async function unblockProject(projectId: number): Promise<void> {
  blocks = blocks.filter((b) => b.project_id !== projectId);
  await dbDel(STORES.blocks, String(projectId));
  emit('block');
}

// ---- 待试用清单（F6） ----

export async function addToTrylist(p: ProjectRef, priority: TrylistEntry['priority'] = 'week'): Promise<TrylistEntry> {
  const existing = trylist.find((t) => t.project_id === p.project_id && t.status !== 'abandoned');
  if (existing) return existing;
  const now = Date.now();
  const row: TrylistEntry = {
    id: uid(),
    ...refOf(p),
    priority,
    remark: '',
    status: 'pending',
    added_at: now,
    updated_at: now,
  };
  trylist.push(row);
  await dbPut(STORES.trylist, row.id, row);
  recordActivity('trylist_add', p.project_id);
  emit('trylist');
  return row;
}

export async function updateTrylist(id: string, patch: Partial<Pick<TrylistEntry, 'priority' | 'remark' | 'status' | 'abandon_reason'>>): Promise<void> {
  const row = trylist.find((t) => t.id === id);
  if (!row) return;
  Object.assign(row, patch, { updated_at: Date.now() });
  if (patch.status === 'abandoned' && !patch.abandon_reason && !row.abandon_reason) {
    row.abandon_reason = row.abandon_reason ?? '';
  }
  await dbPut(STORES.trylist, id, row);
  emit('trylist');
}

export async function removeTrylist(id: string): Promise<void> {
  trylist = trylist.filter((t) => t.id !== id);
  await dbDel(STORES.trylist, id);
  emit('trylist');
}

// ---- 试用记录（F7） ----

export async function addTrylog(input: Omit<TryLog, 'id' | 'created_at'>): Promise<void> {
  const log: TryLog = { ...input, id: uid(), created_at: Date.now() };
  trylogs.push(log);
  await dbPut(STORES.trylog, log.id, log);
  recordActivity('trylog_submit', input.project.project_id);
  // 提交记录即视为完成
  const entry = trylist.find((t) => t.id === input.trylist_id);
  if (entry) {
    entry.status = 'done';
    entry.updated_at = Date.now();
    await dbPut(STORES.trylist, entry.id, entry);
  }
  emit('trylog');
}

// ---- 统计（F8） ----

export interface Stats {
  collections: number;
  activeTry: number;
  done: number;
  abandoned: number;
  completionRate: number;
  logs: number;
  ratingAvg: number | null;
  verdictCounts: Record<string, number>;
  byLanguage: Record<string, number>;
}

export function getStats(): Stats {
  const done = trylist.filter((t) => t.status === 'done').length;
  const abandoned = trylist.filter((t) => t.status === 'abandoned').length;
  const activeTry = trylist.filter((t) => t.status === 'pending' || t.status === 'trying').length;
  const finished = done + abandoned;
  const ratings = trylogs.map((l) => l.rating).filter((r) => r > 0);
  const verdictCounts: Record<string, number> = { useful: 0, case: 0, not: 0 };
  const byLanguage: Record<string, number> = {};
  for (const l of trylogs) {
    verdictCounts[l.verdict] = (verdictCounts[l.verdict] ?? 0) + 1;
    if (l.project.language) byLanguage[l.project.language] = (byLanguage[l.project.language] ?? 0) + 1;
  }
  return {
    collections: collections.length,
    activeTry,
    done,
    abandoned,
    completionRate: finished ? Math.round((done / finished) * 100) : 0,
    logs: trylogs.length,
    ratingAvg: ratings.length ? Math.round((ratings.reduce((a, b) => a + b, 0) / ratings.length) * 10) / 10 : null,
    verdictCounts,
    byLanguage,
  };
}

/** 应用同步结果：整表替换三个同步表并落盘（blocks 属本机数据，不参与同步） */
export async function applyRemoteData(data: {
  collections: Collection[];
  trylist: TrylistEntry[];
  trylogs: TryLog[];
}): Promise<void> {
  const oldC = collections;
  const oldT = trylist;
  const oldL = trylogs;
  collections = data.collections;
  trylist = data.trylist;
  trylogs = data.trylogs;
  const ids = (rows: { id: string }[]) => new Set(rows.map((r) => r.id));
  const keepC = ids(collections);
  const keepT = ids(trylist);
  const keepL = ids(trylogs);
  const tasks: Promise<unknown>[] = [];
  for (const r of oldC) if (!keepC.has(r.id)) tasks.push(dbDel(STORES.collections, r.id));
  for (const r of oldT) if (!keepT.has(r.id)) tasks.push(dbDel(STORES.trylist, r.id));
  for (const r of oldL) if (!keepL.has(r.id)) tasks.push(dbDel(STORES.trylog, r.id));
  for (const r of collections) tasks.push(dbPut(STORES.collections, r.id, r));
  for (const r of trylist) tasks.push(dbPut(STORES.trylist, r.id, r));
  for (const r of trylogs) tasks.push(dbPut(STORES.trylog, r.id, r));
  await Promise.all(tasks);
  emit('sync');
}

export function onData(handler: DataListener): () => void {
  listeners.add(handler);
  return () => listeners.delete(handler);
}

export type { TryStatus };
