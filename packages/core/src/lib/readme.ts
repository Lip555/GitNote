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
