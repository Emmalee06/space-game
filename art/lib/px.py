"""
The pixel painter.

Art is painted at native resolution (the game runs at 480x270 and scales by
whole numbers), one deliberate pixel at a time, in two passes:

 1. FORM. Drawing routines write a material id and a form level (0..1) per
    pixel: a pipe is brighter along its top, a panel has a lit bevel and a
    shadowed lip, a recess is darker. Nothing here is a colour yet.
 2. LIGHT. Every light in the room adds to a light field; the form level is
    multiplied by it and snapped onto the material's hue-shifted ramp with a
    4x4 ordered dither at the band edges. Emissive pixels (screens, lamps,
    crystals) ignore the dark.

So every final colour comes from the palette ramps, shadows pool around the
lamps, and the clusters read as hand-placed pixel art rather than blur. A
separate additive glow layer (also banded and dithered) carries the colour
of the light itself; the game flickers it at runtime.
"""
import math
import os

import numpy as np
from PIL import Image, ImageDraw

from .pal import RAMPS, rgb

BAYER4 = (np.array([[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]], dtype=np.float32) + 0.5) / 16.0

MATS = ['none'] + list(RAMPS.keys())
MAT = {name: i for i, name in enumerate(MATS)}
RAMP_RGB = [np.zeros((1, 3), np.uint8)] + [np.array([rgb(c) for c in RAMPS[m]], np.uint8) for m in MATS[1:]]


def bayer(h, w, ox=0, oy=0):
    ys = (np.arange(h) + oy) % 4
    xs = (np.arange(w) + ox) % 4
    return BAYER4[ys[:, None], xs[None, :]]


def rng(seed):
    return np.random.default_rng(seed)


# --------------------------------------------------------------------------- noise

def value_noise(h, w, cell, seed, octaves=4, persistence=0.5):
    """Smooth fractal value noise in [0,1]."""
    r = rng(seed)
    out = np.zeros((h, w), np.float32)
    amp, tot = 1.0, 0.0
    for o in range(octaves):
        c = max(1, int(cell / (2 ** o)))
        gh, gw = h // c + 3, w // c + 3
        g = r.random((gh, gw)).astype(np.float32)
        ys = np.arange(h) / c
        xs = np.arange(w) / c
        y0 = ys.astype(int); x0 = xs.astype(int)
        fy = ys - y0; fx = xs - x0
        fy = fy * fy * (3 - 2 * fy); fx = fx * fx * (3 - 2 * fx)
        a = g[y0][:, x0]; b = g[y0][:, x0 + 1]; cc = g[y0 + 1][:, x0]; d = g[y0 + 1][:, x0 + 1]
        top = a + (b - a) * fx[None, :]
        bot = cc + (d - cc) * fx[None, :]
        out += amp * (top + (bot - top) * fy[:, None])
        tot += amp
        amp *= persistence
    return out / tot


# --------------------------------------------------------------------------- canvas

class Canvas:
    """Form buffer: material, level, emissive, plus an optional direct-colour overlay."""

    def __init__(self, w, h):
        self.w, self.h = w, h
        self.mat = np.zeros((h, w), np.int16)
        self.lvl = np.zeros((h, w), np.float32)
        self.emit = np.zeros((h, w), bool)
        # pixels painted with an exact colour (eyes, tiny highlights): RGBA
        self.direct = np.zeros((h, w, 4), np.uint8)

    # ---- masks
    def _clip(self, x, y, w, h):
        x0, y0 = max(0, int(x)), max(0, int(y))
        x1, y1 = min(self.w, int(x + w)), min(self.h, int(y + h))
        return x0, y0, x1, y1

    def mask_poly(self, pts):
        im = Image.new('L', (self.w, self.h), 0)
        ImageDraw.Draw(im).polygon([(float(x), float(y)) for x, y in pts], fill=255)
        return np.array(im) > 0

    def mask_ellipse(self, cx, cy, rx, ry):
        im = Image.new('L', (self.w, self.h), 0)
        ImageDraw.Draw(im).ellipse([cx - rx, cy - ry, cx + rx, cy + ry], fill=255)
        return np.array(im) > 0

    def mask_rect(self, x, y, w, h):
        m = np.zeros((self.h, self.w), bool)
        x0, y0, x1, y1 = self._clip(x, y, w, h)
        m[y0:y1, x0:x1] = True
        return m

    # ---- writes
    def put(self, mask, mat, lvl, emit=False):
        """Write material + level where mask. lvl may be a scalar or a full-size array."""
        if isinstance(mat, str):
            mat = MAT[mat]
        self.mat[mask] = mat
        self.lvl[mask] = lvl[mask] if isinstance(lvl, np.ndarray) else lvl
        self.emit[mask] = emit
        self.direct[mask] = 0

    def shade(self, mask, d):
        """Add to the level (form shading) where mask and something is drawn."""
        m = mask & (self.mat > 0)
        if isinstance(d, np.ndarray):
            self.lvl[m] += d[m]
        else:
            self.lvl[m] += d

    def rect(self, x, y, w, h, mat, lvl, emit=False):
        self.put(self.mask_rect(x, y, w, h), mat, lvl, emit)

    def px(self, x, y, mat, lvl, emit=False):
        x, y = int(x), int(y)
        if 0 <= x < self.w and 0 <= y < self.h:
            self.mat[y, x] = MAT[mat] if isinstance(mat, str) else mat
            self.lvl[y, x] = lvl
            self.emit[y, x] = emit

    def color(self, x, y, hexc, a=255):
        x, y = int(x), int(y)
        if 0 <= x < self.w and 0 <= y < self.h:
            r, g, b = rgb(hexc)
            self.direct[y, x] = (r, g, b, a)

    def poly(self, pts, mat, lvl, emit=False):
        self.put(self.mask_poly(pts), mat, lvl, emit)

    def ellipse(self, cx, cy, rx, ry, mat, lvl, emit=False):
        self.put(self.mask_ellipse(cx, cy, rx, ry), mat, lvl, emit)

    def line(self, x0, y0, x1, y1, mat, lvl, emit=False, width=1):
        for x, y in bresenham(x0, y0, x1, y1):
            for dx in range(width):
                self.px(x + dx, y, mat, lvl, emit)

    def vgrad(self, x, y, w, h, mat, l0, l1, emit=False):
        x0, y0, x1, y1 = self._clip(x, y, w, h)
        if x1 <= x0 or y1 <= y0:
            return
        t = np.linspace(0, 1, y1 - y0, dtype=np.float32)[:, None]
        self.mat[y0:y1, x0:x1] = MAT[mat]
        self.lvl[y0:y1, x0:x1] = l0 + (l1 - l0) * t
        self.emit[y0:y1, x0:x1] = emit

    def hgrad(self, x, y, w, h, mat, l0, l1, emit=False):
        x0, y0, x1, y1 = self._clip(x, y, w, h)
        if x1 <= x0 or y1 <= y0:
            return
        t = np.linspace(0, 1, x1 - x0, dtype=np.float32)[None, :]
        self.mat[y0:y1, x0:x1] = MAT[mat]
        self.lvl[y0:y1, x0:x1] = l0 + (l1 - l0) * t
        self.emit[y0:y1, x0:x1] = emit

    # ---- composite shapes
    def panel(self, x, y, w, h, mat, lvl, bevel=1, lit=0.16, dark=0.2, inset=False):
        """A plate: flat face, lit top/left bevel, shadowed bottom/right lip."""
        self.rect(x, y, w, h, mat, lvl)
        s = -1 if inset else 1
        self.rect(x, y, w, bevel, mat, lvl + lit * s)
        self.rect(x, y, bevel, h, mat, lvl + lit * 0.6 * s)
        self.rect(x, y + h - bevel, w, bevel, mat, lvl - dark * s)
        self.rect(x + w - bevel, y, bevel, h, mat, lvl - dark * 0.7 * s)

    def rivets(self, x, y, w, h, mat, lvl, step=8):
        for xx in range(int(x) + 2, int(x + w) - 1, step):
            for yy in (int(y) + 2, int(y + h) - 3):
                self.px(xx, yy, mat, lvl + 0.22)
                self.px(xx + 1, yy + 1, mat, lvl - 0.2)

    def pipe_h(self, x0, x1, y, d, mat, lvl, joints=0, seed=0):
        """Horizontal pipe of diameter d, lit from above, with collar joints."""
        x0, x1 = int(x0), int(x1)
        for i in range(d):
            t = (i + 0.5) / d
            prof = 0.32 * math.cos((t - 0.28) * math.pi) - 0.12
            self.rect(x0, y + i, x1 - x0, 1, mat, lvl + prof)
        self.rect(x0, y + d - 1, x1 - x0, 1, mat, lvl - 0.3)
        if d >= 3:
            self.rect(x0, y + max(0, d // 4), x1 - x0, 1, mat, lvl + 0.34)
        if joints:
            r = rng(seed)
            x = x0 + int(r.integers(4, joints))
            while x < x1 - 4:
                self.rect(x - 1, y - 1, 3, d + 2, mat, lvl + 0.05)
                self.rect(x - 1, y - 1, 3, 1, mat, lvl + 0.3)
                self.rect(x + 1, y - 1, 1, d + 2, mat, lvl - 0.18)
                x += int(r.integers(joints // 2 + 4, joints + 8))

    def pipe_v(self, x, y0, y1, d, mat, lvl, joints=0, seed=0):
        y0, y1 = int(y0), int(y1)
        for i in range(d):
            t = (i + 0.5) / d
            prof = 0.3 * math.cos((t - 0.3) * math.pi) - 0.12
            self.rect(x + i, y0, 1, y1 - y0, mat, lvl + prof)
        self.rect(x + d - 1, y0, 1, y1 - y0, mat, lvl - 0.28)
        if d >= 3:
            self.rect(x + max(0, d // 4), y0, 1, y1 - y0, mat, lvl + 0.3)
        if joints:
            r = rng(seed)
            yy = y0 + int(r.integers(4, joints))
            while yy < y1 - 4:
                self.rect(x - 1, yy - 1, d + 2, 3, mat, lvl + 0.05)
                self.rect(x - 1, yy - 1, d + 2, 1, mat, lvl + 0.28)
                self.rect(x - 1, yy + 1, d + 2, 1, mat, lvl - 0.2)
                yy += int(r.integers(joints // 2 + 4, joints + 8))

    def cable(self, x0, y0, x1, y1, sag, mat, lvl, width=1):
        """A hanging cable: a sagging curve, 1-2px, with a lit top edge."""
        n = max(2, int(abs(x1 - x0) + abs(y1 - y0)))
        prev = None
        for i in range(n + 1):
            t = i / n
            x = x0 + (x1 - x0) * t
            y = y0 + (y1 - y0) * t + sag * 4 * t * (1 - t)
            p = (int(round(x)), int(round(y)))
            if p != prev:
                for k in range(width):
                    self.px(p[0], p[1] + k, mat, lvl - 0.08 * k)
                prev = p

    def grime(self, mask, amount, seed, cell=6):
        """Mottled wear: subtract noise where mask."""
        n = value_noise(self.h, self.w, cell, seed, octaves=3)
        self.shade(mask, -(n - 0.45).clip(0, 1) * amount)

    def speckle(self, mask, density, d, seed):
        r = rng(seed)
        m = mask & (r.random((self.h, self.w)) < density) & (self.mat > 0)
        self.lvl[m] += d


def bresenham(x0, y0, x1, y1):
    x0, y0, x1, y1 = int(round(x0)), int(round(y0)), int(round(x1)), int(round(y1))
    dx, dy = abs(x1 - x0), -abs(y1 - y0)
    sx, sy = (1 if x0 < x1 else -1), (1 if y0 < y1 else -1)
    err = dx + dy
    while True:
        yield x0, y0
        if x0 == x1 and y0 == y1:
            return
        e2 = 2 * err
        if e2 >= dy:
            err += dy; x0 += sx
        if e2 <= dx:
            err += dx; y0 += sy


# --------------------------------------------------------------------------- lighting

class Light:
    def __init__(self, x, y, r, k=1.0, color='#caa9f3', glow=0.5, shape='round', sy=1.0):
        self.x, self.y, self.r, self.k, self.color, self.glow, self.shape, self.sy = x, y, r, k, color, glow, shape, sy


def light_field(w, h, lights, ambient, ambient_grad=None):
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    f = np.full((h, w), ambient, np.float32)
    if ambient_grad is not None:
        a0, a1 = ambient_grad
        f = f + (a0 + (a1 - a0) * (yy / h))
    for L in lights:
        dx = (xx - L.x) / L.r
        dy = (yy - L.y) / (L.r * L.sy)
        if L.shape == 'cone':  # a downward cone from a ceiling lamp
            spread = np.abs(dx) / np.maximum(0.15, (yy - L.y) / (L.r * L.sy) + 0.15)
            d = np.sqrt(dy * dy + (spread * 0.5) ** 2)
            d[yy < L.y] = 9
        else:
            d = np.sqrt(dx * dx + dy * dy)
        f += L.k * np.clip(1 - d, 0, 1) ** 1.6
    return f


def render(cv, lights=(), ambient=0.55, ambient_grad=None, dither=1.0, ox=0, oy=0):
    """Form + light → RGBA, snapped to the material ramps with ordered dither."""
    h, w = cv.h, cv.w
    f = light_field(w, h, lights, ambient, ambient_grad)
    v = np.where(cv.emit, cv.lvl, cv.lvl * f)
    out = np.zeros((h, w, 4), np.uint8)
    b = bayer(h, w, ox, oy) - 0.5
    for mi in range(1, len(MATS)):
        m = cv.mat == mi
        if not m.any():
            continue
        ramp = RAMP_RGB[mi]
        n = len(ramp)
        idx = np.clip(np.floor(v[m] * (n - 1) + 0.5 + b[m] * dither), 0, n - 1).astype(int)
        out[m, :3] = ramp[idx]
        out[m, 3] = 255
    d = cv.direct[:, :, 3] > 0
    out[d] = cv.direct[d]
    return out


def glow_layer(w, h, lights, bands=4, alpha=110, ox=0, oy=0):
    """The colour of the light itself: banded, dithered radial glows (blended additively in game)."""
    out = np.zeros((h, w, 4), np.float32)
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    b = bayer(h, w, ox, oy)
    for L in lights:
        if L.glow <= 0:
            continue
        rr = L.r * 0.9
        d = np.sqrt(((xx - L.x) / rr) ** 2 + ((yy - L.y) / (rr * L.sy)) ** 2)
        if L.shape == 'cone':
            spread = np.abs(xx - L.x) / np.maximum(4, (yy - L.y) * 0.55 + 6)
            d = np.maximum(d, spread * 0.9)
            d[yy < L.y - 3] = 9
        t = np.clip(1 - d, 0, 1) ** 1.4 * bands
        q = np.floor(t + b * 0.999) / bands  # banded with dithered edges
        c = np.array(rgb(L.color), np.float32)
        a = q * L.glow
        out[:, :, :3] += c[None, None, :] * a[:, :, None]
        out[:, :, 3] = np.maximum(out[:, :, 3], a)
    rgbv = np.clip(out[:, :, :3], 0, 255)
    res = np.zeros((h, w, 4), np.uint8)
    res[:, :, :3] = rgbv.astype(np.uint8)
    res[:, :, 3] = (np.clip(out[:, :, 3], 0, 1) * alpha).astype(np.uint8)
    return res


# --------------------------------------------------------------------------- image utils

def blank(w, h):
    return np.zeros((h, w, 4), np.uint8)


def over(dst, src, x=0, y=0):
    """Alpha-composite src onto dst at (x, y), in place (hard pixel alpha for >0)."""
    h, w = src.shape[:2]
    x0, y0 = max(0, x), max(0, y)
    x1, y1 = min(dst.shape[1], x + w), min(dst.shape[0], y + h)
    if x1 <= x0 or y1 <= y0:
        return dst
    s = src[y0 - y:y1 - y, x0 - x:x1 - x].astype(np.float32)
    d = dst[y0:y1, x0:x1].astype(np.float32)
    a = s[:, :, 3:4] / 255.0
    d[:, :, :3] = s[:, :, :3] * a + d[:, :, :3] * (1 - a)
    d[:, :, 3:4] = np.maximum(d[:, :, 3:4], s[:, :, 3:4])
    dst[y0:y1, x0:x1] = d.astype(np.uint8)
    return dst


def outline(img, color, diag=False):
    """1px outline around opaque pixels (selective-outline style: caller recolours)."""
    a = img[:, :, 3] > 0
    n = np.zeros_like(a)
    n[1:] |= a[:-1]; n[:-1] |= a[1:]; n[:, 1:] |= a[:, :-1]; n[:, :-1] |= a[:, 1:]
    if diag:
        n[1:, 1:] |= a[:-1, :-1]; n[:-1, :-1] |= a[1:, 1:]; n[1:, :-1] |= a[:-1, 1:]; n[:-1, 1:] |= a[1:, :-1]
    edge = n & ~a
    out = img.copy()
    out[edge] = (*rgb(color), 255)
    return out


def save_png(img, path):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    Image.fromarray(img, 'RGBA').save(path, optimize=True)


def upscale(img, k):
    return img.repeat(k, 0).repeat(k, 1)
