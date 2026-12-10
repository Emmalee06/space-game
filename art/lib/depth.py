"""
Depth, the way Rain World does it: a scene is a stack of plates, and the
farther a plate is, the more of the scene's air lies between it and you. Far
things are painted with their material ramps pulled toward the colour of the
air (less contrast, lighter, bluer at night, warmer at dawn); near things keep
their full ramps and their darkest darks. Fog banks between the plates are
dithered whole-pixel masks, never soft gradients.

    m = depth.mat('steel', AIR, 0.6)      # steel seen through 60% of the air
    cv.rect(x, y, w, h, m, 0.4)           # paint with it like any material
"""
import numpy as np

from . import px
from .pal import RAMPS, rgb


def hexc(c):
    return '#%02x%02x%02x' % tuple(int(max(0, min(255, round(v)))) for v in c)


def mixc(a, b, k):
    ra, rb = rgb(a), rgb(b)
    return hexc([x * (1 - k) + y * k for x, y in zip(ra, rb)])


def register(name, cols):
    """Add (or replace) a material ramp at runtime, usable by Canvas and render()."""
    arr = np.array([rgb(c) for c in cols], np.uint8)
    if name in px.MAT:
        px.RAMP_RGB[px.MAT[name]] = arr
    else:
        px.MATS.append(name)
        px.MAT[name] = len(px.MATS) - 1
        px.RAMP_RGB.append(arr)
    return name


def mat(base, air, k, lift=0.0):
    """`base` seen through k of `air`: each step pulled toward the air, the darks most of all."""
    name = f'{base}~{air}~{k:.2f}~{lift:.2f}'
    if name in px.MAT:
        return name
    ramp = RAMPS[base]
    n = len(ramp)
    cols = []
    for i, c in enumerate(ramp):
        # darks are lifted further than lights: distance flattens the shadows first
        kk = min(1.0, k * (1.0 + lift * (1 - i / (n - 1))))
        cols.append(mixc(c, air, kk))
    return register(name, cols)


def custom(name, cols):
    return register(name, list(cols))


def mist(w, h, y0, y1, seed, density=0.5, cell=34, color='#ffffff', squash=3, tile=80):
    """A fog bank: long, low, ragged; thinning toward its top and bottom edges,
    turned into whole pixels by ordered dither (alpha is all-or-nothing).
    With `tile`, the bank wraps seamlessly at w (for scrolling)."""
    ww = w + tile
    n = px.value_noise(h * squash, ww, cell, seed, 4, 0.55)[::squash][:h]
    if tile:
        a = (np.arange(tile, dtype=np.float32) / tile)[None, :]
        n[:, :tile] = n[:, :tile] * a + n[:, w:w + tile] * (1 - a)
    v = n[:, :w]
    yy = np.arange(h, dtype=np.float32)[:, None]
    mid, half = (y0 + y1) / 2, max(1.0, (y1 - y0) / 2)
    band = np.clip(1 - np.abs(yy - mid) / half, 0, 1) ** 0.7
    v = np.clip((v - 0.5) * 2.2 + 0.5, 0, 1) * band * density * 2
    b = px.bayer(h, w)
    out = np.zeros((h, w, 4), np.uint8)
    on = v > b * 0.92 + 0.06
    out[on, :3] = rgb(color)
    out[on, 3] = 255
    return out


def add(dst, glow):
    """Additive composite of a glow layer (as the game does with 'lighter'), in place."""
    a = glow[:, :, 3:4].astype(np.float32) / 255.0
    d = dst[:, :, :3].astype(np.float32) + glow[:, :, :3].astype(np.float32) * a
    dst[:, :, :3] = np.clip(d, 0, 255).astype(np.uint8)
    return dst


def sky_at(sky, y):
    """The sky's colour along row y (its median), for silhouettes painted into the air."""
    y = int(max(0, min(sky.shape[0] - 1, y)))
    return np.median(sky[y, :, :3], axis=0)


def silhouette(img, mask, k=0.16, toward='#05061a', speck=None, seed=0, rim=None):
    """Paint a shape into the sky by darkening the sky behind it a little (aerial
    perspective that follows the sky's own bands); optional lit specks and a rim row."""
    h, w = mask.shape
    t = np.array(rgb(toward), np.float32)
    rows = np.array([sky_at(img, y) for y in range(h)], np.float32)
    kk = np.asarray(k, np.float32).reshape(-1, 1) if np.ndim(k) else np.full((h, 1), k, np.float32)
    col = rows * (1 - kk) + t * kk
    b = px.bayer(h, w)
    n = px.value_noise(h, w, 6, seed, 2)
    tex = (n - 0.5) * 0.08 + (b - 0.5) * 0.04
    ys, xs = np.nonzero(mask)
    c = col[ys] * (1 - tex[ys, xs, None])
    img[ys, xs, :3] = np.clip(c, 0, 255).astype(np.uint8)
    img[ys, xs, 3] = 255
    if rim is not None:
        top = mask & ~np.vstack([np.zeros((1, w), bool), mask[:-1]])
        rr = np.array(rgb(rim), np.float32)
        ys, xs = np.nonzero(top)
        img[ys, xs, :3] = (img[ys, xs, :3].astype(np.float32) * 0.5 + rr * 0.5).astype(np.uint8)
    if speck:
        r = px.rng(seed + 1)
        ys, xs = np.nonzero(mask)
        pick = r.random(len(ys)) < speck[0]
        sc = np.array(rgb(speck[1]), np.float32)
        img[ys[pick], xs[pick], :3] = (img[ys[pick], xs[pick], :3].astype(np.float32) * 0.45 + sc * 0.55).astype(np.uint8)
    return img


def shafts(w, h, beams, color='#d6e0ff', seed=0):
    """Light falling through gaps: long dithered beams (additive in game).
    beams: (x_top, width_top, x_bottom, width_bottom, y0, y1, strength)."""
    out = np.zeros((h, w, 4), np.uint8)
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    b = px.bayer(h, w)
    noise = px.value_noise(h, w, 20, seed, 2)
    c = rgb(color)
    for xt, wt, xb, wb, y0, y1, k in beams:
        t = np.clip((yy - y0) / max(1, y1 - y0), 0, 1)
        cx = xt + (xb - xt) * t
        hw = (wt + (wb - wt) * t) / 2
        inside = (np.abs(xx - cx) < hw) & (yy >= y0) & (yy <= y1)
        edge = 1 - np.clip(np.abs(xx - cx) / np.maximum(hw, 1), 0, 1)
        fade = np.sin(t * np.pi) ** 0.6
        v = edge ** 0.7 * fade * k * (0.65 + 0.35 * noise)
        on = inside & (v > b * 0.85)
        out[on, :3] = c
        out[on, 3] = np.maximum(out[on, 3], (70 + 120 * v[on]).astype(np.uint8))
    return out


def sky_bands(w, h, stops, seed=0, wobble=0.05, span=None):
    """A sky as banded, dithered colour steps (top to bottom through `stops`,
    reaching the last one at row `span`)."""
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    v = yy / ((span or h) - 1) + (px.value_noise(h, w, 90, seed, 2) - 0.5) * wobble
    v = np.clip(v, 0, 1)
    n = len(stops)
    rr = np.array([rgb(c) for c in stops], np.float32)
    b = px.bayer(h, w) - 0.5
    idx = np.clip(np.floor(v * (n - 1) + 0.5 + b * 0.9), 0, n - 1).astype(int)
    out = np.zeros((h, w, 4), np.uint8)
    out[:, :, :3] = rr[idx].astype(np.uint8)
    out[:, :, 3] = 255
    return out
