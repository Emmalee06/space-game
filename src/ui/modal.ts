import { h, type Child } from './dom';

export interface ModalButton {
  label: string;
  hint?: string;
  primary?: boolean;
  danger?: boolean;
  onClick?: () => void;
}

/** One modal at a time; opening a new one replaces the old. Returns a close fn. */
let current: { el: HTMLElement; close: () => void } | null = null;

export function openModal(opts: { title: string; body: Child; buttons?: ModalButton[]; wide?: boolean; tag?: string; onClose?: () => void }) {
  closeModal();
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    overlay.remove();
    if (current?.el === overlay) current = null;
    opts.onClose?.();
  };
  const buttons = (opts.buttons ?? [{ label: 'Continue', primary: true }]).map((b) =>
    h('button', {
      class: `btn${b.primary ? ' primary' : ''}${b.danger ? ' danger' : ''}${b.hint ? ' choice' : ''}`,
      onClick: () => { close(); b.onClick?.(); },
    }, h('span', null, b.label), b.hint ? h('small', null, b.hint) : null),
  );
  const overlay = h('div', { class: 'modal-overlay' },
    h('div', { class: `modal panel${opts.wide ? ' wide' : ''}`, role: 'dialog', 'aria-modal': 'true' },
      opts.tag ? h('div', { class: 'modal-tag' }, opts.tag) : null,
      h('h2', { class: 'modal-title' }, opts.title),
      h('div', { class: 'modal-body' }, opts.body),
      h('div', { class: `modal-buttons${buttons.some((b) => b.classList.contains('choice')) ? ' column' : ''}` }, buttons),
    ),
  );
  overlay.addEventListener('keydown', (e) => { if (e.key === 'Escape' && buttons.length === 1) close(); });
  document.body.appendChild(overlay);
  current = { el: overlay, close };
  (overlay.querySelector('button') as HTMLButtonElement | null)?.focus();
  return close;
}

export function closeModal() {
  const c = current;
  current = null;
  c?.close();
}
