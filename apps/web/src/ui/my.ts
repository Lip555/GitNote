import {
  getCollections,
  getStats,
  getTrylist,
  getTrylogs,
  removeTrylist,
  toggleCollection,
  updateTrylist,
} from '../store';
import type { Priority, TrylistEntry, TryLog, TryStatus } from '../types';
import { openTryLogModal } from './trylog-modal';

/** 我的页：待试用 / 试用记录 / 收藏 / 统计（F6/F7/F8） */

type SubTab = 'trylist' | 'logs' | 'collections' | 'stats';

const STATUS_LABEL: Record<TryStatus, string> = {
  pending: '待试用',
  trying: '试用中',
  done: '已完成',
  abandoned: '已放弃',
};
const PRIORITY_LABEL: Record<Priority, string> = { week: '本周', later: '稍后', maybe: '再说' };
const WORKED_LABEL = { yes: '跑通', partial: '部分跑通', no: '没跑通' } as const;
const VERDICT_LABEL = { useful: '值得用', case: '看场景', not: '不推荐' } as const;

function esc(s: string): string {
  const div = document.createElement('div');
  div.textContent = s;
  return div.innerHTML;
}

function fmtTime(ts: number): string {
  const d = new Date(ts);
  return `${d.getMonth() + 1}月${d.getDate()}日 ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function stars(rating: number): string {
  return rating > 0 ? '★'.repeat(rating) + '☆'.repeat(5 - rating) : '未评分';
}

function cloneCmd(url: string): string {
  return `git clone ${url}.git`;
}

export function renderMyPage(root: HTMLElement, initial: SubTab = 'trylist'): void {
  root.innerHTML = `
    <div class="my-subnav" id="my-subnav">
      <button class="my-tab active" data-tab="trylist">待试用</button>
      <button class="my-tab" data-tab="logs">试用记录</button>
      <button class="my-tab" data-tab="collections">收藏</button>
      <button class="my-tab" data-tab="stats">统计</button>
      <button class="btn export" id="btn-export">导出记录</button>
    </div>
    <section id="my-content"></section>
  `;
  let tab = initial;
  const content = root.querySelector<HTMLElement>('#my-content')!;

  root.querySelector('#my-subnav')!.addEventListener('click', (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('.my-tab');
    if (!btn) return;
    tab = btn.dataset.tab as SubTab;
    root.querySelectorAll('.my-tab').forEach((t) => t.classList.toggle('active', t === btn));
    render();
  });

  root.querySelector('#btn-export')!.addEventListener('click', exportMarkdown);

  function render(): void {
    if (tab === 'trylist') content.innerHTML = trylistHtml();
    else if (tab === 'logs') content.innerHTML = logsHtml();
    else if (tab === 'collections') content.innerHTML = collectionsHtml();
    else content.innerHTML = statsHtml();
    bindTrilist(content);
  }

  render();
}

// ---- 待试用 ----

function trylistHtml(): string {
  const list = getTrylist();
  if (list.length === 0) {
    return empty('还没有待试用项目', '在发现流卡片上点「加入待试用」，刷到的好项目就不会吃灰。');
  }
  return `<div class="rows">${list.map(rowHtml).join('')}</div>`;
}

function rowHtml(e: TrylistEntry): string {
  const finished = e.status === 'done' || e.status === 'abandoned';
  return `
  <article class="row ${finished ? 'muted' : ''}" data-id="${e.id}">
    <div class="row-main">
      <a class="row-title" href="${e.html_url}" target="_blank" rel="noopener">${esc(e.full_name)}</a>
      <p class="row-desc">${esc(e.desc || '暂无简介')}</p>
      <div class="row-meta">
        <span class="badge status-${e.status}">${STATUS_LABEL[e.status]}</span>
        <span>${e.language ? esc(e.language) + ' · ' : ''}★ ${e.stars >= 1000 ? (e.stars / 1000).toFixed(1).replace(/\.0$/, '') + 'k' : e.stars}</span>
        <span>加入于 ${fmtTime(e.added_at)}</span>
      </div>
      ${e.status === 'abandoned' ? `<p class="abandon-reason">放弃原因：${esc(e.abandon_reason || '未填写')}</p>` : ''}
    </div>
    <div class="row-actions">
      <select class="mini-select" data-act="priority" aria-label="优先级">
        ${(['week', 'later', 'maybe'] as Priority[]).map((p) => `<option value="${p}" ${e.priority === p ? 'selected' : ''}>${PRIORITY_LABEL[p]}</option>`).join('')}
      </select>
      <select class="mini-select" data-act="status" aria-label="状态">
        ${(Object.keys(STATUS_LABEL) as TryStatus[]).map((s) => `<option value="${s}" ${e.status === s ? 'selected' : ''}>${STATUS_LABEL[s]}</option>`).join('')}
      </select>
      <input class="reason-input" data-act="reason" placeholder="放弃原因（选择已放弃后填写）" value="${esc(e.abandon_reason ?? '')}" ${e.status === 'abandoned' ? '' : 'hidden'} />
      <button class="btn cta" data-act="log" ${e.status === 'done' ? 'disabled' : ''}>${e.status === 'done' ? '已记录' : '填写试用记录'}</button>
      <button class="btn danger-ghost" data-act="remove">移除</button>
    </div>
  </article>`;
}

function bindTrilist(root: HTMLElement): void {
  root.querySelectorAll<HTMLElement>('.row').forEach((row) => {
    const id = row.dataset.id!;
    const entry = getTrylist().find((t) => t.id === id);
    if (!entry) return;

    row.querySelector<HTMLSelectElement>('[data-act="priority"]')!.onchange = (e) =>
      void updateTrylist(id, { priority: (e.target as HTMLSelectElement).value as Priority });

    row.querySelector<HTMLSelectElement>('[data-act="status"]')!.onchange = async (e) => {
      const status = (e.target as HTMLSelectElement).value as TryStatus;
      const reasonInput = row.querySelector<HTMLInputElement>('[data-act="reason"]')!;
      reasonInput.hidden = status !== 'abandoned';
      await updateTrylist(id, { status });
      if (status === 'abandoned' && !entry.abandon_reason) reasonInput.focus();
    };

    row.querySelector<HTMLInputElement>('[data-act="reason"]')!.onchange = (e) =>
      void updateTrylist(id, { abandon_reason: (e.target as HTMLInputElement).value.trim() });

    row.querySelector<HTMLButtonElement>('[data-act="log"]')!.onclick = () =>
      openTryLogModal(entry, cloneCmd(entry.html_url));

    row.querySelector<HTMLButtonElement>('[data-act="remove"]')!.onclick = async () => {
      await removeTrylist(id);
      window.dispatchEvent(new CustomEvent('gitnote:toast', { detail: '已移出待试用清单' }));
    };
  });
}

// ---- 试用记录 ----

function logsHtml(): string {
  const logs = getTrylogs();
  if (logs.length === 0) return empty('还没有试用记录', '完成一次试用后，在待试用清单里填写结构化记录——这是 GitNote 最核心的动作。');
  return `<div class="logs">${logs.map(logHtml).join('')}</div>`;
}

function logHtml(l: TryLog): string {
  return `
  <article class="log-card">
    <header class="log-head">
      <a class="row-title" href="${l.project.html_url}" target="_blank" rel="noopener">${esc(l.project.full_name)}</a>
      <span class="log-rating">${stars(l.rating)}</span>
    </header>
    <div class="log-badges">
      <span class="badge worked-${l.worked}">${WORKED_LABEL[l.worked]}</span>
      <span class="badge verdict-${l.verdict}">${VERDICT_LABEL[l.verdict]}</span>
      ${l.minutes != null ? `<span class="badge">约 ${l.minutes} 分钟</span>` : ''}
      <span class="log-time">${fmtTime(l.created_at)}</span>
    </div>
    <p class="log-cmd"><code>${esc(l.install_method)}</code></p>
    ${l.blocker ? `<p class="log-blocker"><b>卡点：</b>${esc(l.blocker)}</p>` : ''}
    ${l.comment ? `<p class="log-comment">${esc(l.comment)}</p>` : ''}
  </article>`;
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
  const verdictTotal = s.verdictCounts.useful + s.verdictCounts.case + s.verdictCounts.not;
  const langEntries = Object.entries(s.byLanguage).sort((a, b) => b[1] - a[1]).slice(0, 6);
  return `
  <div class="stat-grid">
    ${metric('累计收藏', s.collections)}
    ${metric('待试用中', s.activeTry)}
    ${metric('已完成', s.done)}
    ${metric('消化率', `${s.completionRate}%`)}
    ${metric('试用记录', s.logs)}
    ${metric('平均评分', s.ratingAvg ?? '—')}
  </div>
  <section class="stat-panel">
    <h3>结论分布</h3>
    ${verdictTotal === 0 ? '<p class="muted-text">填写试用记录后出现</p>' : (['useful', 'case', 'not'] as const).map((v) => `
      <div class="bar-row">
        <span class="bar-label">${VERDICT_LABEL[v]}</span>
        <div class="bar-track"><div class="bar-fill" style="width:${Math.round((s.verdictCounts[v] / verdictTotal) * 100)}%"></div></div>
        <span class="bar-num">${s.verdictCounts[v]}</span>
      </div>`).join('')}
  </section>
  <section class="stat-panel">
    <h3>按语言（试用记录）</h3>
    ${langEntries.length === 0 ? '<p class="muted-text">暂无数据</p>' : `<div class="chips">${langEntries.map(([lang, n]) => `<span class="chip">${esc(lang)} · ${n}</span>`).join('')}</div>`}
  </section>`;
}

function metric(label: string, value: string | number): string {
  return `<div class="metric"><div class="metric-value">${value}</div><div class="metric-label">${label}</div></div>`;
}

// ---- 导出 Markdown（F7 导出） ----

function exportMarkdown(): void {
  const logs = getTrylogs();
  if (logs.length === 0) {
    window.dispatchEvent(new CustomEvent('gitnote:toast', { detail: '暂无试用记录可导出' }));
    return;
  }
  const md = [
    '# GitNote 试用记录',
    '',
    `> 导出时间：${new Date().toLocaleString()} · 共 ${logs.length} 条`,
    '',
    ...logs.flatMap((l) => [
      `## [${l.project.full_name}](${l.project.html_url})`,
      `- 是否跑通：${WORKED_LABEL[l.worked]}｜结论：${VERDICT_LABEL[l.verdict]}｜评分：${stars(l.rating)}${l.minutes != null ? `｜耗时：${l.minutes} 分钟` : ''}`,
      `- 安装命令：\`${l.install_method}\``,
      l.blocker ? `- 卡点：${l.blocker}` : '',
      l.comment ? `- 评价：${l.comment}` : '',
      '',
    ]),
  ].join('\n');
  const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `gitnote-trial-${new Date().toISOString().slice(0, 10)}.md`;
  a.click();
  URL.revokeObjectURL(a.href);
  window.dispatchEvent(new CustomEvent('gitnote:toast', { detail: '已导出 Markdown' }));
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
