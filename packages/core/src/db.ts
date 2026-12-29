import { getStorage, STORES } from './storage';

/**
 * 存储门面：与旧 IndexedDB 层同签名，业务模块零改动。
 * 存储未注入/不可用时保持原降级语义（get→undefined、put→false、getAll→[]）。
 */
export { STORES };

export async function dbGet<T>(store: string, key: string): Promise<T | undefined> {
  try {
    return await getStorage()?.get<T>(store, key);
  } catch {
    return undefined;
  }
}

export async function dbGetAll<T>(store: string): Promise<T[]> {
  try {
    return (await getStorage()?.getAll<T>(store)) ?? [];
  } catch {
    return [];
  }
}

export async function dbPut<T>(store: string, key: string, value: T): Promise<boolean> {
  try {
    return (await getStorage()?.put(store, key, value)) ?? false;
  } catch {
    // 存储不可用（隐私模式/被占用）时返回 false，由调用方决定是否提示
    return false;
  }
}

export async function dbDel(store: string, key: string): Promise<void> {
  try {
    await getStorage()?.del(store, key);
  } catch {
    // 同上
  }
}

/** 一键清除：清空全部业务表（缓存可一并清空） */
export async function clearAllData(): Promise<void> {
  try {
    await getStorage()?.clearAll();
  } catch {
    // 同上
  }
}
