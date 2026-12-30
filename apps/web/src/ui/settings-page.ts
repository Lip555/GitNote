import { testAiChat } from '../api/ai';
import { dbGetAll, STORES } from '../db';
import {
  aiRemaining,
  getApiKey,
  getGithubToken,
  getSettings,
  saveSettings,
  setApiKey,
  setGithubToken,
} from '../settings';
import { downloadRecommendScript } from '../export-script';
import { currentUser, githubLoginUrl, IS_STATIC_MIRROR, isLoggedIn, logout } from '../api/account';
import { lastSyncAt, syncNow } from '../sync';

/** F9 设置与隐私：默认关闭行为记录/个性化；AI 密钥仅内存，GitHub 令牌存本机 */

/** AI 接口预设（OpenAI 兼容 chat/completions，Claude 走 Anthropic Messages 协议；点选后填入下方接口地址与模型） */
const AI_PRESETS: Array<{ label: string; baseUrl: string; model: string }> = [
  { label: 'DeepSeek', baseUrl: 'https://api.deepseek.com', model: 'deepseek-flash' },
  { label: '小米 MiMo', baseUrl: 'https://api.xiaomimimo.com/v1', model: 'mimo-v2.6-flash' },
  { label: '通义千问', baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1', model: 'qwen3.8-flash' },
  { label: '智谱 GLM', baseUrl: 'https://open.bigmodel.cn/api/paas/v4', model: 'glm-5.3-flash' },
  { label: 'Kimi', baseUrl: 'https://api.moonshot.cn/v1', model: 'kimi-k3.1-pro-highspeed' },
  { label: '豆包', baseUrl: 'https://ark.cn-beijing.volces.com/api/v3', model: 'doubao-seed-2-2-turbo-261215' },
  { label: 'OpenAI', baseUrl: 'https://api.openai.com/v1', model: 'gpt-5.1' },
  { label: 'Gemini', baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai/', model: 'gemini-3.8-flash' },
  { label: 'Claude', baseUrl: 'https://api.anthropic.com', model: 'claude-sonnet-5-6' },
  { label: 'Grok', baseUrl: 'https://api.x.ai/v1', model: 'grok-4.7' },
  { label: 'Ollama 本地', baseUrl: 'http://localhost:11434/v1', model: 'qwen3' },
];

function esc(s: string): string {
  const div = document.createElement('div');
  div.textContent = s;
  return div.innerHTML;
}

export function renderSettingsPage(root: HTMLElement): void {
  const s = getSettings();
  const u = currentUser();
  root.innerHTML = `
    <div class="settings-wrap">
      <section class="set-card">
        <h3>账号与同步</h3>
        ${
          isLoggedIn() && u
            ? `<div class="account-row">
          <img class="avatar lg" src="${esc(u.avatar_url)}" alt="" />
          <div class="account-meta">
            <b>${esc(u.name || u.login)}</b>
            <p>@${esc(u.login)} · 已登录，云同步已开启</p>
          </div>
          <div class="set-btns">
            <button class="btn cta" id="set-sync-now">立即同步</button>
            <button class="btn danger-ghost" id="set-logout">退出登录</button>
          </div>
        </div>
        <p class="set-note">上次同步：<b id="set-sync-time">${lastSyncAt() ? new Date(lastSyncAt()).toLocaleString() : '尚未同步'}</b> · 本地修改会自动同步，失败不影响使用。</p>`
            : IS_STATIC_MIRROR
              ? `<p class="set-note">当前为<b>纯本地模式</b>：全部数据只保存在这台设备的浏览器里，应用不发出任何上传请求。此页面是静态镜像，不支持 GitHub 登录与云同步，请使用在线版。</p>`
              : `<p class="set-note">当前为<b>纯本地模式</b>：全部数据只保存在这台设备的浏览器里，应用不发出任何上传请求。用 GitHub 登录可开启云同步（多设备一致），不登录也完全不影响使用。</p>
        <div class="set-btns">
          <button class="btn cta" id="set-login">使用 GitHub 登录</button>
        </div>
        <p class="set-note">登录仅申请只读的公开资料权限（read:user），GitNote 不会以你的名义 star、评论或写入任何仓库。</p>`
        }
      </section>

      <section class="set-card">
        <h3>隐私与数据</h3>
        <label class="set-row">
          <div><b>行为记录</b><p>记录浏览、点击、停留等事件用于本地分析。默认关闭，关闭后不写入任何行为数据。</p></div>
          <input type="checkbox" id="set-activity" ${s.activityEnabled ? 'checked' : ''} />
        </label>
        <label class="set-row">
          <div><b>个性化排序</b><p>基于本机最近互动调整推荐，数据不出设备。默认关闭。</p></div>
          <input type="checkbox" id="set-personal" ${s.personalizationEnabled ? 'checked' : ''} />
        </label>
        <div class="set-row">
          <div><b>数据管理</b><p>收藏、屏蔽与设置均保存在此浏览器。</p></div>
          <div class="set-btns">
            <button class="btn" id="set-export">导出全部数据</button>
            <button class="btn danger-ghost" id="set-clear">一键清除</button>
          </div>
        </div>
      </section>

      <section class="set-card">
        <h3>数据去向 · 双模式说明</h3>
        <div class="privacy-modes">
          <div class="mode-item">
            <b>模式一 · 纯本地（默认）</b>
            <p>收藏、屏蔽与设置全部保存在此浏览器（IndexedDB），应用不发出任何上传请求。清除浏览器数据会一并丢失，建议用「导出全部数据」定期备份。</p>
          </div>
          <div class="mode-item">
            <b>模式二 · 登录云同步</b>
            <p>登录后仅同步<b>白名单数据</b>：收藏、关注标签、筛选偏好。永不同步：浏览行为与停留时长、AI 密钥、GitHub 令牌、屏蔽列表（只属于本机）。</p>
          </div>
        </div>
        <p class="set-note">无论哪种模式：写入都先落本地，同步只在后台尽力而为；退出登录后本机数据保留，随时回到纯本地模式。</p>
      </section>

      <section class="set-card">
        <h3>GitHub 访问令牌（可选）</h3>
        <p class="set-note">匿名调用每小时只有 60 次，刷得勤就会遇到「限额已用尽」。填入只读令牌可提到 5,000 次/小时。令牌只存本机、不上传，导出数据时会自动剔除。</p>
        <label class="set-field">
          <span>Personal Access Token</span>
          <input id="set-gh" type="password" placeholder="${getGithubToken() ? '已保存（留空则不改动）' : 'github_pat_… 或 ghp_…'}" autocomplete="off" />
        </label>
        <div class="set-btns">
          <button class="btn cta" id="set-save-gh">保存令牌</button>
          <button class="btn danger-ghost" id="set-clear-gh">清除令牌</button>
        </div>
        <p class="set-note">还没有？<a href="https://github.com/settings/tokens?type=beta" target="_blank" rel="noopener">创建只读令牌</a>：选 Fine-grained，权限只勾 Public Repositories 的只读即可。</p>
      </section>

      <section class="set-card">
        <h3>AI 能力（可选）</h3>
        <p class="set-note">AI 摘要与翻译需要你自己的密钥，浏览器直连所选接口；密钥仅存内存，刷新页面即清除，不会上传或落盘。模型名会随平台更新，可按各平台模型列表修改后点「测试是否生效」验证。</p>
        <div class="ai-presets">
          <span>接口预设</span>
          ${AI_PRESETS.map((p, i) => `<button class="btn" data-ai-preset="${i}">${p.label}</button>`).join('')}
        </div>
        <label class="set-field">
          <span>API Key</span>
          <input id="set-key" type="password" placeholder="${getApiKey() ? '已填写（仅本次会话）' : 'sk-…，仅保存在内存'}" autocomplete="off" />
        </label>
        <div class="set-grid">
          <label class="set-field"><span>接口地址</span><input id="set-base" value="${esc(s.ai.baseUrl)}" /></label>
          <label class="set-field"><span>模型</span><input id="set-model" value="${esc(s.ai.model)}" /></label>
          <label class="set-field"><span>每日预算（次）</span><input id="set-budget" type="number" min="1" value="${s.ai.dailyBudget}" /></label>
        </div>
        <p class="set-note">今日剩余额度：<b id="set-remaining">${aiRemaining()}</b> 次（按本机记录估算）</p>
        <div class="set-btns">
          <button class="btn cta" id="set-save-ai">保存 AI 配置</button>
          <button class="btn" id="set-test-ai">测试是否生效</button>
        </div>
        <p class="set-note" id="set-test-result"></p>
      </section>

      <section class="set-card">
        <h3>推荐脚本与分发</h3>
        <p class="set-note">导出 gitnote-recommend.mjs：含基于本机收藏生成的兴趣快照，可在外部脚本/Agent 中复用 query() 与 sortItems()。</p>
        <button class="btn cta" id="set-export-script">导出推荐脚本</button>
      </section>

      <section class="set-card">
        <h3>关于</h3>
        <p class="set-note">GitNote 本地优先 · 数据来自 GitHub 公开 API · 预置快照为编辑精选 · 不上传任何个人数据。</p>
      </section>
    </div>
  `;

  root.querySelector<HTMLInputElement>('#set-activity')!.onchange = (e) =>
    void saveSettings({ activityEnabled: (e.target as HTMLInputElement).checked });
  root.querySelector<HTMLInputElement>('#set-personal')!.onchange = (e) =>
    void saveSettings({ personalizationEnabled: (e.target as HTMLInputElement).checked });

  // 接口预设：点选后填入接口地址与默认模型（仍可手改）
  root.querySelectorAll<HTMLButtonElement>('[data-ai-preset]').forEach((btn) => {
    btn.onclick = () => {
      const p = AI_PRESETS[Number(btn.dataset.aiPreset)];
      if (!p) return;
      root.querySelector<HTMLInputElement>('#set-base')!.value = p.baseUrl;
      root.querySelector<HTMLInputElement>('#set-model')!.value = p.model;
      window.dispatchEvent(new CustomEvent('gitnote:toast', { detail: `已填入${p.label}接口，保存后生效` }));
    };
  });

  // 测试模型是否生效：用当前表单值（含未保存的密钥）发最小请求，不消耗每日预算
  root.querySelector<HTMLButtonElement>('#set-test-ai')!.onclick = async (e) => {
    const btn = e.currentTarget as HTMLButtonElement;
    const resultEl = root.querySelector<HTMLElement>('#set-test-result')!;
    const baseUrl = root.querySelector<HTMLInputElement>('#set-base')!.value.trim();
    const model = root.querySelector<HTMLInputElement>('#set-model')!.value.trim();
    const key = root.querySelector<HTMLInputElement>('#set-key')!.value.trim() || getApiKey();
    if (!key) {
      resultEl.textContent = '请先填写 API Key（上方输入框）再测试。';
      return;
    }
    btn.disabled = true;
    btn.textContent = '测试中…';
    resultEl.textContent = '';
    try {
      const { reply, ms } = await testAiChat(baseUrl, model, key);
      resultEl.textContent = `测试通过：模型 ${model} 已生效，回复「${reply}」（${ms} ms）。`;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      resultEl.textContent = `测试失败：${msg}。请检查接口地址、模型名、密钥是否正确；若浏览器报跨域错误，需换支持浏览器直连的接口。`;
    } finally {
      btn.disabled = false;
      btn.textContent = '测试是否生效';
    }
  };

  root.querySelector<HTMLButtonElement>('#set-save-ai')!.onclick = async () => {
    const key = root.querySelector<HTMLInputElement>('#set-key')!.value.trim();
    if (key) setApiKey(key);
    await saveSettings({
      ai: {
        baseUrl: root.querySelector<HTMLInputElement>('#set-base')!.value.trim() || 'https://api.deepseek.com',
        model: root.querySelector<HTMLInputElement>('#set-model')!.value.trim() || 'deepseek-flash',
        dailyBudget: Math.max(1, Number(root.querySelector<HTMLInputElement>('#set-budget')!.value) || 20),
      },
    });
    window.dispatchEvent(new CustomEvent('gitnote:toast', { detail: key ? 'AI 配置已保存（密钥仅本次会话）' : 'AI 配置已保存' }));
  };

  root.querySelector<HTMLButtonElement>('#set-save-gh')!.onclick = async () => {
    const input = root.querySelector<HTMLInputElement>('#set-gh')!;
    const token = input.value.trim();
    if (!token) {
      window.dispatchEvent(new CustomEvent('gitnote:toast', { detail: '请先粘贴令牌' }));
      input.focus();
      return;
    }
    const ok = await setGithubToken(token);
    input.value = '';
    input.placeholder = '已保存（留空则不改动）';
    window.dispatchEvent(
      new CustomEvent('gitnote:toast', {
        detail: ok ? '令牌已保存，限额提升到 5,000 次/小时' : '令牌已在本次会话生效（浏览器存储不可用，刷新后需重填）',
      }),
    );
  };
  root.querySelector<HTMLButtonElement>('#set-clear-gh')!.onclick = async () => {
    const ok = await setGithubToken('');
    const input = root.querySelector<HTMLInputElement>('#set-gh')!;
    input.value = '';
    input.placeholder = 'github_pat_… 或 ghp_…';
    window.dispatchEvent(
      new CustomEvent('gitnote:toast', {
        detail: ok ? '已清除令牌，恢复匿名限额' : '已在本次会话清除令牌',
      }),
    );
  };

  root.querySelector<HTMLButtonElement>('#set-export')!.onclick = exportAll;
  root.querySelector<HTMLButtonElement>('#set-clear')!.onclick = clearAll;
  root.querySelector<HTMLButtonElement>('#set-export-script')!.onclick = () => {
    downloadRecommendScript();
    window.dispatchEvent(new CustomEvent('gitnote:toast', { detail: '推荐脚本已导出' }));
  };

  // 账号与同步
  root.querySelector<HTMLButtonElement>('#set-login')?.addEventListener('click', () => {
    location.href = githubLoginUrl();
  });
  root.querySelector<HTMLButtonElement>('#set-sync-now')?.addEventListener('click', async (e) => {
    const btn = e.currentTarget as HTMLButtonElement;
    btn.disabled = true;
    btn.textContent = '同步中…';
    const r = await syncNow();
    btn.disabled = false;
    btn.textContent = '立即同步';
    const timeEl = root.querySelector('#set-sync-time');
    if (timeEl && lastSyncAt()) timeEl.textContent = new Date(lastSyncAt()).toLocaleString();
    window.dispatchEvent(
      new CustomEvent('gitnote:toast', {
        detail: r === 'ok' ? '同步完成' : r === 'skip' ? '当前未登录，未同步' : '同步失败，本地数据不受影响，稍后自动重试',
      }),
    );
  });
  root.querySelector<HTMLButtonElement>('#set-logout')?.addEventListener('click', async () => {
    await logout();
    renderSettingsPage(root); // 回到纯本地模式视图
    window.dispatchEvent(new CustomEvent('gitnote:toast', { detail: '已退出登录，本机数据保留' }));
  });
}

async function exportAll(): Promise<void> {
  const data: Record<string, unknown[]> = {};
  for (const name of Object.values(STORES)) {
    data[name] = await dbGetAll(name);
  }
  // 令牌属敏感凭据，导出时剔除，避免随备份外流
  data[STORES.settings] = data[STORES.settings].map((row) => {
    const r = row as Record<string, unknown>;
    if (r.__key !== 'app') return row;
    const { githubToken: _token, ...rest } = r;
    return rest;
  });
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `gitnote-backup-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(a.href);
  window.dispatchEvent(new CustomEvent('gitnote:toast', { detail: '已导出全部数据' }));
}

async function clearAll(): Promise<void> {
  if (!window.confirm('确定清除本机全部 GitNote 数据？收藏与设置将无法恢复。')) return;
  const { clearAllData } = await import('../db');
  await clearAllData();
  window.location.reload();
}
