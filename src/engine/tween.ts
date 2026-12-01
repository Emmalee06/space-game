/** Tiny tween helper for cinematic camera moves and fades. */
export type Ease = (t: number) => number;
export const ease = {
  linear: (t: number) => t,
  inOut: (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2),
  out: (t: number) => 1 - (1 - t) ** 3,
  in: (t: number) => t * t * t,
};

export function tween<T extends object>(obj: T, to: Partial<Record<keyof T, number>>, ms: number, e: Ease = ease.inOut): Promise<void> {
  const from: Record<string, number> = {};
  for (const k of Object.keys(to)) from[k] = (obj as Record<string, number>)[k];
  const start = performance.now();
  return new Promise((resolve) => {
    const step = (now: number) => {
      const p = Math.min(1, (now - start) / Math.max(1, ms));
      const k = e(p);
      for (const key of Object.keys(to)) (obj as Record<string, number>)[key] = from[key] + ((to as Record<string, number>)[key] - from[key]) * k;
      if (p < 1) requestAnimationFrame(step);
      else resolve();
    };
    requestAnimationFrame(step);
  });
}

export interface Cam { x: number; y: number; z: number }
export const cam = (x = 0, y = 0, z = 1): Cam => ({ x, y, z });
