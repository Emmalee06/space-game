import { FH, FW, H, HH, HW, VP, W, bayer, canvas, ctx2d, type Ctx } from './paint';

/**
 * A scene draws itself every frame. `t` is seconds since the scene started.
 * Legacy scenes draw at 480x270 (the console viewport) and are upscaled 2x;
 * `hd` scenes draw directly at 960x540 for finer pixels.
 */
export interface Scene {
  draw(g: Ctx, t: number): void;
  hd?: boolean;
}

export type Transition = 'cut' | 'dissolve' | 'black' | 'glitch' | 'white';
/** console: the viewport sits inside the console bezel. cinema: the artwork fills the whole screen. */
export type StageMode = 'console' | 'cinema';

interface ActiveTransition {
  kind: Transition;
  from: Scene;
  fromStart: number;
  start: number;
  dur: number;
  resolve: () => void;
}

const patterns = new Map<string, CanvasPattern>();
/** A 4x4 ordered-dither pattern at a threshold level (0..16). */
export function ditherPattern(g: Ctx, level: number, color: string): CanvasPattern {
  const key = `${level}|${color}`;
  let p = patterns.get(key);
  if (!p) {
    const c = canvas(4, 4);
    const pg = ctx2d(c);
    pg.fillStyle = color;
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) if (bayer(x, y) < level / 16) pg.fillRect(x, y, 1, 1);
    p = g.createPattern(c, 'repeat')!;
    patterns.set(key, p);
  }
  return p;
}

/**
 * The Stage owns the canvas, scales it to fill the window, runs the render
 * loop, and performs transitions. In console mode the artwork sits inside the
 * console bezel; in cinema mode it fills the screen and the HUD steps aside.
 * UI is a DOM overlay sized in frame pixels via the CSS variable --u.
 */
export class Stage {
  readonly root: HTMLElement;
  /** Overlay exactly covering the artwork. */
  readonly overlay: HTMLElement;
  /** Layer covering the whole console frame (HUD panels, buttons). */
  readonly hud: HTMLElement;
  readonly frame: HTMLCanvasElement;
  private cv: HTMLCanvasElement;
  private g: Ctx;
  private lo = canvas(W, H);
  private lg = ctx2d(this.lo);
  private off = canvas(HW, HH);
  private og = ctx2d(this.off);
  private scene: Scene | null = null;
  private sceneStart = 0;
  private trans: ActiveTransition | null = null;
  private now = 0;
  private tintCache = new Map<string, HTMLCanvasElement>();
  mode: StageMode = 'console';
  glitch = 0;
  holdGlitch = 0;
  shake = 0;
  flash = 0;
  tint: string | null = null;
  paused = false;

  constructor(parent: HTMLElement) {
    this.cv = canvas(HW, HH);
    this.cv.className = 'stage-canvas';
    this.g = ctx2d(this.cv);
    this.frame = canvas(FW, FH);
    this.frame.className = 'stage-frame';
    this.overlay = document.createElement('div');
    this.overlay.className = 'stage-overlay';
    this.hud = document.createElement('div');
    this.hud.className = 'stage-hud';
    this.root = document.createElement('div');
    this.root.className = 'stage';
    this.root.style.setProperty('--vx', String(VP.x));
    this.root.style.setProperty('--vy', String(VP.y));
    this.root.append(this.frame, this.cv, this.overlay, this.hud);
    parent.appendChild(this.root);
    const fit = () => this.fit();
    window.addEventListener('resize', fit);
    document.addEventListener('fullscreenchange', fit);
    fit();
    const loop = (ms: number) => {
      this.now = ms / 1000;
      if (!this.paused) this.render();
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  /** Fill the window (16:9; letterboxed only when the window has another shape). */
  private fit() {
    const vw = window.innerWidth, vh = window.innerHeight;
    const s = Math.min(vw / FW, vh / FH);
    this.root.style.width = `${Math.floor(FW * s)}px`;
    this.root.style.height = `${Math.floor(FH * s)}px`;
    this.root.style.setProperty('--u', `${s}px`);
  }

  get time() { return this.now - this.sceneStart; }

  setMode(m: StageMode) {
    this.mode = m;
    this.root.classList.toggle('cinema', m === 'cinema');
  }

  toggleFullscreen() {
    if (document.fullscreenElement) void document.exitFullscreen?.();
    else void document.documentElement.requestFullscreen?.().catch(() => {});
  }

  show(scene: Scene, kind: Transition = 'dissolve', dur = 0.8): Promise<void> {
    if (!this.scene || kind === 'cut') {
      this.scene = scene;
      this.sceneStart = this.now;
      return Promise.resolve();
    }
    const from = this.scene;
    const fromStart = this.sceneStart;
    this.scene = scene;
    this.sceneStart = this.now;
    return new Promise((resolve) => {
      this.trans?.resolve();
      this.trans = { kind, from, fromStart, start: this.now, dur, resolve };
    });
  }

  private paint(g: Ctx, sc: Scene, t: number) {
    if (sc.hd) { sc.draw(g, t); return; }
    this.lg.fillStyle = '#07060f';
    this.lg.fillRect(0, 0, W, H);
    sc.draw(this.lg, t);
    g.imageSmoothingEnabled = false;
    g.drawImage(this.lo, 0, 0, HW, HH);
  }

  private render() {
    const g = this.g;
    if (!this.scene) { g.fillStyle = '#07060f'; g.fillRect(0, 0, HW, HH); return; }
    g.save();
    if (this.shake > 0.01) {
      g.translate(Math.round((Math.random() - 0.5) * this.shake * 12), Math.round((Math.random() - 0.5) * this.shake * 8));
      this.shake *= 0.9;
    }
    g.fillStyle = '#07060f';
    g.fillRect(-16, -16, HW + 32, HH + 32);
    this.paint(g, this.scene, this.now - this.sceneStart);
    g.restore();
    const tr = this.trans;
    if (tr) {
      const p = Math.min(1, (this.now - tr.start) / tr.dur);
      this.og.fillStyle = '#07060f';
      this.og.fillRect(0, 0, HW, HH);
      this.paint(this.og, tr.from, this.now - tr.fromStart);
      this.composite(tr.kind, p);
      if (p >= 1) { this.trans = null; tr.resolve(); }
    }
    this.post();
  }

  private composite(kind: Transition, p: number) {
    const g = this.g;
    if (kind === 'glitch') {
      for (let y = 0; y < HH; y += 6) {
        if (Math.random() < p) continue;
        const dx = Math.round((Math.random() - 0.5) * 80 * p);
        g.drawImage(this.off, 0, y, HW, 6, dx, y, HW, 6);
      }
      return;
    }
    const main = g.getImageData(0, 0, HW, HH);
    const a = new Uint32Array(main.data.buffer);
    const b = new Uint32Array(this.og.getImageData(0, 0, HW, HH).data.buffer);
    const solid = kind === 'white' ? 0xfff3e2ec : 0xff2a0a06;
    for (let y = 0; y < HH; y++) {
      for (let x = 0; x < HW; x++) {
        const i = y * HW + x, th = bayer(x, y);
        if (kind === 'dissolve') { if (th >= p) a[i] = b[i]; }
        else if (p < 0.5) a[i] = th < p * 2 ? solid : b[i];
        else if (th >= (p - 0.5) * 2) a[i] = solid;
      }
    }
    g.putImageData(main, 0, 0);
  }

  private tintMask(color: string, k: number) {
    const q = Math.round(k * 10) / 10;
    const key = `${color}|${q}`;
    let c = this.tintCache.get(key);
    if (!c) {
      c = canvas(HW, HH);
      const tg = ctx2d(c);
      tg.fillStyle = color;
      for (let y = 0; y < HH; y++) {
        const dy = Math.abs(y - HH / 2) / (HH / 2);
        for (let x = 0; x < HW; x++) {
          const dx = Math.abs(x - HW / 2) / (HW / 2);
          const e = Math.max(dx * dx, dy * dy * 1.2) * q;
          if (e > 0.35 && (e - 0.35) * 2.2 > bayer(x, y)) tg.fillRect(x, y, 1, 1);
        }
      }
      this.tintCache.set(key, c);
    }
    return c;
  }

  private post() {
    const g = this.g;
    if (this.tint) g.drawImage(this.tintMask(this.tint, 0.55 + Math.sin(this.now * 5) * 0.25), 0, 0);
    const gl = Math.max(this.glitch, this.holdGlitch);
    if (gl > 0.02) {
      const n = Math.floor(gl * 12);
      for (let i = 0; i < n; i++) {
        const y = Math.floor(Math.random() * HH), h = 2 + Math.floor(Math.random() * 12);
        const dx = Math.round((Math.random() - 0.5) * 48 * gl);
        g.drawImage(this.cv, 0, y, HW, h, dx, y, HW, h);
        if (Math.random() < 0.5) { g.fillStyle = Math.random() < 0.5 ? '#ff5fb4' : '#5ee8f0'; g.fillRect(Math.random() * HW, y, 20 + Math.random() * 120, 1); }
      }
      this.glitch *= 0.92;
    }
    if (this.flash > 0.02) {
      g.fillStyle = ditherPattern(g, Math.round(this.flash * 16), '#ece2f3');
      g.fillRect(0, 0, HW, HH);
      this.flash *= 0.86;
    }
  }
}

export const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
