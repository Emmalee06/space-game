// Three separate browser players play a whole game of ELYSIUM over MQTT,
// through the real UI. One of them drops out mid-game and rejoins.
//
// Needs: the dev server (npm run dev) and the local relay (npm run relay:local).
// Then: npm run test:mp [outDir]
const { chromium } = require('playwright');
const fs = require('fs');
const OUT = process.argv[2] || 'test-results/mp';
const BASE = (process.env.ELYSIUM_URL || 'http://localhost:5173/') + '?broker=ws://localhost:8899';
fs.mkdirSync(OUT, { recursive: true });

const log = [];
const say = (...a) => { const l = a.join(' '); log.push(l); console.log(l); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function open(browser, name) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => say(name, 'PAGE ERROR', e.message));
  p.on('console', (m) => m.type() === 'error' && !/WebSocket|ERR_CONNECTION/.test(m.text()) && say(name, 'console', m.text()));
  p.on('dialog', (d) => d.accept());
  await p.goto(BASE);
  await p.waitForTimeout(1000);
  await p.fill('.name-in', name);
  return p;
}

const state = (p) => p.evaluate(() => { const r = window.__elysium?.room; return r?.state ? JSON.parse(JSON.stringify({ s: r.state, priv: r.priv, id: r.id })) : null; });
const phaseOf = (st) => (st ? st.s.phase.kind + (st.s.phase.era ? ':' + st.s.phase.era : '') : 'lobby');
const send = (p, action) => p.evaluate((a) => window.__elysium.room.send(a), action);

/** One automated delegate: plays through the UI, phase by phase. */
async function agent(p, name, opts) {
  let shots = 0;
  const snap = async (n) => p.screenshot({ path: `${OUT}/${name}-${String(shots++).padStart(2, '0')}-${n}.png` });
  const seen = new Set();
  const t0 = Date.now();
  while (Date.now() - t0 < 360_000) {
    await sleep(300);
    const st = await state(p).catch(() => null);
    const ph = phaseOf(st);
    if (!st) {
      // lobby: pick a delegate, host starts when everyone has picked
      if (await p.$('.card:not(.taken):not(.mine)') && !(await p.$('.card.mine'))) await p.click(`.card >> nth=${opts.card}`).catch(() => {});
      if (opts.host && (await p.textContent('.knob-label').catch(() => '')) === 'START' && opts.canStart()) { await snap('lobby'); await p.click('.knob'); say(name, 'started the game'); }
      continue;
    }
    const first = !seen.has(ph);
    seen.add(ph);
    if (first) say(name, '→', ph, `pp=${st.s.players.find((x) => x.id === st.id).pp}`, `players=${st.s.players.length}`);
    const ready = st.s.ready.includes(st.id);
    if (await p.$('.gift-reveal:not(.out)')) await p.click('.gift-reveal').catch(() => {});
    switch (st.s.phase.kind) {
      case 'intro': case 'verdict':
        await p.mouse.click(640, 90).catch(() => {});
        if (first) await sleep(1500), await snap(ph);
        break;
      case 'explore': {
        if (first) {
          await sleep(2500);
          if (await p.$('.gift-reveal')) { await snap('gift'); await p.click('.gift-reveal'); }
          await sleep(900);
          await snap(ph);
          // Walk to the holo-table / claims map and use it (through the UI).
          const box = await p.evaluate(() => { const r = document.querySelector('.stage-overlay').getBoundingClientRect(); return { x: r.left, y: r.top, s: r.width / 480 }; });
          await p.mouse.click(box.x + 400 * box.s, box.y + 100 * box.s); // the Charter
          await sleep(4000);
          for (let i = 0; i < 4; i++) { await p.keyboard.press('Space'); await sleep(400); }
          // Talk in the chat
          await p.keyboard.press('KeyT');
          await p.keyboard.type(opts.line[st.s.phase.era - 1]);
          await p.keyboard.press('Enter');
          await sleep(400);
          await p.keyboard.press('Escape');
          p = (await opts.explore?.(p, st)) ?? p;
          await sleep(1500);
          await snap(ph + '-done');
        }
        if (!ready && !opts.holdExplore?.()) await p.click('.knob').catch(() => {});
        break;
      }
      case 'council': {
        if (st.priv?.myVote) break;
        await sleep(1500);
        await snap(ph);
        const want = opts.vote[st.s.phase.era - 1];
        await p.click(`.vopt >> nth=${want}`).catch(() => {});
        await sleep(400);
        // Persuasion test: change our mind after a lean.
        if (opts.switchVote && st.s.phase.era === 1) { await sleep(1500); await p.click(`.vopt >> nth=${1 - want}`).catch(() => {}); }
        await p.click('.vpts .mini:has-text("ALL")').catch(() => {});
        await p.click('.cast').catch(() => {});
        await sleep(600);
        break;
      }
      case 'final': {
        if (st.priv?.myFinal) break;
        if (await p.$('.vopt')) {
          await snap(ph);
          await p.click(`.vopt >> nth=${opts.final}`);
          await p.click('.cast');
        } else await p.mouse.click(640, 90).catch(() => {});
        break;
      }
      case 'ending':
        await sleep(3500); await snap('ending-world');
        await p.mouse.click(640, 90); await sleep(6000); await snap('ending-personal');
        await p.mouse.click(640, 90); await sleep(1500); await snap('ending-board');
        return st;
    }
  }
  return 'timeout';
}

(async () => {
  const browser = await chromium.launch();
  const host = await open(browser, 'Ada');
  await host.click('text=HOST A ROOM');
  await host.waitForSelector('.big-code', { timeout: 20000 });
  const code = (await host.textContent('.big-code')).trim();
  say('room', code);
  const g1 = await open(browser, 'Bo');
  await g1.fill('.code-in', code); await g1.click('button:has-text("JOIN")');
  const g2 = await open(browser, 'Cy');
  await g2.fill('.code-in', code); await g2.click('button:has-text("JOIN")');

  let picked = 0;
  const canStart = () => picked >= 3;
  const watchPick = setInterval(async () => { picked = await host.evaluate(() => window.elysium && document.querySelectorAll('.pl').length && [...document.querySelectorAll('.pl')].filter((x) => !/choosing/.test(x.textContent)).length).catch(() => 0); }, 500);

  // Cy (Nix) closes the tab in era 2 and comes back with REJOIN, while the others keep playing.
  const rejoin = async (p, st) => {
    const ppBefore = st.s.players.find((x) => x.id === st.id).pp;
    const ctx = p.context();
    await p.close();
    say('Cy', 'closed the tab with', ppBefore, 'PP');
    await sleep(12000); // long enough to show as OFFLINE for the others
    await ctx.pages()[0]?.close().catch(() => {});
    const np = await ctx.newPage();
    np.on('dialog', (d) => d.accept());
    np.on('pageerror', (e) => say('Cy', 'PAGE ERROR', e.message));
    await np.goto(BASE);
    await np.waitForTimeout(1500);
    await np.screenshot({ path: `${OUT}/Cy-rejoin-title.png` });
    await np.click('button.rejoin');
    await np.waitForFunction(() => window.__elysium?.room?.state, null, { timeout: 30000 });
    await np.waitForTimeout(1500);
    const after = await state(np);
    const ppAfter = after.s.players.find((x) => x.id === after.id).pp;
    say('Cy', 'rejoined:', phaseOf(after), 'same seat:', after.id === st.id, 'pp', ppAfter, ppAfter >= ppBefore ? '(kept)' : '(LOST!)');
    if (after.id !== st.id || ppAfter < ppBefore) process.exitCode = 1;
    await np.screenshot({ path: `${OUT}/Cy-rejoined.png` });
    return np;
  };
  const results = await Promise.all([
    agent(host, 'Ada', { host: true, card: 0, canStart, vote: [0, 0], final: 0, line: ['Welcome, everyone. I think we should help them because they are refugees.', 'Equal rights would keep the peace, I believe.'],
      explore: async (p, st) => {
        if (st.s.phase.era === 1) { const bo = st.s.players.find((x) => x.name === 'Bo'); await send(p, { type: 'ally', op: 'offer', with: bo.id }); }
        else { await sleep(5000); await p.screenshot({ path: `${OUT}/Ada-sees-cy-offline.png` }); }
      } }),
    agent(g1, 'Bo', { card: 1, canStart, vote: [0, 0], final: 0, line: ['Agreed. What do the others think?', 'Maybe we should compromise and protect both sides.'],
      explore: async (p, st) => { if (st.s.phase.era === 1) { await sleep(2000); const ada = st.s.players.find((x) => x.name === 'Ada'); await send(p, { type: 'ally', op: 'accept', with: ada.id }); } } }),
    agent(g2, 'Cy', { card: 2, canStart, vote: [1, 1], final: 1, switchVote: true, line: ['I disagree. We should keep the border closed.', 'Control is safer.'],
      explore: async (p, st) => {
        // Nix tries the pickpocket gift on Ada (both start in the hall).
        const ada = st.s.players.find((x) => x.name === 'Ada');
        await send(p, { type: 'steal', target: ada.id });
        if (st.s.phase.era === 2) return rejoin(p, st);
      } }),
  ]);
  clearInterval(watchPick);
  const cyResult = results[2];
  const final = [results[0], results[1], cyResult];
  const ok = final.every((r) => r && r.s && r.s.phase.kind === 'ending');
  if (ok) {
    const s = final[0].s;
    say('players seated:', s.players.map((p) => `${p.name}/${p.char}`).join(', '), '(no bots:', s.players.length === 3, ')');
    say('councils:', s.councils.map((c) => `${c.era}:${c.winner} ${JSON.stringify(c.totals)}${c.tiebreak ? ' TIE→' + c.tiebreak.rule : ''}`).join(' | '));
    say('outcome:', s.result.name, 'alliances:', JSON.stringify(s.result.alliances));
    for (const r of final) { const me = r.s.players.find((x) => x.id === r.id); say(me.name, 'ending:', r.s.result.endings[r.id].title, `pp=${me.pp} influence=${me.earned}`); }
    const same = final.every((r) => r.s.result.outcome === s.result.outcome);
    say('everyone saw the same outcome:', same);
    if (!same || s.players.length !== 3) process.exitCode = 1;
  } else { say('FAILED', JSON.stringify(final.map((r) => (typeof r === 'string' ? r : phaseOf(r))))); process.exitCode = 1; }
  fs.writeFileSync(`${OUT}/log.txt`, log.join('\n'));
  await browser.close();
})();
