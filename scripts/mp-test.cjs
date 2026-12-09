/* End-to-end play-test: drives real browsers through a whole game.
 *   node scripts/mp-test.cjs solo    one delegate, offline
 *   node scripts/mp-test.cjs multi   three delegates over the local relay (npm run relay:local);
 *                                     one drops out mid-game and rejoins in a new tab
 * Needs the dev server: npx vite --port 5199   (SHOTS=<dir> saves screenshots)
 */
const { chromium } = require('playwright');
const URL = process.env.URL || 'http://localhost:5199/';
const MODE = process.argv[2] || 'solo';
const SHOTS = process.env.SHOTS;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);

const view = (p) => p.evaluate(() => {
  const v = window.elysiumView; const r = v?.room;
  if (!r?.state) return null;
  const me = r.state.players.find((x) => x.id === r.id);
  return { phase: r.state.phase, ready: r.state.ready.includes(r.id), pp: me?.pp, earned: me?.earned, current: v.current, busy: v.busy, voted: !!r.priv?.myVote, final: r.priv?.myFinal, result: r.state.result?.outcome, id: r.id };
}).catch(() => null);

/** Walk up to one of the crew. */
const visit = (p, key) => p.evaluate((k) => {
  const s = window.elysiumView.ship; const a = s.actors.find((x) => x.key === k);
  if (!a) return false;
  s.place(a.area, Math.round(a.x)); s.me.y = a.y; return true;
}, key);

async function agent(p, name, o) {
  let talked = 0;
  const crew = ['fluffy', 'zib', 'librarian', 'motherboard', 'barber', 'planet', 'kettle'];
  for (let i = 0; i < 2400; i++) {
    if (o.stop?.()) return null;
    if (await p.$('.gift-reveal')) { if (SHOTS) await p.screenshot({ path: `${SHOTS}/${name}-gift.png` }); await p.click('.gift-reveal').catch(() => {}); continue; }
    const v = await view(p);
    if (!v) { await sleep(300); continue; }
    const k = v.phase.kind;
    if (k === 'ending') {
      if (await p.$('.panel.board')) { if (SHOTS) await p.screenshot({ path: `${SHOTS}/${name}-ending.png` }); log(name, 'ENDING', v.result, 'earned', v.earned); return v; }
      await p.keyboard.press('Space'); await sleep(400); continue;
    }
    const choices = await p.$$('.choice');
    if (choices.length) {
      if (SHOTS && !o.tshot) { o.tshot = 1; await p.screenshot({ path: `${SHOTS}/${name}-talk.png` }); }
      await choices[Math.min(choices.length - 1, talked % 3 === 2 ? choices.length - 1 : 0)].click().catch(() => {}); talked++; await sleep(250); continue;
    }
    if (k === 'explore' && v.current === 'ship' && !v.busy && !v.ready) {
      const era = v.phase.era;
      const n = o[`t${era}`] ?? 0;
      if (n < (o.talks ?? 3)) {
        o[`t${era}`] = n + 1;
        if (await visit(p, crew[(n + era) % crew.length])) { await sleep(600); await p.keyboard.press('KeyE'); await sleep(400); }
        continue;
      }
      if (SHOTS && era === 1 && !o.shot) { o.shot = 1; await p.screenshot({ path: `${SHOTS}/${name}-ship.png` }); }
      await p.click('.knob').catch(() => {}); await sleep(700); await p.click('.knob').catch(() => {}); log(name, `seated (era ${era}) pp=${v.pp}`); await sleep(800);
      continue;
    }
    if (k === 'council' && !v.voted && (await p.$('.vote-panel'))) {
      await p.click(`.vopt >> nth=${o.pick ?? 0}`).catch(() => {}); await sleep(200);
      await p.click('.vpts .mini:has-text("ALL")').catch(() => {});
      if (SHOTS && !o.cshot) { o.cshot = 1; await p.screenshot({ path: `${SHOTS}/${name}-council.png` }); }
      await p.click('.vote-panel .btn.primary').catch(() => {}); log(name, 'voted'); await sleep(500); continue;
    }
    if (k === 'final' && !v.final && (await p.$('.vote-panel.final'))) {
      await p.click(`.vopt >> nth=${o.fin ?? 0}`).catch(() => {}); await sleep(200);
      await p.click('.vote-panel .btn.primary').catch(() => {}); log(name, 'final decision'); await sleep(500); continue;
    }
    if (k === 'verdict' && SHOTS && !o[`v${v.phase.era}`] && (await p.$('.result-banner'))) { o[`v${v.phase.era}`] = 1; await p.screenshot({ path: `${SHOTS}/${name}-verdict${v.phase.era}.png` }); }
    if (!v.ready || k === 'verdict' || k === 'intro') await p.keyboard.press('Space');
    await sleep(350);
  }
  throw new Error(`${name} never reached the ending`);
}

async function openPage(b) {
  const ctx = await b.newContext({ viewport: { width: 1280, height: 720 } });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => log('PAGEERROR', e.message));
  return p;
}

async function boot(p, q = '') {
  await p.goto(URL + q);
  await p.click('.btn.start');
  await sleep(300);
}

(async () => {
  const b = await chromium.launch();
  if (MODE === 'solo') {
    const p = await openPage(b);
    await boot(p);
    await p.click('text=PLAY SOLO');
    await p.click('.card >> nth=3');
    await sleep(300);
    if (SHOTS) await p.screenshot({ path: `${SHOTS}/solo-pick.png` });
    await p.click('.knob');
    const r = await agent(p, 'solo', { talks: 4 });
    if (!r?.result) throw new Error('no result');
    log('SOLO OK');
  } else {
    const q = '?broker=ws://localhost:8899';
    const host = await openPage(b);
    await boot(host, q);
    await host.click('text=CREATE A ROOM');
    await host.waitForSelector('.big-code');
    const code = (await host.textContent('.big-code')).trim();
    await host.click('.card >> nth=0');
    const guests = [];
    for (const [i, n] of [[1, 'bea'], [4, 'cy']]) {
      const g = await openPage(b);
      await g.goto(URL + q); await g.click('.btn.start'); await sleep(200);
      await g.fill('.name-in', n); await g.fill('.code-in', code); await g.click('button:has-text("JOIN")');
      await g.waitForSelector('.card'); await sleep(800);
      await g.click(`.card >> nth=${i}`);
      guests.push(g);
    }
    for (let i = 0; i < 40; i++) { if ((await host.textContent('.knob-label').catch(() => '')) === 'START') break; await sleep(300); }
    await host.click('.knob');
    log('started', code);
    let cyGone = false;
    const a = agent(host, 'host', { pick: 0, fin: 0 });
    const c = agent(guests[1], 'cy', { pick: 0, fin: 0, stop: () => cyGone });
    // Cy leaves at the start of era 2 and rejoins in a fresh tab.
    const cy2 = (async () => {
      for (;;) { const v = await view(guests[1]); if (v?.phase.kind === 'explore' && v.phase.era === 2) break; await sleep(400); }
      const before = await view(guests[1]);
      cyGone = true; await sleep(900);
      const np = await guests[1].context().newPage();
      np.on('pageerror', (e) => log('PAGEERROR', e.message));
      await guests[1].close();
      log('cy dropped (pp', before.pp, ') and rejoins');
      await np.goto(URL + q); await np.click('.btn.start'); await sleep(300);
      await np.click('button.rejoin');
      let after = null;
      for (let i = 0; i < 30 && !after; i++) { await sleep(500); after = await view(np); }
      log('cy rejoined: same seat', after?.id === before.id, 'pp', after?.pp);
      if (after?.id !== before.id || after?.pp !== before.pp) throw new Error('rejoin lost progress');
      return agent(np, 'cy2', { pick: 0, fin: 0 });
    })();
    const all = await Promise.all([a, agent(guests[0], 'bea', { pick: 1, fin: 1 }), cy2, c]);
    const r = all.filter(Boolean).map((x) => x.result);
    log('results', r);
    if (r.length !== 3 || new Set(r).size !== 1) throw new Error('clients disagree');
    log('MULTI OK');
  }
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
