import { H, W, bayer, canvas, ctx2d, ellipse, glow, line, mix, poly, px, ramp, rect, type Ctx } from '../../engine/paint';
import { rng } from '../../engine/rng';
import type { Scene } from '../../engine/stage';
import { lightPool, motes } from '../fx';
import { C, R } from '../palette';
import { drawPlanet } from '../planets';
import { Starfield, bakeNebula } from '../sky';

// ---------------------------------------------------------------------------
// Shared figure painters
// ---------------------------------------------------------------------------

/** KITE, small and hovering. */
export function kiteSprite(g: Ctx, x: number, y: number, t: number, alert = false) {
  const by = y + Math.round(Math.sin(t * 2.2) * 2);
  glow(g, x, by + 9, 0, 5, alert ? C.red : C.cyan, 0.4, 0.4);
  ellipse(g, x, by, 5, 5, (nx, ny, px_, py_) => ramp(R.slate, 0.6 - nx * 0.3 - ny * 0.3, px_, py_));
  ellipse(g, x + 1, by, 2, 2, alert ? C.red : C.cyan);
  px(g, x + 1, by - 1, C.white);
  line(g, x - 2, by - 4, x - 4, by - 8, '#45528f');
  px(g, x - 4, by - 9, Math.sin(t * 5) > 0 ? C.pink : '#a8326e');
}

/** A seated figure seen from behind: rounded chair, helmet, rim light. */
function wardenBack(g: Ctx, x: number, y: number, t: number, rim: string, rim2: string) {
  // Chair back (big rounded shell)
  ellipse(g, x, y + 10, 22, 28, (nx, ny, px_, py_) => (py_ > y + 34 ? null : ramp(['#151233', '#1f1a4a', '#2c2766', '#3a2a78', '#4a3f9e'], 0.55 - nx * 0.4 - ny * 0.25, px_, py_, 0.6)));
  for (let yy = y - 12; yy < y + 30; yy++) {
    const w = Math.sqrt(Math.max(0, 1 - ((yy - (y + 10)) / 28) ** 2)) * 22;
    px(g, x - w, yy, rim); px(g, x + w - 1, yy, mix(rim2, C.ink, 0.3));
  }
  // The glowing crescent on the chair (like the reference)
  for (let a = -0.9; a < 0.9; a += 0.06) px(g, x - 6 + Math.cos(a) * 4, y + 14 + Math.sin(a) * 9, a > -0.3 && a < 0.5 ? C.white : C.pinkHi);
  // Shoulders + helmet poking above the chair
  ellipse(g, x + 6, y - 14, 17, 9, (nx, ny, px_, py_) => ramp(['#0d0b1e', '#1f1a4a', '#2e1a52', '#4a2f7e', '#6a3fa0'], 0.5 - nx * 0.45 - ny * 0.35, px_, py_, 0.6));
  ellipse(g, x + 6, y - 26, 9, 9, (nx, ny, px_, py_) => ramp(['#0d0b1e', '#1f1a4a', '#3a2a78', '#6a5ab8', '#b8a0ea'], 0.45 - nx * 0.45 - ny * 0.35, px_, py_, 0.6));
  // Helmet visor reflection (window light)
  for (let i = 0; i < 5; i++) px(g, x - 1 + i, y - 31 + Math.round(i * 0.3), i === 1 ? C.white : C.cyanHi);
  // Arm reaching to the console
  poly(g, [[x - 6, y - 18], [x - 24, y - 26], [x - 40, y - 31], [x - 41, y - 25], [x - 24, y - 17], [x - 8, y - 9]], '#2e1a52');
  line(g, x - 6, y - 17, x - 40, y - 31, mix(rim, C.ink, 0.2));
  // breathing
  if (Math.sin(t * 1.2) > 0.95) px(g, x + 6, y - 35, '#3a2a78');
}

function hangingCables(g: Ctx, seed: number, color: string, yMax = 40) {
  const r = rng(seed);
  for (let i = 0; i < 7; i++) {
    const x0 = r() * W, x1 = x0 + 30 + r() * 90, sag = 10 + r() * yMax;
    for (let s = 0; s <= 60; s++) {
      const k = s / 60, x = x0 + (x1 - x0) * k, y = -2 + Math.sin(k * Math.PI) * sag;
      px(g, x, y, color); px(g, x, y + 1, color);
    }
  }
}

// ---------------------------------------------------------------------------
// The Bridge: the Warden's command room (hub between scenarios).
// ---------------------------------------------------------------------------

export interface BridgeParams { alert: boolean; kite: boolean; missile: number | null; screen: 'calm' | 'fleet' | 'lattice' | 'launch'; dark: boolean }

export function bridgeScene(params: Partial<BridgeParams> = {}) {
  const p: BridgeParams = { alert: false, kite: true, missile: null, screen: 'calm', dark: false, ...params };
  const neb = bakeNebula({ seed: 505, w: 110, h: 110, ramp: R.nebula, coverage: 0.45, scale: 0.02 });
  const stars = new Starfield(51, 50, 98, 106);
  // Static room layer, baked once
  const room = canvas(W, H);
  const rg = ctx2d(room);
  // Wall
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) rg.fillStyle = ramp(['#07060f', '#0d0b1e', '#151233', '#1f1a4a'], 0.35 + (y / H) * 0.25 - Math.abs(x - 180) / 600, x, y, 0.6), rg.fillRect(x, y, 1, 1);
  // Wall panels
  for (let x = 236; x < W; x += 28) { rect(rg, x, 8, 26, 120, '#151233'); rect(rg, x, 8, 26, 1, '#2c2766'); rect(rg, x, 8, 1, 120, '#1f1a4a'); }
  // Portholes (right) with cyan glow
  for (const [cx, cy] of [[262, 52], [298, 52]] as const) {
    ellipse(rg, cx, cy, 12, 12, '#0d0b1e');
    ellipse(rg, cx, cy, 10, 10, (nx, ny, x, y) => ramp(R.cyan, 0.8 - Math.hypot(nx + 0.3, ny + 0.3) * 0.5, x, y, 0.7));
    for (let a = 0; a < 6.28; a += 0.3) px(rg, cx + Math.cos(a) * 11, cy + Math.sin(a) * 11, '#2c2766');
  }
  // Big window frame (centre)
  rect(rg, 128, 10, 102, 112, '#07060f');
  // Monitors (left)
  const mon = (x: number, y: number, w: number, h: number) => { rect(rg, x - 2, y - 2, w + 4, h + 4, '#07060f'); rect(rg, x - 1, y - 1, w + 2, h + 2, '#2c2766'); };
  mon(8, 16, 92, 46); mon(4, 68, 56, 40); mon(64, 68, 44, 36);
  // Console desk
  poly(rg, [[0, 112], [124, 104], [138, 124], [0, 138]], '#2c2766');
  poly(rg, [[0, 138], [138, 124], [140, 132], [0, 148]], '#151233');
  line(rg, 0, 112, 124, 104, '#6a5ab8');
  ellipse(rg, 104, 116, 7, 3, '#151233');
  for (let i = 0; i < 6; i++) for (let j = -1; j <= 1; j++) px(rg, 100 + i * 2, 116 + j, '#3d3a8a');
  // Floor
  for (let y = 132; y < H; y++) for (let x = 0; x < W; x++) {
    const v = 0.25 - Math.abs(x - 185) / 260 - (y - 132) / 300;
    if (v > bayer(x, y) * 0.4) { rg.fillStyle = ramp(['#1f1a4a', '#3a2a78', '#6a4a9e', '#a87ac8'], v * 2.4, x, y, 0.6); rg.fillRect(x, y, 1, 1); }
  }
  // Pole with a little cyan sign
  rect(rg, 226, 0, 4, 160, '#0d0b1e'); rect(rg, 226, 0, 1, 160, '#3a2a78');
  hangingCables(rg, 7, '#07060f');
  // Floor cables
  for (let i = 0; i < 4; i++) for (let x = 150; x < 320; x++) px(rg, x, 160 + i * 5 + Math.sin(x * 0.05 + i) * 3, '#0d0b1e');

  const scene: Scene & { p: BridgeParams } = {
    p,
    draw(g, t) {
      g.drawImage(room, 0, 0);
      const alertOn = p.alert && Math.sin(t * 5) > 0;
      // --- Window to space
      g.save();
      g.beginPath(); g.rect(130, 12, 98, 108); g.clip();
      g.drawImage(neb, 130 - 6 + Math.sin(t * 0.04) * 4, 12);
      stars.draw(g, t, -130 + t * 1.5, -12);
      g.translate(130, 12);
      if (!p.dark) drawPlanet(g, 70, 120, { kind: 'terra', r: 52, spin: t * 0.01, light: [-0.6, -0.8, 0.3] });
      // Lattice satellites crossing the window
      for (let i = 0; i < 4; i++) {
        const sx = ((t * 6 + i * 31) % 120) - 10, sy = 52 - i * 8 + sx * 0.12;
        px(g, sx, sy, p.dark ? '#45528f' : Math.sin(t * 4 + i) > 0.6 ? C.white : C.cyan);
        px(g, sx - 1, sy, '#45528f'); px(g, sx + 1, sy, '#45528f');
      }
      if (p.missile !== null) {
        const k = Math.min(1, (t - p.missile) / 9);
        const mx = 96 - k * 70, my = 6 + k * 70;
        for (let i = 0; i < 18; i++) px(g, mx + i * 0.9, my - i * 0.9, i < 2 ? C.white : i < 7 ? C.red : '#5a0f26');
      }
      g.restore();
      // Mullions
      rect(g, 177, 10, 3, 112, '#07060f');
      rect(g, 128, 64, 102, 2, '#07060f');
      // --- Monitors
      const scr = alertOn ? R.alert : R.slate;
      // Top: tactical map
      for (let y = 16; y < 62; y++) for (let x = 8; x < 100; x++) px(g, x, y, ramp(scr.slice(0, 3), 0.4 + ((x + y) % 7 === 0 ? 0.3 : 0), x, y, 0.4));
      for (let x = 8; x < 100; x += 12) line(g, x, 16, x, 61, mix(scr[3], C.ink, 0.4));
      for (let y = 16; y < 62; y += 9) line(g, 8, y, 99, y, mix(scr[3], C.ink, 0.4));
      if (p.screen === 'fleet') for (let i = 0; i < 11; i++) px(g, 20 + i * 3 + Math.sin(t + i) * 2 + t * 2 % 30, 30 + (i * 7) % 18, '#a8f0a0');
      if (p.screen === 'lattice' || p.screen === 'calm') { ellipse(g, 54, 39, 28, 9, (nx, ny) => (Math.abs(nx * nx + ny * ny - 0.9) < 0.12 ? (p.dark ? '#2a3566' : C.cyan) : null)); px(g, 54, 39, C.white); }
      if (p.screen === 'launch') { const k = (t % 4) / 4; line(g, 20, 52, 20 + k * 64, 52 - k * 30, C.red); px(g, 84, 22, Math.sin(t * 8) > 0 ? C.white : C.red); }
      // Crosshair
      const chx = 54 + Math.sin(t * 0.5) * 20, chy = 39 + Math.cos(t * 0.4) * 8;
      line(g, chx - 4, chy, chx + 4, chy, C.pinkHi); line(g, chx, chy - 3, chx, chy + 3, C.pinkHi);
      // Waveform
      rect(g, 4, 68, 56, 40, alertOn ? '#3a0a1a' : '#1a1d3a');
      for (let x = 0; x < 56; x++) {
        const a = Math.sin(x * 0.4 + t * 6) * Math.sin(x * 0.07 + t) * (p.alert ? 14 : 8) * (0.4 + 0.6 * Math.abs(Math.sin(t * 1.3 + x * 0.02)));
        line(g, 4 + x, 88 - a, 4 + x, 88 + a * 0.4, alertOn ? C.red : '#9aa8e0');
      }
      // Bars
      rect(g, 64, 68, 44, 36, alertOn ? '#3a0a1a' : '#1a1d3a');
      for (let i = 0; i < 6; i++) {
        const h = 6 + Math.abs(Math.sin(t * (0.7 + i * 0.13) + i)) * 22;
        rect(g, 68 + i * 6, 101 - h, 4, h, i % 2 ? C.pink : '#a8326e');
        rect(g, 68 + i * 6, 101 - h, 4, 1, C.pinkHi);
      }
      // Console buttons
      for (let i = 0; i < 10; i++) px(g, 12 + i * 9, 120 - i * 0.6, Math.sin(t * 2 + i * 1.7) > 0.2 ? (i % 3 ? C.cyan : C.pink) : '#2c2766');
      // Pole sign
      rect(g, 223, 70, 10, 18, '#163a5a'); rect(g, 224, 71, 8, 16, alertOn ? C.red : '#36a8c8');
      for (let i = 0; i < 4; i++) rect(g, 226, 73 + i * 4, 4, 1, '#0d0b1e');
      // --- Light from the window onto the floor
      lightPool(g, 182, 150, 60, 14, alertOn ? '#a01832' : '#b48ae6', 0.35);
      // --- The Warden
      wardenBack(g, 92, 146, t, alertOn ? C.red : C.cyan, C.pink);
      if (p.kite) kiteSprite(g, 46, 104, t, p.alert);
      // Alert beacon
      if (p.alert) { glow(g, 180, 6, 0, 30, C.red, alertOn ? 0.5 : 0.15, 0.5); rect(g, 176, 2, 8, 3, alertOn ? C.red : '#5a0f26'); }
    },
  };
  return scene;
}

// ---------------------------------------------------------------------------
// The Council Chamber (scenario 3): neon skyline, holo table, delegates.
// ---------------------------------------------------------------------------

export interface CouncilParams { speaking: 'oru' | 'halloran' | 'quill' | 'kite' | null; holo: 'lattice' | 'mire' }

export function councilScene() {
  const p: CouncilParams = { speaking: null, holo: 'mire' };
  const r = rng(808);
  const sky = canvas(W, 100);
  const sg = ctx2d(sky);
  // Sky: violet into a pink haze at the horizon
  for (let y = 0; y < 100; y++) for (let x = 0; x < W; x++) px(sg, x, y, ramp(['#0d0b1e', '#1f1a4a', '#3a2a78', '#62286e', '#963a8a'], y / 110 + 0.05, x, y, 0.5));
  // Far towers
  const towers: { x: number; w: number; h: number; layer: number }[] = [];
  for (let layer = 0; layer < 3; layer++) for (let x = -6; x < W;) {
    const w = 8 + Math.floor(r() * (layer ? 22 : 14)), h = [80, 60, 38][layer] + Math.floor(r() * [20, 30, 24][layer]);
    towers.push({ x, w, h, layer });
    x += w + Math.floor(r() * [2, 8, 14][layer]);
  }
  for (const tw of towers) {
    const base = ['#2e1a52', '#1f1a4a', '#151233'][tw.layer];
    rect(sg, tw.x, 100 - tw.h, tw.w, tw.h, base);
    rect(sg, tw.x, 100 - tw.h, 1, tw.h, mix(base, C.pink, 0.25));
    for (let y = 100 - tw.h + 3; y < 98; y += 3) for (let x = tw.x + 2; x < tw.x + tw.w - 1; x += 2)
      if (r() > 0.78) px(sg, x, y, r() > 0.6 ? C.pink : r() > 0.5 ? C.cyan : '#ffd0a0');
  }
  // The central spire (like the rocket tower in the reference)
  poly(sg, [[150, 100], [156, 18], [160, 0], [164, 18], [170, 100]], '#1a1030');
  line(sg, 156, 18, 150, 100, C.pink); line(sg, 164, 18, 170, 100, '#a8326e');
  for (let y = 24; y < 100; y += 8) rect(sg, 157, y, 6, 1, C.pinkHi);
  // Neon signs
  rect(sg, 250, 14, 52, 9, '#3a1030'); rect(sg, 251, 15, 50, 7, C.pink);
  for (let i = 0; i < 8; i++) rect(sg, 253 + i * 6, 17, 4, 3, '#ffd0ec');
  rect(sg, 24, 40, 6, 26, '#163a5a'); rect(sg, 25, 41, 4, 24, C.cyan);

  const room = canvas(W, H);
  const rg = ctx2d(room);
  rg.drawImage(sky, 0, 0);
  // Window mullions + railing
  for (const x of [0, 96, 214, 318]) rect(rg, x, 0, 4, 100, '#07060f');
  rect(rg, 0, 96, W, 6, '#151233'); rect(rg, 0, 96, W, 1, C.cyan); rect(rg, 0, 101, W, 1, '#163a5a');
  // Floor
  for (let y = 102; y < H; y++) for (let x = 0; x < W; x++) px(rg, x, y, ramp(['#07060f', '#0d0b1e', '#151233', '#1f1a4a'], 0.7 - (y - 102) / 120 - Math.abs(x - 160) / 500, x, y, 0.6));
  // The table: long, receding toward the window
  poly(rg, [[118, 104], [206, 104], [276, 180], [44, 180]], '#2e1a52');
  poly(rg, [[44, 180], [276, 180], [276, 184], [44, 184]], '#07060f');
  line(rg, 118, 104, 44, 180, '#6a3fa0'); line(rg, 206, 104, 276, 180, '#4a2f7e'); line(rg, 118, 104, 206, 104, '#8c5cc8');

  const scene: Scene & { p: CouncilParams } = {
    p,
    draw(g, t) {
      g.drawImage(room, 0, 0);
      // Air traffic beyond the glass
      for (let i = 0; i < 5; i++) {
        const x = ((t * (6 + i * 3) + i * 70) % (W + 20)) - 10, y = 20 + i * 12;
        px(g, x, y, i % 2 ? C.pink : C.cyanHi); px(g, x - 1, y, '#62286e');
      }
      // Holographic projection on the table
      const holo = p.holo === 'mire' ? '#a8f0a0' : C.cyan;
      for (let y = 112; y < 176; y++) {
        const k = (y - 104) / 76, x0 = 118 - k * 74, x1 = 206 + k * 70;
        for (let x = Math.round(x0 + 10); x < x1 - 10; x++) {
          const u = (x - (x0 + x1) / 2) / ((x1 - x0) / 2), v = (y - 140) / 30;
          const ring = Math.abs(Math.hypot(u * 1.1, v) - 0.6) < 0.05;
          const lines = (Math.abs(u) < 0.03 || Math.abs(v + u * 0.4) < 0.03) && Math.hypot(u, v) < 0.6;
          if ((ring || lines) && bayer(x, y) < 0.8) px(g, x, y, Math.sin(t * 3 + y * 0.2) > 0.7 ? C.white : holo);
          else if (Math.hypot(u, v) < 0.55 && bayer(x, y) < 0.12) px(g, x, y, mix(holo, '#2e1a52', 0.5));
        }
      }
      // Floating planet hologram above the table
      glow(g, 160, 92, 6, 18, holo, 0.3);
      if (Math.floor(t * 12) % 23 !== 0) drawPlanet(g, 160, 92, { kind: p.holo === 'mire' ? 'mire' : 'terra', r: 9, spin: t * 0.05 });
      for (let y = 102; y < 116; y += 2) if ((y + Math.floor(t * 8)) % 4 < 2) px(g, 160, y, holo);
      // --- Delegates
      const talk = (w: string) => p.speaking === w && Math.sin(t * 9) > 0;
      // Halloran: seated left, bucket helm, crossed arms
      halloranFig(g, 92, 116, t, talk('halloran'));
      // Quill: standing at the far end, leaning on the table
      quillFig(g, 226, 96, t, talk('quill'));
      // Oru: seated right, frog in a hooded robe
      oruFig(g, 246, 124, t, talk('oru'));
      // The Warden: foreground left, back to us, cloak
      poly(g, [[16, 180], [22, 140], [36, 128], [58, 128], [70, 142], [76, 180]], '#151233');
      line(g, 22, 140, 36, 128, C.cyan);
      ellipse(g, 47, 120, 10, 10, (nx, ny, x, y) => ramp(['#0d0b1e', '#1f1a4a', '#3a2a78', '#6a5ab8'], 0.4 - nx * 0.4 - ny * 0.4, x, y, 0.6));
      for (let i = 0; i < 4; i++) px(g, 39 + i, 114 + i, C.cyanHi);
      kiteSprite(g, 22, 104, t);
      motes(g, t, 3, 10, [100, 100, 120, 70], [C.cyanHi, '#a8f0a0']);
    },
  };
  return scene;
}

function rim(g: Ctx, pts: [number, number][], c: string) {
  for (let i = 0; i < pts.length - 1; i++) line(g, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], c);
}

function halloranFig(g: Ctx, x: number, y: number, _t: number, talk: boolean) {
  // chair
  rect(g, x - 14, y - 6, 26, 40, '#151233'); rect(g, x - 14, y - 6, 26, 1, '#3a2a78');
  // body
  poly(g, [[x - 12, y + 34], [x - 12, y + 4], [x - 4, y - 4], [x + 8, y - 4], [x + 14, y + 6], [x + 14, y + 34]], '#2e1a52');
  rim(g, [[x - 12, y + 30], [x - 12, y + 4], [x - 4, y - 4]], C.cyan);
  rect(g, x - 8, y + 10, 20, 5, '#4a2f7e'); // crossed arms
  rect(g, x - 8, y + 10, 20, 1, '#6a3fa0');
  rect(g, x - 10, y - 2, 4, 2, C.pink); rect(g, x + 8, y - 2, 4, 2, C.pink);
  // helm
  poly(g, [[x - 6, y - 4], [x - 7, y - 20], [x - 4, y - 25], [x + 6, y - 25], [x + 8, y - 20], [x + 7, y - 4]], '#2c2766');
  for (const rx of [x - 3, x, x + 3]) line(g, rx, y - 23, rx, y - 17, '#1a1030');
  rim(g, [[x - 7, y - 6], [x - 7, y - 20], [x - 4, y - 25]], '#6a5ab8');
  rect(g, x - 5, y - 13, 11, 1, talk ? C.cyanHi : C.cyan);
}

function quillFig(g: Ctx, x: number, y: number, t: number, talk: boolean) {
  // standing figure, gold shoulders, purple skin, crest
  poly(g, [[x - 12, y + 30], [x - 10, y + 2], [x - 6, y - 6], [x + 6, y - 6], [x + 10, y + 2], [x + 12, y + 30]], '#4a2f7e');
  for (let i = 0; i < 4; i++) rect(g, x - 9 + i * 5, y - 4, 4, 9, i % 2 ? '#b0502a' : '#ffc46a');
  rect(g, x - 9, y - 4, 19, 1, '#fff0c0');
  // arms leaning on table
  line(g, x - 10, y + 4, x - 18, y + 12, '#6a3fa0'); line(g, x + 10, y + 4, x + 18, y + 12, '#4a2f7e');
  rect(g, x - 20, y + 12, 4, 2, C.amber); rect(g, x + 16, y + 12, 4, 2, C.amber);
  // belt of gold rings
  for (let i = 0; i < 8; i++) rect(g, x - 8 + i * 2, y + 16, 1, 6, '#ffc46a');
  ellipse(g, x, y - 12, 5, 6, (nx, ny, px_, py_) => ramp(R.violet, 0.75 - nx * 0.3 - ny * 0.2, px_, py_));
  for (const [tx, ty] of [[-7, -26], [-3, -28], [1, -29], [5, -28], [9, -26]] as const) line(g, x, y - 16, x + tx, y + ty, ty < -28 ? '#fff0c0' : '#ffc46a');
  rect(g, x - 3, y - 13, 2, 1, C.cyanHi); rect(g, x + 2, y - 13, 2, 1, C.cyanHi);
  if (talk) px(g, x, y - 9, '#2e1a52');
  if (Math.sin(t * 0.7) > 0.98) rect(g, x - 3, y - 13, 7, 1, '#4a2f7e');
}

function oruFig(g: Ctx, x: number, y: number, t: number, talk: boolean) {
  // hooded robe, seated, seen 3/4 from behind-right
  poly(g, [[x - 18, y + 42], [x - 16, y + 6], [x - 8, y - 4], [x + 10, y - 4], [x + 18, y + 8], [x + 22, y + 42]], '#4a2f7e');
  rim(g, [[x - 16, y + 30], [x - 16, y + 6], [x - 8, y - 4]], C.pinkHi);
  for (let i = 0; i < 6; i++) px(g, x - 8 + i * 3, y + 2 + Math.sin(i) , C.amber);
  // frog head: wide, eyes on top
  ellipse(g, x - 2, y - 8, 12, 7, (nx, ny, px_, py_) => ramp(R.frog, 0.65 - nx * 0.3 - ny * 0.3, px_, py_));
  for (const ex of [-9, 5]) {
    ellipse(g, x + ex, y - 15, 4, 4, (nx, ny, px_, py_) => ramp(R.frog, 0.75 - nx * 0.3 - ny * 0.3, px_, py_));
    if (Math.sin(t * 0.9 + ex) < 0.97) { rect(g, x + ex - 2, y - 15, 4, 2, C.amber); rect(g, x + ex - 2, y - 15, 4, 1, C.ink); }
  }
  for (let i = -10; i <= 6; i++) px(g, x + i, y - 5 + (talk ? 1 : 0), '#12322e');
  // reed staff with a glowing bulb
  line(g, x + 18, y + 42, x + 22, y - 26, '#6e3424');
  glow(g, x + 22, y - 28, 0, 6, '#a8f0a0', 0.5);
  px(g, x + 22, y - 28, C.white);
}
