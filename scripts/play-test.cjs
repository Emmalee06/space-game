/**
 * Plays ELYSIUM end to end in a real browser, the way people would:
 * title → START GAME → (solo | host + join) → pick a faction → 2240 arrival →
 * the first council (vouch, vote by click or by typing the answer) → the reveal → ten years
 * later aboard the ship (walk, chat, go to the council, sit) → … → 2550 →
 * the ending and the winner.
 *
 *   node scripts/play-test.cjs [baseUrl] [players=1] [shotsDir] [path]
 *
 * path is the votes every player casts, e.g. "accept,equal,punish" or
 * "reject,compete,destroy". With every seat human (players=5) that is exactly the
 * branch played; with AI seats the AI may outvote you. The script prints the
 * path actually taken, the ending and the winner, and fails on any page error
 * or broken council rule: more than one dialogue box, a decision asked twice,
 * the decision repeated in another menu, or the chat box over a decision.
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
const LABEL = { accept: 'ACCEPT THE ALIENS', reject: 'REJECT THE ALIENS', equal: 'GIVE ALIENS EQUAL', control: 'KEEP ALIENS UNDER', cooperate: 'COOPERATE AND DIVIDE', compete: 'COMPETE FOR DOMINANCE', punish: 'PUNISH THE ATTACKERS', peace: 'PROTECT THE FRAGILE PEACE', unite: 'UNITE', expand: 'ALLOW EXPANSION', negotiate: 'NEGOTIATE', destroy: 'DESTROY THE REBELLION' };
const SAY = { accept: 'I say we let them in. Accept them.', reject: 'Keep them out. We should reject them.', equal: 'Give them equal rights. Same rights as us.', control: 'We need to keep them under control.', cooperate: 'Cooperate. Divide the planets by treaty.', compete: 'Compete. The strongest faction should take it.', punish: 'Punish them. Justice for the attack.', peace: 'Keep the peace. No more conflict.', unite: 'We have to unite and stop them.', expand: 'Allow them to expand. Let it go.', negotiate: 'Negotiate. Talk to the coalition.', destroy: 'Destroy the rebellion. Crush it.' };
/** What a player types into the voting box instead of clicking (plain words, not the label). */
const TYPE = { accept: 'let them in', reject: 'send them away', equal: 'equal rights', control: 'keep them under control', cooperate: 'cooperate', compete: 'compete', punish: 'punish them', peace: 'keep the peace', unite: 'unite', expand: 'allow expansion', negotiate: 'negotiate', destroy: 'destroy it' };
const QUESTIONS = /How should|What does the council/;
const TASK_SPOTS = [['bridge', 292]];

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
  let lastPhase = '', steps = 0, chatted = new Set(), vouched = new Set(), tasked = new Set();
  const asked = new Map(); // phase → how many times the decision was put to this player
  const bad = (msg) => { log('BUG:', msg); P.errors.push(msg); };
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
        // a decision box seen for the first time (so one box read twice is not counted as two)
        fresh: (() => { const b = document.querySelector('.choices'); if (!b || b.dataset.seen) return false; b.dataset.seen = '1'; return true; })(),
        knob: (() => { const k = document.querySelector('.knob'); return k && !k.disabled ? k.textContent : null; })(),
        more: !!document.querySelector('.more.show'),
        typing: !!document.querySelector('.line, .caption') && !document.querySelector('.more.show'),
        chatOpen: !!document.querySelector('.chat-in:not(.hidden)'),
        again: !!document.querySelector('.truths .btn'),
        winner: document.querySelector('.win-name')?.textContent ?? '',
        area: v?.ship.area,
        boxes: document.querySelector('.console')?.childElementCount ?? 0,
        typedBox: !!document.querySelector('.choice-input:not([disabled])'),
        outcome: (() => { const p = s?.path ?? {}; return p.second === 'equal' ? 1 : p.second === 'control' ? 2 : p.second === 'cooperate' ? 3 : p.second === 'compete' ? 4 : 0; })(),
        tasks: s?.tasks?.[v?.room.myFaction] ?? [],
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
    if (st.boxes > 1) bad(`${st.boxes} dialogue boxes at once in ${st.phase}`);
    if (st.chatOpen && st.choices.length) bad(`chat box open over a choice in ${st.phase}`);
    if (st.choices.length && !QUESTIONS.test(st.prompt) && want.some((w) => LABEL[w] && st.choices.some((c) => c.toUpperCase().includes(LABEL[w]) && !/catches your eye/.test(st.prompt)))) bad(`decision options repeated outside the vote: "${st.prompt}"`);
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
      if (/^Before the vote|^Anything else before/.test(st.prompt)) {
        if (idx === 0 && !vouched.has(key)) { vouched.add(key); n = 0; }
        else n = st.choices.length - 1;
      } else if (/^Vouch for|^Cast doubt on/.test(st.prompt)) n = 0;
      else if (/catches your eye/.test(st.prompt)) n = 0;
      else if (/^(CHART|POWER|SEED)/.test(st.prompt)) n = 0;
      else if (QUESTIONS.test(st.prompt)) {
        if (st.fresh) asked.set(key, (asked.get(key) ?? 0) + 1);
        if (asked.get(key) > 1) bad(`the decision was asked twice in ${key}`);
        await shot(p, `p${idx}-${st.phase}-vote`);
        if (idx % 2 === 1 && st.typedBox) {
          // Type the answer and press Enter: that alone must register the vote.
          const text = TYPE[want[st.step - 1]] ?? '1';
          await p.fill('.choice-input', text);
          await p.press('.choice-input', 'Enter');
          log('typed vote', JSON.stringify(text));
          await sleep(900);
          const voted = await p.evaluate(() => { const v = window.elysiumView; return v.room.state.voted.includes(v.room.myFaction); });
          if (!voted) bad(`typed vote "${text}" did not register`);
          continue;
        }
        n = voteFor(st.step, st.choices);
      }
      log('choose', JSON.stringify(st.prompt.slice(0, 50)), '→', st.choices[n]?.slice(0, 60));
      if (st.fresh) await sleep(300); // the box takes keys a moment after it opens
      await p.keyboard.press(`Digit${n + 1}`);
      await sleep(500);
      continue;
    }
    if (st.knob && /CONTINUE|SKIP|LATER|THE ENDING/.test(st.knob)) { log('knob', st.knob); await p.click('.knob'); await sleep(600); continue; }
    if (st.more || st.typing) { await p.mouse.click(640, 300); await sleep(st.typing ? 150 : 250); continue; }
    if (st.phase.startsWith('explore') && st.current === 'ship' && !st.busy) {
      if (st.outcome === 3 && st.step === 3 && idx === 0 && !tasked.has(st.phase)) {
        // Outcome 3: go and earn some territory at the helm.
        tasked.add(st.phase);
        const [area, x] = TASK_SPOTS[0];
        await p.evaluate(([a, x]) => window.elysiumView.ship.place(a, x, 'u'), [area, x]);
        await sleep(700);
        await p.keyboard.press('KeyE');
        log('task at', area);
        await sleep(600);
        continue;
      }
      if (tasked.size && !marks.task && st.tasks.length) { marks.task = 1; log('territory earned:', st.tasks.join(', ')); }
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
