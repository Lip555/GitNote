import { dbPut, STORES } from './db';
import { getSettings } from './settings';

/**
 * 行为记录（F9）：默认关闭，关闭时绝不写入。
 * 仅记录事件名与项目 id，不记录密钥；本地保留最近 5000 条。
 */
const CAP = 5000;
const memory: Array<{ __key: string; ts: number; event: string; project?: number }> = [];

export function recordActivity(event: string, projectId?: number): void {
  if (!getSettings().activityEnabled) return;
  const row = { __key: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, ts: Date.now(), event, project: projectId };
  memory.push(row);
  if (memory.length > CAP) memory.splice(0, memory.length - CAP);
  void dbPut(STORES.activity, row.__key, row);
}

export function getActivity(): readonly unknown[] {
  return memory;
}
