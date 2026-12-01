import { FH, FW, H, VP, W, bayer, canvas, ctx2d, type Ctx } from './paint';

/** A scene draws itself every frame. `t` is seconds since the scene started. */
export interface Scene {
  draw(g: Ctx, t: number): void;
}

export type Transition = 'cut' | 'dissolve' | 'black' | 'glitch' | 'white';

interface ActiveTransition {
  kind: Transition;
  from: Scene;
  fromStart: number;
  start: number;
  dur: number;
  resolve: () => void;
}

/**
 * The Stage owns the single 320x180 canvas, scales it to the window with
 * crisp integer scaling where possible, runs the render loop, and performs
 * transitions between scenes. UI is a DOM overlay sized in art-pixels via the
 * CSS variable --u, so text and frames stay aligned with the pixel grid.
 */
export class Stage {
  readonly root: HTMLElement;
  /** Overlay exactly covering the viewport. */
  readonly overlay: HTMLElement;
  /** Layer covering the whole console frame (HUD panels, buttons). */
  readonly hud: HTMLElement;
  readonly frame: HTMLCanvasElement;
  private cv: HTMLCanvasElement;
  private g: Ctx;
  private off = canvas(W, H);
  private og = ctx2d(this.off);
  private scene: Scene | null = null;
  private sceneStart = 0;
  private trans: ActiveTransition | null = null;
  private now = 0;
  /** Post effects. */
  glitch = 0; // 0..1 intensity, decays unless held
  holdGlitch = 0;
  shake = 0;
  flash = 0;
  tint: string | null = null; // e.g. red alert wash
  paused = false;

  constructor(parent: HTMLElement) {
    this.cv = canvas(W, H);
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
    fit();
    const loop = (ms: number) => {
      this.now = ms / 1000;
      if (!this.paused) this.render();
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  private fit() {
    const vw = window.innerWidth, vh = window.innerHeight;
    let s = Math.min(vw / FW, vh / FH);
    if (s >= 2) s = Math.floor(s); // crisp integer scaling when there's room
    this.root.style.width = `${Math.round(FW * s)}px`;
    this.root.style.height = `${Math.round(FH * s)}px`;
    this.root.style.setProperty('--u', `${s}px`);
  }

  get time() {
    return this.now - this.sceneStart;
  }

  /** Switch scenes with a transition. Resolves when the transition ends. */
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

  private render() {
    const g = this.g;
    if (!this.scene) { g.fillStyle = '#07060f'; g.fillRect(0, 0, W, H); return; }
    g.save();
    if (this.shake > 0.01) {
      g.translate(Math.round((Math.random() - 0.5) * this.shake * 6), Math.round((Math.random() - 0.5) * this.shake * 4));
      this.shake *= 0.9;
    }
    g.fillStyle = '#07060f';
    g.fillRect(-8, -8, W + 16, H + 16);
    this.scene.draw(g, this.now - this.sceneStart);
    g.restore();

    const tr = this.trans;
    if (tr) {
      const p = Math.min(1, (this.now - tr.start) / tr.dur);
      this.og.fillStyle = '#07060f';
      this.og.fillRect(0, 0, W, H);
      tr.from.draw(this.og, this.now - tr.fromStart);
      this.composite(tr.kind, p);
      if (p >= 1) { this.trans = null; tr.resolve(); }
    }
    this.post();
  }

  /** Blend outgoing (offscreen) over incoming (main) using a dither mask. */
  private composite(kind: Transition, p: number) {
    const g = this.g;
    if (kind === 'glitch') {
      // Outgoing scene tears apart in horizontal slices.
      for (let y = 0; y < H; y += 3) {
        if (Math.random() < p) continue;
        const dx = Math.round((Math.random() - 0.5) * 40 * p);
        g.drawImage(this.off, 0, y, W, 3, dx, y, W, 3);
      }
      return;
    }
    const main = g.getImageData(0, 0, W, H);
    const a = new Uint32Array(main.data.buffer);
    const b = new Uint32Array(this.og.getImageData(0, 0, W, H).data.buffer);
    const solid = kind === 'white' ? 0xffffeef4 : 0xff0f0607;
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const i = y * W + x, th = bayer(x, y);
        if (kind === 'dissolve') { if (th >= p) a[i] = b[i]; }
        else {
          // black/white: out to solid in the first half, in from solid in the second half
          if (p < 0.5) a[i] = th < p * 2 ? solid : b[i];
          else if (th >= (p - 0.5) * 2) a[i] = solid;
        }
      }
    }
    g.putImageData(main, 0, 0);
  }

  private post() {
    const g = this.g;
    if (this.tint) {
      // Pulsing dithered vignette in the tint colour (red alert).
      const k = 0.55 + Math.sin(this.now * 5) * 0.25;
      g.fillStyle = this.tint;
      for (let y = 0; y < H; y++) {
        const dy = Math.abs(y - H / 2) / (H / 2);
        for (let x = 0; x < W; x++) {
          const dx = Math.abs(x - W / 2) / (W / 2);
          const e = Math.max(dx * dx, dy * dy * 1.2) * k;
          if (e > 0.35 && (e - 0.35) * 2.2 > bayer(x, y)) g.fillRect(x, y, 1, 1);
        }
      }
    }
    const gl = Math.max(this.glitch, this.holdGlitch);
    if (gl > 0.02) {
      const n = Math.floor(gl * 10);
      for (let i = 0; i < n; i++) {
        const y = Math.floor(Math.random() * H), h = 1 + Math.floor(Math.random() * 6);
        const dx = Math.round((Math.random() - 0.5) * 24 * gl);
        g.drawImage(this.cv, 0, y, W, h, dx, y, W, h);
        if (Math.random() < 0.5) { g.fillStyle = Math.random() < 0.5 ? '#ff5fb4' : '#5ee8f0'; g.fillRect(Math.random() * W, y, 10 + Math.random() * 60, 1); }
      }
      this.glitch *= 0.92;
    }
    if (this.flash > 0.02) {
      g.fillStyle = '#f4eeff';
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (bayer(x, y) < this.flash) g.fillRect(x, y, 1, 1);
      this.flash *= 0.86;
    }
  }
}

export const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
