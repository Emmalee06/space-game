/**
 * Plays ELYSIUM end to end in a real browser, the way people would:
 * title → START GAME → (solo | host + join) → pick a faction → 2240 arrival →
 * the first council (speak, type in the chat, vote) → the reveal → ten years
 * later aboard the ship (walk, chat, go to the council, sit) → … → 2550 →
 * the ending and the winner.
 *
 *   node scripts/play-test.cjs [baseUrl] [players=1] [shotsDir] [path]
 *
 * path is the votes every player casts, e.g. "accept,equal,punish" or
 * "reject,compete". With every seat human (players=5) that is exactly the
 * branch played; with AI seats the AI may outvote you. The script prints the
 * path actually taken, the ending and the winner, and fails on any page error.
 *
 * With players > 1 it uses ?net=local (BroadcastChannel between tabs of one
 * browser), or pass a URL with ?broker=ws://localhost:8899 for the local relay.
 */
const { chromium } = require('playwright');

const base = process.argv[2] || 'http://localhost:5173/';
const players = +(process.argv[3] || 1);
const shots = process.argv[4] || '';
const want = (process.argv[5] || 'accept,equal,punish').split(',');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const FACTIONS = ['concord', 'vanta', 'halcyon', 'freehold', 'archive'];
const LABEL = { accept: 'ACCEPT THE ALIENS', reject: 'REJECT THE ALIENS', equal: 'GIVE ALIENS EQUAL', control: 'KEEP ALIENS UNDER', cooperate: 'COOPERATE AND DIVIDE', compete: 'COMPETE FOR DOMINANCE', punish: 'PUNISH THE ATTACKERS', peace: 'PROTECT THE FRAGILE PEACE' };
const SAY = { accept: 'I say we let them in. Accept them.', reject: 'Keep them out. We should reject them.', equal: 'Give them equal rights. Same rights as us.', control: 'We need to keep them under control.', cooperate: 'Cooperate. Divide the planets by treaty.', compete: 'Compete. The strongest faction should take it.', punish: 'Punish them. Justice for the attack.', peace: 'Keep the peace. No more conflict.' };

async function shot(p, name) { if (shots) await p.screenshot({ path: `${shots}/${name}.png` }); }

async function player(browser, i, code) {
  const ctx = base.includes('broker=') ? await browser.newContext({ viewport: { width: 1280, height: 720 } }) : browser.contexts()[0] ?? await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const p = await ctx.newPage();
  await p.setViewportSize({ width: 1280, height: 720 });
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  const log = (...a) => console.log(`[p${i}]`, ...a);
  const net = players > 1 && !base.includes('broker=') ? (base.includes('?') ? '&net=local' : '?net=local') : '';
  await p.goto(base + net);
  await sleep(1200);
  await p.click('.btn.start');
  await sleep(400);
  await p.fill('.name-in', `Tester${i}`);
  if (players === 1) await p.click('text=PLAY SOLO');
  else if (i === 0) await p.click('text=CREATE A ROOM');
  else { await p.fill('.code-in', code); await p.click('.join-wrap .btn'); }
  await sleep(1500);
  let myCode = code;
  if (players > 1 && i === 0) myCode = await p.textContent('.big-code');
  await p.click(`.card:nth-child(${i + 1})`);
  await sleep(600);
  return { p, errors, log, code: myCode };
}

/** Which vote this player casts at a step: the wanted path, or (for odd players, sometimes) the other side. */
function voteFor(step, choices) {
  const target = want[step - 1];
  const n = choices.findIndex((c) => target && c.includes(LABEL[target]));
  return n >= 0 ? n : 0;
}

async function drive(P, idx, done) {
  const { p, log } = P;
  let lastPhase = '', steps = 0, chatted = new Set(), argued = new Set(), worded = new Set();
  const t0 = Date.now();
  const marks = {};
  while (!done.flags[idx] && steps++ < 6000) {
    const st = await p.evaluate(() => {
      const v = window.elysiumView;
      const s = v?.room.state;
      return {
        phase: s ? s.phase.kind + (s.phase.step ?? '') : 'none',
        step: s?.phase.step ?? 1,
        current: v?.current, busy: v?.busy,
        choices: [...document.querySelectorAll('.choice')].map((b) => b.textContent),
        prompt: document.querySelector('.choices-prompt')?.textContent ?? '',
        knob: (() => { const k = document.querySelector('.knob'); return k && !k.disabled ? k.textContent : null; })(),
        more: !!document.querySelector('.more.show'),
        typing: !!document.querySelector('.line, .caption') && !document.querySelector('.more.show'),
        chatOpen: !!document.querySelector('.chat-in:not(.hidden)'),
        again: !!document.querySelector('.truths .btn'),
        winner: document.querySelector('.win-name')?.textContent ?? '',
        area: v?.ship.area,
      };
    }).catch(() => null);
    if (!st) { await sleep(300); continue; }
    if (st.phase !== lastPhase) { log('phase', st.phase, `${Math.round((Date.now() - t0) / 1000)}s`); marks[st.phase] = Date.now() - t0; lastPhase = st.phase; await shot(p, `p${idx}-${st.phase}`); }
    if (st.winner && !marks.winner) { marks.winner = 1; log('WINNER:', st.winner); await shot(p, `p${idx}-winner`); }
    if (st.again) {
      const end = await p.evaluate(() => ({ path: window.elysiumView.room.state.path, ending: document.querySelector('.end-kicker:last-of-type')?.textContent }));
      log('reached the end', JSON.stringify(end.path), end.ending);
      await shot(p, `p${idx}-end`);
      P.path = end.path; P.time = Math.round((Date.now() - t0) / 1000);
      done.flags[idx] = true; break;
    }
    if (st.chatOpen) {
      const step = st.step;
      await p.keyboard.type(SAY[want[step - 1]] ?? 'Hello, everyone.');
      await p.keyboard.press('Enter');
      log('chat (in council):', SAY[want[step - 1]]);
      await sleep(400);
      continue;
    }
    if (st.choices.length) {
      let n = st.choices.length - 1;
      const key = st.phase;
      if (/floor is yours|Anything else/.test(st.prompt)) {
        if (idx === 0 && !argued.has(key)) { argued.add(key); n = Math.max(0, st.choices.findIndex((c) => c.includes(LABEL[want[st.step - 1]]?.toLowerCase() ?? '@'))); }
        else if (idx === 1 && !worded.has(key)) { worded.add(key); n = st.choices.findIndex((c) => /own words/.test(c)); }
        else n = st.choices.length - 1;
      } else if (/catches your eye/.test(st.prompt)) n = 0;
      else if (/How should|What does the council/.test(st.prompt)) { n = voteFor(st.step, st.choices); await shot(p, `p${idx}-${st.phase}-vote`); }
      log('choose', JSON.stringify(st.prompt.slice(0, 50)), '→', st.choices[n]?.slice(0, 60));
      await p.keyboard.press(`Digit${n + 1}`);
      await sleep(500);
      continue;
    }
    if (st.knob && /CONTINUE|SKIP|LATER|THE ENDING/.test(st.knob)) { log('knob', st.knob); await p.click('.knob'); await sleep(600); continue; }
    if (st.more || st.typing) { await p.mouse.click(640, 300); await sleep(st.typing ? 150 : 250); continue; }
    if (st.phase.startsWith('explore') && st.current === 'ship' && !st.busy) {
      if (!chatted.has(st.phase)) {
        chatted.add(st.phase);
        await shot(p, `p${idx}-${st.phase}-aboard`);
        // walk a little, then speak up in the halls
        await p.keyboard.down('KeyA'); await sleep(500); await p.keyboard.up('KeyA');
        if (idx === 0 || idx === 2) {
          await p.keyboard.press('KeyT'); await sleep(200);
          await p.keyboard.type(SAY[want[st.step - 1]] ?? 'Whatever happens, I am going to the chamber.');
          await p.keyboard.press('Enter');
          log('chat (aboard)');
          await sleep(1200);
          await shot(p, `p${idx}-${st.phase}-chat`);
        }
        continue;
      }
      if (st.knob === 'GO TO THE COUNCIL' || st.knob === 'TAKE YOUR SEAT') { log('knob', st.knob); await p.click('.knob'); await sleep(900); continue; }
      await sleep(400);
      continue;
    }
    await p.mouse.click(640, 300).catch(() => {});
    await sleep(400);
  }
}

(async () => {
  const browser = await chromium.launch();
  const ps = [];
  ps.push(await player(browser, 0, ''));
  for (let i = 1; i < players; i++) ps.push(await player(browser, i, ps[0].code));
  if (players > 1) {
    // START lights up once every player in the lobby has picked a faction.
    for (let i = 0; i < 60 && !(await ps[0].p.$('.knob:not([disabled])')); i++) await sleep(500);
    if (!(await ps[0].p.$('.knob:not([disabled])'))) { console.log('lobby never filled:', await ps[0].p.textContent('.console')); process.exit(1); }
    await ps[0].p.click('.knob');
  }
  const done = { flags: ps.map(() => false) };
  const t0 = Date.now();
  await Promise.all(ps.map((P, i) => drive(P, i, done)));
  console.log(`finished in ${Math.round((Date.now() - t0) / 1000)}s; path ${JSON.stringify(ps[0].path)}`);
  let bad = 0;
  for (const [i, P] of ps.entries()) { if (P.errors.length) { bad++; console.log(`[p${i}] errors:`, P.errors.slice(0, 10)); } }
  await browser.close();
  process.exit(done.flags.every(Boolean) && !bad ? 0 : 1);
})();
