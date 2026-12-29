import { addTrylog } from '../store';
import type { TrylistEntry, Verdict, Worked } from '../types';

/**
 * F7 试用记录弹窗：结构化模板。
 * 跑通=否/部分时，卡点为条件必填；提交后清单状态自动转 done（store 内处理）。
 */

const WORKED_OPTS: Array<{ value: Worked; label: string }> = [
  { value: 'yes', label: '跑通' },
  { value: 'partial', label: '部分跑通' },
  { value: 'no', label: '没跑通' },
];

const VERDICT_OPTS: Array<{ value: Verdict; label: string }> = [
  { value: 'useful', label: '值得用' },
  { value: 'case', label: '看场景' },
  { value: 'not', label: '不推荐' },
];

let modalAbort: AbortController | null = null;

export function openTryLogModal(entry: TrylistEntry, defaultCommand: string): void {
  closeModal();
  const abort = new AbortController();
  const signal = abort.signal;
  modalAbort = abort;

  const mask = document.createElement('div');
  mask.className = 'modal-mask';
  mask.innerHTML = `
    <form class="modal" role="dialog" aria-modal="true" aria-label="试用记录">
      <header class="modal-head">
        <div>
          <h2>试用记录</h2>
          <a class="modal-repo" href="${entry.html_url}" target="_blank" rel="noopener">${entry.full_name}</a>
        </div>
        <button type="button" class="modal-x" aria-label="关闭">×</button>
      </header>

      <label class="field">
        <span>安装 / 运行方式 <b>*</b></span>
        <input name="install" value="" placeholder="如 npm i xxx / pip install xxx" />
      </label>

      <fieldset class="field">
        <legend>是否跑通 <b>*</b></legend>
        <div class="seg" name="worked">
          ${WORKED_OPTS.map((o) => `<button type="button" class="seg-btn" data-v="${o.value}">${o.label}</button>`).join('')}
        </div>
      </fieldset>

      <label class="field" id="blocker-field" hidden>
        <span>卡点 / 阻塞 <b>*</b></span>
        <textarea name="blocker" rows="2" placeholder="卡在哪一步？报错、环境、文档问题…"></textarea>
      </label>

      <div class="field-row">
        <label class="field">
          <span>上手时长（分钟）</span>
          <input name="minutes" type="number" min="0" placeholder="如 25" />
        </label>
        <fieldset class="field">
          <legend>评分</legend>
          <div class="stars" name="rating">
            ${[1, 2, 3, 4, 5].map((n) => `<button type="button" class="star" data-v="${n}" aria-label="${n} 星">★</button>`).join('')}
          </div>
        </fieldset>
      </div>

      <fieldset class="field">
        <legend>结论 <b>*</b></legend>
        <div class="seg" name="verdict">
          ${VERDICT_OPTS.map((o) => `<button type="button" class="seg-btn" data-v="${o.value}">${o.label}</button>`).join('')}
        </div>
      </fieldset>

      <label class="field">
        <span>一句话评价</span>
        <textarea name="comment" rows="2" maxlength="140" placeholder="给后来者的一句话（≤140 字）"></textarea>
        <em class="counter" data-counter>0/140</em>
      </label>

      <p class="form-error" hidden></p>
      <footer class="modal-foot">
        <button type="button" class="btn" data-cancel>取消</button>
        <button type="submit" class="btn cta">保存记录</button>
      </footer>
    </form>
  `;
  document.body.append(mask);

  const form = mask.querySelector('form') as HTMLFormElement;
  const state = { worked: '' as Worked | '', verdict: '' as Verdict | '', rating: 0 };
  form.querySelector<HTMLInputElement>('[name="install"]')!.value = defaultCommand;

  const blockerField = form.querySelector<HTMLElement>('#blocker-field')!;
  const errorEl = form.querySelector<HTMLElement>('.form-error')!;

  function setSeg(boxName: 'worked' | 'verdict', value: string): void {
    const box = form.querySelector(`.seg[name="${boxName}"]`)!;
    box.querySelectorAll<HTMLButtonElement>('.seg-btn').forEach((b) => b.classList.toggle('active', b.dataset.v === value));
  }

  form.querySelectorAll<HTMLElement>('.seg[name="worked"] .seg-btn').forEach((b) => {
    b.onclick = () => {
      state.worked = b.dataset.v as Worked;
      setSeg('worked', state.worked);
      blockerField.hidden = state.worked === 'yes';
    };
  });
  form.querySelectorAll<HTMLElement>('.seg[name="verdict"] .seg-btn').forEach((b) => {
    b.onclick = () => {
      state.verdict = b.dataset.v as Verdict;
      setSeg('verdict', state.verdict);
    };
  });
  form.querySelectorAll<HTMLButtonElement>('.star').forEach((b) => {
    b.onclick = () => {
      state.rating = Number(b.dataset.v);
      form.querySelectorAll('.star').forEach((s) => s.classList.toggle('on', Number((s as HTMLElement).dataset.v) <= state.rating));
    };
  });

  const comment = form.querySelector<HTMLTextAreaElement>('[name="comment"]')!;
  comment.oninput = () => {
    form.querySelector('[data-counter]')!.textContent = `${comment.value.length}/140`;
  };

  mask.querySelector<HTMLButtonElement>('.modal-x')!.onclick = closeModal;
  mask.querySelector<HTMLButtonElement>('[data-cancel]')!.onclick = closeModal;
  mask.addEventListener('click', (e) => {
    if (e.target === mask) closeModal();
  });
  document.addEventListener('keydown', escClose, { signal });

  function escClose(e: KeyboardEvent): void {
    if (e.key === 'Escape') closeModal();
  }

  form.onsubmit = async (e) => {
    e.preventDefault();
    const installEl = form.querySelector<HTMLInputElement>('[name="install"]')!;
    const blockerEl = form.querySelector<HTMLTextAreaElement>('[name="blocker"]')!;
    const minutesEl = form.querySelector<HTMLInputElement>('[name="minutes"]')!;
    const blocker = blockerEl.value.trim();
    if (!installEl.value.trim()) return fail('请填写安装/运行方式');
    if (!state.worked) return fail('请选择是否跑通');
    if (state.worked !== 'yes' && !blocker) return fail('未完全跑通时，请填写卡点');
    if (!state.verdict) return fail('请选择结论');
    const minutesRaw = minutesEl.value.trim();
    await addTrylog({
      trylist_id: entry.id,
      project: entry,
      install_method: installEl.value.trim(),
      worked: state.worked,
      blocker,
      minutes: minutesRaw ? Number(minutesRaw) : null,
      verdict: state.verdict,
      comment: comment.value.trim(),
      rating: state.rating,
    });
    closeModal();
    window.dispatchEvent(new CustomEvent('gitnote:toast', { detail: '试用记录已保存，清单标记完成' }));
  };

  function fail(msg: string): void {
    errorEl.textContent = msg;
    errorEl.hidden = false;
  }
}

function closeModal(): void {
  document.querySelector('.modal-mask')?.remove();
  modalAbort?.abort();
  modalAbort = null;
}
