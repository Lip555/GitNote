/**
 * 跨端存储适配器：core 只依赖这个窄接口，
 * Web 注册 IndexedDB 实现，小程序注册 Taro 存储实现。
 */
export const STORES = {
  cache: 'cache',
  collections: 'collections',
  trylist: 'trylist',
  trylog: 'trylog',
  blocks: 'blocks',
  settings: 'settings',
  activity: 'activity',
  starLog: 'starLog',
} as const;

export interface KvStore {
  get<T>(store: string, key: string): Promise<T | undefined>;
  getAll<T>(store: string): Promise<T[]>;
  put<T>(store: string, key: string, value: T): Promise<boolean>;
  del(store: string, key: string): Promise<void>;
  /** 一键清除全部业务表 */
  clearAll(): Promise<void>;
}

let impl: KvStore | null = null;

/** 注入存储实现（应用启动时注册一次） */
export function setStorage(kv: KvStore): void {
  impl = kv;
}

export function getStorage(): KvStore | null {
  return impl;
}
