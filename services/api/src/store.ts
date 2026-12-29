import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { SyncPayload } from './sync.ts';

/**
 * 本地 JSON 文件存储（开发态）。
 * 集合与云数据库一一对齐：users / accounts / sessions / sync / gh_cache，
 * 云部署时换成 CloudBase DB，本文件只换实现、不动接口。
 */

export interface UserRow {
  id: string;
  /** GitHub login */
  login: string;
  name: string;
  avatar_url: string;
  created_at: number;
  last_login: number;
}

export interface AccountRow {
  id: string;
  user_id: string;
  provider: string;
  provider_uid: string;
  /** 微信等需要 unionid 的 provider 用；GitHub 为 null */
  unionid: string | null;
  created_at: number;
}

export interface SessionRow {
  id: string;
  user_id: string;
  created_at: number;
  last_seen: number;
}

export interface SyncRow {
  user_id: string;
  version: number;
  updated_at: number;
  payload: SyncPayload;
}

export interface GhCacheRow {
  at: number;
  value: unknown;
}

interface DbShape {
  users: UserRow[];
  accounts: AccountRow[];
  sessions: SessionRow[];
  sync: Record<string, SyncRow>;
  gh_cache: Record<string, GhCacheRow>;
}

const here = dirname(fileURLToPath(import.meta.url));
/** 运行期数据目录：部署环境由 run.sh 指到 TMPDIR（重启可丢），本地开发沿用 services/api/data */
const DATA_DIR = process.env.GITNOTE_DATA_DIR ?? resolve(here, '../data');
const DATA_FILE = resolve(DATA_DIR, 'db.json');

const empty = (): DbShape => ({ users: [], accounts: [], sessions: [], sync: {}, gh_cache: {} });

let db: DbShape = empty();
let loaded = false;
let saveTimer: NodeJS.Timeout | null = null;

function load(): void {
  if (loaded) return;
  loaded = true;
  try {
    db = { ...empty(), ...(JSON.parse(readFileSync(DATA_FILE, 'utf8')) as Partial<DbShape>) };
  } catch {
    db = empty();
  }
}

/** 写盘防抖：小文件写入合并到一拍，进程退出前 flush */
function scheduleSave(): void {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    flush();
  }, 100);
}

function flush(): void {
  try {
    mkdirSync(DATA_DIR, { recursive: true });
    const tmp = `${DATA_FILE}.tmp`;
    writeFileSync(tmp, JSON.stringify(db), 'utf8');
    renameSync(tmp, DATA_FILE);
  } catch (err) {
    console.warn('[store] 写入失败：', err);
  }
}

process.on('exit', flush);

export const store = {
  get users(): UserRow[] {
    load();
    return db.users;
  },
  get accounts(): AccountRow[] {
    load();
    return db.accounts;
  },
  get sessions(): SessionRow[] {
    load();
    return db.sessions;
  },
  get sync(): Record<string, SyncRow> {
    load();
    return db.sync;
  },
  get gh_cache(): Record<string, GhCacheRow> {
    load();
    return db.gh_cache;
  },
  save: scheduleSave,
  flush,
};
