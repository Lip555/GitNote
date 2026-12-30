import { rateLimitInfo, searchYoungRepos } from '../api/github';
import { labelsFor } from '../data/categories';
import { WINDOWS, computeRising, computeYoung, recordStars, type WindowKey } from '../data/ranking';
import { collectedIds, toggleCollection } from '../store';
import type { RepoItem } from '../types';
import { openDetailModal } from './detail-modal';
import { localizeDescs, mountPreview, STAR_SVG } from './feed';

/**
 * 榜单视图：涨星榜（天 / 周 / 月 切换）+ 新锐榜。
 * 涨星榜只展示真实观测到的窗口增量；基线未建立时明确告知还需等待多久。
 */

const WIN_TABS: { key: WindowKey; label: string }[] = [
  { key: 'day', label: '天' },
  { key: 'week', label: '周' },
  { key: 'month', label: '月' },
];

let active: 'rising' | 'young' = 'rising';
let win: WindowKey = 'day';
let rootEl: HTMLElement | null = null;
let listEl: HTMLElement | null = null;
let noteEl: HTMLElement | null = null;
let currentItems: RepoItem[] = [];

function num(n: number): string {
  return n.toLocaleString('en-US');
}

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function toast(msg: string): void {
  window.dispatchEvent(new CustomEvent('gitnote:toast', { detail: msg }));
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

function chip(text: string): string {
  return `<span class="chip">${esc(text)}</span>`;
}

function rowHtml(no: number, item: RepoItem, gain: string, unit: string, subs: string[]): string {
  // 优先显示三大类分类胶囊，未命中分类时回退语言/话题
  const cats = labelsFor(item);
  const chips = (cats.length ? cats : [item.language, ...item.topics.slice(0, 2)]).filter(Boolean);
  const tags = chips.map(chip).join('');
  const owner = item.full_name.split('/')[0];
  const shortName = item.full_name.split('/').pop() ?? item.full_name;
  const collected = collectedIds().has(item.id);
  // 封面：截图预览（懒加载），没有截图保持深灰短名 poster（与发现流小卡片同语言）
  const coverImg = item.cover_url
    ? `<img class="cover-img" src="${esc(item.cover_url)}" alt="" loading="lazy" onerror="this.remove()">`
    : '<img class="cover-img" alt="" loading="lazy">';
  return `
    <li class="rank-item" data-repo="${esc(item.full_name)}">
      <span class="rank-no${no <= 3 ? ' top' : ''}">${String(no).padStart(2, '0')}</span>
      <div class="cover rank-cover">
        <div class="poster">${esc(shortName)}</div>
        ${coverImg}
      </div>
      <div class="rank-main">
        <div class="rank-title"><a href="${esc(item.html_url)}" target="_blank" rel="noopener">${esc(item.full_name)}</a></div>
        <p class="rank-desc">${esc(item.desc || '暂无简介')}</p>
        <div class="rank-tags">${tags}</div>
        <div class="rank-actions">
          <a class="meta-author" href="https://github.com/${esc(owner)}" target="_blank" rel="noopener" title="浏览 ${esc(owner)} 的主页">
            <img src="https://github.com/${esc(owner)}.png?size=64" alt="" loading="lazy" onerror="this.remove()">
            <span>${esc(owner)}</span>
          </a>
          <button class="meta-like${collected ? ' on' : ''}" data-act="collect" title="收藏">${STAR_SVG}<span>${collected ? '已收藏' : '收藏'}</span></button>
          <button class="btn" data-act="copy">复制命令</button>
          <a class="btn" href="${esc(item.html_url)}" target="_blank" rel="noopener">项目链接</a>
        </div>
      </div>
      <div class="rank-gain">
        <div class="gain-num"><b>${gain}</b><span>${unit}</span></div>
        ${subs.map((s) => `<small>${esc(s)}</small>`).join('')}
      </div>
    </li>`;
}

/** 渲染后给每条目的封面挂截图懒加载 */
function attachPreviews(): void {
  listEl!.querySelectorAll<HTMLElement>('.rank-cover').forEach((cover) => {
    mountPreview(cover, cover.closest('li')?.dataset.repo ?? '');
  });
}

function emptyHtml(title: string, body: string): string {
  return `<div class="empty"><h3>${title}</h3><p>${body}</p></div>`;
}

async function renderRising(key: WindowKey): Promise<void> {
  const { days, label } = WINDOWS[key];
  const { entries, stat } = await computeRising(key);
  if (!entries.length) {
    const wait = days === 1 ? '24 小时' : days === 7 ? '7 天' : '30 天';
    const body = stat.tracked
      ? `本机已跟踪 ${stat.tracked} 个项目的星数，但还没有跨满 ${days} 天的两次观测。满 ${wait}后即可看到真实涨幅；期间可以先看新锐榜。`
      : `还没有任何星数观测。在发现流里正常浏览，本机会自动记录项目星数，满 ${wait}后生成${label}。`;
    listEl!.innerHTML = emptyHtml(`${label}基线建立中`, body);
    noteEl!.textContent = '数据口径：本机观测差分，不外推、不估算';
    return;
  }
  listEl!.innerHTML = `<ol class="rank-list">${entries
    .map((e, i) =>
      rowHtml(i + 1, e.item, `+${num(Math.round(e.perDay))}`, '/天', [
        `窗口 +${num(e.delta)}`,
        `${num(e.item.stars)}★`,
        `观测 ${Math.round(e.spanDays)} 天`,
        `在榜 ${e.onListDays} 天`,
      ]),
    )
    .join('')}</ol>`;
  currentItems = entries.map((e) => e.item);
  attachPreviews();
  localizeDescs(listEl!);
  noteEl!.textContent = `基于本机观测：已跟踪 ${stat.tracked} 个项目 · 最长记录 ${stat.spanDays} 天 · 按${label}窗口内新增 Star 的日均涨幅排序`;
}

async function renderYoung(): Promise<void> {
  listEl!.innerHTML = '<p class="muted-text">正在获取新锐项目…</p>';
  try {
    const items = await searchYoungRepos();
    currentItems = items;
    void recordStars(items);
    const entries = computeYoung(items);
    if (!entries.length) {
      listEl!.innerHTML = emptyHtml('新锐榜暂时为空', '近一年创建且 Star ≥ 300 的项目还没拉到，稍后重试。');
      noteEl!.textContent = '数据口径：GitHub 搜索 · 近一年创建 · Star ≥ 300';
      return;
    }
    listEl!.innerHTML = `<ol class="rank-list">${entries
      .map((e, i) =>
        rowHtml(i + 1, e.item, `+${num(Math.round(e.perDay))}`, '★/天', [
          `${num(e.item.stars)}★`,
          `上线 ${Math.round(e.ageDays)} 天`,
        ]),
      )
      .join('')}</ol>`;
    attachPreviews();
    localizeDescs(listEl!);
    noteEl!.textContent = '数据口径：近一年创建、Star ≥ 300、上线 ≥ 14 天的项目，按「Star ÷ 项目年龄」日均增速排序';
  } catch {
    const resetAt = rateLimitInfo().resetAt;
    const waitMin = resetAt > Date.now() ? Math.ceil((resetAt - Date.now()) / 60_000) : 0;
    listEl!.innerHTML = emptyHtml(
      '新锐榜加载失败',
      `GitHub 接口暂时不可用${waitMin ? `，约 ${waitMin} 分钟后恢复` : ''}。填入只读令牌可提到 5,000 次/小时（设置 → GitHub 访问令牌）。`,
    );
    noteEl!.textContent = '';
  }
}

async function render(): Promise<void> {
  if (!listEl || !noteEl) return;
  listEl.innerHTML = '<p class="muted-text">正在读取…</p>';
  if (active === 'young') await renderYoung();
  else await renderRising(win);
}

/** 挂载榜单视图（幂等，重复调用只切子 tab） */
export function mountRankView(el: HTMLElement): void {
  if (rootEl === el) {
    void render();
    return;
  }
  rootEl = el;
  el.innerHTML = `
    <div class="rank-head">
      <div class="rank-tabs" id="rank-tabs">
        <div class="rank-rise${active === 'rising' ? ' active' : ''}" id="rank-rise">
          <span class="rise-label">涨星榜</span>
          ${WIN_TABS.map((t) => `<button class="win${t.key === win && active === 'rising' ? ' active' : ''}" data-win="${t.key}">${t.label}</button>`).join('')}
        </div>
        <button class="tag${active === 'young' ? ' active' : ''}" data-rank="young">新锐榜</button>
      </div>
      <p class="rank-note" id="rank-note"></p>
    </div>
    <div id="rank-list"></div>`;
  listEl = el.querySelector('#rank-list')!;
  noteEl = el.querySelector('#rank-note')!;

  // 合一控件：点「涨星榜」或天/周/月都切到涨星榜并选中窗口，点新锐榜切新锐
  function syncTabs(): void {
    el!.querySelector('#rank-rise')!.classList.toggle('active', active === 'rising');
    el!.querySelectorAll<HTMLButtonElement>('.win').forEach((b) =>
      b.classList.toggle('active', active === 'rising' && b.dataset.win === win),
    );
    el!.querySelector<HTMLButtonElement>('.tag[data-rank="young"]')!.classList.toggle('active', active === 'young');
  }

  el.querySelector('#rank-tabs')!.addEventListener('click', (e) => {
    const target = e.target as HTMLElement;
    const winBtn = target.closest<HTMLButtonElement>('.win');
    if (winBtn?.dataset.win) {
      win = winBtn.dataset.win as WindowKey;
      active = 'rising';
    } else if (target.closest('#rank-rise')) {
      active = 'rising';
    } else if (target.closest<HTMLButtonElement>('.tag')?.dataset.rank === 'young') {
      active = 'young';
    } else {
      return;
    }
    syncTabs();
    void render();
  });

  el.addEventListener('click', (e) => {
    const li = (e.target as HTMLElement).closest<HTMLElement>('.rank-item');
    if (!li) return;
    const item = currentItems.find((it) => it.full_name === li.dataset.repo);
    if (!item) return;
    // 快捷按钮（收藏/复制命令）优先处理，其余按钮与链接自行跳转
    const actEl = (e.target as HTMLElement).closest<HTMLElement>('[data-act]');
    if (actEl) {
      e.preventDefault();
      const act = actEl.dataset.act;
      if (act === 'collect') {
        void toggleCollection(refOf(item)).then((added) => {
          actEl.classList.toggle('on', added);
          actEl.querySelector('span')!.textContent = added ? '已收藏' : '收藏';
          toast(added ? '已收藏' : '已取消收藏');
        });
      } else if (act === 'copy') {
        void navigator.clipboard
          .writeText(`git clone ${item.html_url}.git`)
          .then(() => toast('已复制克隆命令'))
          .catch(() => toast('复制失败，请手动复制'));
      }
      return;
    }
    if ((e.target as HTMLElement).closest('button, a')) return;
    openDetailModal(item, currentItems);
  });

  void render();
}
