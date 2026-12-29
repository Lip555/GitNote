import { dbGet, dbPut, STORES } from './db';

/**
 * 设置与隐私（F9）。
 * 行为记录、个性化默认关闭；AI 密钥只存内存，刷新即清除（PRD §9）。
 */

export interface AiSettings {
  baseUrl: string;
  model: string;
  dailyBudget: number;
}

/** 「我关注的」标签（F1 分类体系的用户配置，存本机） */
export interface FollowTag {
  id: string;
  label: string;
  /** GitHub topic 查询词；空串时用 keyword */
  topic: string;
  /** 无 topic 时的关键词搜索（中文自定义标签） */
  keyword?: string;
  custom: boolean;
}

export interface AppSettings {
  activityEnabled: boolean;
  personalizationEnabled: boolean;
  ai: AiSettings;
  /** GitHub 个人访问令牌：只读 public repo，仅存本机；匿名限额 60 次/小时，填写后 5000 次/小时 */
  githubToken: string;
  /** 我关注的标签 */
  followTags: FollowTag[];
  /** 上次停留的大类，刷新后回到这里 */
  lastGroup: string;
  /** 本地每日用量计数 */
  usageDate: string;
  usageCount: number;
}

const SETTINGS_KEY = 'app';

export const DEFAULT_SETTINGS: AppSettings = {
  activityEnabled: false,
  personalizationEnabled: false,
  ai: { baseUrl: 'https://api.deepseek.com', model: 'deepseek-flash', dailyBudget: 20 },
  githubToken: '',
  followTags: [],
  lastGroup: 'geek',
  usageDate: '',
  usageCount: 0,
};

let settings: AppSettings = structuredClone(DEFAULT_SETTINGS);
/** 密钥仅内存，不落 IndexedDB */
let apiKey = '';

type SettingsListener = () => void;
const changeListeners = new Set<SettingsListener>();

/** 设置/关注标签变更通知（同步引擎订阅） */
export function onSettingsChange(handler: SettingsListener): () => void {
  changeListeners.add(handler);
  return () => changeListeners.delete(handler);
}

export async function loadSettings(): Promise<void> {
  const row = await dbGet<AppSettings & { __key: string }>(STORES.settings, SETTINGS_KEY);
  if (row) {
    const { __key: _k, ...rest } = row;
    settings = {
      ...DEFAULT_SETTINGS,
      ...rest,
      ai: { ...DEFAULT_SETTINGS.ai, ...rest.ai },
      followTags: rest.followTags ?? [],
      githubToken: rest.githubToken ?? '',
    };
  }
}

/** GitHub 访问令牌（空串 = 匿名调用） */
export function getGithubToken(): string {
  return settings.githubToken;
}

/** 返回是否成功落盘（存储不可用时本次会话仍生效，但刷新会丢） */
export async function setGithubToken(token: string): Promise<boolean> {
  return saveSettings({ githubToken: token.trim() });
}

/** 我关注的标签（就地读，避免各处重复取 settings） */
export function getFollowTags(): FollowTag[] {
  return settings.followTags;
}

export async function setFollowTags(tags: FollowTag[]): Promise<void> {
  await saveSettings({ followTags: tags });
}

export function getSettings(): AppSettings {
  return settings;
}

export function getApiKey(): string {
  return apiKey;
}

export function setApiKey(key: string): void {
  apiKey = key.trim();
}

export async function saveSettings(patch: Partial<AppSettings>): Promise<boolean> {
  settings = { ...settings, ...patch };
  const ok = await dbPut(STORES.settings, SETTINGS_KEY, settings);
  for (const fn of [...changeListeners]) fn();
  return ok;
}

export function today(): string {
  return new Date().toISOString().slice(0, 10);
}

/** 消耗一次 AI 调用额度；超限返回 false */
export function consumeAiBudget(): boolean {
  if (settings.usageDate !== today()) {
    settings.usageDate = today();
    settings.usageCount = 0;
  }
  if (settings.usageCount >= settings.ai.dailyBudget) return false;
  settings.usageCount += 1;
  void dbPut(STORES.settings, SETTINGS_KEY, settings);
  return true;
}

export function aiRemaining(): number {
  if (settings.usageDate !== today()) return settings.ai.dailyBudget;
  return Math.max(0, settings.ai.dailyBudget - settings.usageCount);
}
