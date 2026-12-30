/**
 * 标签分类体系：极客码农 / 新手小白 两大内置组 + 我关注的（用户配置）。
 *
 * 每个标签带两种查询入口：
 * - topic：GitHub 搜索的 `topic:` 词，线上优先；
 * - match：本地快照的关键词（topics / 仓库名 / 中文简介）。
 * 生活类与冷门职业类仓库 Star 普遍偏低，标签可带 relax 放宽筛选；
 * 切组时套用组级默认筛选，保证每个组的首屏都有内容。
 */

export interface TagDef {
  key: string;
  label: string;
  /** GitHub search 的 topic: 查询词；空串表示「全部」 */
  topic: string;
  /** 无 topic 时的关键词搜索词（中文自定义标签走这条） */
  keyword?: string;
  /** 本地快照匹配关键词 */
  match: string[];
  /** 切到该标签时同步到筛选控件的放宽值 */
  relax?: { minStars?: number; updatedDays?: number };
}

export interface TagGroup {
  key: 'geek' | 'novice' | 'follow';
  label: string;
  /** 切到该组时套用的默认筛选 */
  defaultRelax?: { minStars?: number; updatedDays?: number };
  /** 组内「全部」的轮换话题（每页一个 topic: 查询，GitHub 不能对限定符用 OR）；体量大的排前 */
  allTopics?: string[];
  tags: TagDef[];
}

export const ALL_TAG: TagDef = { key: 'all', label: '全部', topic: '', match: [] };

/** 职业与远程类仓库 Star 低、更新慢，切过去自动放宽 */
const CAREER_RELAX = { minStars: 100, updatedDays: 0 };
/** 泛生活类仓库体量小，默认不设门槛 */
const LIFE_RELAX = { minStars: 0, updatedDays: 0 };

const GEEK_TAGS: TagDef[] = [
  ALL_TAG,
  { key: 'career', label: '职业', topic: 'career', match: ['career', 'job', 'interview', '职业', '面试'], relax: CAREER_RELAX },
  { key: 'frontend', label: '前端', topic: 'frontend', match: ['vue', 'react', 'svelte', 'css', 'ui', 'frontend', 'ssr', 'canvas', '前端'] },
  { key: 'backend', label: '后端', topic: 'backend', match: ['backend', 'database', 'baas', 'self-hosted', '后端'] },
  { key: 'mobile', label: '移动', topic: 'android', match: ['android', 'ios', 'mobile', '移动'] },
  { key: 'tools', label: '工具', topic: 'developer-tools', match: ['devtools', 'editor', 'ide', 'cli', 'build-tool', 'esm', 'api', 'git', 'tui', 'linter', 'shell', '工具'] },
  { key: 'robot', label: '机器人', topic: 'robotics', match: ['robotics', 'ros', 'robot', '机器人'] },
  { key: 'vision', label: '视觉', topic: 'computer-vision', match: ['computer-vision', 'vision', 'image', '视觉'] },
  { key: 'llm', label: '大模型', topic: 'llm', match: ['llm', 'ai', 'nlp', 'agents', 'chat', 'model', '大模型'] },
  { key: 'ops', label: '数据·运维', topic: 'monitoring', match: ['monitoring', 'dashboard', 'database', 'devops', '运维'] },
  { key: 'security', label: '安全', topic: 'security', match: ['security', 'crypto', '安全'] },
  { key: 'remote', label: '远程', topic: 'remote-work', match: ['remote', '远程'], relax: CAREER_RELAX },
  { key: 'awesome', label: '资源', topic: 'awesome', match: ['awesome', 'list', 'education', 'learn', '资源'] },
];

const NOVICE_TAGS: TagDef[] = [
  ALL_TAG,
  { key: 'game', label: '游戏', topic: 'game', match: ['game', 'gamedev', 'godot', '游戏'] },
  { key: 'life', label: '生活', topic: 'lifestyle', match: ['lifestyle', 'home-automation', 'home', '生活'] },
  { key: 'book', label: '文学', topic: 'books', match: ['books', 'ebooks', 'literature', 'reading', '文学', '书'] },
  { key: 'movie', label: '电影', topic: 'movies', match: ['movies', 'film', 'cinema', '电影'] },
  { key: 'video', label: '视频', topic: 'video', match: ['video', 'player', 'streaming', '视频'] },
  { key: 'music', label: '音乐', topic: 'music', match: ['music', 'spotify', '音乐'] },
  { key: 'shopping', label: '购物', topic: 'shopping', match: ['shopping', 'e-commerce', 'price', '购物'] },
  { key: 'fitness', label: '健身', topic: 'fitness', match: ['fitness', 'workout', 'gym', '健身'] },
  { key: 'health', label: '养生', topic: 'health', match: ['health', 'medical', 'sleep', '养生', '健康'] },
  { key: 'food', label: '美食', topic: 'cooking', match: ['cooking', 'food', 'recipe', '美食', '菜谱'] },
  { key: 'travel', label: '旅行', topic: 'travel', match: ['travel', 'map', 'trip', '旅行'] },
  { key: 'photo', label: '摄影', topic: 'photography', match: ['photography', 'photos', '摄影'] },
  { key: 'design', label: '设计', topic: 'design', match: ['design', 'figma', '设计'] },
];

export const TAG_GROUPS: TagGroup[] = [
  {
    key: 'geek',
    label: '极客码农',
    defaultRelax: { minStars: 500, updatedDays: 30 },
    allTopics: [
      'frontend', 'backend', 'llm', 'developer-tools', 'android', 'monitoring',
      'security', 'computer-vision', 'robotics', 'awesome', 'career', 'remote-work',
    ],
    tags: GEEK_TAGS,
  },
  {
    key: 'novice',
    label: '新手小白',
    defaultRelax: LIFE_RELAX,
    allTopics: [
      'game', 'lifestyle', 'music', 'video', 'movies', 'design', 'books',
      'cooking', 'travel', 'photography', 'shopping', 'fitness', 'health',
    ],
    tags: NOVICE_TAGS,
  },
  // 关注组用中性筛选起步，不沿用上一组的放宽值
  { key: 'follow', label: '我关注的', defaultRelax: { minStars: 0, updatedDays: 0 }, tags: [] },
];

/** 关注面板里的内置标签库（按组展示，去掉「全部」） */
export function builtinGroups(): { label: string; tags: TagDef[] }[] {
  return [
    { label: '极客码农', tags: GEEK_TAGS.slice(1) },
    { label: '新手小白', tags: NOVICE_TAGS.slice(1) },
  ];
}

/**
 * 词边界匹配：拉丁词按整词匹配（ui 不再命中 build、ai 不再命中 maintain），
 * 允许可选复数 s；中文词直接包含匹配。
 */
export function kwHit(hay: string, k: string): boolean {
  if (!k) return false;
  if (!/[a-z0-9]/i.test(k)) return hay.includes(k);
  const esc = k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(^|[^a-z0-9])${esc}s?([^a-z0-9]|$)`, 'i').test(hay);
}

const LABEL_POOL: TagDef[] = [...GEEK_TAGS, ...NOVICE_TAGS].filter((t) => t.key !== 'all');

/** 反查项目命中的分类标签（榜单行分类胶囊用），最多 2 个 */
export function labelsFor(it: { topics: string[]; full_name: string; desc: string }): string[] {
  const hay = [...it.topics, it.full_name, it.desc].join(' ').toLowerCase();
  const out: string[] = [];
  for (const t of LABEL_POOL) {
    const hitTopic = !!t.topic && it.topics.some((x) => x.toLowerCase() === t.topic);
    if (hitTopic || t.match.some((k) => kwHit(hay, k))) {
      out.push(t.label);
      if (out.length >= 2) break;
    }
  }
  return out;
}

/** 中文标签 → GitHub topic 的常用映射；未命中则退回关键词搜索 */
const ZH_TOPIC_MAP: Record<string, string> = {
  独立开发: 'indie-hacker',
  效率: 'productivity',
  效率工具: 'productivity',
  笔记: 'notes',
  知识管理: 'knowledge-base',
  阅读: 'reading',
  英语: 'english',
  理财: 'finance',
  自律: 'habit',
  学习: 'learning',
  全栈: 'full-stack',
  算法: 'algorithms',
  数据分析: 'data-analysis',
  数据科学: 'data-science',
  机器学习: 'machine-learning',
  深度学习: 'deep-learning',
  简历: 'resume',
  面试: 'interview',
  编辑器: 'editor',
  终端: 'terminal',
  翻译: 'translation',
  字体: 'fonts',
  图标: 'icons',
  爬虫: 'web-scraping',
  自动化: 'automation',
  智能家居: 'home-automation',
  电子书: 'ebooks',
  自托管: 'self-hosted',
  前端: 'frontend',
  后端: 'backend',
  移动: 'android',
  工具: 'developer-tools',
  机器人: 'robotics',
  视觉: 'computer-vision',
  大模型: 'llm',
  运维: 'monitoring',
  安全: 'security',
  远程: 'remote-work',
  资源: 'awesome',
  职业: 'career',
  游戏: 'game',
  生活: 'lifestyle',
  文学: 'books',
  电影: 'movies',
  视频: 'video',
  音乐: 'music',
  购物: 'shopping',
  健身: 'fitness',
  养生: 'health',
  美食: 'cooking',
  旅行: 'travel',
  摄影: 'photography',
  设计: 'design',
};

/**
 * 自定义标签的查询解析：
 * ① 中文命中映射表 → topic 查询；
 * ② 英文/数字/连字符 → slug 化后当 topic；
 * ③ 其余（中文未命中）→ 关键词搜索。
 */
export function resolveCustomTag(label: string): { topic: string; keyword?: string; match: string[] } {
  const raw = label.trim();
  const mapped = ZH_TOPIC_MAP[raw];
  if (mapped) return { topic: mapped, match: [raw.toLowerCase(), mapped] };
  const slug = raw.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '');
  if (slug.length >= 2) return { topic: slug, match: [slug] };
  return { topic: '', keyword: raw, match: [raw.toLowerCase()] };
}
