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
  let last = '';
  for (let i = 0; i < 1500 && Date.now() - t0 < 420000; i++) {
    await p.waitForTimeout(350);
    if (isHost && await p.$('.lobby')) {
      const lbl = await p.textContent('.knob-label').catch(() => '');
      if (lbl === 'START') { await snap('lobby-ready'); await p.click('.knob'); log.push(name + ' started the game'); }
      continue;
    }
    const info = await p.evaluate(() => { const r = window.__elysium && window.__elysium.room; const s = r && r.state; return s ? { phase: s.phase.kind + (s.phase.era || ''), sub: s.submitted.length } : null; });
    if (!info) continue;
    if (info.phase !== last) { last = info.phase; log.push(`${name} @${((Date.now() - t0) / 1000).toFixed(0)}s → ${info.phase}`); await p.waitForTimeout(800); await snap(info.phase); }
    if (await p.$('.truths .btn')) { await snap('truths'); log.push(name + ' finished'); return; }
    if (await p.$('.choices')) { const btns = await p.$$('.choice'); const pick = (name.length + i) % btns.length; await p.waitForTimeout(300 + Math.random() * 1500); await btns[pick].click().catch(() => {}); continue; }
    if (info.phase.startsWith('command') && !info.phase.startsWith('command-') && await p.$('.order-btn:not([disabled])')) {
      const btn = await p.$('.order-btn:not([disabled]):has-text("EXPAND")');
      if (btn) {
        await btn.click(); await p.waitForTimeout(250);
        const pos = await p.evaluate(() => { const v = window.__elysium.view; const t = v.scenes.get('map').ui.targets; const id = t[t.length - 1]; const n = window.__elysium.room.state.nodes[id]; return n ? { x: n.x, y: n.y } : null; });
        if (pos) { const bb = await (await p.$('.stage-overlay')).boundingBox(); await p.mouse.click(bb.x + (pos.x / 480) * bb.width, bb.y + (pos.y / 270) * bb.height); }
      }
      // Diplomacy chatter
      const chat = await p.$('.chatbar .mini');
      if (chat && Math.random() < 0.6) await chat.click().catch(() => {});
      await p.waitForTimeout(400);
      await snap(info.phase + '-orders');
      await p.click('.knob', { timeout: 2000 }).catch(() => {});
      continue;
    }
    if (await p.$('.board, .end-card')) { await p.waitForTimeout(800); await snap('end'); await p.mouse.click(640, 640); continue; }
    if (await p.$('.knob:not([disabled])')) {
      const lbl = await p.textContent('.knob-label', { timeout: 800 }).catch(() => '');
      if (lbl === 'CONTINUE' || lbl === 'SKIP') { await p.waitForTimeout(500 + Math.random() * 1500); await p.click('.knob', { timeout: 2000 }).catch(() => {}); continue; }
    }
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
