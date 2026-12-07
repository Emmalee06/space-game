"""
Space, painted in pixels: dithered nebula bands, a spiral galaxy, banded
planets with rings and moons, lumpy asteroids, and stars from single pixels
up to long four-pointed sparkles. Shared by the title screen and every
window aboard the ship.
"""
import math

import numpy as np

from .pal import RAMPS, rgb
from .px import BAYER4, bayer, blank, rng, value_noise

def ramp_rgb(name):
    return np.array([rgb(c) for c in RAMPS[name]], np.float32)


def quantize(v, ramp, dither=1.0, ox=0, oy=0):
    """v (h,w) in 0..1 → RGB via ramp with ordered dither."""
    h, w = v.shape
    n = len(ramp)
    b = bayer(h, w, ox, oy) - 0.5
    idx = np.clip(np.floor(v * (n - 1) + 0.5 + b * dither), 0, n - 1).astype(int)
    return ramp[idx]


def deep(w, h, seed, top='#05061a', bottom='#0e155e'):
    """The base: deep space with a slow gradient, dithered between a few steps."""
    sp = ramp_rgb('space')
    yy = np.linspace(0, 1, h)[:, None] * np.ones((1, w))
    n = value_noise(h, w, 90, seed, 3)
    v = 0.12 + yy * 0.32 + (n - 0.5) * 0.35
    img = blank(w, h)
    img[:, :, :3] = quantize(np.clip(v, 0, 1), sp).astype(np.uint8)
    img[:, :, 3] = 255
    return img


NEBULA_RAMPS = {
    # dark → light; most of a cloud lives in the lower half of its ramp
    'violet': ['#0a0c30', '#11184a', '#16286a', '#1e1a5c', '#2e1a60', '#46287e', '#62389c', '#8452b8', '#b37ad4', '#d86cc0', '#caa9f3', '#ffb4e0', '#f8f0ff'],
    'blue': ['#080a2c', '#0e155e', '#142a7a', '#1c4898', '#206abc', '#4a86d4', '#7997e6', '#a6b8f2', '#d6e0ff'],
    'pink': ['#0c0828', '#1c1042', '#320a3a', '#561454', '#842070', '#b42e90', '#e04aae', '#ff7cc8', '#ffb4e0', '#ffe6f4'],
    'teal': ['#060a2c', '#062a34', '#0a4450', '#0f6670', '#178c8e', '#2ab4a8', '#55dcc6', '#9af2e0'],
}


def nebula(w, h, seed, path, width, ramp='violet', strength=1.0, cell=60, dust=0.55, gamma=1.5):
    """
    A nebula band following `path`: billowing fractal clouds around the
    polyline, carved by darker dust lanes, snapped onto a dark-to-light ramp
    with ordered dither. Most of the cloud stays dark; only ridges catch
    light. Returns RGBA (transparent where there is no cloud).
    """
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    d = np.full((h, w), 1e9, np.float32)
    for (x0, y0), (x1, y1) in zip(path[:-1], path[1:]):
        vx, vy = x1 - x0, y1 - y0
        L2 = vx * vx + vy * vy
        t = np.clip(((xx - x0) * vx + (yy - y0) * vy) / L2, 0, 1)
        dd = np.hypot(xx - (x0 + t * vx), yy - (y0 + t * vy))
        d = np.minimum(d, dd)
    n1 = value_noise(h, w, cell, seed, 5, 0.55)
    n2 = value_noise(h, w, cell * 0.4, seed + 1, 5, 0.55)
    n3 = value_noise(h, w, cell * 0.25, seed + 2, 3, 0.5)
    warp = (n1 - 0.5) * width * 1.6
    core = np.clip(1 - (d + warp) / width, 0, 1)
    v = core * (0.25 + n2 * 1.0) * strength
    # dust lanes: thin dark filaments through the cloud
    lanes = np.clip(1 - np.abs(n3 - 0.5) * 9, 0, 1) * dust
    v = np.clip(v - lanes * core * 0.5, 0, 1) ** gamma
    rr = np.array([rgb(c) for c in NEBULA_RAMPS[ramp]], np.float32)
    img = blank(w, h)
    img[:, :, :3] = quantize(np.clip(v * 1.15, 0, 1), rr).astype(np.uint8)
    b = bayer(h, w)
    img[:, :, 3] = np.where(v > 0.035 + b * 0.06, 255, 0)
    return img


def stars(img, seed, n, area=None, cols=('#f4f6ff', '#caa9f3', '#a6b8f2', '#dcfff6', '#ffb4e0'), dim=('#26389a', '#434b88', '#4a86d4')):
    """Scatter stars: mostly dim single pixels, some bright, some with a cross."""
    h, w = img.shape[:2]
    r = rng(seed)
    x0, y0, x1, y1 = area or (0, 0, w, h)
    out = []
    for _ in range(n):
        x, y = int(r.integers(x0, x1)), int(r.integers(y0, y1))
        k = r.random()
        if k < 0.72:
            c = dim[int(r.integers(len(dim)))]
            img[y, x] = (*rgb(c), 255)
        elif k < 0.95:
            c = cols[int(r.integers(len(cols)))]
            img[y, x] = (*rgb(c), 255)
        else:
            c = cols[int(r.integers(len(cols)))]
            cross(img, x, y, 1, c)
            out.append((x, y))
    return out


def put(img, x, y, c, a=255):
    h, w = img.shape[:2]
    if 0 <= x < w and 0 <= y < h:
        img[y, x] = (*rgb(c), a)


def cross(img, x, y, arm, c, core='#ffffff', dim=None):
    put(img, x, y, core)
    dim = dim or c
    for i in range(1, arm + 1):
        cc = c if i < arm else dim
        for dx, dy in ((i, 0), (-i, 0), (0, i), (0, -i)):
            put(img, x + dx, y + dy, cc)


def sparkle(img, x, y, size, c='#caa9f3', core='#ffffff'):
    """A four-pointed star with long thin arms and a soft diamond halo."""
    put(img, x, y, core)
    for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
        put(img, x + dx, y + dy, core)
    for i in range(2, size + 1):
        cc = c if i < size * 0.6 else '#7997e6'
        for dx, dy in ((i, 0), (-i, 0), (0, i), (0, -i)):
            put(img, x + dx, y + dy, cc)
    if size >= 4:
        for dx, dy in ((1, 1), (-1, 1), (1, -1), (-1, -1)):
            put(img, x + dx, y + dy, c)


def galaxy(w, h, cx, cy, R, seed, tilt=0.42, rot=0.4, arms=2):
    """A tilted spiral galaxy: two log-spiral arms of dithered dust and a white-hot core."""
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    dx, dy = xx - cx, yy - cy
    c, s = math.cos(rot), math.sin(rot)
    u = dx * c + dy * s
    v = (-dx * s + dy * c) / tilt
    r = np.hypot(u, v) / R
    th = np.arctan2(v, u)
    n = value_noise(h, w, 8, seed, 3)
    arm = np.zeros_like(r)
    for k in range(arms):
        ph = th - np.log(np.maximum(r, 0.02)) * 3.2 + k * 2 * math.pi / arms
        arm = np.maximum(arm, (np.cos(ph) * 0.5 + 0.5) ** 3)
    body = np.clip(1 - r, 0, 1)
    val = body * (arm * 0.8 + 0.25) * (0.7 + n * 0.6) + np.clip(1 - r * 4.2, 0, 1) ** 1.5 * 1.4
    val = np.clip(val, 0, 1.4)
    img = blank(w, h)
    pk = ramp_rgb('pink'); vi = ramp_rgb('violet')
    col = quantize(np.clip(val, 0, 1), vi)
    hot = quantize(np.clip((val - 0.55) * 1.8, 0, 1), pk)
    col = np.where((val > 0.6)[:, :, None], hot, col)
    core = val > 1.05
    col[core] = rgb('#fff6fc')
    b = bayer(h, w)
    a = val > 0.12 + b * 0.18
    img[:, :, :3] = col.astype(np.uint8)
    img[:, :, 3] = np.where(a, 255, 0)
    return img


def planet(R, ramp, seed, light=(-0.6, -0.5), bands=0.0, ring=None, craters=0, atmo='#7997e6', rim=None, cloud=0.0, size_pad=None):
    """A banded, lit sphere snapped to a ramp, with a dithered terminator and rim light."""
    pad = size_pad or (int(R * (2.4 if ring else 0.35)) + 3)
    S = int(2 * R + 2 * pad)
    c = S / 2
    yy, xx = np.mgrid[0:S, 0:S].astype(np.float32)
    nx, ny = (xx - c + 0.5) / R, (yy - c + 0.5) / R
    d2 = nx * nx + ny * ny
    inside = d2 <= 1
    nz = np.sqrt(np.clip(1 - d2, 0, 1))
    lx, ly = light
    lz = math.sqrt(max(0.05, 1 - lx * lx - ly * ly))
    lam = np.clip(nx * lx + ny * ly + nz * lz, -1, 1)
    shade = np.clip(lam * 0.8 + 0.18, 0, 1) ** 1.1
    tex = np.zeros_like(shade)
    if bands:
        n = value_noise(S, S, R * 0.35, seed, 3)
        tex += np.sin((ny * 7 + (n - 0.5) * 2.2) * math.pi) * bands
    if cloud:
        tex += (value_noise(S, S, R * 0.3, seed + 3, 4) - 0.5) * cloud
    if craters:
        r = rng(seed)
        for _ in range(craters):
            cx_, cy_ = r.uniform(-0.7, 0.7), r.uniform(-0.7, 0.7)
            cr = r.uniform(0.06, 0.18)
            dd = np.hypot(nx - cx_, ny - cy_)
            tex -= np.where(dd < cr, 0.18, 0) - np.where((dd >= cr) & (dd < cr * 1.25), 0.08, 0)
    val = np.clip(shade + tex * shade, 0, 1)
    img = blank(S, S)
    rr = ramp_rgb(ramp)
    col = quantize(val, rr)
    img[inside, :3] = col[inside].astype(np.uint8)
    img[inside, 3] = 255
    # rim light on the lit limb, atmosphere halo
    edge = inside & (d2 > (1 - 2.2 / R) ** 2)
    rimm = edge & (lam > -0.1)
    img[rimm, :3] = rgb(rim or RAMPS[ramp][-2])
    halo = (~inside) & (d2 < (1 + 3.0 / R) ** 2)
    hb = bayer(S, S)
    hm = halo & (hb < 0.5) & ((nx * lx + ny * ly) > -0.2)
    img[hm, :3] = rgb(atmo); img[hm, 3] = 255
    if ring:
        rc, rw, rtilt = ring  # colour ramp name, width (in R), tilt
        ru = nx
        rv = ny / rtilt
        rd = np.hypot(ru, rv)
        band = (rd > 1.35) & (rd < 1.35 + rw)
        front = ny > 0 if rtilt > 0 else ny < 0
        rn = value_noise(S, S, 3, seed + 9, 2)
        rval = np.clip(0.45 + (np.sin(rd * 26) * 0.18) + (rn - 0.5) * 0.3 + (nx * lx) * 0.35, 0, 1)
        rcol = quantize(rval, ramp_rgb(rc))
        draw = band & (~inside | front)
        # the planet's shadow on the ring
        shadowed = draw & (nx * lx + ny * ly > 0.2) & (np.abs(ny) < 0.5) & ~inside
        rcol[shadowed] = (rcol[shadowed] * 0.45)
        img[draw, :3] = rcol[draw].astype(np.uint8)
        img[draw, 3] = 255
    return img


def asteroid(w, h, seed, ramp='steel', light=(-0.7, -0.6)):
    """A lumpy rock with faceted, lit planes."""
    r = rng(seed)
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    cx, cy = w / 2, h / 2
    ang = np.arctan2(yy - cy, xx - cx)
    rad = np.hypot((xx - cx) / (w / 2), (yy - cy) / (h / 2))
    bumps = np.zeros_like(ang)
    for k in range(3, 8):
        bumps += r.uniform(-0.09, 0.09) * np.cos(k * ang + r.uniform(0, 6))
    inside = rad < 0.86 + bumps
    n = value_noise(h, w, 3, seed, 2)
    facets = np.floor(n * 4) / 4
    lit = np.clip(-((xx - cx) / w * light[0] * -2 + (yy - cy) / h * light[1] * -2) * 0.9 + 0.45 + (facets - 0.5) * 0.5, 0, 1)
    img = blank(w, h)
    col = quantize(lit, ramp_rgb(ramp)[2:])
    img[inside, :3] = col[inside].astype(np.uint8)
    img[inside, 3] = 255
    return img
