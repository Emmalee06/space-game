"""
Title screen: a quiet pixel vista for the home screen. Night falls from navy
to violet; one soft nebula drifts across; a great planet's dark limb fills
the bottom of the frame with its atmosphere lit pink by a sun just behind
it; the Elysium, very small, crosses the glow. Few, clean bands of colour
(ordered dither only at their edges), so the logo has room to breathe.

Layers (back to front, each drifts at its own parallax rate in game):
  deep     : the sky gradient and the faint star field
  nebula   : the soft nebula, the far galaxy, the brighter stars
  planets  : the planet's limb, its atmosphere and the sun behind it
  fore     : the ship, the near sparkles
"""
import json
import math
import os

import numpy as np

from lib.ase import write_ase
from lib.pal import rgb
from lib.px import bayer, blank, over, save_png, value_noise
from lib.space import galaxy, put, sparkle, stars

W, H = 528, 300  # a little larger than the 480x270 screen, for parallax drift
OUT = '../public/assets/title'
SRC = 'source/title.ase'

SKY = ['#020310', '#05061a', '#080a28', '#0c1040', '#11184a', '#16286a', '#1e1a5c', '#2e1a60', '#46287e']


def banded(v, ramp, ox=0, oy=0):
    """Snap a 0..1 field onto a ramp in clean bands, dithering only at band edges."""
    h, w = v.shape
    rr = np.array([rgb(c) for c in ramp], np.float32)
    n = len(ramp)
    b = bayer(h, w, ox, oy) - 0.5
    idx = np.clip(np.floor(v * (n - 1) + 0.5 + b * 0.9), 0, n - 1).astype(int)
    return rr[idx]


def sky():
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    # navy at the top, violet low down where the atmosphere's light reaches
    v = 0.12 + (yy / H) ** 1.6 * 0.74 + np.exp(-((xx - W * 0.70) / 150) ** 2 - ((yy - 236) / 46) ** 2) * 0.3
    v += (value_noise(H, W, 120, 3, 2) - 0.5) * 0.06
    img = blank(W, H)
    img[:, :, :3] = banded(np.clip(v, 0, 1), SKY).astype(np.uint8)
    img[:, :, 3] = 255
    stars(img, 11, 520, area=(0, 0, W, 230))
    return img


def soft_nebula(seed):
    """A long, soft veil of gas from the upper left down across the sky: smooth bands, no grit."""
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    v = np.zeros((H, W), np.float32)
    for cx, cy, sx, sy, k in ((70, 58, 130, 30, 0.75), (210, 96, 120, 22, 0.6), (380, 70, 110, 20, 0.55), (490, 44, 80, 18, 0.45)):
        a = -0.22
        u = (xx - cx) * math.cos(a) + (yy - cy) * math.sin(a)
        w = -(xx - cx) * math.sin(a) + (yy - cy) * math.cos(a)
        v += np.exp(-(u / sx) ** 2 - (w / sy) ** 2) * k
    shape = value_noise(H, W, 46, seed, 3)
    v = v * (0.35 + shape * 0.9)
    v = np.clip(v, 0, 1) ** 1.35
    ramp = ['#1c1042', '#2e1a60', '#46287e', '#62389c', '#842070', '#b42e90', '#e04aae', '#ff7cc8']
    img = blank(W, H)
    img[:, :, :3] = banded(v, ramp).astype(np.uint8)
    b = bayer(H, W)
    img[:, :, 3] = np.where(v > 0.1 + b * 0.12, 255, 0)
    return img


def horizon():
    """The planet's limb across the bottom of the frame, its air lit from behind."""
    img = blank(W, H)
    R = 900
    cx, cy = W * 0.46, 236 + R
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    d = np.hypot(xx - cx, yy - cy) - R          # <0 inside the planet
    sun = W * 0.70
    near = np.exp(-((xx - sun) / 120) ** 2)       # how close to the sun along the limb
    b = bayer(H, W)
    # the body: night, with faint bands of cloud catching a little light near the limb
    body = d < 0
    depth = np.clip(-d / 60, 0, 1)
    v = (1 - depth) * (0.2 + near * 0.55) + (value_noise(H, W, 30, 41, 3) - 0.5) * 0.12 * (1 - depth)
    ramp = ['#020310', '#05061a', '#080a28', '#0c1040', '#11184a', '#1e1a5c', '#2e1a60']
    col = banded(np.clip(v, 0, 1), ramp)
    img[body, :3] = col[body].astype(np.uint8)
    img[body, 3] = 255
    # the rim: a bright thread, hottest under the sun
    rim = (d >= -1.5) & (d < 0.5)
    rc = np.where(near[..., None] > 0.45, np.array(rgb('#fff1fa')), np.where(near[..., None] > 0.15, np.array(rgb('#ffb4e0')), np.array(rgb('#b37ad4'))))
    img[rim, :3] = rc[rim]; img[rim, 3] = 255
    # the air above it: pink layers thinning upward, dithered at each edge
    air = (d >= 0.5) & (d < 26)
    a = np.clip(1 - d / (8 + near * 18), 0, 1) * (0.35 + near * 0.75)
    ac = banded(np.clip(a, 0, 1), ['#2e1a60', '#46287e', '#842070', '#b42e90', '#e04aae', '#ff7cc8', '#ffb4e0'])
    show = air & (a > 0.08 + b * 0.16)
    img[show, :3] = ac[show].astype(np.uint8); img[show, 3] = 255
    # the sun, just about to rise: a white core on the limb and a long horizontal flare
    sx, sy = int(sun), int(cy - math.sqrt(max(0, R * R - (sun - cx) ** 2)))
    for dx in range(-70, 71):
        k = 1 - abs(dx) / 70
        c = '#ffffff' if k > 0.8 else '#ffe6f4' if k > 0.5 else '#ffb4e0' if k > 0.25 else '#e04aae'
        if k > 0.25 or (dx + sx) % 2 == 0:
            put(img, sx + dx, sy - 1, c)
    for dy in range(-10, 3):
        put(img, sx, sy + dy, '#ffffff' if dy > -5 else '#ffe6f4')
    for dx, dy in ((-1, -1), (1, -1), (-1, -2), (1, -2), (0, -3)):
        put(img, sx + dx, sy + dy, '#ffffff')
    return img, (sx, sy)


def ship(img, x, y):
    """The Elysium, small against the glow: a long hull, a ring, lit windows, the drive."""
    hull = ['#2e1a60', '#1c1042', '#0c0824']           # lit top edge, body, underside
    for i in range(44):
        taper = 1 if i < 4 or i > 38 else 0
        for k, c in enumerate(hull):
            if not (taper and k == 2):
                put(img, x + i, y + k, c)
    for i in range(40, 48):
        put(img, x + i, y + 1, '#1c1042')
    # the ring around its middle, seen edge-on
    for k in range(-5, 8):
        put(img, x + 16, y + k, '#46287e' if k < 0 else '#1c1042'); put(img, x + 17, y + k, '#0c0824')
    # the dome and the window band
    for i in range(24, 32):
        put(img, x + i, y - 1, '#46287e')
    for i in range(4, 40, 3):
        put(img, x + i, y + 1, '#ffb4e0' if i % 2 else '#dcfff6')
    put(img, x + 47, y + 1, '#dcfff6')
    # the drive
    for k, c in enumerate(['#ffffff', '#9af2e0', '#55dcc6', '#2ab4a8', '#178c8e', '#0f6670']):
        put(img, x - 1 - k, y + 1, c)
    put(img, x - 1, y, '#9af2e0'); put(img, x - 1, y + 2, '#9af2e0')


def build():
    d = sky()
    neb = soft_nebula(21)
    over(neb, galaxy(W, H, 432, 64, 26, 5, tilt=0.34, rot=-0.42))
    stars(neb, 12, 140, area=(0, 0, W, 220), cols=('#f4f6ff', '#ffe6f4', '#dcfff6', '#caa9f3'))
    pl, (sx, sy) = horizon()
    fore = blank(W, H)
    ship(fore, sx - 150, sy - 30)
    twinkles = []
    for (x, y, s, c) in [(64, 46, 6, '#ffb4e0'), (452, 40, 5, '#caa9f3'), (182, 196, 4, '#ffb4e0'), (300, 30, 3, '#dcfff6'), (34, 150, 4, '#caa9f3'), (506, 140, 3, '#ffb4e0'), (392, 170, 3, '#dcfff6'), (134, 98, 2, '#ffe6f4')]:
        sparkle(fore, x, y, s, c)
        twinkles.append({'x': x, 'y': y, 's': s})
    layers = {'deep': d, 'nebula': neb, 'planets': pl, 'fore': fore}
    os.makedirs(OUT, exist_ok=True)
    for k, v in layers.items():
        save_png(v, f'{OUT}/{k}.png')
    meta = {'w': W, 'h': H, 'layers': [{'id': k, 'src': f'{k}.png', 'parallax': p} for k, p in zip(layers, (0.1, 0.25, 0.5, 1.0))], 'twinkles': twinkles}
    json.dump(meta, open(f'{OUT}/title.json', 'w'), indent=1)
    os.makedirs('source', exist_ok=True)
    write_ase(SRC, W, H, [(k, 'normal', 255, True) for k in layers], [list(layers.values())])
    return layers


if __name__ == '__main__':
    import sys
    L = build()
    flat = blank(W, H)
    for v in L.values():
        over(flat, v)
    if len(sys.argv) > 1:
        save_png(flat, sys.argv[1])
