import { getCollections, getTrylogs } from './store';

/**
 * 导出可独立运行的推荐脚本（M3，对齐 xiaogit 导出格式）：
 * - query()：根据本机兴趣快照生成 GitHub 搜索表达式
 * - sortItems(items)：在已加载候选中按 Star 对数 + 兴趣语言加权排序
 * 快照不含密钥、原始日志或浏览明细，仅语言/关键词计数。
 */

function interestSnapshot(): { languages: string[]; keywords: string[] } {
  const langCount = new Map<string, number>();
  const bump = (lang?: string | null, w = 1): void => {
    if (lang) langCount.set(lang, (langCount.get(lang) ?? 0) + w);
  };
  for (const c of getCollections()) bump(c.language, 1);
  for (const log of getTrylogs()) {
    // 「值得用」权重更高
    bump(log.project.language, log.verdict === 'useful' ? 3 : 1);
  }
  const languages = [...langCount.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([l]) => l);

  // 从项目全名提取稳定关键词（owner/repo 的 repo 段），过滤停用词
  const stop = new Set(['the', 'a', 'of', 'for', 'and', 'to', 'in', 'with', 'api', 'app', 'lib', 'cli']);
  const kwCount = new Map<string, number>();
  for (const c of getCollections()) {
    const name = c.full_name.split('/')[1] ?? '';
    name.split(/[-_.\s]+/).filter((w) => w.length > 3 && !stop.has(w.toLowerCase())).forEach((w) => {
      kwCount.set(w.toLowerCase(), (kwCount.get(w.toLowerCase()) ?? 0) + 1);
    });
  }
  const keywords = [...kwCount.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k]) => k);
  return { languages, keywords };
}

export function buildRecommendScript(): string {
  const { languages, keywords } = interestSnapshot();
  const snap = JSON.stringify({ languages, keywords }, null, 2);
  return `// GitNote 推荐脚本 · 由本机兴趣快照导出
// 用法：query() 生成 GitHub 搜索表达式；sortItems(items) 对候选仓库排序。
// items 字段：{ id, full_name, topics, stars, language, pushed_at }
// 快照生成时间：${new Date().toISOString()}

export const INTERESTS = ${snap};

export function query() {
  const parts = [];
  const langs = INTERESTS.languages.slice(0, 3).map((l) => \`language:\${l}\`);
  if (langs.length) parts.push(\`(\${langs.join(' OR ')})\`);
  if (INTERESTS.keywords[0]) parts.push(INTERESTS.keywords[0]);
  parts.push('stars:>=500');
  return parts.join(' ');
}

export function sortItems(items) {
  const langBoost = (item) =>
    INTERESTS.languages.includes(item.language) ? 1.6 : 1;
  const kwHit = (item) => {
    const hay = \`\${item.full_name || ''} \${(item.topics || []).join(' ')}\`.toLowerCase();
    return INTERESTS.keywords.some((k) => hay.includes(k)) ? 1.3 : 1;
  };
  const recency = (item) => {
    const t = item.pushed_at ? new Date(item.pushed_at).getTime() : 0;
    const days = (Date.now() - t) / 86400000;
    return days <= 30 ? 1.15 : days <= 180 ? 1.05 : 1;
  };
  return [...items].sort((a, b) => {
    const sa = Math.log10((a.stars || 0) + 1) * langBoost(a) * kwHit(a) * recency(a);
    const sb = Math.log10((b.stars || 0) + 1) * langBoost(b) * kwHit(b) * recency(b);
    return sb - sa;
  });
}

export default { query, sortItems, INTERESTS };
`;
}

export function downloadRecommendScript(): void {
  const blob = new Blob([buildRecommendScript()], { type: 'text/javascript;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'gitnote-recommend.mjs';
  a.click();
  URL.revokeObjectURL(a.href);
}
