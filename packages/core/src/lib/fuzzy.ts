import type { RepoItem } from '../types';

/**
 * F6 模糊搜索（本地引擎）：把自然语言提问匹配到项目。
 * 配置 AI 密钥时由 api/ai 的 expandSearchQueries / recommendRepos 接管，
 * 未配置或 AI 失败时用本模块的分词 + 同义词 + 加权打分兜底。
 */

const QUESTION_RE = /(怎么|如何|什么|哪[个些]|推荐|有没有|帮我|想找|求[助荐]?|替代|代替|好用|适合|干嘛|干啥|能不能|可不可以|有哪些)/;

/** 输入是否是「提问」（自然语言需求描述），而非普通关键词 */
export function isQuestionLike(input: string): boolean {
  const s = input.trim();
  if (!s || s.startsWith('#')) return false;
  if (QUESTION_RE.test(s)) return true;
  const cjk = s.match(/[一-龥]/g)?.length ?? 0;
  // 长中文句式（≥10 字且带语气/句式词）视为提问；短词组仍走关键词搜索
  return cjk >= 10 && /[，。？?！!的了在想我要]/.test(s);
}

/** 中文需求 → GitHub 英文检索词的同义映射 */
const SYN: Array<[string[], string]> = [
  [['照片', '相册', '图片', '图像', '摄影'], 'photo image'],
  [['备份', '同步', '网盘', '云盘', '云存储', '文件管理'], 'backup sync storage'],
  [['笔记', '知识库', '知识管理'], 'notes knowledge wiki'],
  [['下载', '磁力'], 'downloader torrent'],
  [['聊天', '对话', '客服'], 'chat'],
  [['人工智能', '大模型', 'llm', '智能', '机器学习', '深度学习'], 'ai llm'],
  [['自建', '自托管', '私有化', '私有部署'], 'self-hosted'],
  [['代理', '翻墙', '科学上网', '梯子'], 'proxy vpn'],
  [['音乐', '听歌'], 'music'],
  [['视频', '播放器', '剪辑'], 'video player'],
  [['博客', '写作', '文档'], 'blog writing'],
  [['论坛', '社区', '评论'], 'forum community'],
  [['电商', '购物', '商城'], 'ecommerce'],
  [['翻译'], 'translate'],
  [['监控', '运维', '告警'], 'monitoring devops'],
  [['容器', 'docker', 'kubernetes', '部署'], 'docker kubernetes'],
  [['数据库', '存储引擎'], 'database'],
  [['爬虫', '采集', '抓取'], 'crawler scraper'],
  [['日历', '日程', '会议'], 'calendar meeting'],
  [['任务', '待办', 'todo', '甘特'], 'todo task'],
  [['密码', '凭据', '账号管理'], 'password manager'],
  [['邮件', '邮箱'], 'email'],
  [['画图', '绘图', '白板', '思维导图', '流程图'], 'drawing whiteboard mindmap'],
  [['二维码', '扫码'], 'qrcode'],
  [['股票', '基金', '理财', '记账'], 'finance'],
  [['天气'], 'weather'],
  [['游戏'], 'game'],
  [['简历', '求职'], 'resume'],
  [['图床'], 'image hosting'],
  [['短链'], 'url shortener'],
];

const STOP_EN = new Set(['the', 'a', 'an', 'for', 'to', 'of', 'in', 'on', 'with', 'and', 'or', 'i', 'want', 'find', 'need', 'is', 'are', 'can', 'my', 'me', 'project', 'tool', 'open', 'source']);
const STOP_BI = new Set(['一个', '什么', '可以', '能够', '有没有', '适合', '推荐', '项目', '开源', '工具', '软件', '想要', '想找', '帮我', '比较好', '好用', '哪些', '哪个', '怎么', '如何']);

/** 提问 → 检索词（GitHub 搜索用）与打分词（本地匹配用） */
export function extractQuestionTerms(question: string): { query: string[]; terms: string[] } {
  const lower = question.toLowerCase();
  const query: string[] = [];
  for (const [keys, en] of SYN) {
    if (keys.some((k) => lower.includes(k))) query.push(...en.split(' '));
  }
  for (const w of lower.match(/[a-z][a-z0-9+#.\-]{1,}/g) ?? []) {
    if (!STOP_EN.has(w)) query.push(w);
  }
  const terms: string[] = [];
  for (const run of lower.match(/[一-龥]{2,}/g) ?? []) {
    for (let i = 0; i < run.length - 1; i++) {
      const bi = run.slice(i, i + 2);
      if (!STOP_BI.has(bi)) terms.push(bi);
    }
  }
  terms.push(...query);
  return { query: [...new Set(query)].slice(0, 6), terms: [...new Set(terms)] };
}

/** 本地加权打分：名称/话题/简介/语言命中 + Star 微调（用于排序与过滤） */
export function scoreRepo(item: RepoItem, terms: string[]): number {
  if (!terms.length) return 0;
  const name = item.full_name.toLowerCase();
  const desc = (item.desc || '').toLowerCase();
  const topics = item.topics.join(' ').toLowerCase();
  let score = 0;
  for (const t of terms) {
    if (name.includes(t)) score += 3;
    if (topics.includes(t)) score += 2;
    if (desc.includes(t)) score += 2;
    if (item.language.toLowerCase() === t) score += 1;
  }
  return score / Math.sqrt(terms.length) + Math.log10(Math.max(item.stars, 1)) * 0.3;
}

/** 无 AI 时的能力讲解模板：简介 + 适用话题 + 技术栈 */
export function localCapability(item: RepoItem): string {
  const parts: string[] = [];
  parts.push(item.desc ? `能做什么：${item.desc}` : '暂无简介，可进仓库查看具体能力');
  if (item.topics.length) parts.push(`适用场景：${item.topics.slice(0, 3).join('、')}`);
  if (item.language) parts.push(`技术栈 ${item.language}`);
  return `${parts.join('。')}。`;
}
