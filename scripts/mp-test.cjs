// End-to-end multiplayer test: three real browsers (plus one AI seat) play a whole game of ELYSIUM
// through the local MQTT relay. Each browser is a separate context (separate
// storage, separate connection), so nothing is shared except the network.
//
//   npm run test:mp            (starts the relay and dev server if needed)
//   SHOTS=/some/dir npm run test:mp   to save screenshots
//
// Takes about two minutes: chapter timers are fast-forwarded on the host.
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

  // There's no clock: phases move on when every human is ready.
  const callCouncil = async () => { for (const p of all) { await p.keyboard.press('Escape'); await p.keyboard.press('c'); } };
  const readScript = async () => { for (const p of all) await p.evaluate(() => window.elysium.gc.advanceScript(true)); };
  const finishResult = async () => {
    for (const p of all) await p.evaluate(() => window.elysium.gc.advanceReaction(true));
    for (const p of all) { await p.waitForSelector('.cine-skip', { timeout: 10000 }).catch(() => {}); await p.click('.cine-skip').catch(() => {}); }
  };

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
  await g1.click('.char-card >> nth=1');     // Mimi
  await g2.click('.char-card >> nth=3');     // Nix
  await host.waitForFunction(() => document.querySelectorAll('.lp:not(.empty)').length === 3, null, { timeout: 10000 });
  await host.waitForTimeout(800);
  await shot(host, '01-lobby');
  const foot = await host.textContent('.lobby-foot');
  ok(/AI will play the other 1 seat/.test(foot), 'lobby says AI will take the empty seat: ' + foot.trim().slice(0, 60));
  ok(true, `room ${code}: 3 players in lobby`);
  await host.click('.start');

  // ---- intro ---------------------------------------------------------------
  await waitPhase(g2, 'intro', 15000);
  ok(true, 'all clients entered the intro');
  await host.waitForTimeout(2500);
  await shot(host, '02-intro');
  await host.waitForTimeout(4000);
  let s = await S(host);
  ok(s.phase === 'intro', 'the intro waits for the reader (nothing auto-advances)');
  await host.keyboard.press('e'); await host.keyboard.press('e');   // finish typing, next line
  await host.waitForTimeout(300);
  for (const p of all) await p.click('.cine-skip');
  await waitPhase(host, 'explore', 15000);
  ok(true, 'intro moved on once every human finished or skipped it');
  for (const p of all) await p.waitForFunction(() => window.elysium.gc?.placed, null, { timeout: 10000 });
  const [idH, id1, id2] = await Promise.all(all.map(myId));
  const st0 = await S(g1);
  ok(st0.players.map((p) => p.char).sort().join() === 'juno,mimi,nix,vera', 'four seats: ' + st0.players.map((p) => `${p.char}${p.bot ? '(AI)' : ''}`).join(' '));
  ok(st0.players.filter((p) => p.bot).length === 1 && st0.players.find((p) => p.bot).char === 'juno', 'the AI plays Juno');
  ok(!/objective/i.test(JSON.stringify(st0.players)), 'public state carries no private objectives');
  const secrets = await Promise.all(all.map((p) => p.evaluate(() => window.elysium.room.secret?.objective)));
  ok(secrets.every(Boolean), 'each human received their own private objective');

  // ---- chapter one ------------------------------------------------------------
  console.log('chapter one');
  await goTo(host, 'c_grid');
  await host.waitForTimeout(400);
  await hold(host, 'e', 2600);
  await host.waitForTimeout(600);
  s = await S(g2);
  ok(s.sectors.grid.owner === idH, 'Vera claimed the Defence Grid (seen by Nix)');
  await shot(host, '03-claim');

  await goTo(g1, 'c_mines');
  await g1.waitForTimeout(400);
  await hold(g1, 'e', 2600);
  await g1.waitForTimeout(600);
  s = await S(host);
  ok(s.sectors.mines.owner === id1, 'Mimi claimed the Ice Mines (seen by host)');

  // Nix sabotages Vera's console (ability 2).
  await goTo(g2, 'c_grid');
  await g2.waitForTimeout(500);
  await g2.keyboard.press('2');
  await g2.waitForTimeout(800);
  s = await S(host);
  ok(s.sectors.grid.sabotagedUntil > Date.now() - 5000, 'Nix sabotaged the Defence Grid console');

  // BOX: each character gets their own options.
  const boxOpts = async (p) => {
    await goToNpc(p, 'box');
    await p.waitForTimeout(300);
    // Open the conversation directly (an AI player may be standing closer than Box).
    await p.evaluate(async () => { const { NPC } = await import('/src/content/npcs.ts'); void window.elysium.gc.hud.talkTo(NPC.box); });
    await p.waitForSelector('.dialogue:not(.hidden) .opt', { timeout: 8000 });
    await p.waitForTimeout(400);
    const opts = await p.$$eval('.dialogue .opt', (b) => b.map((x) => x.textContent));
    await p.keyboard.press('Escape');
    await p.evaluate(() => { const gc = window.elysium.gc; gc.x = 40 * 16; gc.y = 14 * 16; });
    return opts;
  };
  const mimiBox = await boxOpts(g1);
  ok(mimiBox.some((l) => l.includes('Unlock the nearby terminal')) && mimiBox.some((l) => l.includes('Find another entrance')), 'Box offers Mimi: find another entrance / unlock the terminal');
  await shot(g1, '04-box');
  const veraBox = await boxOpts(host);
  ok(veraBox.some((l) => l.includes('Move Box out of the way')) && !veraBox.some((l) => l.includes('Unlock')), 'Box offers Vera different options (shove / demand)');
  const nixBox = await boxOpts(g2);
  ok(nixBox.some((l) => l.includes('Pretend to have authorization')), 'Box offers Nix: pretend to have authorization');
  // Alliance, then a team-up with an agreed split.
  await host.evaluate((to) => window.elysium.room.send({ a: 'propose', to }), id1);
  await g1.waitForSelector('.proposal:not(.hidden)', { timeout: 8000 });
  await g1.keyboard.press('y');
  await g1.waitForTimeout(1000);
  s = await S(g2);
  const al = s.alliances.find((a) => [a.a, a.b].sort().join() === [idH, id1].sort().join());
  ok(!!al && al.combo === 'war_machine', 'Vera and Mimi are allied, War Machine available (seen by Nix)');
  await host.evaluate(() => { const gc = window.elysium.gc; gc.x = 360; gc.y = 232; });
  await g1.evaluate(() => { const gc = window.elysium.gc; gc.x = 380; gc.y = 232; });
  await host.waitForTimeout(600);
  await host.keyboard.press('4');
  await host.waitForSelector('.menu:not(.hidden) .opt', { timeout: 5000 });
  await host.keyboard.press('1');                     // War Machine…
  await host.waitForTimeout(300);
  await host.keyboard.press('2');                     // 60 / 40
  await g1.waitForSelector('.proposal:not(.hidden) .split', { timeout: 8000 });
  const splitText = await g1.textContent('.proposal .split');
  ok(splitText.includes('40%'), 'Mimi is offered the 40% share: ' + splitText.replace(/\s+/g, ' '));
  await shot(g1, '05-teamup');
  await g1.keyboard.press('y');
  await g1.waitForTimeout(1000);
  s = await S(host);
  const al2 = s.alliances.find((a) => a.combo === 'war_machine');
  ok(al2?.used && al2.pot > 0, `War Machine fired, pot ${al2?.pot}, Vera's share ${al2?.a === idH ? al2?.split : 100 - (al2?.split ?? 0)}%`);
  ok(s.fx.some((f) => f.kind === 'combo:war_machine'), 'the team-up animation event went out to everyone');

  // Proximity chat.
  await g2.evaluate(() => { const gc = window.elysium.gc; gc.x = 340; gc.y = 232; });
  await g2.waitForTimeout(400);
  await g2.keyboard.press('Enter');
  await g2.keyboard.type('nice grid you have');
  await g2.keyboard.press('Enter');
  await host.waitForTimeout(1200);
  ok(await host.evaluate(() => document.body.innerText.includes('nice grid you have')), 'host sees Nix\'s chat bubble');

  // ---- gather and council -------------------------------------------------------
  await host.keyboard.press('c'); await g1.keyboard.press('c');
  await host.waitForTimeout(1500);
  s = await S(host);
  ok(s.phase === 'explore' && s.ready.length === 2, 'two of three are ready: the council waits for the third');
  await g2.keyboard.press('Escape'); await g2.keyboard.press('c');
  await waitPhase(host, 'gather', 10000);
  console.log('gather');
  for (const p of all) await p.evaluate(() => { const gc = window.elysium.gc; gc.x = 23 * 16 + 8; gc.y = 22 * 16 + 4; });
  await waitPhase(host, 'council', 20000);
  ok(true, 'everyone sat down; the council started early');
  await host.waitForTimeout(2500);
  await shot(host, '06-council-script');
  const strip = await g1.textContent('.speaker-strip');
  ok(/Bell|Tank|Bread/.test(strip), 'the council script plays with a speaker portrait: ' + strip.slice(0, 50));
  await host.waitForTimeout(3000);
  ok(await g1.$('.council:not(.hidden)') === null, 'the ballot stays closed until you have read the script');
  for (let i = 0; i < 16 && !(await g1.$('.council:not(.hidden)')); i++) { await g1.click('.speaker-strip'); await g1.waitForTimeout(120); }
  ok(!!(await g1.$('.council:not(.hidden)')), 'clicking through the script opens Mimi\'s ballot');
  await host.click('.strip-skip'); await g2.click('.strip-skip');
  await g1.waitForSelector('.council:not(.hidden) .c-opt', { timeout: 5000 });
  await host.keyboard.press('2');
  await host.keyboard.press('p');                      // Vera proposes option 2
  await host.waitForTimeout(800);
  await g2.click('.c-speak .chip.bad >> nth=0');        // Nix accuses someone
  await host.waitForTimeout(1200);
  s = await S(g1);
  ok(s.meeting.statements.some((x) => x.kind === 'propose' && x.by === idH), 'Vera\'s proposal is on the record');
  ok(s.meeting.statements.some((x) => x.kind === 'accuse' && x.by === id2), 'Nix made an accusation');
  await shot(host, '07-council-ballot');
  for (const p of all) { await p.click('.c-opt >> nth=1'); await p.keyboard.press('Enter'); }
  await waitPhase(host, 'result', 25000);
  s = await S(host);
  ok(s.council.length === 1 && s.council[0].winner, 'council 1 resolved: ' + s.council[0]?.winner);
  ok(!JSON.stringify(s).includes('"vote":'), 'nobody\'s ballot is in the public state');
  await host.waitForTimeout(2000);
  await shot(host, '08-reaction');
  for (let i = 0; i < 8 && !(await host.$('.cine')); i++) { await host.keyboard.press('e'); await host.waitForTimeout(250); }
  ok(!!(await host.$('.cine')), 'after the reactions, the outside cinematic starts');
  await host.waitForTimeout(1500);
  await shot(host, '09-outside');
  for (let i = 0; i < 20 && !(await host.$('.vig')); i++) { await host.keyboard.press('e'); await host.waitForTimeout(250); }
  await host.waitForTimeout(1500);
  await shot(host, '10-ten-years');
  ok(await host.evaluate(() => document.querySelectorAll('.vig').length) > 0, 'ten years later: what happened to people');
  await finishResult();

  // ---- chapter two ---------------------------------------------------------------
  for (const p of all) await waitPhase(p, 'explore', 30000);
  s = await S(g2);
  ok(s.chapter === 1 && s.year === 2196, 'chapter two (2196) started on every client');
  ok(s.pumpDown, 'the pump relay is down');
  await g1.waitForTimeout(600);
  await goTo(g1, 'relaycore');
  await g1.waitForTimeout(400);
  await hold(g1, 'e', 2200);
  await g1.waitForTimeout(800);
  s = await S(host);
  ok(!s.pumpDown, 'Mimi repaired the pump relay');
  await shot(g1, '11-chapter2');

  // Fast-forward through the remaining councils.
  for (let c = 0; c < 2; c++) {
    await callCouncil();
    await waitPhase(host, 'gather', 10000);
    for (const p of all) await p.keyboard.press('c');           // take my seat
    await waitPhase(host, 'council', 30000);
    await host.waitForTimeout(500);
    await readScript();
    await host.waitForTimeout(800);
    for (const p of all) { await p.click('.c-opt >> nth=0').catch(() => {}); await p.keyboard.press('Enter'); }
    await waitPhase(host, 'result', 30000);
    await host.waitForTimeout(500);
    if (c === 0) { await finishResult(); for (const p of all) await waitPhase(p, 'explore', 30000); }
    else for (const p of all) await p.evaluate(() => window.elysium.gc.advanceReaction(true)); // last chapter: straight to the ending
  }

  // ---- ending -----------------------------------------------------------------
  await waitPhase(host, 'ending', 30000);
  console.log('ending');
  await host.waitForTimeout(3000);
  await shot(host, '12-ending');
  await host.keyboard.press('e'); await host.keyboard.press('e');
  await host.waitForTimeout(1500);
  ok(await host.$('.reveal') === null, 'the winner is not shown before the thousand-years cinematic');
  for (const p of all) await p.click('.cine-skip').catch(() => {});
  for (const p of all) await p.waitForSelector('.reveal', { timeout: 70000 });
  s = await S(g2);
  ok(s.ending && s.ending.scores.length === 4, `ending "${s.ending?.title}" with 4 scores, winner ${s.players.find((p) => p.id === s.ending.winner)?.name}`);
  console.log('   ' + s.ending.scores.map((x) => `${s.players.find((p) => p.id === x.id).name} ${x.total} (objective ${x.objectiveMet ? 'met' : 'missed'})`).join(' · '));
  ok(s.ending.schemes.some((x) => x.actor === id2), 'the reveal lists Nix\'s sabotage');
  await shot(host, '13-reveal');
  ok(await g1.$('.reveal .replay') === null && await host.$('.reveal .replay') !== null, 'only the host gets Replay / Return to lobby');

  // ---- replay -------------------------------------------------------------------
  const epoch0 = s.epoch;
  await host.click('.reveal .replay');
  for (const p of all) await waitPhase(p, 'intro', 15000);
  s = await S(g1);
  ok(s.epoch !== epoch0 && s.chapter === 0, 'Replay started a fresh game for everyone');
  await host.evaluate(() => window.elysium.room.toLobby());
  for (const p of all) await p.waitForSelector('.char-card', { timeout: 10000 });
  ok(true, 'Return to lobby brought everyone back to character select');

  ok(errors.length === 0, 'no page errors' + (errors.length ? '\n' + errors.join('\n') : ''));
  await browser.close();
  for (const k of kids) k.kill();
  console.log(failures ? `\n${failures} check(s) failed` : '\nall checks passed');
  process.exit(failures ? 1 : 0);
})().catch((e) => { console.error(e); for (const k of kids) k.kill(); process.exit(1); });
