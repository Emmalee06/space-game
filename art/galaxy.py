"""
2240: humanity has spread across its corner of the galaxy. The opening shot:
the galaxy turning far off, nebula and dust in front of it at two depths, a
ringed world and its moon nearer, and broken ice and rock drifting right in
front of us, near-black with lit edges. The colonies are lights the game
kindles one by one across the galaxy, joined by lanes (galaxy.json).

Layers, 560x270 (the game drifts a 480 window across them):
  sky.png    deep space, stars, the galaxy
  dust.png   nebula wisps and dark dust lanes, nearer than the galaxy
  world.png  the ringed world and its moon
  fore.png   drifting shards of ice and rock
  galaxy.json

Run: python3 galaxy.py
"""
import json
import math
import os

import numpy as np

from lib import depth
from lib.pal import rgb
from lib.px import Canvas, Light, bayer, blank, over, render, rng, save_png, value_noise
from lib.space import galaxy, nebula, planet, sparkle, stars

PW, H = 560, 270
OUT = '../public/assets/scenes/galaxy'
PARALLAX = {'sky': 0.15, 'dust': 0.35, 'world': 0.6, 'fore': 1.3}
GX, GY, GR = 330, 112, 190


def sky():
    img = depth.sky_bands(PW, H, ['#020310', '#05061a', '#080a28', '#0c1040', '#11184a'], seed=3, wobble=0.2)
    stars(img, 3, 900)
    over(img, spiral(GX, GY, GR, tilt=0.36, rot=-0.28, seed=21))
    # a second, fainter spiral far off
    over(img, galaxy(70, 40, 35, 20, 26, 5, tilt=0.5, rot=0.6), 30, 196)
    for x, y, s in ((60, 40, 5), (500, 30, 4), (150, 150, 3), (420, 210, 3), (250, 26, 3)):
        sparkle(img, x, y, s, '#caa9f3')
    return img


def spiral(cx, cy, R, tilt, rot, seed):
    """A big spiral galaxy, built the way it looks: a hazy disc, two log-spiral arms
    of dust-lit glow with dark lanes along their inner edges, thousands of single
    stars strung along the arms, and a small white-hot core."""
    yy, xx = np.mgrid[0:H, 0:PW].astype(np.float32)
    dx, dy = xx - cx, yy - cy
    c, s_ = math.cos(rot), math.sin(rot)
    u = (dx * c + dy * s_) / R
    v = (-dx * s_ + dy * c) / (R * tilt)
    r = np.hypot(u, v)
    th = np.arctan2(v, u)
    n = value_noise(H, PW, 14, seed, 4)
    n2 = value_noise(H, PW, 5, seed + 1, 3)
    pitch = 3.0
    arm = np.zeros_like(r)
    lane = np.zeros_like(r)
    for k in range(2):
        ph = (th - np.log(np.maximum(r, 0.03)) * pitch + k * math.pi) % (2 * math.pi)
        ph = np.minimum(ph, 2 * math.pi - ph)
        arm = np.maximum(arm, np.exp(-(ph / 0.55) ** 2))
        ph2 = (th - np.log(np.maximum(r, 0.03)) * pitch + k * math.pi - 0.42) % (2 * math.pi)
        ph2 = np.minimum(ph2, 2 * math.pi - ph2)
        lane = np.maximum(lane, np.exp(-(ph2 / 0.16) ** 2))
    disc = np.exp(-r / 0.32)
    val = disc * 0.55 + arm * np.clip(1 - r, 0, 1) ** 0.8 * (0.45 + n * 0.7) * 0.75
    val -= lane * np.clip(1 - r, 0, 1) * (0.35 + n2 * 0.3) * (r > 0.12)
    val += np.exp(-(r / 0.06) ** 2) * 1.2
    val = np.clip(val, 0, 1.4)
    ramp = ['#0c1040', '#16286a', '#2e1a60', '#46287e', '#62389c', '#8452b8', '#b37ad4', '#caa9f3', '#e4d2fa', '#ffe6f4', '#fff6dc']
    rr = np.array([rgb(cc) for cc in ramp], np.float32)
    b = bayer(H, PW) - 0.5
    idx = np.clip(np.floor(np.clip(val, 0, 1) * (len(ramp) - 1) + 0.5 + b * 0.9), 0, len(ramp) - 1).astype(int)
    img = blank(PW, H)
    on = val > 0.07 + (b + 0.5) * 0.08
    img[on, :3] = rr[idx[on]].astype(np.uint8)
    img[on, 3] = 255
    # the stars of the arms
    rg = rng(seed + 2)
    for _ in range(2600):
        k = int(rg.integers(2))
        rad = rg.uniform(0.08, 1.0) ** 0.8
        ang = np.log(rad) * pitch + k * math.pi + rg.normal(0, 0.3)
        uu, vv = math.cos(ang) * rad, math.sin(ang) * rad
        x = cx + (uu * c - vv * tilt * s_) * R
        y = cy + (uu * s_ + vv * tilt * c) * R
        if 0 <= x < PW and 0 <= y < H:
            col = ('#f4f6ff', '#d6e0ff', '#ffb4e0', '#caa9f3', '#a6b8f2')[int(rg.integers(5))]
            if rg.random() < 0.5:
                img[int(y), int(x), :3] = (img[int(y), int(x), :3] * 0.4 + np.array(rgb(col)) * 0.6).astype(np.uint8)
            else:
                img[int(y), int(x), :3] = rgb(col)
            img[int(y), int(x), 3] = 255
    return img


def dust():
    img = blank(PW, H)
    over(img, nebula(PW, H, 11, [(-20, 40), (120, 20), (240, 50), (380, 20), (580, 40)], 22, 'blue', strength=0.4, cell=50))
    over(img, nebula(PW, H, 12, [(-20, 250), (160, 210), (300, 240), (580, 200)], 46, 'violet', strength=0.85, cell=60))
    over(img, depth.mist(PW, H, 120, 160, 13, density=0.42, cell=50, color='#05061a', squash=4, tile=0))
    over(img, depth.mist(PW, H, 60, 84, 14, density=0.26, cell=40, color='#080a28', squash=4, tile=0))
    return img


def world():
    img = blank(PW, H)
    p = planet(34, 'warm', 4, light=(0.6, -0.5), bands=0.4, ring=('violet', 0.45, 0.3), atmo='#f6b468', rim='#fff6dc')
    over(img, p, 92 - p.shape[1] // 2, 92 - p.shape[0] // 2)
    m = planet(7, 'steel', 9, light=(0.6, -0.5), craters=3, atmo='#5a629e')
    over(img, m, 170 - m.shape[1] // 2, 58 - m.shape[0] // 2)
    return img


def shard(cv, cx, cy, size, seed, mat):
    """A tumbling shard: a lumpy polygon, dark, lit along its upper-right edge."""
    r = rng(seed)
    n = int(r.integers(6, 10))
    pts = []
    for k in range(n):
        a = k / n * math.pi * 2
        d = size * r.uniform(0.55, 1.0)
        pts.append((cx + math.cos(a) * d, cy + math.sin(a) * d * r.uniform(0.6, 0.9)))
    m = cv.mask_poly(pts)
    cv.put(m, mat, 0.08)
    up = m & ~np.vstack([np.zeros((1, cv.w), bool), m[:-1]])
    right = m & ~np.hstack([m[:, 1:], np.zeros((cv.h, 1), bool)])
    cv.put(up | right, 'violet', 0.42)
    cv.grime(m, 0.05, seed)


def fore():
    cv = Canvas(PW + 80, H)
    W2 = cv.w
    for x, y, s, seed in ((30, 250, 44, 1), (120, 268, 30, 2), (W2 - 60, 240, 52, 3), (W2 - 150, 262, 26, 4), (W2 - 20, 40, 22, 5), (250, 248, 10, 6),
                          (400, 22, 6, 7), (20, 30, 12, 8), (330, 256, 8, 9)):
        shard(cv, x, y, s, seed, 'steel')
    # ice crystals catching the light
    r = rng(30)
    for _ in range(26):
        x, y = int(r.integers(0, W2)), int(r.integers(0, H))
        cv.px(x, y, 'blue', 0.7, emit=True)
        if r.random() < 0.3:
            cv.px(x + 1, y, 'blue', 0.45, emit=True)
    return render(cv, [Light(W2, 0, 500, 0.3, '#caa9f3')], ambient=0.8)


def colonies():
    """Where humanity lives: points along the galaxy's arms (screen-plate coords), and lanes."""
    r = rng(17)
    pts = []
    while len(pts) < 22:
        a = r.uniform(0, math.pi * 2)
        d = r.uniform(0.25, 0.85) * GR
        u, v = math.cos(a) * d, math.sin(a) * d * 0.36
        c, s = math.cos(-0.28), math.sin(-0.28)
        x, y = GX + u * c - v * s, GY + u * s + v * c
        if 10 < x < PW - 10 and 16 < y < 200:
            pts.append([int(x), int(y)])
    pts.sort(key=lambda p: math.hypot(p[0] - (GX + 70), p[1] - GY))  # spreading out from one corner
    lanes = []
    for i in range(1, len(pts)):
        j = min(range(i), key=lambda k: math.hypot(pts[k][0] - pts[i][0], pts[k][1] - pts[i][1]))
        lanes.append([j, i])
    return pts, lanes


def main():
    os.makedirs(OUT, exist_ok=True)
    save_png(sky(), f'{OUT}/sky.png')
    save_png(dust(), f'{OUT}/dust.png')
    save_png(world(), f'{OUT}/world.png')
    save_png(fore(), f'{OUT}/fore.png')
    pts, lanes = colonies()
    json.dump({'w': PW, 'h': H, 'parallax': PARALLAX, 'colonies': pts, 'lanes': lanes}, open(f'{OUT}/galaxy.json', 'w'), indent=1)
    print('galaxy ok')


if __name__ == '__main__':
    main()
