// End-to-end multiplayer test: three real browsers play a whole game of ELYSIUM
// through the local MQTT relay. Each browser is a separate context (separate
// storage, separate connection), so nothing is shared except the network.
//
//   npm run test:mp            (starts the relay and dev server if needed)
//   SHOTS=/some/dir npm run test:mp   to save screenshots
//
// Takes about four minutes: the explore phases run on real time.
const path = require('path');
const net = require('net');
const { spawn } = require('child_process');
const { chromium } = require('playwright');

const ROOT = path.join(__dirname, '..');
const SHOTS = process.env.SHOTS || '';
const BASE = 'http://localhost:5173/?broker=ws://localhost:8899';
const kids = [];

const portOpen = (port) => new Promise((res) => {
  const s = net.connect(port, '127.0.0.1');
  s.on('connect', () => { s.destroy(); res(true); });
  s.on('error', () => res(false));
});
async function ensure(port, cmd, args) {
  if (await portOpen(port)) return;
  const p = spawn(cmd, args, { cwd: ROOT, stdio: 'ignore' });
  kids.push(p);
  for (let i = 0; i < 60 && !(await portOpen(port)); i++) await new Promise((r) => setTimeout(r, 250));
}

let failures = 0;
const ok = (cond, what) => { console.log(`${cond ? '  ok  ' : ' FAIL '} ${what}`); if (!cond) failures++; };
const shot = (p, name) => SHOTS && p.screenshot({ path: path.join(SHOTS, name + '.png') });

(async () => {
  await ensure(8899, process.execPath, ['scripts/local-relay.cjs']);
  await ensure(5173, process.execPath, ['node_modules/vite/bin/vite.js', '--port', '5173', '--strictPort']);
  const browser = await chromium.launch();
  const errors = [];
  const mk = async (name) => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
    p.on('console', (m) => m.type() === 'error' && errors.push(`${name} console: ${m.text()}`));
    await p.goto(BASE);
    await p.waitForSelector('.name');
    await p.fill('.name', name);
    return p;
  };
  const S = (p) => p.evaluate(() => window.elysium.room.state);
  const myId = (p) => p.evaluate(() => window.elysium.room.id);
  const waitPhase = (p, phase, ms = 200000) => p.waitForFunction((ph) => window.elysium?.room?.state?.phase === ph, phase, { timeout: ms, polling: 250 });
  // Stand just below an object (client-owned movement, like walking there).
  const goTo = (p, objId) => p.evaluate(async (id) => {
    const { OBJECTS } = await import('/src/world/map.ts');
    const o = OBJECTS.find((x) => x.id === id);
    const gc = window.elysium.gc; gc.x = o.x; gc.y = o.y + 14;
  }, objId);
  const goToNpc = (p, npcId) => p.evaluate(async (id) => {
    const { NPCS, npcPos } = await import('/src/content/npcs.ts');
    const gc = window.elysium.gc;
    const [x, y] = npcPos(NPCS.find((n) => n.id === id), gc.npcTime());
    gc.x = x + 14; gc.y = y;
  }, npcId);
  const hold = async (p, key, ms) => { await p.keyboard.down(key); await p.waitForTimeout(ms); await p.keyboard.up(key); };

  // ---- lobby ---------------------------------------------------------------
  console.log('lobby');
  const host = await mk('Ana');
  await host.click('.host');
  await host.waitForSelector('.room-code');
  const code = (await host.textContent('.room-code')).trim();
  const g1 = await mk('Ben'); await g1.fill('.code', code); await g1.click('.join');
  const g2 = await mk('Cy'); await g2.fill('.code', code); await g2.click('.join');
  const all = [host, g1, g2];
  for (const p of all) await p.waitForSelector('.char-card');
  await host.click('.char-card >> nth=0');   // Vera
  await g1.click('.char-card >> nth=1');     // Milo
  await g2.click('.char-card >> nth=3');     // Nix
  await host.waitForFunction(() => document.querySelectorAll('.lp:not(.empty)').length === 3, null, { timeout: 10000 });
  await host.waitForTimeout(800);
  await shot(host, '01-lobby');
  ok(true, `room ${code}: 3 players in lobby`);
  await host.click('.start');

  // ---- intro ---------------------------------------------------------------
  await waitPhase(g2, 'intro', 15000);
  ok(true, 'all clients entered the intro');
  await host.waitForTimeout(3000);
  await shot(host, '02-intro');
  for (const p of all) await p.keyboard.press('e');
  await waitPhase(host, 'explore', 15000);
  ok(true, 'intro skipped once everyone pressed E');
  for (const p of all) await p.waitForFunction(() => window.elysium.gc?.placed, null, { timeout: 10000 });
  const [idH, id1, id2] = await Promise.all(all.map(myId));
  const st0 = await S(g1);
  ok(st0.players.map((p) => p.char).join() === 'vera,milo,nix', 'characters assigned: ' + st0.players.map((p) => p.char).join());
  ok(!JSON.stringify(st0).includes('agenda'), 'public state carries no agendas');

  // ---- chapter one: explore -------------------------------------------------
  console.log('chapter one');
  await goTo(host, 'c_grid');
  await host.waitForTimeout(400);
  await hold(host, 'e', 2600);
  await host.waitForTimeout(600);
  let s = await S(g2);
  ok(s.sectors.grid.owner === idH, 'Vera claimed the Defence Grid (seen by Nix)');
  await shot(host, '03-claim');

  await goTo(g1, 'c_mines');
  await g1.waitForTimeout(400);
  await hold(g1, 'e', 2600);
  await g1.waitForTimeout(600);
  s = await S(host);
  ok(s.sectors.mines.owner === id1, 'Milo claimed the Ice Mines (seen by host)');

  // Nix sabotages Vera's console (ability 2).
  await goTo(g2, 'c_grid');
  await g2.waitForTimeout(500);
  await g2.keyboard.press('2');
  await g2.waitForTimeout(800);
  s = await S(host);
  ok(s.sectors.grid.sabotagedUntil > Date.now() - 5000, 'Nix sabotaged the Defence Grid console');

  // Milo talks to Mochi and uses the Hack option.
  await goToNpc(g1, 'mochi');
  await g1.waitForTimeout(400);
  await g1.keyboard.press('e');
  await g1.waitForSelector('.dialogue:not(.hidden) .opt', { timeout: 8000 });
  const opener = await g1.textContent('.dialogue .dlg-text');
  const optLabels = await g1.$$eval('.dialogue .opt', (b) => b.map((x) => x.textContent));
  ok(optLabels.some((l) => l.includes('HACK')), 'Milo sees a Hack-only option with Mochi: ' + JSON.stringify(optLabels));
  await shot(g1, '04-dialogue');
  const hackIdx = optLabels.findIndex((l) => l.includes('HACK'));
  await g1.click(`.dialogue .opt >> nth=${hackIdx}`);
  await g1.waitForTimeout(2500);
  for (let i = 0; i < 4; i++) { await g1.keyboard.press('e'); await g1.waitForTimeout(500); }
  const journal = await g1.evaluate(() => window.elysium.room.intel.map((i) => i.id));
  ok(journal.includes('evac'), 'Milo received the evac intel privately');
  const hostIntel = await host.evaluate(() => window.elysium.room.intel.map((i) => i.id));
  ok(!hostIntel.includes('evac'), 'host did not receive Milo\'s intel');
  await g1.keyboard.press('Escape');

  // Vera sees a different opener from Mochi than Milo.
  await goToNpc(host, 'mochi');
  await host.waitForTimeout(300);
  await host.keyboard.press('e');
  await host.waitForSelector('.dialogue:not(.hidden) .opt', { timeout: 8000 });
  const veraOpener = await host.textContent('.dialogue .dlg-text');
  ok(veraOpener !== opener, `Mochi talks to Vera differently ("${veraOpener.slice(0, 40)}…")`);
  await host.click('.dialogue .opt >> text=Leave.');

  // Alliance: Vera offers, Milo accepts with Y.
  await host.evaluate((to) => window.elysium.room.send({ a: 'propose', to }), id1);
  await g1.waitForSelector('.proposal:not(.hidden)', { timeout: 8000 });
  await shot(g1, '05-proposal');
  await g1.keyboard.press('y');
  await g1.waitForTimeout(1000);
  s = await S(g2);
  ok(s.alliances.some((a) => [a.a, a.b].sort().join() === [idH, id1].sort().join()), 'Vera and Milo are allied (seen by Nix)');

  // Proximity chat.
  await g2.evaluate(() => { const gc = window.elysium.gc; gc.x = 340; gc.y = 232; });
  await host.evaluate(() => { const gc = window.elysium.gc; gc.x = 360; gc.y = 232; });
  await g2.waitForTimeout(400);
  await g2.keyboard.press('Enter');
  await g2.keyboard.type('nice grid you have');
  await g2.keyboard.press('Enter');
  await host.waitForTimeout(1200);
  const bubble = await host.evaluate(() => document.body.innerText.includes('nice grid you have'));
  ok(bubble, 'host sees Nix\'s chat bubble');

  const ctl = (await S(host)).players.map((p) => `${p.name}:${p.control.toFixed(1)}`).join(' ');
  console.log('   control so far', ctl);

  // ---- chapter one: council -------------------------------------------------
  await waitPhase(host, 'council');
  console.log('council 1');
  await host.waitForTimeout(1500);
  await shot(host, '06-council');
  const ballotMilo = await g1.$$eval('.c-opt', (b) => b.map((x) => x.textContent));
  const ballotNix = await g2.$$eval('.c-opt', (b) => b.map((x) => x.textContent));
  console.log('   Milo ballot', JSON.stringify(ballotMilo));
  console.log('   Nix ballot ', JSON.stringify(ballotNix));
  for (const p of all) { await p.click('.c-opt >> nth=1'); await p.keyboard.press('Enter'); }
  await waitPhase(host, 'result', 20000);
  s = await S(host);
  ok(s.council.length === 1 && s.council[0].winner, 'council 1 resolved: ' + s.council[0]?.winner);
  await host.waitForTimeout(3500);
  await shot(host, '07-result');
  for (const p of all) await p.keyboard.press('e');

  // ---- chapter two ------------------------------------------------------------
  for (const p of all) await waitPhase(p, 'explore', 30000);
  s = await S(g2);
  ok(s.chapter === 1, 'chapter two started on every client');
  await g1.waitForTimeout(1500);
  await shot(g1, '08-chapter2');
  // Milo repairs the relay core (hold E).
  await goTo(g1, 'relaycore');
  await g1.waitForTimeout(400);
  await hold(g1, 'e', 2200);
  await g1.waitForTimeout(800);
  s = await S(host);
  ok(!s.relayDown, 'Milo restored the relays');

  await waitPhase(host, 'council');
  console.log('council 2');
  await host.waitForTimeout(1200);
  await host.click('.c-opt >> nth=0');
  // Vera accuses Nix.
  const chip = await host.$$('.c-accuse .chip');
  if (chip.length) await host.click('.c-accuse .chip >> text=Cy');
  await host.keyboard.press('Enter');
  for (const p of [g1, g2]) { await p.click('.c-opt >> nth=0'); await p.keyboard.press('Enter'); }
  await waitPhase(host, 'result', 20000);
  s = await S(host);
  ok(s.council.length === 2, 'council 2 resolved: ' + s.council[1]?.winner + (s.council[1]?.accused ? ` · accused guilty=${s.council[1].accused.guilty}` : ''));
  for (const p of all) await p.keyboard.press('e');

  // ---- ending -----------------------------------------------------------------
  await waitPhase(host, 'ending', 30000);
  console.log('ending');
  await host.waitForTimeout(3000);
  await shot(host, '09-ending');
  for (const p of all) await p.waitForSelector('.scoreboard', { timeout: 70000 });
  s = await S(g2);
  ok(s.ending && s.ending.scores.length === 3, `ending "${s.ending?.title}" with 3 scores`);
  console.log('   ' + s.ending.scores.map((x) => `${s.players.find((p) => p.id === x.id).name} ${(x.share * 100).toFixed(0)}% (agenda ${x.agendaMet ? "met" : "missed"})`).join(' · '));
  await shot(host, '10-scoreboard');

  ok(errors.length === 0, 'no page errors' + (errors.length ? '\n' + errors.join('\n') : ''));
  await browser.close();
  for (const k of kids) k.kill();
  console.log(failures ? `\n${failures} check(s) failed` : '\nall checks passed');
  process.exit(failures ? 1 : 0);
})().catch((e) => { console.error(e); for (const k of kids) k.kill(); process.exit(1); });
