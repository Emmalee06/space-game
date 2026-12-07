/**
 * Plays ELYSIUM end to end in a real browser, the way a person would:
 * title → START GAME → (solo | host + join) → pick a power → the intro →
 * walk the ship to the Council Chamber and take a seat → speak, vote →
 * the reveal and consequences → four scenarios → the epilogue.
 *
 *   node scripts/play-test.cjs [baseUrl] [players=1] [shotsDir]
 *
 * With players > 1 it uses ?net=local (BroadcastChannel between tabs of one
 * browser), or pass a URL with &broker=ws://localhost:8899 for the local relay.
 */
const { chromium } = require('playwright');

const base = process.argv[2] || 'http://localhost:5173/';
const players = +(process.argv[3] || 1);
const shots = process.argv[4] || '';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const POWERS = ['concord', 'vanta', 'halcyon', 'mirrow', 'drift'];

async function shot(p, name) { if (shots) await p.screenshot({ path: `${shots}/${name}.png` }); }

/** Walk to x in an area by holding keys. */
async function walkTo(p, x, y) {
  for (let i = 0; i < 200; i++) {
    const me = await p.evaluate(() => { const v = window.elysiumView; return v && { x: v.ship.me.x, y: v.ship.me.y, area: v.ship.area }; });
    if (!me) return;
    const dx = x - me.x, dy = (y ?? me.y) - me.y;
    if (Math.abs(dx) < 6 && Math.abs(dy) < 6) break;
    const keys = [];
    if (Math.abs(dx) >= 6) keys.push(dx > 0 ? 'KeyD' : 'KeyA');
    if (Math.abs(dy) >= 6) keys.push(dy > 0 ? 'KeyS' : 'KeyW');
    for (const k of keys) await p.keyboard.down(k);
    await sleep(Math.min(240, Math.max(40, Math.abs(dx) * 6)));
    for (const k of keys) await p.keyboard.up(k);
  }
}

async function goSit(p, log) {
  const area = await p.evaluate(() => window.elysiumView.ship.area);
  if (area === 'concourse') {
    await walkTo(p, 520, 206);
    await p.keyboard.press('KeyE');
    await sleep(900);
  }
  const a2 = await p.evaluate(() => window.elysiumView.ship.area);
  if (a2 !== 'council') { log(`walk: in ${a2}, heading to concourse`); await walkTo(p, a2 === 'bridge' ? 640 : 0); await sleep(900); return; }
  await walkTo(p, 360, 222);
  await p.keyboard.press('KeyE');
  await sleep(400);
}

async function player(browser, i, code) {
  // separate browser contexts (like separate people) over a real relay; one context for ?net=local tabs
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
  await p.click(`.card:nth-child(${POWERS.indexOf(POWERS[i]) + 1})`);
  await sleep(600);
  return { p, errors, log, code: myCode };
}

async function drive(P, idx, done) {
  const { p, log } = P;
  let lastPhase = '', sitTries = 0, steps = 0;
  const said = new Set();
  while (!done.flag && steps++ < 4000) {
    const st = await p.evaluate(() => {
      const v = window.elysiumView;
      const s = v?.room.state;
      return {
        phase: s ? s.phase.kind + (s.phase.era ?? '') : 'none',
        current: v?.current, busy: v?.busy,
        choices: [...document.querySelectorAll('.choice')].map((b) => b.textContent),
        prompt: document.querySelector('.choices-prompt')?.textContent ?? '',
        knob: (() => { const k = document.querySelector('.knob'); return k && !k.disabled ? k.textContent : null; })(),
        more: !!document.querySelector('.more.show'),
        typing: !!document.querySelector('.line, .caption') && !document.querySelector('.more.show'),
        again: !!document.querySelector('.truths .btn'),
        seated: s ? s.seated : [],
      };
    }).catch(() => null);
    if (!st) { await sleep(300); continue; }
    if (st.phase !== lastPhase) { log('phase', st.phase); lastPhase = st.phase; sitTries = 0; await shot(p, `p${idx}-${st.phase}`); }
    if (st.again) { log('reached the end'); await shot(p, `p${idx}-end`); done.flag = true; break; }
    if (st.choices.length) {
      const key = st.prompt + st.choices.join('|');
      let n = 0;
      if (/floor is yours/.test(st.prompt) && idx === 0 && !said.has(st.phase)) { n = 0; said.add(st.phase); }
      else if (/Argue that we/.test(st.prompt)) n = idx % 4;
      else if (/floor is yours|Anything else/.test(st.prompt)) n = st.choices.length - 1;
      else if (/catches your eye/.test(st.prompt)) n = 0;
      else if (st.choices.length === 4) n = (idx + lastPhase.length) % 4;
      else n = st.choices.length - 1;
      log('choose', JSON.stringify(st.prompt.slice(0, 50)), '→', st.choices[n]);
      if (st.phase.startsWith('council') && !said.has('shot' + st.phase)) { said.add('shot' + st.phase); await shot(p, `p${idx}-${st.phase}-choice`); }
      await p.keyboard.press(`Digit${n + 1}`);
      await sleep(500);
      void key;
      continue;
    }
    if (st.knob && /LEAVE THE CHAMBER|CONTINUE|SKIP/.test(st.knob)) { log('knob', st.knob); await p.click('.knob'); await sleep(600); continue; }
    if (st.more || st.typing) { await p.mouse.click(640, 300); await sleep(st.typing ? 150 : 250); continue; }
    if (st.phase.startsWith('explore') && st.current === 'ship' && !st.busy && !(st.knob && /LEAVE SEAT/.test(st.knob))) {
      if (sitTries === 0) await shot(p, `p${idx}-${st.phase}-aboard`);
      if (sitTries++ < 30) await goSit(p, log);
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
  if (players > 1) { await sleep(1500); await ps[0].p.click('.knob'); }
  const done = { flag: false };
  const t0 = Date.now();
  await Promise.all(ps.map((P, i) => drive(P, i, done)));
  console.log(`finished in ${Math.round((Date.now() - t0) / 1000)}s`);
  let bad = 0;
  for (const [i, P] of ps.entries()) { if (P.errors.length) { bad++; console.log(`[p${i}] errors:`, P.errors.slice(0, 10)); } }
  await browser.close();
  process.exit(done.flag && !bad ? 0 : 1);
})();
