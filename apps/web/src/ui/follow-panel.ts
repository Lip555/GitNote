import { builtinGroups, resolveCustomTag } from '../data/categories';
import { getFollowTags, setFollowTags, type FollowTag } from '../settings';

/**
 * 「我关注的」标签面板（F1）：
 * 上半 = 内置标签库勾选，下半 = 自定义输入；改动即时写入本机设置。
 */

function toast(msg: string): void {
  window.dispatchEvent(new CustomEvent('gitnote:toast', { detail: msg }));
}

function customId(): string {
  return `c:${Date.now().toString(36)}`;
}

export function openFollowPanel(onChange: () => void): void {
  const tags = [...getFollowTags()];
  const mask = document.createElement('div');
  mask.className = 'modal-mask';

  const lib = builtinGroups()
    .map(
      (g) => `
      <div class="follow-lib-group">
        <h4>${g.label}</h4>
        <div class="follow-chips">
          ${g.tags
            .map(
              (t) =>
                `<button class="follow-chip" data-builtin="${t.key}" data-topic="${t.topic}" data-label="${t.label}">${t.label}</button>`,
            )
            .join('')}
        </div>
      </div>`,
    )
    .join('');

  mask.innerHTML = `
    <div class="modal follow-modal" role="dialog" aria-modal="true" aria-label="关注标签">
      <div class="modal-head">
        <h2>关注标签</h2>
        <button class="modal-x" data-close aria-label="关闭">×</button>
      </div>
      <p class="follow-hint">勾选想要的标签，或自己加一个。「我关注的」里可随时增减。</p>
      <div class="follow-lib">${lib}</div>
      <div class="follow-custom">
        <input id="follow-input" placeholder="自定义标签，如：独立开发、Rust、效率" maxlength="16" autocomplete="off" />
        <button class="btn cta" id="follow-add">添加</button>
      </div>
      <div class="modal-foot">
        <button class="btn" data-close>完成</button>
      </div>
    </div>`;

  document.body.append(mask);

  const chips = [...mask.querySelectorAll<HTMLButtonElement>('[data-builtin]')];
  const syncChips = (): void => {
    for (const chip of chips) {
      const id = `b:${chip.dataset.builtin}`;
      chip.classList.toggle('on', tags.some((t) => t.id === id));
    }
  };
  syncChips();

  const close = (): void => {
    mask.remove();
    document.removeEventListener('keydown', onKey);
  };
  const onKey = (e: KeyboardEvent): void => {
    if (e.key === 'Escape') close();
  };
  document.addEventListener('keydown', onKey);
  mask.addEventListener('click', (e) => {
    if (e.target === mask || (e.target as HTMLElement).closest('[data-close]')) close();
  });

  for (const chip of chips) {
    chip.addEventListener('click', async () => {
      const id = `b:${chip.dataset.builtin}`;
      const idx = tags.findIndex((t) => t.id === id);
      if (idx >= 0) {
        tags.splice(idx, 1);
      } else {
        tags.push({
          id,
          label: chip.dataset.label!,
          topic: chip.dataset.topic!,
          custom: false,
        });
      }
      syncChips();
      await setFollowTags(tags);
      onChange();
    });
  }

  const input = mask.querySelector<HTMLInputElement>('#follow-input')!;
  const add = async (): Promise<void> => {
    const raw = input.value.trim();
    if (!raw) {
      input.focus();
      return;
    }
    if (tags.some((t) => t.label === raw)) {
      toast('这个标签已经在关注里了');
      return;
    }
    const { topic, keyword } = resolveCustomTag(raw);
    tags.push({ id: customId(), label: raw, topic, keyword, custom: true } satisfies FollowTag);
    input.value = '';
    await setFollowTags(tags);
    toast(`已关注「${raw}」`);
    onChange();
  };
  mask.querySelector('#follow-add')!.addEventListener('click', () => void add());
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      void add();
    }
  });
  input.focus();
}
