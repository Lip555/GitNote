import './styles.css';
import './db'; // 注册 IndexedDB 存储适配器（core 经 setStorage 注入）
import { RateLimitError, buildQuery, rateLimitInfo, searchRepos } from './api/github';
import { expandSearchQueries, recommendRepos } from './api/ai';
import { extractQuestionTerms, isQuestionLike, localCapability, scoreRepo } from './lib/fuzzy';
import { SNAPSHOT } from './data/snapshot';
import { ALL_TAG, TAG_GROUPS, kwHit, type TagDef } from './data/categories';
import { recordStars } from './data/ranking';
import { initStore, onData } from './store';
import { getFollowTags, getSettings, loadSettings, saveSettings, setFollowTags } from './settings';
import { Feed, setDetailOpener } from './ui/feed';
import { openDetailModal } from './ui/detail-modal';
import { openFollowPanel } from './ui/follow-panel';
import { mountRankView } from './ui/ranking';
import { bindCollectionActions, renderMyPage } from './ui/my';
import { renderSettingsPage } from './ui/settings-page';
import { currentUser, githubLoginUrl, initAccount, IS_STATIC_MIRROR, isLoggedIn, onAuthChange } from './api/account';
import { initSync } from './sync';
import type { FeedFilters, RepoItem } from './types';

// ---- 元素 ----
const feedEl = document.getElementById('feed')!;
const noticeEl = document.getElementById('notice')!;
const emptyEl = document.getElementById('empty')!;
const countEl = document.getElementById('count')!;
const toastEl = document.getElementById('toast')!;
const searchEl = document.getElementById('search') as HTMLInputElement;
const discoverPane = document.getElementById('pane-discover')!;
const minePane = document.getElementById('pane-mine')!;
const settingsPane = document.getElementById('pane-settings')!;
const searchWrap = document.querySelector('.search-wrap') as HTMLElement;
const feed = new Feed(feedEl);

setDetailOpener((item) => openDetailModal(item, feed.getItems()));

// ---- Toast ----
let toastTimer = 0;
window.addEventListener('gitnote:toast', (e) => {
  const msg = (e as CustomEvent<string>).detail;
  toastEl.textContent = msg;
  toastEl.classList.remove('hidden');
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toastEl.classList.add('hidden'), 2200);
});

function toast(msg: string): void {
  window.dispatchEvent(new CustomEvent('gitnote:toast', { detail: msg }));
}

function notice(msg: string): void {
  noticeEl.textContent = msg;
  noticeEl.classList.remove('hidden');
}

function setEmpty(on: boolean): void {
  emptyEl.classList.toggle('hidden', !on);
}

/** 空结果时按标签类型给出可操作提示（P1-5） */
function emptyHint(): void {
  const h = emptyEl.querySelector('h3');
  const p = emptyEl.querySelector('p');
  if (!h || !p) return;
  h.textContent = '这个标签还没有内容';
  p.textContent = activeTag.keyword
    ? '中文关键词线上命中较少：换个说法、加英文 topic（#topic 直接搜话题），或先看看其他分组。'
    : '试试放宽 Star 与更新时间，或换一个标签';
}

/** 顶部结果计数：线上 total_count + 本地精选数（P2-7） */
function updateCount(localN: number, onlineTotal: number): void {
  const parts: string[] = [];
  if (onlineTotal > 0) parts.push(`线上 ${onlineTotal.toLocaleString()} 个结果`);
  if (localN > 0) parts.push(`本地精选 ${localN} 个`);
  countEl.textContent = parts.join(' · ');
}

// ---- 主面板切换（发现 / 我的 / 设置） ----
let mineRendered = false;
function switchPane(pane: string): void {
  document.querySelectorAll<HTMLElement>('.main-tab').forEach((t) => t.classList.toggle('active', t.dataset.pane === pane));
  discoverPane.classList.toggle('hidden', pane !== 'discover');
  minePane.classList.toggle('hidden', pane !== 'mine');
  settingsPane.classList.toggle('hidden', pane !== 'settings');
  searchWrap.style.visibility = pane === 'discover' ? 'visible' : 'hidden';
  if (pane === 'mine') {
    renderMyPage(minePane);
    mineRendered = true;
  }
  if (pane === 'settings') {
    renderSettingsPage(settingsPane);
  }
}

document.getElementById('mainnav')!.addEventListener('click', (e) => {
  const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('.main-tab');
  if (btn) switchPane(btn.dataset.pane!);
});

// ---- 账号入口：未登录=「登录」，已登录=头像（点击进设置） ----
const accountBtn = document.getElementById('btn-account') as HTMLButtonElement;

function renderAccountBtn(): void {
  const u = currentUser();
  accountBtn.replaceChildren();
  if (u) {
    accountBtn.classList.add('logged-in');
    accountBtn.title = '账号与同步（设置）';
    const img = document.createElement('img');
    img.className = 'avatar';
    img.src = u.avatar_url;
    img.alt = '';
    const name = document.createElement('span');
    name.className = 'account-name';
    name.textContent = u.login;
    accountBtn.append(img, name);
  } else {
    accountBtn.classList.remove('logged-in');
    if (IS_STATIC_MIRROR) {
      accountBtn.title = '静态镜像不支持登录，请使用在线版';
      accountBtn.textContent = '本地模式';
    } else {
      accountBtn.title = 'GitHub 登录，开启云同步';
      accountBtn.textContent = '登录';
    }
  }
}

accountBtn.addEventListener('click', () => {
  if (isLoggedIn()) switchPane('settings');
  else if (IS_STATIC_MIRROR) toast('此页面是静态镜像（仅本地模式），请使用在线版登录');
  else location.href = githubLoginUrl();
});
onAuthChange(renderAccountBtn);

// 详情页 AI 未配置密钥时跳转设置
window.addEventListener('gitnote:open-settings', () => switchPane('settings'));

// 收藏页取消收藏（事件委托，只绑一次）
bindCollectionActions(minePane);

// 数据变更时，若停留在「我的」则重渲染当前子页
onData(() => {
  if (mineRendered && !minePane.classList.contains('hidden')) {
    const active = minePane.querySelector<HTMLButtonElement>('.my-tab.active')?.dataset.tab;
    renderMyPage(minePane, active === 'stats' ? 'stats' : 'collections');
  }
});

// ---- 标签分类：三大类（极客码农 / 新手小白 / 我关注的）+ 组内标签 ----
let activeGroup = TAG_GROUPS[0];
let activeTag: TagDef = ALL_TAG;

const groupsEl = document.getElementById('groups')!;
const tagsEl = document.getElementById('tags')!;

/** 「我关注的」组的标签：来自本机设置 */
function followTagDefs(): TagDef[] {
  return getFollowTags().map((t) => ({
    key: `f:${t.id}`,
    label: t.label,
    topic: t.topic,
    keyword: t.keyword,
    match: [t.label.toLowerCase(), t.topic, t.keyword ?? ''].filter(Boolean),
  }));
}

function tagsOfActiveGroup(): TagDef[] {
  if (activeGroup.key === 'follow') return [ALL_TAG, ...followTagDefs()];
  return activeGroup.tags;
}

/** 切换标签/组时把建议筛选同步到控件（用户看得到、可自行改回） */
function applyRelax(relax?: { minStars?: number; updatedDays?: number }): void {
  if (!relax) return;
  const stars = document.getElementById('f-stars') as HTMLSelectElement;
  const updated = document.getElementById('f-updated') as HTMLSelectElement;
  if (relax.minStars !== undefined) stars.value = String(relax.minStars);
  if (relax.updatedDays !== undefined) updated.value = String(relax.updatedDays);
}

function renderGroups(): void {
  groupsEl.innerHTML = TAG_GROUPS.map(
    (g) => `<button class="group${g.key === activeGroup.key ? ' active' : ''}" data-group="${g.key}">${g.label}</button>`,
  ).join('');
}

function renderTags(): void {
  const isFollow = activeGroup.key === 'follow';
  const items = tagsOfActiveGroup().map((t) => {
    const active = t.key === activeTag.key ? ' active' : '';
    const x = isFollow && t.key !== 'all' ? `<i class="tag-x" data-remove="${t.key}" title="取消关注">×</i>` : '';
    const n = snapshotCountFor(t);
    return `<button class="tag${active}" data-tag="${t.key}">${t.label}${n ? `<i class="tag-count">${n}</i>` : ''}${x}</button>`;
  });
  if (isFollow) items.push('<button class="tag tag-add" id="tag-add">+ 关注标签</button>');
  tagsEl.innerHTML = items.join('');
}

/** 标签在本地精选快照里的命中数（即时可算，不发请求） */
function snapshotCountFor(t: TagDef): number {
  if (!t.match.length) return groupSnapshot().length;
  return SNAPSHOT.filter((it) => {
    const hay = [...it.topics, it.full_name, it.desc].join(' ').toLowerCase();
    return t.match.some((k) => kwHit(hay, k));
  }).length;
}

function selectTag(key: string): void {
  activeTag = tagsOfActiveGroup().find((t) => t.key === key) ?? ALL_TAG;
  applyRelax(activeTag.relax);
  renderTags();
  page = 1;
  void loadPage('replace');
}

/** 关注列表变动：当前选中标签被取消时要回到「全部」 */
function onFollowChanged(): void {
  renderTags();
  if (activeGroup.key !== 'follow') return;
  if (!tagsOfActiveGroup().some((t) => t.key === activeTag.key)) {
    activeTag = ALL_TAG;
    page = 1;
    void loadPage('replace');
  }
}

async function removeFollowTag(tagKey: string): Promise<void> {
  const id = tagKey.slice(2);
  await setFollowTags(getFollowTags().filter((t) => t.id !== id));
  toast('已取消关注');
  onFollowChanged();
}

groupsEl.addEventListener('click', (e) => {
  const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('.group');
  if (!btn) return;
  const next = TAG_GROUPS.find((g) => g.key === btn.dataset.group);
  if (!next || next.key === activeGroup.key) return;
  activeGroup = next;
  activeTag = ALL_TAG;
  applyRelax(next.defaultRelax);
  void saveSettings({ lastGroup: next.key });
  renderGroups();
  renderTags();
  page = 1;
  void loadPage('replace');
});

tagsEl.addEventListener('click', (e) => {
  const target = e.target as HTMLElement;
  const removeEl = target.closest<HTMLElement>('[data-remove]');
  if (removeEl) {
    e.stopPropagation();
    void removeFollowTag(removeEl.dataset.remove!);
    return;
  }
  if (target.closest('#tag-add')) {
    openFollowPanel(onFollowChanged);
    return;
  }
  const btn = target.closest<HTMLButtonElement>('.tag');
  if (btn?.dataset.tag) selectTag(btn.dataset.tag);
});

/** 本地快照兜底：按当前标签关键词过滤（词边界匹配，短词不误伤） */
function snapshotFor(): RepoItem[] {
  if (!activeTag.match.length) return groupSnapshot();
  return SNAPSHOT.filter((it) => {
    const hay = [...it.topics, it.full_name, it.desc].join(' ').toLowerCase();
    return activeTag.match.some((k) => kwHit(hay, k));
  });
}

/** 组内「全部」的本地快照：按组内所有标签的关键词并集过滤，两个大类内容拉开（关注组不滤） */
function groupSnapshot(): RepoItem[] {
  const words = activeGroup.tags.flatMap((t) => t.match);
  if (!words.length) return SNAPSHOT;
  return SNAPSHOT.filter((it) => {
    const hay = [...it.topics, it.full_name, it.desc].join(' ').toLowerCase();
    return words.some((k) => kwHit(hay, k));
  });
}

// ---- 视图切换：发现 / 最新走瀑布流，榜单走独立视图 ----
const rankViewEl = document.getElementById('rank-view')!;
const feedChrome: HTMLElement[] = [
  groupsEl,
  document.querySelector('.tags-row') as HTMLElement,
  document.getElementById('filters')!,
  emptyEl,
  countEl,
  feedEl,
  document.getElementById('btn-batch')!,
];

function setView(view: string): void {
  const isRank = view === 'rank';
  for (const el of feedChrome) el.classList.toggle('hidden', isRank);
  rankViewEl.classList.toggle('hidden', !isRank);
  if (isRank) mountRankView(rankViewEl);
}

/** 快照项同样遵守语言/更新/Star/许可证筛选 */
function localMatches(items: RepoItem[], f: FeedFilters): RepoItem[] {
  return items.filter((it) => {
    if (f.language && it.language !== f.language) return false;
    if (f.updatedDays && Date.now() - new Date(it.pushed_at).getTime() > f.updatedDays * 86400_000) return false;
    if (f.minStars && it.stars < f.minStars) return false;
    if (f.license && !it.license.toLowerCase().includes(f.license)) return false;
    return true;
  });
}

// ---- 筛选状态 ----
function currentFilters(): FeedFilters {
  return {
    language: (document.getElementById('f-language') as HTMLSelectElement).value,
    topic: searchEl.value.trim().startsWith('#') ? searchEl.value.trim().slice(1) : activeTag.topic,
    updatedDays: Number((document.getElementById('f-updated') as HTMLSelectElement).value),
    minStars: Number((document.getElementById('f-stars') as HTMLSelectElement).value),
    license: (document.getElementById('f-license') as HTMLSelectElement).value,
  };
}

let page = 1;
let currentQuery = '';
let paging = false; // 分页请求进行中（换一批 / 无限加载共用防重入）
let exhausted = false; // 已到底或出错：停止无限加载

/** 组内「全部」的轮换话题：第 forPage 批换一个组内 topic（GitHub 不能对限定符用 OR，按页轮换最可靠）。
 *  同一话题的 GitHub 页码按轮换周期跨批递进，翻很多页才重复到同一话题的下一页 */
function rotationOf(forPage: number): { topic: string; ghPage: number } | null {
  if (searchEl.value.trim() || activeTag.topic || activeTag.keyword) return null;
  const list = activeGroup.allTopics;
  if (!list?.length) return null;
  const idx = (forPage - 1) % list.length;
  return { topic: list[idx], ghPage: Math.floor((forPage - 1) / list.length) + 1 };
}

function queryOf(forPage: number): string {
  const filters = currentFilters();
  const keyword = searchEl.value.trim();
  const rot = rotationOf(forPage);
  if (rot) filters.topic = rot.topic;
  const base = buildQuery(filters);
  if (keyword && !keyword.startsWith('#')) return [keyword, base].filter(Boolean).join(' ');
  // 中文自定义标签没有 topic，退化为关键词搜索
  if (!keyword && activeTag.keyword) return [activeTag.keyword, base].filter(Boolean).join(' ');
  return base || 'stars:>=500';
}

// ---- F6 模糊搜索：根据提问自动匹配推荐最佳项目（附能力讲解） ----
const questionCache = new Map<string, RepoItem[]>();

function dedupe(items: RepoItem[]): RepoItem[] {
  const seen = new Set<number>();
  return items.filter((it) => {
    if (seen.has(it.id)) return false;
    seen.add(it.id);
    return true;
  });
}

async function loadQuestion(q: string): Promise<void> {
  const cached = questionCache.get(q);
  if (cached) {
    feed.replace(cached);
    countEl.textContent = cached.length ? `为你推荐 ${cached.length} 个项目` : '';
    setEmpty(cached.length === 0);
    return;
  }
  notice('正在根据提问匹配最佳项目…');
  const { query, terms } = extractQuestionTerms(q);
  let candidates: RepoItem[] = [];
  let aiMode = true;
  try {
    // AI 路线：提问 → 检索词 → GitHub 候选
    const queries = await expandSearchQueries(q);
    const results = await Promise.all(
      queries.map((s) => searchRepos(`${s} stars:>=50`, 1).catch(() => ({ items: [] as RepoItem[], total: 0 }))),
    );
    candidates = dedupe(results.flatMap((r) => r.items));
  } catch {
    // 无 AI 密钥 / 额度用尽 / 接口失败：本地同义词检索 + 编辑精选快照
    aiMode = false;
    const local = query.length
      ? await searchRepos([...query, 'stars:>=50'].join(' '), 1).catch(() => ({ items: [] as RepoItem[], total: 0 }))
      : { items: [] as RepoItem[], total: 0 };
    candidates = dedupe([...local.items, ...snapshotFor()]);
  }

  let items: RepoItem[] = [];
  if (aiMode && candidates.length) {
    try {
      // AI 路线：按提问挑最佳 + 生成能力讲解
      const ranked = await recommendRepos(q, candidates.slice(0, 24));
      const byName = new Map(candidates.map((it) => [it.full_name, it]));
      items = ranked.flatMap((r) => {
        const base = byName.get(r.full_name);
        return base ? [{ ...base, capability: r.capability }] : [];
      });
    } catch {
      aiMode = false;
    }
  }
  if (!items.length) {
    // 本地打分排序 + 模板讲解；打分全空时按 Star 兜底，保证提问必有结果
    const scored = candidates
      .map((it) => ({ it, s: scoreRepo(it, terms) }))
      .filter((x) => x.s > 0.5)
      .sort((a, b) => b.s - a.s);
    const picked: RepoItem[] = scored.length
      ? scored.slice(0, 8).map((x) => x.it)
      : [...candidates].sort((a, b) => b.stars - a.stars).slice(0, 8);
    items = picked.map((it) => ({ ...it, capability: localCapability(it) }));
  }
  questionCache.set(q, items);
  feed.replace(items);
  void recordStars(items);
  setEmpty(items.length === 0);
  countEl.textContent = items.length ? `为你推荐 ${items.length} 个项目` : '';
  notice(
    items.length
      ? aiMode
        ? `按提问匹配出 ${items.length} 个项目，能力讲解由 AI 生成；点卡片看详情，回车可换问法`
        : `本地模糊匹配出 ${items.length} 个项目（配置 AI 密钥可获得更准的推荐与能力讲解：设置 → AI）`
      : '没有匹配到合适的项目，换个问法试试（比如加上使用场景或英文关键词）',
  );
}

// ---- 加载 ----
async function loadPage(mode: 'replace' | 'batch' | 'more'): Promise<void> {
  const typed = searchEl.value.trim();
  if (typed && !typed.startsWith('#') && isQuestionLike(typed)) {
    if (mode === 'batch') {
      toast('提问推荐模式暂不支持换一批，换个问法或清空提问查看全部');
      return;
    }
    if (mode === 'replace') await loadQuestion(typed);
    return;
  }
  if (mode !== 'replace') {
    if (paging) return;
    paging = true;
  }
  let next = mode === 'replace' ? page : page + 1;
  try {
    // 组内「全部」按批轮换话题；空话题跳到下一个，别把单个话题耗尽当成「到底」
    let items: RepoItem[] = [];
    let total = 0;
    const rotLen = activeGroup.allTopics?.length ?? 1;
    for (let skip = 0; ; skip++) {
      currentQuery = queryOf(next);
      const rot = rotationOf(next);
      const res = await searchRepos(currentQuery, rot ? rot.ghPage : next);
      items = res.items;
      total = res.total;
      if (items.length || !rot || skip >= rotLen - 1) break;
      next += 1;
    }
    page = next;
    if (mode === 'replace') {
      // 编辑精选快照并入线上结果（关键词/话题搜索除外），同一仓库去重（PRD F1「首批=精选快照」）
      const local = searchEl.value.trim() ? [] : localMatches(snapshotFor(), currentFilters());
      const names = new Set(local.map((it) => it.full_name));
      const merged = [...local, ...items.filter((it) => !names.has(it.full_name))];
      feed.replace(merged);
      void recordStars(merged);
      setEmpty(merged.length === 0);
      if (!merged.length) emptyHint();
      updateCount(local.length, total);
      exhausted = merged.length === 0;
    } else {
      setEmpty(false);
      if (mode === 'batch') {
        const added = feed.prependBatch(items);
        toast(added > 0 ? `换了一批：${added} 个新项目` : '这一批没有新项目了');
      } else {
        // 无限滚动：下一页接在瀑布流底部
        feed.appendBatch(items);
        exhausted = items.length === 0;
      }
    }
  } catch (err) {
    if (err instanceof RateLimitError) {
      const resetAt = rateLimitInfo().resetAt;
      const waitMin = resetAt > Date.now() ? Math.ceil((resetAt - Date.now()) / 60_000) : 0;
      notice(
        `GitHub 匿名接口限额已用尽${waitMin ? `，约 ${waitMin} 分钟后恢复` : ''}，已切换到本地精选快照。填入只读令牌可提到 5,000 次/小时（设置 → GitHub 访问令牌）。`,
      );
      if (mode === 'replace') feed.replace(snapshotFor());
      else exhausted = true; // 出错暂停无限加载，切标签/搜索后恢复
    } else {
      notice('网络请求失败，已切换到本地预置快照');
      if (mode === 'replace') feed.replace(snapshotFor());
      else exhausted = true;
    }
  } finally {
    if (mode !== 'replace') paging = false;
  }
  // 追加一页后触发器仍在视口附近（一页不够填满一屏）时继续补，避免停住
  if (mode === 'more') maybeLoadMore();
}

// ---- 事件绑定 ----
const btnBatch = document.getElementById('btn-batch')!;

// 无限滚动：滑近文档底部自动把下一页追加到瀑布流底部（按滚动距离判断，与按钮位置无关）
function maybeLoadMore(): void {
  if (exhausted || paging || feedEl.classList.contains('hidden')) return;
  const typed = searchEl.value.trim();
  if (typed && !typed.startsWith('#') && isQuestionLike(typed)) return;
  if (!emptyEl.classList.contains('hidden')) return;
  if (window.scrollY + window.innerHeight < document.documentElement.scrollHeight - 800) return;
  void loadPage('more');
}

let scrollTick = false;
window.addEventListener(
  'scroll',
  () => {
    if (scrollTick) return;
    scrollTick = true;
    requestAnimationFrame(() => {
      scrollTick = false;
      maybeLoadMore();
    });
  },
  { passive: true },
);

btnBatch.addEventListener('click', () => {
  void loadPage('batch');
});

for (const id of ['f-language', 'f-updated', 'f-stars', 'f-license']) {
  document.getElementById(id)!.addEventListener('change', () => {
    page = 1;
    void loadPage('replace');
  });
}

let searchTimer = 0;
searchEl.addEventListener('input', () => {
  window.clearTimeout(searchTimer);
  searchTimer = window.setTimeout(() => {
    page = 1;
    void loadPage('replace');
  }, 400);
});

// 发现页内部 Tab（M0 共用查询，M2 接个性化排序）
document.getElementById('tabs')!.addEventListener('click', (e) => {
  const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('.tab');
  if (!btn) return;
  document.querySelectorAll('#tabs .tab').forEach((t) => t.classList.remove('active'));
  btn.classList.add('active');
  const view = btn.dataset.view ?? 'discover';
  setView(view);
  if (view === 'rank') return;
  page = 1;
  void loadPage('replace');
});

// 键盘：/ 聚焦搜索，Esc 退出（弹窗打开时交给弹窗处理）
document.addEventListener('keydown', (e) => {
  if (document.querySelector('.modal-mask')) return;
  if (e.key === '/' && document.activeElement !== searchEl) {
    e.preventDefault();
    searchEl.focus();
  } else if (e.key === 'Escape') {
    searchEl.blur();
  }
});

// ---- 启动：先载入设置与本机数据，再零网络渲染预置快照 ----
void (async () => {
  await loadSettings();
  await initStore();
  activeGroup = TAG_GROUPS.find((g) => g.key === getSettings().lastGroup) ?? TAG_GROUPS[0];
  applyRelax(activeGroup.defaultRelax);
  renderGroups();
  renderTags();
  const initial = snapshotFor();
  feed.replace(initial);
  updateCount(initial.length, 0); // 首屏快照先显示本地计数，线上数在首次查询后补上
  void recordStars(initial);
  void loadPage('replace'); // 自动发起首次线上查询：补上「线上 N 个结果」并把线上项目并入列表

  // 账号与同步：OAuth 回跳先清 gh_login 参数；未登录（无本地标记且非回跳）零后端请求
  const loginResult = new URLSearchParams(location.search).get('gh_login');
  if (loginResult !== null) history.replaceState(null, '', location.pathname);
  const acc = await initAccount(loginResult);
  renderAccountBtn();
  if (acc === 'ok') toast('GitHub 登录成功，云同步已开启');
  else if (acc === 'error') toast('登录未完成，可稍后再试');
  initSync();
})();
