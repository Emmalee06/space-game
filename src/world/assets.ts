/**
 * Loads the exported pixel art (public/assets, made by art/*.py): room layer
 * PNGs with their room.json, character sprite sheets with Aseprite-style
 * frame/tag JSON, and the title vista. Everything is cached by URL.
 */

const BASE = `${import.meta.env.BASE_URL}assets/`;
const images = new Map<string, Promise<HTMLImageElement>>();
const json = new Map<string, Promise<unknown>>();

export function image(path: string): Promise<HTMLImageElement> {
  let p = images.get(path);
  if (!p) {
    p = new Promise((resolve, reject) => {
      const im = new Image();
      im.onload = () => resolve(im);
      im.onerror = () => reject(new Error(`missing image ${path}`));
      im.src = BASE + path;
    });
    images.set(path, p);
  }
  return p;
}

export function data<T>(path: string): Promise<T> {
  let p = json.get(path);
  if (!p) {
    p = fetch(BASE + path).then((r) => { if (!r.ok) throw new Error(`missing ${path}`); return r.json(); });
    json.set(path, p);
  }
  return p as Promise<T>;
}

// ---------------------------------------------------------------------------- rooms

export interface RoomLayerDef { id: 'sky' | 'room' | 'light' | 'fore'; src: string; parallax: number; blend?: string }
export interface RoomLight { x: number; y: number; r: number; color: string; flicker: number }
export interface RoomDef { id: string; w: number; h: number; layers: RoomLayerDef[]; lights: RoomLight[] }
export interface RoomArt { def: RoomDef; img: Record<RoomLayerDef['id'], HTMLImageElement> }

const rooms = new Map<string, Promise<RoomArt>>();
export function roomArt(id: string): Promise<RoomArt> {
  let p = rooms.get(id);
  if (!p) {
    p = (async () => {
      const def = await data<RoomDef>(`rooms/${id}/room.json`);
      const ims = await Promise.all(def.layers.map((l) => image(`rooms/${id}/${l.src}`)));
      const img = {} as RoomArt['img'];
      def.layers.forEach((l, i) => { img[l.id] = ims[i]; });
      return { def, img };
    })();
    rooms.set(id, p);
  }
  return p;
}

// ---------------------------------------------------------------------------- sprites

export type Facing = 'side' | 'front' | 'back';
export interface SheetJson {
  frames: { frame: { x: number; y: number; w: number; h: number }; duration: number }[];
  meta: { frameSize: { w: number; h: number }; foot: [number, number]; frameTags: { name: string; from: number; to: number }[]; floats: boolean };
}
export interface Sheet { img: HTMLImageElement; json: SheetJson; tags: Map<string, { from: number; to: number; dur: number }> }

const sheets = new Map<string, Promise<Sheet>>();
const ready = new Map<string, Sheet>();
export function sheet(id: string): Promise<Sheet> {
  let p = sheets.get(id);
  if (!p) {
    p = (async () => {
      const [img, js] = await Promise.all([image(`sprites/${id}.png`), data<SheetJson>(`sprites/${id}.json`)]);
      const tags = new Map<string, { from: number; to: number; dur: number }>();
      for (const t of js.meta.frameTags) tags.set(t.name, { from: t.from, to: t.to, dur: js.frames[t.from].duration });
      const s = { img, json: js, tags };
      ready.set(id, s);
      return s;
    })();
    sheets.set(id, p);
  }
  return p;
}
/** A sheet if already loaded (for the render loop). */
export const sheetNow = (id: string) => ready.get(id) ?? null;

/** Draw one character: feet at (x, y), facing l/r/u/d, walking or idle, at time t. */
export function drawWalker(g: CanvasRenderingContext2D, id: string, x: number, y: number, face: 'l' | 'r' | 'u' | 'd', moving: boolean, t: number, seed = 0) {
  const s = sheetNow(id);
  if (!s) { void sheet(id); return; }
  const dir: Facing = face === 'u' ? 'back' : face === 'd' ? 'front' : 'side';
  const tag = s.tags.get(`${moving ? 'walk' : 'idle'}_${dir}`)!;
  const n = tag.to - tag.from + 1;
  const i = tag.from + (Math.floor((t * 1000 + seed * 137) / tag.dur) % n);
  const f = s.json.frames[i].frame;
  const [fx, fy] = s.json.meta.foot;
  const dx = Math.round(x - fx), dy = Math.round(y - fy);
  if (face === 'l') {
    g.save();
    g.translate(Math.round(x) * 2, 0);
    g.scale(-1, 1);
    g.drawImage(s.img, f.x, f.y, f.w, f.h, dx, dy, f.w, f.h);
    g.restore();
  } else g.drawImage(s.img, f.x, f.y, f.w, f.h, dx, dy, f.w, f.h);
}

export const ALL_WALKERS = ['varga', 'halloran', 'quill', 'oru', 'lumen', 'kite', 'ilse', 'bram', 'tamsin', 'dov', 'nim', 'pell', 'zib', 'pip', 'planet', 'fluffy', 'shroom'] as const;
export type WalkerId = (typeof ALL_WALKERS)[number];
export function preloadAll() {
  return Promise.all([...ALL_WALKERS.map((w) => sheet(w)), ...['bridge', 'concourse', 'council', 'observatory', 'lower', 'quarters', 'engineering', 'garden'].map((r) => roomArt(r))]);
}
