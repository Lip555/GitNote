/**
 * README 工具：安装命令解析 + 安全的轻量 Markdown 渲染。
 * 渲染器先整体转义 HTML，再做 Markdown 替换，杜绝 README 内嵌脚本。
 */

const CMD_PATTERNS: Array<{ re: RegExp; priority: number }> = [
  { re: /\b(?:npx|bunx)\s+(-y\s+)?([a-z0-9@_./-]+)/i, priority: 1 },
  { re: /\b(?:npm|pnpm|yarn)\s+(?:install|add|i)\s+(-g\s+)?([a-z0-9@_./-]+)/i, priority: 2 },
  { re: /\bpip(?:3)?\s+install\s+([a-z0-9_.-]+)/i, priority: 3 },
  { re: /\buv\s+pip\s+install\s+([a-z0-9_.-]+)/i, priority: 3 },
  { re: /\bcargo\s+install\s+([a-z0-9_-]+)/i, priority: 4 },
  { re: /\bbrew\s+install\s+([a-z0-9_-]+)/i, priority: 5 },
  { re: /\bgo\s+install\s+([a-z0-9_./-]+)@[a-z0-9.-]+/i, priority: 6 },
];

/** 从 README 文本解析最可能的安装/运行命令 */
export function extractInstallCommand(md: string): string | null {
  const codeBlocks = Array.from(md.matchAll(/```(?:\w+)?\n([\s\S]*?)```/g)).map((m) => m[1]);
  const text = codeBlocks.length > 0 ? codeBlocks.join('\n') : md;
  let best: { cmd: string; priority: number } | null = null;
  for (const { re, priority } of CMD_PATTERNS) {
    const m = text.match(re);
    if (m && (!best || priority < best.priority)) {
      const full = m[0].replace(/\s+/g, ' ').trim();
      best = { cmd: full, priority };
    }
  }
  return best?.cmd ?? null;
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** 相对路径重写：图片走 raw，链接走 github blob/tree */
function rewriteUrl(url: string, fullName: string, branch: string, kind: 'img' | 'link'): string {
  if (/^https?:\/\//i.test(url) || url.startsWith('#') || url.startsWith('mailto:')) return url;
  const u = url.split(' ')[0].replace(/^\.\//, '');
  if (kind === 'img') {
    return `https://raw.githubusercontent.com/${fullName}/${branch}/${u}`;
  }
  const seg = /\.(png|jpe?g|gif|svg|webp|mp4|webm)$/i.test(u) ? 'blob' : 'blob';
  return `https://github.com/${fullName}/${seg}/${branch}/${u}`;
}

// ---- 封面预览图提取（卡片预览优先用项目截图） ----

/** 徽标/品牌图不算截图 */
const PREVIEW_BAD_RE =
  /shields\.io|badgen\.net|travis|circleci|codecov|coveralls|appveyor|workflow|badge|logo|icon|avatar|sponsor|banner|wordmark|gravatar/i;
/** 截图特征词：文件名/替代文本（含中文叫法） */
const PREVIEW_SHOT_RE =
  /screenshot|screen[-_ ]?(shot|capture)|capture|preview|showcase|screencast|walkthrough|demo|dashboard|terminal|feature|shot|usage|example|sample|tour|animation|record|intro|截图|预览|展示|效果|界面|画面|主页|功能|使用|示例/i;
/** 预览优先认位图（svg 多为徽标） */
const PREVIEW_RASTER_RE = /\.(png|jpe?g|webp|gif)($|[?#])/i;
/** GitHub 上传素材没有扩展名，但是作者手动贴的项目图，基本就是截图 */
const PREVIEW_EXTLESS_HOST_RE = /user-attachments|user-images\.githubusercontent\.com/i;

/**
 * 从 README 文本挑「产品截图」做卡片预览：
 * 截图特征词命中的位图优先，其次 GitHub 上传素材；小尺寸条幅/徽标与品牌图排除；
 * 误选（吉祥物/赞助图/条幅）比不选更糟，没有合适图片返回 null（回落 poster 兜底）。
 */
export function extractPreviewImage(md: string, fullName: string, branch = 'HEAD'): string | null {
  const cands: Array<{ url: string; alt: string; small: boolean }> = [];
  for (const m of md.matchAll(/!\[([^\]]*)\]\(\s*([^)\s]+)(?:\s+["'][^"']*["'])?\s*\)/g)) {
    cands.push({ url: m[2], alt: m[1], small: false });
  }
  for (const m of md.matchAll(/<img\b[^>]*>/gi)) {
    const tag = m[0];
    const src = tag.match(/\bsrc\s*=\s*["']([^"']+)["']/i)?.[1];
    if (!src) continue;
    const px = (re: RegExp) => Number(tag.match(re)?.[1] ?? 0);
    const w = px(/\bwidth\s*=\s*["']?(\d+(?:\.\d+)?)px?["'\s>]/i);
    const h = px(/\bheight\s*=\s*["']?(\d+(?:\.\d+)?)px?["'\s>]/i);
    // 声明了像素尺寸的小图（条幅/图标）当封面质量太差，直接排除
    cands.push({ url: src, alt: '', small: (w > 0 && w < 120) || (h > 0 && h < 120) });
  }
  let fallback: string | null = null;
  for (const c of cands) {
    const raw = c.url.replace(/&amp;/g, '&').replace(/^<|>$/g, '').trim();
    if (!raw || /^(data:|#)/i.test(raw) || c.small) continue;
    const abs = raw.startsWith('//') ? `https:${raw}` : rewriteUrl(raw, fullName, branch, 'img');
    const isRaster =
      PREVIEW_RASTER_RE.test(abs) ||
      (!/\.[a-z0-9]{2,5}($|[?#])/i.test(abs) && PREVIEW_EXTLESS_HOST_RE.test(abs));
    if (!isRaster || PREVIEW_BAD_RE.test(`${abs} ${c.alt}`)) continue;
    if (PREVIEW_SHOT_RE.test(`${abs} ${c.alt}`)) return abs; // 截图特征命中：最高优先
    if (!fallback && PREVIEW_EXTLESS_HOST_RE.test(abs)) fallback = abs; // GitHub 上传素材兜底
  }
  return fallback;
}

function inline(text: string, fullName: string, branch: string): string {
  let s = text;
  // 图片
  s = s.replace(/!\[([^\]]*)\]\(([^)\s]+)(?:\s+["'][^"']*["'])?\)/g, (_m, alt, url) => {
    const src = rewriteUrl(url, fullName, branch, 'img');
    return `<img src="${src}" alt="${alt}" loading="lazy" class="md-img" />`;
  });
  // 链接
  s = s.replace(/\[([^\]]+)\]\(([^)\s]+)(?:\s+["'][^"']*["'])?\)/g, (_m, label, url) => {
    const href = rewriteUrl(url, fullName, branch, 'link');
    return `<a href="${href}" target="_blank" rel="noopener">${label}</a>`;
  });
  // 行内代码
  s = s.replace(/`([^`]+)`/g, '<code>$1</code>');
  // 粗体/斜体
  s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  s = s.replace(/(^|[\s(])\*([^*\n]+)\*/g, '$1<em>$2</em>');
  return s;
}

/** 极简块级 Markdown：标题/代码块/列表/引用/分割线/段落/图片 */
export function renderMarkdown(md: string, fullName: string, branch: string): string {
  const lines = escapeHtml(md.replace(/\r\n/g, '\n')).split('\n');
  const out: string[] = [];
  let i = 0;

  const flushParagraph = (buf: string[]): void => {
    if (buf.length === 0) return;
    const text = buf.join('\n');
    if (text.trim()) out.push(`<p>${inline(text.replace(/\n/g, '<br>'), fullName, branch)}</p>`);
    buf.length = 0;
  };

  let para: string[] = [];
  while (i < lines.length) {
    const line = lines[i];

    // 代码块
    const fence = line.match(/^```(\w+)?\s*$/);
    if (fence) {
      flushParagraph(para);
      const buf: string[] = [];
      i++;
      while (i < lines.length && !/^```\s*$/.test(lines[i])) {
        buf.push(lines[i]);
        i++;
      }
      i++; // 跳过结束 fence
      out.push(`<pre><code>${buf.join('\n')}</code></pre>`);
      continue;
    }

    // 标题
    const h = line.match(/^(#{1,6})\s+(.*)$/);
    if (h) {
      flushParagraph(para);
      const level = h[1].length;
      out.push(`<h${level}>${inline(h[2], fullName, branch)}</h${level}>`);
      i++;
      continue;
    }

    // 分割线
    if (/^(-{3,}|\*{3,})\s*$/.test(line)) {
      flushParagraph(para);
      out.push('<hr />');
      i++;
      continue;
    }

    // 引用
    if (/^&gt;\s?/.test(line)) {
      flushParagraph(para);
      const buf: string[] = [];
      while (i < lines.length && /^&gt;/.test(lines[i])) {
        buf.push(lines[i].replace(/^&gt;\s?/, ''));
        i++;
      }
      out.push(`<blockquote>${inline(buf.join('<br>'), fullName, branch)}</blockquote>`);
      continue;
    }

    // 无序列表
    if (/^\s*[-*+]\s+/.test(line)) {
      flushParagraph(para);
      const items: string[] = [];
      while (i < lines.length && /^\s*[-*+]\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*[-*+]\s+/, ''));
        i++;
      }
      out.push(`<ul>${items.map((t) => `<li>${inline(t, fullName, branch)}</li>`).join('')}</ul>`);
      continue;
    }

    // 有序列表
    if (/^\s*\d+\.\s+/.test(line)) {
      flushParagraph(para);
      const items: string[] = [];
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*\d+\.\s+/, ''));
        i++;
      }
      out.push(`<ol>${items.map((t) => `<li>${inline(t, fullName, branch)}</li>`).join('')}</ol>`);
      continue;
    }

    if (line.trim() === '') {
      flushParagraph(para);
      i++;
      continue;
    }

    para.push(line);
    i++;
  }
  flushParagraph(para);
  return out.join('\n');
}

// ---- 卡片中文简介提取（README 中文选项页面优先） ----

const CJK_RE = /[\u4e00-\u9fa5]/g;
/** 徽章：[![alt](img)](link) 形态整体不算正文 */
const BADGE_RE = /\[!\[[^\]]*\]\([^)]*\)\]\([^)]*\)|!\[[^\]]*\]\([^)]*\)/g;
/** 语言切换行里的链接多指向各语言 README */
const LANG_LINK_RE = /\.(md|markdown)(\)|\s|$)|[./](zh|cn|ja|ko|en|ru|es|fr|de|pt)([./_)]|$)/i;
/** 进入这些章节说明已过项目介绍，停止取简介（开发者预览/安装/使用等） */
const SECTION_STOP_RE =
  /预览|安装|部署|运行|使用|配置|快速开始|Quick|Install|Usage|Build|Deploy|Getting|测试|内测|公测|实验|特性|功能|问题|解决|方案|详解|原则|架构|结构|原理|目录|课程|大纲|更新|日志|发布|迁移|升级|FAQ|Roadmap|Design|社区|支持|贡献|许可|Licens|Contribut|Changelog|Release|Sponsor|赞助|鸣谢|交流|Discussion|Security|安全|文档|Docs|翻译|Translat|截图|演示|Demo|示例|Example|教程|Tutorial/i;
/** 公告/阶段声明/赞助推广/社群引流行不算简介 */
const NOTICE_RE = /赞助|sponsor|discord|关注我|follow me|加群|企微|问卷|点个?\s*star|处于.{0,8}阶段|正在快速迭代|破坏兼容|免责声明/i;
/** 整块 HTML（图片/表格/折叠/代码块等）跳过；<p>/<strong> 等内联正文标签保留 */
const STRUCT_HTML_RE = /^<(h[1-6]|img|br|div|table|thead|tbody|tr|td|details|summary|picture|source|svg|hr|pre|code|blockquote)\b/i;
/** 语言名（用于识别「English | 简体中文 | …」这类纯语言导航行） */
const LANG_TOKEN_RE =
  /简体|繁體|繁体|中文|English|Japanese|日本語|日本语|한국어|한글|Español|Français|Deutsch|Русский|Português|Italiano|Polski|Dansk|Norsk|Türkçe|Українська|हिन्दी|Indonesia|Tiếng|فارسی|العربية|বাংলা|Ελληνικά|Čeština|Nederlands|Svenska|فارسی/i;

/** 从主 README 找「中文选项页面」链接（简体中文/中文/zh-CN/README.zh-CN.md 等），返回路径或 raw/blob URL */
export function findChineseReadmePath(md: string): string | null {
  const hits: Array<{ href: string; score: number }> = [];
  const consider = (text: string, href: string): void => {
    const h = href.trim().split(/\s/)[0].replace(/^\.\//, '').split(/[?#]/)[0];
    if (!h || /^(#|mailto:)/i.test(h) || /\.(png|jpe?g|gif|svg|webp|mp4|webm)(\)|$)/i.test(h)) return;
    const textHit = /简体|繁體|繁体|中文|Chinese/i.test(text);
    const hrefHit = /README\.(zh|cn)|zh[-_](CN|TW|HK|Hans|Hant)|[./]zh([./_)]|$)|[./]cn([./_)]|$)/i.test(h);
    if (!textHit && !hrefHit) return;
    let score = textHit && hrefHit ? 3 : 2;
    if (/简体|zh[-_](CN|Hans)/i.test(`${text} ${h}`)) score += 1;
    if (/^README[^/]*\.(md|markdown)$/i.test(h)) score += 1; // 仓库根 README 优先于目录里的文档
    hits.push({ href: h, score });
  };
  for (const m of md.matchAll(/\[([^\]]{0,40})\]\(\s*([^)\s]+)(?:\s+["'][^"']*["'])?\s*\)/g)) {
    consider(m[1], m[2]);
  }
  for (const m of md.matchAll(/<a\b[^>]*href\s*=\s*["']([^"']+)["'][^>]*>([^<]{0,40})</gi)) {
    consider(m[2], m[1]);
  }
  hits.sort((a, b) => b.score - a.score);
  return hits[0]?.href ?? null;
}

function stripInline(s: string): string {
  return s
    .replace(BADGE_RE, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#?[a-z0-9]+;/gi, ' ')
    .replace(/[`*_~\\]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function truncateBrief(text: string, max: number): string {
  if (text.length <= max) return text;
  const head = text.slice(0, max);
  const cuts = ['，', '。', '、', '；', '：'].map((p) => head.lastIndexOf(p));
  const cut = Math.max(...cuts);
  return `${(cut >= 20 ? head.slice(0, cut + 1) : head).replace(/[，、；：。\s]+$/, '')}…`;
}

/**
 * 从 README / 中文页提取一句话简介：
 * 跳过徽章、图片、标题、表格、代码块、HTML 块与语言切换行，取第一段中文正文，≤60 字。
 * 无合适段落返回 ''（调用方回落仓库描述）。
 */
export function extractChineseBrief(md: string): string {
  const lines = md.replace(/\r\n/g, '\n').split('\n');
  let inFence = false;
  let inComment = false;
  let para: string[] = [];
  const take = (): string | null => {
    const text = stripInline(para.join(' '));
    para = [];
    if (!text) return null;
    const cjk = (text.match(CJK_RE) ?? []).length;
    const letters = text.replace(/[^A-Za-z一-龥]/g, '').length;
    // 中文正文判定：开头就该见中文（跳过英文引子/译者说明），纯中文够量即可，中英混排按占比放宽
    if (!/[一-龥]/.test(text.slice(0, 30))) return null;
    if (cjk < 4 || (cjk < 8 && cjk < letters * 0.4)) return null;
    return truncateBrief(text, 60);
  };
  for (const raw of lines) {
    const line = raw.trim();
    if (/^(```|~~~)/.test(line)) {
      inFence = !inFence;
      const done = take();
      if (done) return done;
      continue;
    }
    if (inFence) continue;
    // HTML 注释块（常是译者说明/维护备注）整块跳过
    if (/^<!--/.test(line)) {
      inComment = !line.includes('-->');
      const done = take();
      if (done) return done;
      continue;
    }
    if (inComment) {
      if (line.includes('-->')) inComment = false;
      continue;
    }
    // 标题行：安装/使用/预览等非介绍章节直接停止取简介；其余标题收段跳过
    const heading = /^(#{1,6})\s+(.*)$/.exec(line) ?? /^<h[1-6]\b[^>]*>([\s\S]*?)<\/h[1-6]>/i.exec(line);
    if (heading) {
      const done = take();
      if (done) return done;
      if (SECTION_STOP_RE.test(stripInline(heading[2] ?? heading[1] ?? ''))) break;
      continue;
    }
    // 结构化 HTML 整行跳过；<p>/<strong> 等内联正文标签按纯文本处理
    if (STRUCT_HTML_RE.test(line)) {
      const done = take();
      if (done) return done;
      continue;
    }
    // 空行收段；表格/引用/公告赞助/语言切换行/纯链接行各成一段跳过
    const links = line.match(/\[[^\]]*\]\([^)\s]+[^)]*\)/g) ?? [];
    const langLinks = links.filter((l) => LANG_LINK_RE.test(l)).length;
    const outside = line
      .replace(/\[[^\]]*\]\([^)]*\)/g, '')
      .replace(/<a\b[^>]*>[\s\S]*?<\/a>/gi, '')
      .replace(/<[^>]+>/g, ' ')
      .replace(/[^A-Za-z0-9一-龥]/g, '');
    const plain = stripInline(line);
    const tokens = plain.split(/[|·•]+/).map((t) => t.trim()).filter(Boolean);
    const isLangRow =
      tokens.length >= 1 && (tokens.length >= 2 || plain.length <= 10) && tokens.every((t) => LANG_TOKEN_RE.test(t));
    // 换行包住的表格/导航碎片（「xxx |」这类半行）
    const isRowFragment = /^\||\|$/.test(plain);
    if (
      !line ||
      !plain ||
      /^(>|\||[-*=+~]{3,}\s*$)/.test(line) ||
      NOTICE_RE.test(line) ||
      langLinks >= 2 ||
      isLangRow ||
      isRowFragment ||
      !outside
    ) {
      const done = take();
      if (done) return done;
      continue;
    }
    para.push(line.replace(/^(?:[-*+]|\d+\.)\s+/, ''));
  }
  return take() ?? '';
}
