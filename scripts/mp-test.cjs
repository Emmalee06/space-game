// Three separate browser players play a full multiplayer game over MQTT.
// Needs: the dev server (npm run dev) and the local relay (npm run relay:local). Then: npm run test:mp
const { chromium } = require('playwright');
const fs = require('fs');
const OUT = process.argv[2] || 'test-results/mp';
const BASE = (process.env.ELYSIUM_URL || 'http://localhost:5173/') + '?broker=ws://localhost:8899';
fs.mkdirSync(OUT, { recursive: true });

async function player(browser, name, role, cardIdx, code, log) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => log.push(name + ' ERR ' + e.message));
  p.on('console', (m) => m.type() === 'error' && log.push(name + ' console ' + m.text()));
  await p.goto(BASE);
  await p.waitForTimeout(1200);
  await p.fill('.name-in', name);
  if (role === 'host') await p.click('text=HOST ROOM');
  else { await p.fill('.code-in', await code); await p.click('button:has-text("JOIN")'); }
  return p;
}

async function run(p, name, cardIdx, isHost, log, shots) {
  let shot = 0;
  const snap = async (n) => { if (shots) await p.screenshot({ path: `${OUT}/${name}-${String(shot++).padStart(2, '0')}-${n}.png` }); };
  // Lobby: pick a power
  for (let i = 0; i < 60; i++) {
    await p.waitForTimeout(500);
    if (await p.$('.card')) { await p.click(`.card >> nth=${cardIdx}`); break; }
  }
  await p.waitForTimeout(1500);
  await snap('lobby');
  const t0 = Date.now();
  let last = '', sawPeers = 0, chatted = false;
  for (let i = 0; i < 3000 && Date.now() - t0 < 900000; i++) {
    await p.waitForTimeout(300);
    if (isHost && await p.$('.lobby')) {
      const lbl = await p.textContent('.knob-label').catch(() => '');
      if (lbl === 'START') { await snap('lobby-ready'); await p.click('.knob'); log.push(name + ' started the game'); }
      continue;
    }
    const info = await p.evaluate(() => {
      const e = window.__elysium; const s = e && e.room && e.room.state; if (!s) return null;
      const v = e.view;
      return { phase: s.phase.kind + (s.phase.era || ''), cur: v.current, busy: v.busy, voted: v.voted, sub: v.submittedLocal, ready: v.readySent, area: v.explore.area, peers: v.explore.avatars.size };
    });
    if (!info) continue;
    sawPeers = Math.max(sawPeers, info.peers);
    if (info.phase !== last) { last = info.phase; log.push(`${name} @${((Date.now() - t0) / 1000).toFixed(0)}s → ${info.phase} (sees ${info.peers} other envoys)`); await p.waitForTimeout(600); await snap(info.phase); }
    if (await p.$('.truths .btn')) { await snap('truths'); log.push(`${name} finished (saw up to ${sawPeers} other players aboard)`); return; }
    if (await p.$('.choices')) {
      const btns = await p.$$('.choice');
      const send = await p.$('.choice:has-text("Transmit")');
      await p.waitForTimeout(200 + Math.random() * 800);
      if (send && Math.random() < 0.6) await send.click().catch(() => {});
      else await btns[(name.length + i) % btns.length].click().catch(() => {});
      continue;
    }
    const knob = await p.$('.knob:not([disabled])');
    if (knob) {
      const lbl = await p.textContent('.knob-label', { timeout: 800 }).catch(() => '');
      if (/LEAVE THE CHAMBER|CONTINUE|SKIP|BACK TO THE SHIP/.test(lbl)) { await p.waitForTimeout(300 + Math.random() * 1200); await p.click('.knob', { timeout: 2000 }).catch(() => {}); continue; }
    }
    if (info.cur === 'ship' && !info.busy) {
      // Go somewhere useful (teleports for speed; walking is covered by the solo playtest).
      if (!chatted && info.peers > 0) { chatted = true; await p.keyboard.press('KeyT'); await p.keyboard.type('hello from ' + name); await p.keyboard.press('Enter'); await p.waitForTimeout(500); await snap('chat'); continue; }
      if (info.phase === 'intro' && !info.ready) { await p.evaluate(() => window.__elysium.view.explore.place('council', 900, 1)); continue; }
      if (info.phase.startsWith('event') && !info.phase.startsWith('event-') && !info.voted) { await p.evaluate(() => window.__elysium.view.explore.place('council', 750, 1)); await p.waitForTimeout(300); await p.keyboard.press('KeyE'); continue; }
      if (info.phase.startsWith('command') && !info.phase.startsWith('command-') && !info.sub) { await p.evaluate(() => window.__elysium.view.explore.place('command', 640, 1)); await p.waitForTimeout(300); await p.keyboard.press('KeyE'); continue; }
      // otherwise wander
      const k = i % 2 ? 'KeyA' : 'KeyD';
      await p.keyboard.down(k); await p.waitForTimeout(400); await p.keyboard.up(k);
      continue;
    }
    if (await p.$('.board, .end-card')) { await p.waitForTimeout(800); await snap('end'); await p.mouse.click(640, 640); continue; }
    await p.mouse.click(640, 640).catch(() => {});
  }
  log.push(name + ' TIMED OUT in ' + last);
}

(async () => {
  const browser = await chromium.launch();
  const log = [];
  const host = await player(browser, 'Ada', 'host', 0, null, log);
  await host.waitForSelector('.big-code', { timeout: 20000 });
  const code = (await host.textContent('.big-code')).trim();
  log.push('room code ' + code);
  const g1 = await player(browser, 'Bo', 'guest', 1, Promise.resolve(code), log);
  const g2 = await player(browser, 'Cy', 'guest', 2, Promise.resolve(code), log);
  await Promise.all([
    run(host, 'Ada', 0, true, log, true),
    run(g1, 'Bo', 1, false, log, true),
    run(g2, 'Cy', 2, false, log, false),
  ]);
  // Verify everyone saw the same final state
  const finals = await Promise.all([host, g1, g2].map((p) => p.evaluate(() => { const s = window.__elysium.room.state; return JSON.stringify({ phase: s.phase.kind, harm: s.harm, tension: s.tension, lattice: s.lattice, credits: Object.fromEntries(Object.entries(s.factions).map(([k, v]) => [k, v.credits])) }); })));
  log.push('final states identical: ' + (finals[0] === finals[1] && finals[1] === finals[2]));
  log.push('final: ' + finals[0]);
  console.log(log.join('\n'));
  await browser.close();
})();
