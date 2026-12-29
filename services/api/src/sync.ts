import type { Collection, TryLog, TrylistEntry } from '@gitnote/core/types';
import type { FollowTag } from '@gitnote/core/settings';

/**
 * 同步协议与合并规则（整包 + version）。
 *
 * 隐私白名单：只含 collections / trylist / trylogs / followTags / prefs，
 * 不同步浏览行为、停留时长、AI 密钥、GitHub 令牌、屏蔽列表。
 *
 * 合并规则：
 * - 客户端 base_version 与服务端一致（无并发分歧）→ 整包替换，删除得以传播；
 * - 有分歧 → 逐条并集，同 id 按 updated_at（无则 added_at/created_at）取新（last-write-wins）。
 */

export interface SyncPrefs {
  /** 上次停留的大类 */
  lastGroup: string;
}

export interface SyncPayload {
  collections: Collection[];
  trylist: TrylistEntry[];
  trylogs: TryLog[];
  followTags: FollowTag[];
  prefs: SyncPrefs;
}

export interface SyncDoc {
  version: number;
  updated_at: number;
  payload: SyncPayload;
}

export function emptyPayload(): SyncPayload {
  return { collections: [], trylist: [], trylogs: [], followTags: [], prefs: { lastGroup: 'geek' } };
}

function itemTs(x: { id: string }): number {
  const r = x as unknown as Record<string, unknown>;
  return Number(r.updated_at ?? r.added_at ?? r.created_at ?? 0);
}

/** 逐条并集 + LWW：同 id 取时间戳新的一方，缺省并入 */
export function unionLww<T extends { id: string }>(a: T[], b: T[]): T[] {
  const m = new Map<string, T>();
  for (const x of a) m.set(x.id, x);
  for (const x of b) {
    const cur = m.get(x.id);
    if (!cur || itemTs(x) >= itemTs(cur)) m.set(x.id, x);
  }
  return [...m.values()];
}

/** 服务端合并：fast-forward 整包替换，分歧时逐条并集 */
export function mergeSync(
  server: SyncDoc | null,
  incoming: { base_version: number; updated_at: number; payload: SyncPayload },
): SyncDoc {
  const base = server ?? { version: 0, updated_at: 0, payload: emptyPayload() };
  const p = incoming.payload ?? emptyPayload();

  if (incoming.base_version === base.version) {
    return {
      version: base.version + 1,
      updated_at: incoming.updated_at,
      payload: {
        collections: p.collections ?? [],
        trylist: p.trylist ?? [],
        trylogs: p.trylogs ?? [],
        followTags: p.followTags ?? [],
        prefs: p.prefs ?? base.payload.prefs,
      },
    };
  }

  const newerIncoming = incoming.updated_at >= base.updated_at;
  return {
    version: base.version + 1,
    updated_at: Math.max(base.updated_at, incoming.updated_at),
    payload: {
      collections: unionLww(base.payload.collections, p.collections ?? []),
      trylist: unionLww(base.payload.trylist, p.trylist ?? []),
      trylogs: unionLww(base.payload.trylogs, p.trylogs ?? []),
      followTags: unionLww(base.payload.followTags, p.followTags ?? []),
      prefs: newerIncoming ? (p.prefs ?? base.payload.prefs) : base.payload.prefs,
    },
  };
}
