/** Minimal hyperscript helper. No framework needed for v1; swap for one if the UI grows. */
export type Child = Node | string | number | null | undefined | false | Child[];

type Props = {
  class?: string;
  style?: string;
  title?: string;
  disabled?: boolean;
  [key: `on${string}`]: ((ev: any) => void) | undefined;
  [key: string]: unknown;
};

export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Props | null = null, ...children: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v as EventListener);
    else if (k === 'class') el.className = String(v);
    else if (k === 'style') el.setAttribute('style', String(v));
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, String(v));
  }
  append(el, children);
  return el;
}

function append(el: Node, children: Child[]) {
  for (const c of children) {
    if (c === null || c === undefined || c === false) continue;
    if (Array.isArray(c)) append(el, c);
    else el.appendChild(c instanceof Node ? c : document.createTextNode(String(c)));
  }
}

/** A horizontal stat bar, pixel style. */
export function bar(value: number, max: number, color: string, opts: { signed?: boolean } = {}) {
  const pct = opts.signed ? ((value + max) / (2 * max)) * 100 : (value / max) * 100;
  return h('div', { class: `bar${opts.signed ? ' signed' : ''}` },
    h('div', { class: 'bar-fill', style: `width:${Math.max(0, Math.min(100, pct))}%;background:${color}` }));
}

export function relationColor(v: number) {
  return v > 30 ? '#9dff7a' : v > 0 ? '#c8f0a0' : v > -30 ? '#ffc94a' : '#ff4a6b';
}

export function relationLabel(v: number) {
  return v > 60 ? 'Allied' : v > 30 ? 'Friendly' : v > 0 ? 'Cordial' : v > -30 ? 'Wary' : v > -60 ? 'Hostile' : 'Enemy';
}
