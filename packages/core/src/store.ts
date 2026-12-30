import { dbDel, dbGetAll, dbPut, STORES } from './db';
import { recordActivity } from './activity';
import type { Block, Collection, ProjectRef } from './types';

/**
 * 本地业务数据层（F5）。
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
let blocks: Block[] = [];

export async function initStore(): Promise<void> {
  [collections, blocks] = await Promise.all([
    dbGetAll<Collection>(STORES.collections),
    dbGetAll<Block>(STORES.blocks),
  ]);
}

export function getCollections(): Collection[] {
  return [...collections].sort((a, b) => b.added_at - a.added_at);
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

// ---- 统计（F8） ----

export interface Stats {
  collections: number;
  byLanguage: Record<string, number>;
}

export function getStats(): Stats {
  const byLanguage: Record<string, number> = {};
  for (const c of collections) {
    if (c.language) byLanguage[c.language] = (byLanguage[c.language] ?? 0) + 1;
  }
  return {
    collections: collections.length,
    byLanguage,
  };
}

/** 应用同步结果：整表替换同步表并落盘（blocks 属本机数据，不参与同步） */
export async function applyRemoteData(data: { collections: Collection[] }): Promise<void> {
  const oldC = collections;
  collections = data.collections;
  const keepC = new Set(collections.map((r) => r.id));
  const tasks: Promise<unknown>[] = [];
  for (const r of oldC) if (!keepC.has(r.id)) tasks.push(dbDel(STORES.collections, r.id));
  for (const r of collections) tasks.push(dbPut(STORES.collections, r.id, r));
  await Promise.all(tasks);
  emit('sync');
}

export function onData(handler: DataListener): () => void {
  listeners.add(handler);
  return () => listeners.delete(handler);
}
