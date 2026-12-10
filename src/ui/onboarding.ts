import { audio } from '../engine/audio';
import { el } from './dom';

/**
 * Four short cards before the first walk aboard: moving, exploring and
 * Influence, talking, and the Council. Nothing about anyone's hidden gift:
 * those are found, not told. Shown once (and again from HOW TO PLAY).
 */

const SEEN = 'elysium.onboarded.v1';

interface Card { icon: string; title: string; body: string; keys: string }

const CARDS: Card[] = [
  {
    icon: 'walk', title: 'Walk the Elysium',
    body: 'Move with <b>WASD</b> or the <b>arrow keys</b>, or click where you want to go. Hold <b>Shift</b> to hurry. Walk up to people and things and press <b>E</b> to talk or look.',
    keys: '<kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> <span>move</span> <kbd>E</kbd> <span>talk · look</span>',
  },
  {
    icon: 'spark', title: 'Explore, earn Influence',
    body: 'Help the ship\'s strange crew and look closely: hidden things <b>glimmer</b> now and then. Every discovery earns <b>Influence Points (IP)</b>, your weight in the Council. The <b>map</b> (bottom left) shows where you\'ve been, and signs point the way to the Council Chamber.',
    keys: '<kbd>Tab</kbd> <span>journal</span>',
  },
  {
    icon: 'talk', title: 'Talk to the others',
    body: 'Press <b>T</b> or <b>Enter</b> to chat with everyone aboard, <b>Esc</b> to close. New messages fade after a few seconds; open the chat to scroll back through them. Your <b>journal</b> keeps your items, discoveries and the other delegates.',
    keys: '<kbd>T</kbd> <span>or</span> <kbd>Enter</kbd> <span>chat</span>',
  },
  {
    icon: 'council', title: 'The Council',
    body: 'You have <b>two minutes</b> to explore, then the Council convenes wherever you are (or take your seat early and wait). <b>Type your decision</b> in your own words, like "let them in" or "reject them", and stake Influence. Most points wins. Only the Council box counts as a vote: chat never does.',
    keys: '<span>the clock is at the top of the screen</span>',
  },
];

export const onboarded = () => { try { return localStorage.getItem(SEEN) === '1'; } catch { return true; } };

/** Show the cards; resolves when the player is through them (or skips). */
export function onboarding(parent: HTMLElement): Promise<void> {
  return new Promise((resolve) => {
    let i = 0;
    const wrap = el('div', 'onboard-wrap no-advance');
    const card = el('div', 'onboard');
    wrap.appendChild(card);
    parent.appendChild(wrap);
    const finish = () => {
      window.removeEventListener('keydown', key, true);
      try { localStorage.setItem(SEEN, '1'); } catch { /* */ }
      wrap.classList.add('leaving');
      setTimeout(() => { wrap.remove(); resolve(); }, 250);
    };
    const go = (d: number) => {
      i += d;
      if (i >= CARDS.length) { audio.sfx('confirm'); finish(); return; }
      i = Math.max(0, i);
      audio.sfx('select');
      render();
    };
    const render = () => {
      const c = CARDS[i];
      card.innerHTML = `
        <div class="ob-art ob-${c.icon}"><i></i><i></i><i></i></div>
        <div class="ob-step">${i + 1} / ${CARDS.length}</div>
        <div class="ob-title">${c.title}</div>
        <div class="ob-body">${c.body}</div>
        <div class="ob-keys">${c.keys}</div>
        <div class="ob-nav">
          <button class="ob-skip">Skip</button>
          <span class="ob-dots">${CARDS.map((_, k) => `<i class="${k === i ? 'on' : ''}"></i>`).join('')}</span>
          <button class="btn primary ob-next">${i === CARDS.length - 1 ? 'Let\'s go' : 'Next'}</button>
        </div>`;
      card.querySelector('.ob-next')!.addEventListener('click', () => go(1));
      card.querySelector('.ob-skip')!.addEventListener('click', () => { audio.sfx('select'); finish(); });
    };
    const key = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement) return;
      if (['Enter', 'Space', 'ArrowRight', 'KeyE', 'KeyD'].includes(e.code)) go(1);
      else if (['ArrowLeft', 'KeyA'].includes(e.code)) go(-1);
      else if (e.code === 'Escape') finish();
      else return;
      e.preventDefault(); e.stopPropagation();
    };
    window.addEventListener('keydown', key, true);
    render();
  });
}
