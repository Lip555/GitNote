import type { RepoItem } from '../types';
import { translateDescs } from '../api/ai';
import { getPreviewImage, getReadmeZhBrief } from '../api/github';
import {
  blockedIds,
  blockProject,
  collectedIds,
  toggleCollection,
} from '../store';

/** 瀑布流渲染（F1）：xiaogit 小卡片形态（封面即卡片）+ 行动按钮（F5）
 *  排布同 xiaogit：JS 最短列放置 + 高度估算，各列起点错开形成错落（CSS multicol 会把列顶拉平）
 *  列数随容器宽度自适应（手机端固定 2 列，桌面约 240px/列，1~6 列）；批次各自独立 masonry，分隔条落在两组之间；
 *  无限滚动的追加页续画进最后一组瀑布流列（按真实列高最短列放置），与上方无缝接上
 *  封面预览：README 有截图优先用截图，没有则保持深灰兜底封面（进入视口才懒取） */

function relTime(iso: string): string {
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86400_000);
  if (days <= 0) return '今天更新';
  if (days < 30) return `${days} 天前更新`;
  return `${Math.floor(days / 30)} 个月前更新`;
}

function formatStars(n: number): string {
  return n >= 1000 ? `★ ${(n / 1000).toFixed(1).replace(/\.0$/, '')}k` : `★ ${n}`;
}

function cloneCmd(url: string): string {
  return `git clone ${url}.git`;
}

function refOf(item: RepoItem) {
  return {
    project_id: item.id,
    full_name: item.full_name,
    html_url: item.html_url,
    desc: item.desc,
    language: item.language,
    stars: item.stars,
  };
}

function toast(msg: string): void {
  window.dispatchEvent(new CustomEvent('gitnote:toast', { detail: msg }));
}

/** 由 main 注入：点击卡片标题打开详情浮层 */
export let openDetail: ((item: RepoItem) => void) | null = null;
export function setDetailOpener(fn: (item: RepoItem) => void): void {
  openDetail = fn;
}

/** 封面高度节奏（xiaogit 口径）：按序号取高宽比系数，形成错落 */
const COVER_RHYTHM = [1.13, 0.91, 1.19, 0.83, 1.02, 0.86, 1.16, 0.97];

const STAR_SVG =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M12 2l3.09 6.26L22 9.27l-5 4.87L18.18 22 12 18.56 5.82 22 7 14.14 2 9.27l6.91-1.01z"/></svg>';
export { STAR_SVG };
const EYE_OFF_SVG =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9.88 9.88a3 3 0 1 0 4.24 4.24"/><path d="M10.73 5.08A10.4 10.4 0 0 1 12 5c7 0 10 7 10 7a13.2 13.2 0 0 1-1.67 2.68"/><path d="M6.61 6.61A13.5 13.5 0 0 0 2 12s3 7 10 7a9.7 9.7 0 0 0 5.39-1.61"/><line x1="2" y1="2" x2="22" y2="22"/></svg>';

// ---- 封面截图懒加载：进入视口才取 README 截图，取到换图；没有截图保持 poster 兜底 ----
interface PreviewJob {
  fullName: string;
  img: HTMLImageElement;
}
const previewJobs = new WeakMap<Element, PreviewJob>();
const previewCache = new Map<string, Promise<string | null>>();
/** 已取到的截图 URL：重排重建卡片时直接换上，避免海报兜底闪一下 */
const previewUrls = new Map<string, string>();

function previewOf(fullName: string): Promise<string | null> {
  let p = previewCache.get(fullName);
  if (!p) {
    p = getPreviewImage(fullName).catch(() => null);
    previewCache.set(fullName, p);
  }
  return p;
}

async function swapPreview(job: PreviewJob): Promise<void> {
  const url = await previewOf(job.fullName);
  if (!url) return;
  previewUrls.set(job.fullName, url);
  if (!job.img.isConnected) return;
  job.img.onerror = () => job.img.remove(); // 截图加载失败：移除，露出 poster 兜底封面
  job.img.src = url;
}

const previewObserver = new IntersectionObserver(
  (entries) => {
    for (const en of entries) {
      if (!en.isIntersecting) continue;
      previewObserver.unobserve(en.target);
      const job = previewJobs.get(en.target);
      if (job) void swapPreview(job);
    }
  },
  { rootMargin: '200px 0px' },
);

/** 封面截图懒加载（发现流与榜单共用）：进入视口才取 README 截图，取到换图；没有/失败保持 poster 兜底 */
export function mountPreview(coverEl: HTMLElement, fullName: string): void {
  const img = coverEl.querySelector<HTMLImageElement>('.cover-img');
  if (!img) return;
  const cached = previewUrls.get(fullName);
  if (cached) {
    img.src = cached;
    img.onerror = () => img.remove();
    return;
  }
  previewJobs.set(coverEl, { fullName, img });
  previewObserver.observe(coverEl);
}

// ---- 简介中文化（发现流与榜单共用）：README 中文页优先，英文描述整批一次 AI 调用（只耗 1 次额度），失败保留原文 ----
const zhDescCache = new Map<string, string>();
/** README 中文页简介按仓库去重（含无中文页的负结果），重排重建卡片不重复请求 */
const zhBriefCache = new Map<string, Promise<string | null>>();

function zhBriefOf(fullName: string): Promise<string | null> {
  let p = zhBriefCache.get(fullName);
  if (!p) {
    p = getReadmeZhBrief(fullName).catch(() => null);
    zhBriefCache.set(fullName, p);
  }
  return p;
}

/** 简介优先取项目 README 中文页的一句话中文简介，取到就替换（快照中文简介也让位） */
async function patchZhBrief(el: HTMLElement, fullName: string): Promise<void> {
  const brief = await zhBriefOf(fullName);
  if (!brief || !el.isConnected) return;
  el.dataset.zh = '1'; // AI 翻译回落不再覆盖 README 中文简介
  el.textContent = brief;
}

export function localizeDescs(root: HTMLElement): void {
  const pending: { el: HTMLElement; desc: string }[] = [];
  for (const el of root.querySelectorAll<HTMLElement>('.desc, .rank-desc')) {
    const repo = el.dataset.repo || el.closest<HTMLElement>('[data-repo]')?.dataset.repo || '';
    if (repo) void patchZhBrief(el, repo);
    const desc = el.textContent?.trim() ?? '';
    if (!desc || desc === '暂无简介' || /[\u4e00-\u9fa5]/.test(desc)) continue;
    const cached = zhDescCache.get(desc);
    if (cached) {
      el.textContent = cached;
      continue;
    }
    pending.push({ el, desc });
  }
  if (!pending.length) return;
  void translateDescs(pending.map((p) => p.desc))
    .then((zh) => {
      pending.forEach((p, i) => {
        zhDescCache.set(p.desc, zh[i]);
        if (p.el.isConnected && p.el.dataset.zh !== '1') p.el.textContent = zh[i];
      });
    })
    .catch(() => {
      /* 未配置 AI 密钥 / 今日额度用尽 / 接口失败：保持英文原文 */
    });
}

function cardEl(item: RepoItem, seq: number): HTMLElement {
  const el = document.createElement('article');
  el.className = 'card';
  el.dataset.id = String(item.id);
  el.dataset.repo = item.full_name; // 简介增强（README 中文页）按仓库取
  // xiaogit 小卡片：封面即卡片（节奏高宽比 + 兜底 poster + 渐变压字 + 星标胶囊 + hover 不感兴趣）
  const owner = item.full_name.split('/')[0];
  const shortName = item.full_name.split('/').pop() ?? item.full_name;
  const ratio = COVER_RHYTHM[seq % COVER_RHYTHM.length];
  el.innerHTML = `
    <div class="cover" style="aspect-ratio:1/${ratio}">
      <div class="poster">${shortName}</div>
      <img class="cover-img" alt="" loading="lazy">
      <span class="cover-stars">${formatStars(item.stars)}</span>
      <button class="cover-dots" data-act="block" title="不感兴趣" aria-label="不感兴趣">${EYE_OFF_SVG}</button>
      <span class="cover-name">${shortName}</span>
    </div>
    <h3 class="title"><a href="${item.html_url}" target="_blank" rel="noopener" data-detail>${item.full_name}</a></h3>
    <p class="desc"></p>
    <div class="meta">
      <a class="meta-author" href="https://github.com/${owner}" target="_blank" rel="noopener" title="浏览 ${owner} 的主页">
        <img src="https://github.com/${owner}.png?size=64" alt="" loading="lazy" onerror="this.remove()">
        <span>${owner}</span>
      </a>
      ${item.language ? `<span>${item.language}</span>` : ''}
      ${item.license ? `<span>${item.license}</span>` : ''}
      <span>${relTime(item.pushed_at)}</span>
      <button class="meta-like" data-act="collect" title="收藏">${STAR_SVG}<span class="meta-like-t">收藏</span></button>
    </div>
    <div class="actions">
      <button class="btn" data-act="copy">复制命令</button>
      <a class="btn" href="${item.html_url}" target="_blank" rel="noopener">项目链接</a>
    </div>
  `;
  el.querySelector('.desc')!.textContent = item.desc || '暂无简介';
  // F6 模糊搜索推荐时附带能力讲解（AI 生成或本地模板）
  if (item.capability) {
    const cap = document.createElement('p');
    cap.className = 'capability';
    const label = document.createElement('b');
    label.textContent = '能力讲解';
    cap.append(label, item.capability);
    el.querySelector('.desc')!.after(cap);
  }
  // 封面图：内置 cover_url 直接用；否则进入视口后懒取 README 截图（取到换图，没有/失败保持 poster）
  const coverImg = el.querySelector<HTMLImageElement>('.cover-img')!;
  if (item.cover_url) {
    coverImg.src = item.cover_url;
    coverImg.onerror = () => coverImg.remove();
  } else {
    mountPreview(el.querySelector('.cover')!, item.full_name);
  }
  el.querySelector<HTMLAnchorElement>('[data-detail]')!.onclick = (e) => {
    e.preventDefault();
    openDetail?.(item);
  };
  // 点击封面任意空白处打开详情（按钮/链接除外）
  el.querySelector('.cover')!.addEventListener('click', (e) => {
    if ((e.target as HTMLElement).closest('button, a')) return;
    openDetail?.(item);
  });

  const collectBtn = el.querySelector<HTMLButtonElement>('[data-act="collect"]')!;
  const setCollectUI = (on: boolean): void => {
    collectBtn.classList.toggle('on', on);
    collectBtn.querySelector('.meta-like-t')!.textContent = on ? '已收藏' : '收藏';
  };

  setCollectUI(collectedIds().has(item.id));

  collectBtn.onclick = async () => {
    const added = await toggleCollection(refOf(item));
    setCollectUI(added);
    toast(added ? '已收藏' : '已取消收藏');
  };

  el.querySelector<HTMLButtonElement>('[data-act="copy"]')!.onclick = async () => {
    try {
      await navigator.clipboard.writeText(cloneCmd(item.html_url));
      toast('已复制克隆命令');
    } catch {
      toast('复制失败，请手动复制');
    }
  };

  el.querySelector<HTMLButtonElement>('[data-act="block"]')!.onclick = async (e) => {
    e.stopPropagation();
    await blockProject(refOf(item));
    el.remove();
    toast('已屏蔽，后续不再推荐');
  };

  return el;
}

/** 列数：手机端（容器 ≤640px）固定双列瀑布流；桌面约 240px/列，1~6 列 */
function colCount(root: HTMLElement): number {
  if (root.clientWidth <= 640) return 2;
  return Math.min(6, Math.max(1, Math.floor((root.clientWidth + 25) / 240)));
}

export class Feed {
  private rendered = new Set<number>();
  private items: RepoItem[] = [];
  /** 「换一批」新批次的卡片数（画面上半部分）；0 表示没有分隔条 */
  private split = 0;
  private cols = 0;

  constructor(private root: HTMLElement) {
    // 容器尺寸变化（窗口缩放/切页显示）时按新宽度重排；列数没变不动
    let timer = 0;
    new ResizeObserver(() => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        if (this.root.clientWidth > 0 && colCount(this.root) !== this.cols) this.render();
      }, 150);
    }).observe(root);
  }

  getItems(): RepoItem[] {
    return this.items;
  }

  has(id: number): boolean {
    return this.rendered.has(id);
  }

  /** 全量替换（切换视图/筛选）；自动过滤已屏蔽项目与重复项 */
  replace(items: RepoItem[]): void {
    this.rendered.clear();
    this.items = [];
    this.split = 0;
    for (const it of items) {
      if (this.rendered.has(it.id) || blockedIds().has(it.id)) continue;
      this.rendered.add(it.id);
      this.items.push(it);
    }
    this.render();
  }

  /** 追加一页 */
  append(item: RepoItem): void {
    if (this.rendered.has(item.id) || blockedIds().has(item.id)) return;
    this.rendered.add(item.id);
    this.items.push(item);
    this.render();
  }

  /** 换一批：新项目排前，与旧批次之间用「上次看到这里」分隔条标识（F1 规则） */
  prependBatch(items: RepoItem[]): number {
    const blocked = blockedIds();
    const fresh = items.filter((it) => !this.rendered.has(it.id) && !blocked.has(it.id));
    if (fresh.length === 0) return 0;
    for (const it of fresh) this.rendered.add(it.id);
    this.items = [...fresh, ...this.items];
    this.split = fresh.length;
    this.render();
    return fresh.length;
  }

  /** 追加一页（无限滚动）：新卡片续画进最后一组 masonry 列，与上方瀑布流无缝接上 */
  appendBatch(items: RepoItem[]): number {
    const blocked = blockedIds();
    const fresh = items.filter((it) => !this.rendered.has(it.id) && !blocked.has(it.id));
    if (fresh.length === 0) return 0;
    const offset = this.items.length;
    for (const it of fresh) this.rendered.add(it.id);
    this.items.push(...fresh);
    const last = this.root.lastElementChild;
    this.drawBatch(
      fresh,
      offset,
      last instanceof HTMLElement && last.classList.contains('feed-group') ? last : undefined,
    );
    localizeDescs(this.root);
    return fresh.length;
  }

  /** 全量重绘（xiaogit draw 口径）：批次各自独立 masonry，分隔条落在两组之间 */
  private render(): void {
    previewObserver.disconnect();
    this.root.innerHTML = '';
    this.cols = colCount(this.root);
    if (this.split > 0) {
      this.drawBatch(this.items.slice(0, this.split), 0);
      const divider = document.createElement('div');
      divider.className = 'batch-divider';
      divider.setAttribute('role', 'separator');
      divider.textContent = '上次看到这里';
      this.root.append(divider);
      this.drawBatch(this.items.slice(this.split), this.split);
    } else {
      this.drawBatch(this.items, 0);
    }
    localizeDescs(this.root);
  }

  /** 单批次 masonry：每张卡放进当前最矮的列（高度按封面节奏 + 标题行数估算）。
   *  传入 grid 时续画进既有列（无限滚动）：按各列真实高度继续最短列放置，与上方瀑布流接上 */
  private drawBatch(items: RepoItem[], offset: number, grid?: HTMLElement): void {
    const cont = grid !== undefined;
    if (!grid) {
      grid = document.createElement('div');
      grid.className = 'feed-group';
      grid.innerHTML = '<div class="col"></div>'.repeat(this.cols);
      this.root.append(grid);
    }
    const cols = Array.from(grid.children) as HTMLElement[];
    // 续画：列高按真实内容量（flex 拉伸使各列等高，量列不准）：末卡底边 - 列顶 + 末卡外边距
    const heights = cols.map((c) => {
      if (!cont) return 0;
      const lastCard = c.lastElementChild as HTMLElement | null;
      if (!lastCard) return 0;
      return (
        lastCard.getBoundingClientRect().bottom -
        c.getBoundingClientRect().top +
        (parseFloat(getComputedStyle(lastCard).marginBottom) || 0)
      );
    });
    const unit = cont ? cols[0].clientWidth || 1 : 1;
    items.forEach((it, position) => {
      const seq = offset + position;
      const ratio = COVER_RHYTHM[seq % COVER_RHYTHM.length];
      const col = heights.indexOf(Math.min(...heights));
      // 高度估算（xiaogit 口径）：封面高宽比 + 文字区（标题长换行更多）
      heights[col] += (ratio + (it.full_name.length > 16 ? 0.65 : 0.55)) * unit;
      cols[col].append(cardEl(it, seq));
    });
  }
}
