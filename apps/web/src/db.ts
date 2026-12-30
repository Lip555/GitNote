/**
 * 统一 IndexedDB 层（PRD §6）。
 * v1：cache；v2：业务表；v5：移除待试用/试用记录表。
 * 存储不可用（隐私模式等）时由各业务层自行降级内存缓存。
 */
const DB_NAME = 'gitnote';
const DB_VERSION = 5;

import { setStorage, STORES } from '@gitnote/core/storage';

export { STORES };

let dbPromise: Promise<IDBDatabase> | null = null;
/** 打开失败后的冷却时间，避免每次操作都白等一轮超时 */
let failAt = 0;

/** 打开超时：旧标签页占用连接时不能让界面一直等下去，超时后各业务层降级 */
const OPEN_TIMEOUT = 8000;
const FAIL_COOLDOWN = 60_000;

export function getDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  if (Date.now() - failAt < FAIL_COOLDOWN) return Promise.reject(new Error('IndexedDB 暂不可用'));
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    let settled = false;
    const timer = window.setTimeout(() => {
      settled = true;
      dbPromise = null;
      failAt = Date.now();
      reject(new Error('IndexedDB 打开超时'));
    }, OPEN_TIMEOUT);
    const fail = (err: unknown): void => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      dbPromise = null;
      failAt = Date.now();
      reject(err);
    };

    req.onupgradeneeded = (ev) => {
      const db = req.result;
      const oldVersion = (ev as IDBVersionChangeEvent).oldVersion;
      // v1 的 cache 为外部键存储，只有从那一版升上来才重建（其余版本不动缓存）
      if (oldVersion < 2 && db.objectStoreNames.contains(STORES.cache)) {
        db.deleteObjectStore(STORES.cache);
      }
      if (!db.objectStoreNames.contains(STORES.cache)) {
        db.createObjectStore(STORES.cache, { keyPath: '__key' });
      }
      // v5 起移除待试用/试用记录体系，遗留表一并删除
      for (const name of ['trylist', 'trylog']) {
        if (db.objectStoreNames.contains(name)) db.deleteObjectStore(name);
      }
      for (const name of [
        STORES.collections,
        STORES.blocks,
        STORES.settings,
        STORES.activity,
        STORES.starLog,
      ]) {
        if (!db.objectStoreNames.contains(name)) db.createObjectStore(name, { keyPath: '__key' });
      }
    };
    req.onsuccess = () => {
      if (settled) {
        req.result.close();
        return;
      }
      settled = true;
      window.clearTimeout(timer);
      failAt = 0;
      const db = req.result;
      // 其他标签页升级版本时让出连接，避免版本变更被旧连接阻塞
      db.onversionchange = () => db.close();
      resolve(db);
    };
    req.onerror = () => fail(req.error);
    // 被旧标签页的连接挡住时不做处理，交给上面的超时兜底
  });
  return dbPromise;
}

async function tx<T>(store: string, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await getDb();
  return new Promise<T>((resolve, reject) => {
    const t = db.transaction(store, mode);
    const req = fn(t.objectStore(store));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function dbGet<T>(store: string, key: string): Promise<T | undefined> {
  try {
    return await tx<T | undefined>(store, 'readonly', (s) => s.get(key) as IDBRequest<T | undefined>);
  } catch {
    return undefined;
  }
}

export async function dbGetAll<T>(store: string): Promise<T[]> {
  try {
    return await tx<T[]>(store, 'readonly', (s) => s.getAll() as IDBRequest<T[]>);
  } catch {
    return [];
  }
}

export async function dbPut<T>(store: string, key: string, value: T): Promise<boolean> {
  try {
    await tx(store, 'readwrite', (s) => s.put({ ...value, __key: key } as unknown as T));
    return true;
  } catch {
    // 存储不可用（隐私模式/被占用）时返回 false，由调用方决定是否提示
    return false;
  }
}

export async function dbDel(store: string, key: string): Promise<void> {
  try {
    await tx(store, 'readwrite', (s) => s.delete(key));
  } catch {
    // 同上
  }
}

/** 一键清除：清空全部业务表（缓存可一并清空） */
export async function clearAllData(): Promise<void> {
  const db = await getDb();
  await Promise.all(
    Object.values(STORES).map(
      (name) =>
        new Promise<void>((resolve) => {
          const t = db.transaction(name, 'readwrite');
          const req = t.objectStore(name).clear();
          req.onsuccess = () => resolve();
          req.onerror = () => resolve();
        }),
    ),
  );
}

// 注册为跨端核心层的存储实现（core 经适配器访问本机 IndexedDB）
setStorage({
  get: dbGet,
  getAll: dbGetAll,
  put: dbPut,
  del: dbDel,
  clearAll: clearAllData,
});
