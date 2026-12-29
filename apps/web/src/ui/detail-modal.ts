import { getReadme, getRepoDetail, RateLimitError, rateLimitInfo } from '../api/github';
import { BudgetExceededError, NoApiKeyError, summarizeRepo, translateReadmeFull } from '../api/ai';
import {
  addToTrylist,
  blockProject,
  collectedIds,
  inTrylistIds,
  toggleCollection,
} from '../store';
import { recordActivity } from '../activity';
import { extractInstallCommand, renderMarkdown } from '../lib/readme';
import { recordStars } from '../data/ranking';
import type { RepoDetail, RepoItem } from '../types';

/** F3 项目详情：信号面板 + 命令 + README + 可选 AI；上下键切换项目 */

let closeHandler: (() => void) | null = null;

export function closeDetail(): void {
  document.querySelector('.detail-mask')?.remove();
  closeHandler?.();
  closeHandler = null;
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

function relTime(iso: string): string {
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86400_000);
  if (days <= 0) return '今天';
  if (days < 30) return `${days} 天前`;
  if (days < 365) return `${Math.floor(days / 30)} 个月前`;
  return `${Math.floor(days / 365)} 年前`;
}

export function openDetailModal(start: RepoItem, list: RepoItem[]): void {
  closeDetail();
  const abort = new AbortController();
  const signal = abort.signal;
  let index = Math.max(0, list.findIndex((x) => x.id === start.id));

  const mask = document.createElement('div');
  mask.className = 'detail-mask';
  mask.innerHTML = `<div class="detail-modal" role="dialog" aria-modal="true" aria-label="项目详情">
    <div class="detail-loading">加载中…</div>
  </div>`;
  document.body.append(mask);

  closeHandler = () => abort.abort();

  mask.addEventListener('click', (e) => {
    if (e.target === mask) closeDetail();
  });

  document.addEventListener('keydown', onKey, { signal });

  function onKey(e: KeyboardEvent): void {
    if (document.querySelector('.modal-mask')) return; // 试用记录弹窗打开时不响应
    if (e.key === 'Escape') {
      if (document.querySelector('.lightbox')) closeLightbox();
      else closeDetail();
    } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault();
      navigate(e.key === 'ArrowDown' ? 1 : -1);
    }
  }

  function navigate(delta: number): void {
    const next = index + delta;
    if (next < 0 || next >= list.length) return;
    index = next;
    void load(list[index]);
  }

  async function load(item: RepoItem): Promise<void> {
    recordActivity('detail_open', item.id);
    void recordStars([item]); // 打开详情也计入涨星榜观测（P2-9）
    const box = mask.querySelector<HTMLElement>('.detail-modal')!;
    box.innerHTML = `<div class="detail-loading">加载 ${item.full_name} …</div>`;

    let detail: RepoDetail;
    let readme = '';
    try {
      [detail, readme] = await Promise.all([getRepoDetail(item.full_name), getReadme(item.full_name)]);
    } catch (err) {
      const limited = err instanceof RateLimitError;
      const resetAt = rateLimitInfo().resetAt;
      const waitMin = resetAt > Date.now() ? Math.ceil((resetAt - Date.now()) / 60_000) : 0;
      const reason = limited
        ? waitMin > 0
          ? `GitHub 匿名接口限额已用尽，约 ${waitMin} 分钟后恢复`
          : 'GitHub 匿名接口限额已用尽'
        : '网络错误';
      box.innerHTML = `<div class="detail-error">
        <p>详情加载失败：${reason}</p>
        ${limited ? '<p class="muted-text">每分钟 60 次是匿名调用的上限。填入只读令牌可提到 5,000 次/小时，只存本机。</p>' : ''}
        <div class="err-actions">
          <button class="btn cta" data-retry>重试</button>
          ${limited ? '<button class="btn" data-goto-token>去设置填令牌</button>' : ''}
          <a class="btn" href="${item.html_url}" target="_blank" rel="noopener">在 GitHub 打开</a>
        </div>
      </div>`;
      box.querySelector('[data-retry]')!.addEventListener('click', () => void load(item));
      box.querySelector('[data-goto-token]')?.addEventListener('click', () => {
        closeDetail();
        window.dispatchEvent(new CustomEvent('gitnote:open-settings'));
      });
      return;
    }

    const branch = detail.default_branch || 'main';
    const mdHtml = readme ? renderMarkdown(readme, item.full_name, branch) : '<p class="muted-text">该仓库暂无 README。</p>';
    const cmd = extractInstallCommand(readme) || '';
    const alreadyTry = inTrylistIds().has(item.id);
    const collected = collectedIds().has(item.id);

    box.innerHTML = `
      <header class="detail-head">
        <div class="detail-title-wrap">
          <h2><a href="${detail.html_url}" target="_blank" rel="noopener">${detail.full_name}</a></h2>
          <p class="detail-desc">${detail.description ?? item.desc ?? '暂无简介'}</p>
        </div>
        <button class="detail-x" aria-label="关闭">×</button>
      </header>

      <div class="detail-signals">
        ${sig('Star', detail.stars.toLocaleString())}
        ${sig('Fork', detail.forks.toLocaleString())}
        ${sig('Issue', detail.open_issues.toLocaleString())}
        ${sig('语言', detail.language ?? '—')}
        ${sig('许可证', detail.license || '未声明')}
        ${sig('更新', relTime(detail.pushed_at))}
        ${sig('Release', detail.has_release ? '有' : '无')}
      </div>

      <div class="detail-cmd-row">
        <code class="detail-cmd">${cmd ? cmd : '未在 README 中识别到安装命令'}</code>
        ${cmd ? '<button class="btn" data-act="copy-cmd">复制</button>' : ''}
      </div>

      <div class="detail-ai">
        <button class="btn" data-ai="summary">AI 中文摘要</button>
        <span class="ai-status" data-ai-status></span>
      </div>
      <div class="ai-panel hidden" data-ai-panel></div>

      <div class="detail-actions">
        <button class="btn cta" data-act="trylist" ${alreadyTry ? 'disabled' : ''}>${alreadyTry ? '已加入待试用' : '加入待试用'}</button>
        <button class="btn" data-act="collect">${collected ? '已收藏' : '收藏'}</button>
        <button class="btn" data-act="share-url">复制地址</button>
        <button class="btn" data-act="share-agent">分享给 AI 助手</button>
        <button class="btn ghost-danger" data-act="block">不感兴趣</button>
        ${detail.homepage ? `<a class="btn" href="${detail.homepage}" target="_blank" rel="noopener">打开 Demo</a>` : ''}
      </div>

      <div class="readme-head">
        <b class="readme-title">README</b>
        <div class="seg" role="group" aria-label="README 语言">
          <button class="seg-btn active" data-lang="en">原文</button>
          <button class="seg-btn" data-lang="zh">中文</button>
        </div>
        <span class="ai-status" data-lang-status></span>
      </div>
      <article class="readme-body" data-readme>${mdHtml}</article>
      <p class="detail-hint">↑ ↓ 切换项目 · Esc 关闭 · 点击图片可放大（← → 切换）</p>
    `;

    box.querySelector<HTMLButtonElement>('.detail-x')!.onclick = closeDetail;

    box.querySelector('[data-act="copy-cmd"]')?.addEventListener('click', () => {
      void navigator.clipboard.writeText(cmd).then(() => toast('已复制安装命令'));
    });

    box.querySelector('[data-act="trylist"]')!.addEventListener('click', async (e) => {
      await addToTrylist(refOf(item));
      (e.target as HTMLButtonElement).textContent = '已加入待试用';
      (e.target as HTMLButtonElement).disabled = true;
      toast('已加入待试用清单');
    });
    box.querySelector('[data-act="collect"]')!.addEventListener('click', async (e) => {
      const added = await toggleCollection(refOf(item));
      (e.target as HTMLButtonElement).textContent = added ? '已收藏' : '收藏';
    });
    box.querySelector('[data-act="share-url"]')!.addEventListener('click', () => {
      void navigator.clipboard.writeText(detail.html_url).then(() => toast('已复制仓库地址'));
    });
    box.querySelector('[data-act="share-agent"]')!.addEventListener('click', () => {
      const prompt = `我在 GitNote 看到一个开源项目：${detail.full_name}（${detail.html_url}）。请帮我分析它是否适合我的场景，并给出本地试用步骤。`;
      void navigator.clipboard.writeText(prompt).then(() => toast('Agent 安装提示词已复制'));
    });
    box.querySelector('[data-act="block"]')!.addEventListener('click', async () => {
      await blockProject(refOf(item));
      closeDetail();
      toast('已屏蔽，后续不再推荐');
    });

    // AI 摘要
    const statusEl = box.querySelector<HTMLElement>('[data-ai-status]')!;
    const panel = box.querySelector<HTMLElement>('[data-ai-panel]')!;
    box.querySelector('[data-ai="summary"]')!.addEventListener('click', async () => {
      statusEl.textContent = 'AI 生成中…';
      try {
        const text = await summarizeRepo(item.full_name, detail.description ?? item.desc, readme);
        panel.classList.remove('hidden');
        panel.innerHTML = `<p class="ai-note">AI 生成，可核对原文</p><div class="ai-text">${escapeHtml(text)}</div>`;
        statusEl.textContent = '';
      } catch (err) {
        if (err instanceof NoApiKeyError) {
          statusEl.innerHTML = `未配置密钥，<a href="#" data-goto-settings>去设置</a>`;
          statusEl.querySelector<HTMLAnchorElement>('[data-goto-settings]')!.onclick = (e: MouseEvent) => {
            e.preventDefault();
            window.dispatchEvent(new CustomEvent('gitnote:open-settings'));
          };
        } else if (err instanceof BudgetExceededError) {
          statusEl.textContent = '今日 AI 额度已用完';
        } else {
          statusEl.textContent = 'AI 请求失败，请检查网络或接口';
        }
      }
    });

    // README 原文/中文切换（AI 全文分段翻译，译文缓存在内存）
    const readmeEl = box.querySelector<HTMLElement>('[data-readme]')!;
    const langStatus = box.querySelector<HTMLElement>('[data-lang-status]')!;
    const langBtns = box.querySelectorAll<HTMLButtonElement>('[data-lang]');
    let zhHtml = '';

    function bindReadmeImages(): void {
      const imgs = Array.from(readmeEl.querySelectorAll<HTMLImageElement>('img'));
      imgs.forEach((img, i) => {
        img.onclick = () => openLightbox(imgs, i);
      });
    }

    function setLang(lang: 'en' | 'zh', html: string): void {
      langBtns.forEach((b) => b.classList.toggle('active', b.dataset.lang === lang));
      readmeEl.innerHTML = html;
      bindReadmeImages();
    }

    bindReadmeImages(); // 初始原文里的图片接上灯箱

    langBtns.forEach((btn) =>
      btn.addEventListener('click', async () => {
        const lang = btn.dataset.lang;
        if (lang === 'en') {
          setLang('en', mdHtml);
          langStatus.textContent = '';
          return;
        }
        if (zhHtml) {
          setLang('zh', zhHtml);
          langStatus.textContent = 'AI 生成，可核对原文';
          return;
        }
        if (!readme) {
          langStatus.textContent = '该仓库暂无 README';
          return;
        }
        langStatus.textContent = 'AI 翻译中 0%…';
        try {
          const zhMd = await translateReadmeFull(readme, (done, total) => {
            langStatus.textContent = `AI 翻译中 ${Math.round((done / total) * 100)}%…`;
          });
          zhHtml = renderMarkdown(zhMd, item.full_name, branch);
          setLang('zh', zhHtml);
          langStatus.textContent = 'AI 生成，可核对原文';
        } catch (err) {
          if (err instanceof NoApiKeyError) {
            langStatus.innerHTML = `未配置密钥，<a href="#" data-goto-settings2>去设置</a>`;
            langStatus.querySelector<HTMLAnchorElement>('[data-goto-settings2]')!.onclick = (e: MouseEvent) => {
              e.preventDefault();
              window.dispatchEvent(new CustomEvent('gitnote:open-settings'));
            };
          } else if (err instanceof BudgetExceededError) {
            langStatus.textContent = '今日 AI 额度已用完，明天再来';
          } else {
            langStatus.textContent = '翻译失败，请检查网络或接口';
          }
        }
      }),
    );
  }

  void load(list[index]);
}

function sig(label: string, value: string): string {
  return `<div class="sig-item"><span class="sig-k">${label}</span><span class="sig-v">${value}</span></div>`;
}

function escapeHtml(s: string): string {
  const div = document.createElement('div');
  div.textContent = s;
  return div.innerHTML;
}

// ---- 图片灯箱（← → 切换） ----

function openLightbox(images: HTMLImageElement[], current: number): void {
  closeLightbox();
  const lb = document.createElement('div');
  lb.className = 'lightbox';
  lb.innerHTML = `<button class="lb-x">×</button><img alt="README 图片" /><div class="lb-nav"><button class="lb-prev">←</button><span class="lb-count"></span><button class="lb-next">→</button></div>`;
  document.body.append(lb);
  const img = lb.querySelector<HTMLImageElement>('img')!;
  const count = lb.querySelector('.lb-count')!;
  let i = current;
  const show = (n: number): void => {
    i = (n + images.length) % images.length;
    img.src = images[i].src;
    count.textContent = `${i + 1} / ${images.length}`;
  };
  show(current);
  lb.querySelector<HTMLButtonElement>('.lb-x')!.onclick = closeLightbox;
  lb.querySelector<HTMLButtonElement>('.lb-prev')!.onclick = () => show(i - 1);
  lb.querySelector<HTMLButtonElement>('.lb-next')!.onclick = () => show(i + 1);
  lb.addEventListener('click', (e) => {
    if (e.target === lb) closeLightbox();
  });
  const keyHandler = (e: KeyboardEvent): void => {
    if (e.key === 'ArrowLeft') show(i - 1);
    if (e.key === 'ArrowRight') show(i + 1);
    if (e.key === 'Escape') closeLightbox();
  };
  document.addEventListener('keydown', keyHandler);
  lightboxCleanup = () => document.removeEventListener('keydown', keyHandler);
}

let lightboxCleanup: (() => void) | null = null;
function closeLightbox(): void {
  document.querySelector('.lightbox')?.remove();
  lightboxCleanup?.();
  lightboxCleanup = null;
}
