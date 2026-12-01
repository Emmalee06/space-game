/**
 * Seeded 3D value noise + fbm. 3D so planets can be textured on a sphere and
 * rotated without seams.
 */
export function makeNoise3(seed: number) {
  const perm = new Uint8Array(512);
  const vals = new Float32Array(256);
  let s = seed >>> 0 || 1;
  const r = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  const p = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 255; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [p[i], p[j]] = [p[j], p[i]]; }
  for (let i = 0; i < 512; i++) perm[i] = p[i & 255];
  for (let i = 0; i < 256; i++) vals[i] = r();
  const h = (x: number, y: number, z: number) => vals[perm[perm[perm[x & 255] + (y & 255)] + (z & 255)]];
  const f = (t: number) => t * t * (3 - 2 * t);

  function noise(x: number, y: number, z: number) {
    const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
    const xf = f(x - xi), yf = f(y - yi), zf = f(z - zi);
    const l = (a: number, b: number, t: number) => a + (b - a) * t;
    return l(
      l(l(h(xi, yi, zi), h(xi + 1, yi, zi), xf), l(h(xi, yi + 1, zi), h(xi + 1, yi + 1, zi), xf), yf),
      l(l(h(xi, yi, zi + 1), h(xi + 1, yi, zi + 1), xf), l(h(xi, yi + 1, zi + 1), h(xi + 1, yi + 1, zi + 1), xf), yf),
      zf,
    );
  }
  function fbm(x: number, y: number, z: number, oct = 4) {
    let a = 0.5, sum = 0, norm = 0;
    for (let i = 0; i < oct; i++) { sum += a * noise(x, y, z); norm += a; a *= 0.5; x *= 2.03; y *= 2.03; z *= 2.03; }
    return sum / norm;
  }
  return { noise, fbm };
}
