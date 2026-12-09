import { W, H, type Ctx } from '../engine/paint';
import type { Scene } from '../engine/stage';
import { data, image } from './assets';

/**
 * The home screen: the pixel vista from art/title.py, its layers drifting
 * at different rates (deep space, the nebula and galaxy, the planets, the
 * asteroids close by) with the sparkles twinkling.
 */
interface TitleJson { w: number; h: number; layers: { id: string; src: string; parallax: number }[]; twinkles: { x: number; y: number; s: number }[] }

export class TitleScene implements Scene {
  private layers: { img: HTMLImageElement; parallax: number }[] = [];
  private json: TitleJson | null = null;

  constructor() {
    void data<TitleJson>('title/title.json').then(async (j) => {
      this.json = j;
      const ims = await Promise.all(j.layers.map((l) => image(`title/${l.src}`)));
      this.layers = j.layers.map((l, i) => ({ img: ims[i], parallax: l.parallax }));
    });
  }

  draw(g: Ctx, t: number) {
    g.fillStyle = '#020310';
    g.fillRect(0, 0, W, H);
    const j = this.json;
    if (!j || !this.layers.length) return;
    g.imageSmoothingEnabled = false;
    // a slow orbit: the camera drifts in a long ellipse
    const dx = Math.sin(t * 0.05) * 22, dy = Math.cos(t * 0.04) * 8;
    const ox = (j.w - W) / 2, oy = (j.h - H) / 2;
    for (const l of this.layers) g.drawImage(l.img, Math.round(-ox + dx * l.parallax), Math.round(-oy + dy * l.parallax));
    // twinkles: the bright sparkles breathe
    for (const tw of j.twinkles) {
      const k = (Math.sin(t * 1.7 + tw.x * 0.13) + 1) / 2;
      if (k < 0.6) continue;
      const x = Math.round(tw.x - ox + dx), y = Math.round(tw.y - oy + dy);
      g.fillStyle = '#ffffff';
      g.fillRect(x, y - tw.s - 1, 1, 1); g.fillRect(x, y + tw.s + 1, 1, 1);
      g.fillRect(x - tw.s - 1, y, 1, 1); g.fillRect(x + tw.s + 1, y, 1, 1);
    }
  }
}
