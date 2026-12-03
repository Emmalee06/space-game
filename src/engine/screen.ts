import { bayer, canvas, ctx2d, type Ctx } from './paint';

const patterns = new Map<string, CanvasPattern>();
/** A 4×4 ordered-dither fill pattern covering `amount` (0..1) of pixels. Cheap full-screen dithering. */
export function ditherPattern(g: Ctx, amount: number, color: string): CanvasPattern {
  const level = Math.max(0, Math.min(16, Math.round(amount * 16)));
  const key = `${color}|${level}`;
  let p = patterns.get(key);
  if (!p) {
    const c = canvas(4, 4);
    const cg = ctx2d(c);
    cg.fillStyle = color;
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) if (bayer(x, y) < level / 16) cg.fillRect(x, y, 1, 1);
    p = g.createPattern(c, 'repeat')!;
    patterns.set(key, p);
  }
  return p;
}

/**
 * Full-screen pixel renderer. No frame, no letterbox: the canvas covers the
 * whole window. The art resolution adapts to the window so pixels stay crisp
 * (an integer scale) and about 360 art pixels tall, which keeps the fine
 * pixel look on any screen.
 *
 * The UI is a DOM layer over the canvas. CSS uses --px (one art pixel in CSS
 * pixels) so text and panels line up with the pixel grid.
 */

/** Current CSS pixels per art pixel (updated on resize). */
export let SCALE = 2;

export interface View { draw(g: Ctx, w: number, h: number, t: number, dt: number): void }

export class Screen {
  readonly cv: HTMLCanvasElement;
  readonly g: Ctx;
  readonly ui: HTMLElement;
  w = 640;
  h = 360;
  scale = 2;
  private view: View | null = null;
  private last = 0;
  private t0 = 0;
  /** Fade to black amount 0..1 (dithered). */
  fade = 0;
  private fadeTarget = 0;
  private fadeSpeed = 3;
  shake = 0;

  constructor(parent: HTMLElement) {
    this.cv = document.createElement('canvas');
    this.cv.className = 'screen';
    this.g = ctx2d(this.cv);
    this.ui = document.createElement('div');
    this.ui.className = 'ui';
    parent.append(this.cv, this.ui);
    window.addEventListener('resize', () => this.fit());
    this.fit();
    requestAnimationFrame((ms) => this.frame(ms));
  }

  private fit() {
    const vw = window.innerWidth, vh = window.innerHeight;
    // Aim for ~360 art px tall, never fewer than ~300 px wide.
    let s = Math.max(1, Math.round(vh / 360));
    while (s > 1 && vw / s < 300) s--;
    this.scale = s;
    SCALE = s;
    this.w = Math.ceil(vw / s);
    this.h = Math.ceil(vh / s);
    this.cv.width = this.w;
    this.cv.height = this.h;
    this.cv.style.width = `${this.w * s}px`;
    this.cv.style.height = `${this.h * s}px`;
    this.g.imageSmoothingEnabled = false;
    document.documentElement.style.setProperty('--px', `${s}px`);
    // UI unit: 1px at 720p, scaling with the window so text stays readable.
    document.documentElement.style.setProperty('--u', `${Math.max(0.85, Math.min(vh / 720, vw / 1100)).toFixed(3)}px`);
  }

  setView(v: View) { this.view = v; this.t0 = performance.now(); }

  /** Fade to black, swap, fade back in. */
  async transition(next: () => void, ms = 450) {
    this.fadeTarget = 1; this.fadeSpeed = 1000 / ms;
    await new Promise((r) => setTimeout(r, ms));
    next();
    this.fadeTarget = 0;
    await new Promise((r) => setTimeout(r, ms));
  }

  private frame(ms: number) {
    const dt = Math.min(0.05, (ms - (this.last || ms)) / 1000);
    this.last = ms;
    const g = this.g;
    g.save();
    if (this.shake > 0.05) { g.translate(Math.round((Math.random() - 0.5) * this.shake * 4), Math.round((Math.random() - 0.5) * this.shake * 3)); this.shake *= 0.88; }
    g.fillStyle = '#05040c';
    g.fillRect(-4, -4, this.w + 8, this.h + 8);
    this.view?.draw(g, this.w, this.h, Math.max(0, (ms - this.t0) / 1000), dt);
    g.restore();
    // Dithered fade
    if (this.fade !== this.fadeTarget) {
      const step = dt * this.fadeSpeed;
      this.fade = this.fade < this.fadeTarget ? Math.min(this.fadeTarget, this.fade + step) : Math.max(this.fadeTarget, this.fade - step);
    }
    if (this.fade > 0.01) {
      g.fillStyle = this.fade > 0.98 ? '#05040c' : ditherPattern(g, this.fade, '#05040c');
      g.fillRect(0, 0, this.w, this.h);
    }
    requestAnimationFrame((m) => this.frame(m));
  }
}
