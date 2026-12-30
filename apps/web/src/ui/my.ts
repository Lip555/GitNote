import { getCollections, getStats, toggleCollection } from '../store';

/** 我的页：收藏 / 统计（F5/F8） */

function esc(s: string): string {
  const div = document.createElement('div');
  div.textContent = s;
  return div.innerHTML;
}

function fmtTime(ts: number): string {
  const d = new Date(ts);
  return `${d.getMonth() + 1}月${d.getDate()}日 ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export function renderMyPage(root: HTMLElement, initial: 'collections' | 'stats' = 'collections'): void {
  root.innerHTML = `
    <div class="my-subnav" id="my-subnav">
      <button class="my-tab${initial === 'collections' ? ' active' : ''}" data-tab="collections">收藏</button>
      <button class="my-tab${initial === 'stats' ? ' active' : ''}" data-tab="stats">统计</button>
    </div>
    <section id="my-content"></section>
  `;
  let tab = initial;
  const content = root.querySelector<HTMLElement>('#my-content')!;

  root.querySelector('#my-subnav')!.addEventListener('click', (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('.my-tab');
    if (!btn) return;
    tab = btn.dataset.tab === 'stats' ? 'stats' : 'collections';
    root.querySelectorAll('.my-tab').forEach((t) => t.classList.toggle('active', t === btn));
    render();
  });

  function render(): void {
    content.innerHTML = tab === 'collections' ? collectionsHtml() : statsHtml();
  }

  render();
}

// ---- 收藏 ----

function collectionsHtml(): string {
  const list = getCollections();
  if (list.length === 0) return empty('还没有收藏', '在发现流点星标收藏，方便日后回找。');
  return `<div class="rows">${list.map((c) => `
    <article class="row">
      <div class="row-main">
        <a class="row-title" href="${c.html_url}" target="_blank" rel="noopener">${esc(c.full_name)}</a>
        <p class="row-desc">${esc(c.desc || '暂无简介')}</p>
        <div class="row-meta"><span>${c.language ? esc(c.language) + ' · ' : ''}★ ${c.stars}</span><span>收藏于 ${fmtTime(c.added_at)}</span></div>
      </div>
      <div class="row-actions">
        <button class="btn" data-uncollect="${c.project_id}">取消收藏</button>
      </div>
    </article>`).join('')}</div>`;
}

// ---- 统计 ----

function statsHtml(): string {
  const s = getStats();
  const langEntries = Object.entries(s.byLanguage).sort((a, b) => b[1] - a[1]).slice(0, 6);
  return `
  <div class="stat-grid">
    ${metric('累计收藏', s.collections)}
  </div>
  <section class="stat-panel">
    <h3>按语言（收藏）</h3>
    ${langEntries.length === 0 ? '<p class="muted-text">暂无数据</p>' : `<div class="chips">${langEntries.map(([lang, n]) => `<span class="chip">${esc(lang)} · ${n}</span>`).join('')}</div>`}
  </section>`;
}

function metric(label: string, value: string | number): string {
  return `<div class="metric"><div class="metric-value">${value}</div><div class="metric-label">${label}</div></div>`;
}

function empty(title: string, hint: string): string {
  return `<div class="empty"><h3>${esc(title)}</h3><p>${esc(hint)}</p></div>`;
}

// 收藏页的取消按钮（事件委托，render 后绑定）
export function bindCollectionActions(root: HTMLElement): void {
  root.addEventListener('click', (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-uncollect]');
    if (!btn) return;
    const id = Number(btn.dataset.uncollect);
    const item = getCollections().find((c) => c.project_id === id);
    if (item) void toggleCollection(item);
  });
}
