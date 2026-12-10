"""
The Elysium, from outside: the council ship hanging over a banded giant in
the nebula. A cathedral that flies: a long plated hull, engines at the
stern, a glass garden dome, the council's nave with its rose window and two
spires, the bridge at the prow, a lantern hung under the keel, and vines
trailing from it all. Lit from the nebula above, rimmed by the giant below.

Layers, 560x270 (the game drifts a 480 window across them):
  sky.png    deep space, the nebula, stars
  giant.png  the banded giant and a far moon
  ship.png   the Elysium
  light.png  the ship's windows and lanterns (additive)
  fore.png   ice and rock drifting right in front of us
  exterior.json  beacons, engines, rose window

Run: python3 exterior.py
"""
import json
import math
import os

import numpy as np

from lib import depth, kit
from lib.px import Canvas, Light, blank, glow_layer, over, render, rng, save_png, value_noise
from lib.space import nebula, planet, sparkle, stars

PW, H = 560, 270
OUT = '../public/assets/scenes/exterior'
PARALLAX = {'sky': 0.12, 'giant': 0.35, 'ship': 0.7, 'fore': 1.3}


def sky():
    img = depth.sky_bands(PW, H, ['#020310', '#05061a', '#080a28', '#0c1040', '#16286a'], seed=12, wobble=0.15)
    stars(img, 12, 700)
    over(img, nebula(PW, H, 61, [(-20, 40), (160, 110), (330, 60), (580, 120)], 60, 'violet', strength=0.9, cell=60))
    over(img, nebula(PW, H, 62, [(220, 290), (400, 200), (580, 230)], 50, 'pink', strength=0.75, cell=50))
    over(img, depth.mist(PW, H, 70, 100, 63, density=0.3, cell=40, color='#080a28', squash=4, tile=0))
    for x, y, s in ((70, 30, 5), (470, 40, 4), (200, 200, 3), (530, 150, 3)):
        sparkle(img, x, y, s, '#caa9f3')
    return img


def giant():
    img = blank(PW, H)
    g = planet(150, 'violet', 31, light=(-0.55, -0.6), bands=0.5, atmo='#ff7cc8', rim='#ffb4e0', cloud=0.15)
    over(img, g, 470 - g.shape[1] // 2, 340 - g.shape[0] // 2)
    m = planet(9, 'steel', 4, light=(-0.55, -0.6), craters=4, atmo='#5a629e')
    over(img, m, 120 - m.shape[1] // 2, 214 - m.shape[0] // 2)
    return img


def hull_top(x):
    return 110 - 4 * math.sin((x - 120) / 330 * math.pi)


def ship():
    cv = Canvas(PW, H)
    lights, beacons, engines, windows = [], [], [], []
    S = 'steel'
    # ---------------------------------------------------------------- the hull
    top = [(x, hull_top(x)) for x in range(120, 431, 10)]
    bottom = [(430, 134), (400, 142), (340, 150), (300, 154), (240, 152), (180, 146), (120, 138)]
    hull = cv.mask_poly(top + [(446, 118), (456, 124), (446, 130)] + bottom)
    yy, xx = np.mgrid[0:H, 0:PW].astype(np.float32)
    tl = np.array([hull_top(x) for x in range(PW)], np.float32)[None, :]
    rel = np.clip((yy - tl) / 42, 0, 1)
    cv.put(hull, S, 0.62 - rel * 0.42)
    # plating: seams, a belt line, rivets, wear
    for x in range(132, 440, 16):
        cv.put(hull & cv.mask_rect(x, 0, 1, H), S, 0.2)
        cv.put(hull & cv.mask_rect(x + 1, 0, 1, H), S, 0.5)
    belt = hull & (np.abs(yy - (tl + 16)) < 0.6)
    cv.put(belt, S, 0.72)
    cv.put(hull & (np.abs(yy - (tl + 17)) < 0.6), S, 0.22)
    cv.grime(hull, 0.12, 4, cell=5)
    r = rng(3)
    # running windows along the belt, and the lower deck's
    for x in range(140, 430, 6):
        y = int(hull_top(x) + 11)
        on = r.random() < 0.7
        cv.rect(x, y, 2, 2, 'warm' if on else S, 0.85 if on else 0.18, emit=on)
        if on and r.random() < 0.3:
            windows.append([x, y])
    for x in range(170, 410, 9):
        y = int(hull_top(x) + 24)
        if r.random() < 0.6:
            cv.rect(x, y, 2, 1, 'teal', 0.8, emit=True)
    # the prow: a ram with a lit edge and a name band
    cv.line(430, hull_top(430), 456, 124, S, 0.85)
    for x in range(380, 430, 3):
        cv.px(x, int(hull_top(x) + 5), 'violet', 0.7)
    # keel fins and the lantern under the keel
    for k, x in enumerate(range(196, 360, 30)):
        y0 = 148 + (4 if 260 < x < 330 else 0)
        L = 8 + (k % 2) * 5
        cv.poly([(x, y0), (x + 8, y0), (x - 6, y0 + L)], S, 0.3)
        cv.line(x, y0, x - 6, y0 + L, S, 0.5)
    lantern_y = kit.lantern(cv, 298, 153, chain=8, mat='violet', glow='pink')
    lights.append(Light(298, lantern_y, 26, 0, '#ff7cc8', 0.7))

    # ---------------------------------------------------------------- the stern: engineering and engines
    cv.panel(118, 88, 58, 24, S, 0.46, bevel=1, lit=0.2, dark=0.2)
    for x in range(124, 172, 8):
        cv.rect(x, 92, 4, 2, S, 0.25)
        cv.rect(x, 96, 4, 12, S, 0.36)
        cv.rect(x, 96, 1, 12, S, 0.56)
    cv.pipe_h(118, 176, 86, 3, S, 0.5, joints=20, seed=2)
    for k in range(3):
        cv.rect(128 + k * 14, 74 - k * 3, 4, 12 + k * 3, S, 0.4)
        cv.rect(128 + k * 14, 74 - k * 3, 4, 1, S, 0.7)
    for k, (ey, eh) in enumerate(((96, 9), (112, 12), (130, 9))):
        cv.poly([(122, ey - eh // 2 - 1), (122, ey + eh // 2 + 1), (104, ey + eh // 2 + 3), (104, ey - eh // 2 - 3)], S, 0.38)
        cv.line(122, ey - eh // 2 - 1, 104, ey - eh // 2 - 3, S, 0.66)
        cv.rect(102, ey - eh // 2 - 2, 2, eh + 4, 'teal', 0.9, emit=True)
        cv.rect(103, ey - eh // 2, 1, eh, 'teal', 1.0, emit=True)
        engines.append([101, ey])
        lights.append(Light(100, ey, 28, 0, '#55dcc6', 0.7, sy=0.8))

    # ---------------------------------------------------------------- the garden dome
    gx, gy = 202, int(hull_top(202))
    dome = cv.mask_ellipse(gx, gy, 26, 24) & cv.mask_rect(0, 0, PW, gy)
    cv.put(dome, 'blue', 0.3, emit=True)
    for _ in range(14):
        kit.leaf_clump(cv, gx + int(r.integers(-18, 19)), gy - int(r.integers(0, 6)), int(r.integers(5, 10)), int(r.integers(1_000_000)), 'moss', 0.6)
    cv.put(dome & ~cv.mask_ellipse(gx, gy, 25, 23), S, 0.7)
    for a in (-0.66, -0.33, 0, 0.33, 0.66):
        for y in range(gy - 24, gy):
            hw = 26 * math.sqrt(max(0.0, 1 - ((gy - y) / 24) ** 2))
            cv.px(gx + a * hw, y, S, 0.6)
    for yb in (gy - 8, gy - 16):
        hw = 26 * math.sqrt(max(0.0, 1 - ((gy - yb) / 24) ** 2))
        cv.rect(int(gx - hw), yb, int(hw * 2), 1, S, 0.55)
    cv.put(dome & cv.mask_ellipse(gx - 10, gy - 16, 6, 4), 'blue', 0.75, emit=True)
    lights.append(Light(gx, gy - 8, 40, 0, '#7ac66c', 0.35, sy=0.7))
    kit.vines(cv, gx - 22, gx + 22, gy + 1, 7, 51, length=(8, 26), mat='moss', bloom='pink')

    # ---------------------------------------------------------------- the council's nave, the rose window, the spires
    nx0, nx1 = 236, 334
    wall_top = 64
    base = int(hull_top(285))
    cv.rect(nx0, wall_top, nx1 - nx0, base - wall_top, S, 0.44)
    cv.rect(nx0, wall_top, nx1 - nx0, 2, S, 0.7)
    cv.poly([(nx0 - 4, wall_top), (nx1 + 4, wall_top), (nx1 - 10, wall_top - 18), (nx0 + 10, wall_top - 18)], 'violet', 0.36)
    for x in range(nx0, nx1, 4):
        cv.line(x, wall_top, x + (8 if x < 285 else -8), wall_top - 16, 'violet', 0.48)
    cv.rect(nx0 + 10, wall_top - 18, nx1 - nx0 - 20, 1, 'violet', 0.7)
    for k in range(nx0 + 14, nx1 - 12, 8):
        cv.rect(k, wall_top - 21, 1, 3, S, 0.6)
    # lancets either side of the rose
    for x in list(range(nx0 + 6, 262, 9)) + list(range(306, nx1 - 8, 9)):
        hole = cv.mask_poly(kit.arch_pts(x, wall_top + 8, 6, base - wall_top - 16))
        cv.put(hole, 'pink', 0.55, emit=True)
        cv.put(hole & cv.mask_rect(0, 0, PW, wall_top + 16), 'violet', 0.8, emit=True)
        cv.rect(x + 2, wall_top + 12, 1, base - wall_top - 20, S, 0.3)
        lights.append(Light(x + 3, wall_top + 20, 14, 0, '#e04aae', 0.3, sy=1.4))
    kit.round_window(cv, 284, 84, 15, frame=S, lvl=0.6, spokes=8, bolts=16)
    rose = cv.mask_ellipse(284, 84, 13, 13)
    cv.put(rose & (cv.mat == 0), 'violet', 0.7, emit=True)
    glass = rose & ~cv.mask_ellipse(284, 84, 4, 4)
    rr_ = np.hypot(xx - 284, yy - 84)
    ang = np.arctan2(yy - 84, xx - 284)
    petals = glass & ((np.cos(ang * 8) > 0.3) | (rr_ < 7))
    cv.put(petals, 'pink', 0.82, emit=True)
    cv.put(cv.mask_ellipse(284, 84, 3, 3), 'bone', 1.0, emit=True)
    lights += [Light(284, 84, 40, 0, '#ff7cc8', 0.55), Light(284, 84, 16, 0, '#ffe6f4', 0.6)]
    # flying buttresses
    for x, s_ in ((nx0, -1), (nx1, 1)):
        for k in range(3):
            bx = x + s_ * (6 + k * 2)
            cv.line(bx + s_ * 8, int(hull_top(bx)) - 1, x, wall_top + 18 + k * 10, S, 0.52)
    # spires
    for sx, top_y, w in ((248, 16, 12), (322, 30, 10)):
        cv.rect(sx - w // 2, top_y + 30, w, base - top_y - 30, S, 0.5)
        cv.rect(sx - w // 2, top_y + 30, 1, base - top_y - 30, S, 0.72)
        cv.rect(sx + w // 2 - 1, top_y + 30, 1, base - top_y - 30, S, 0.3)
        cv.poly([(sx - w // 2 - 1, top_y + 30), (sx + w // 2 + 1, top_y + 30), (sx, top_y)], 'violet', 0.42)
        cv.line(sx - w // 2 - 1, top_y + 30, sx, top_y, 'violet', 0.7)
        for y in range(top_y + 36, base - 8, 9):
            cv.rect(sx - 1, y, 2, 4, 'warm', 0.8, emit=True)
        cv.rect(sx, top_y - 8, 1, 8, S, 0.65)
        beacons.append([sx, top_y - 9])
    kit.vines(cv, nx0, nx1, wall_top + 2, 10, 52, length=(6, 30), mat='moss', bloom='pink')

    # ---------------------------------------------------------------- the bridge at the prow
    bx0 = 352
    cv.poly([(bx0, int(hull_top(bx0))), (bx0 + 6, 92), (412, 94), (424, int(hull_top(424)))], S, 0.5)
    cv.line(bx0 + 6, 92, 412, 94, S, 0.78)
    for x in range(bx0 + 9, 410, 4):
        cv.rect(x, 97, 3, 3, 'teal', 0.72, emit=True)
        cv.px(x, 97, 'teal', 0.95, emit=True)
    lights.append(Light(382, 98, 34, 0, '#55dcc6', 0.4, sy=0.5))
    od = cv.mask_ellipse(372, 92, 9, 8) & cv.mask_rect(0, 0, PW, 92)
    cv.put(od, 'blue', 0.55, emit=True)
    cv.put(od & ~cv.mask_ellipse(372, 92, 8, 7), S, 0.7)
    cv.rect(404, 62, 1, 32, S, 0.62)
    for y in range(66, 92, 6):
        cv.rect(402, y, 5, 1, S, 0.5)
    beacons.append([404, 61])

    # rim light: lilac along every upper edge (the nebula above), pink along the keel (the giant below)
    solid = cv.mat > 0
    up = solid & ~np.vstack([np.zeros((1, PW), bool), solid[:-1]]) & ~cv.emit
    down = solid & ~np.vstack([solid[1:], np.zeros((1, PW), bool)]) & ~cv.emit
    cv.lvl[up] = np.maximum(cv.lvl[up], 0.82)
    keel = down & (yy > 120)
    cv.put(keel, 'pink', 0.62)
    key = [Light(120, -40, 520, 0.6, '#caa9f3')]
    img = render(cv, key, ambient=0.78, ambient_grad=(0.08, -0.12))
    glow = glow_layer(PW, H, [L for L in lights if L.glow > 0])
    return img, glow, {'beacons': beacons, 'engines': engines, 'windows': windows[:14], 'rose': [284, 84], 'lantern': [298, lantern_y]}


def fore():
    cv = Canvas(PW + 80, H)
    W2 = cv.w
    from galaxy import shard
    for x, y, s, seed in ((24, 256, 40, 11), (100, 272, 22, 12), (W2 - 70, 12, 34, 13), (W2 - 20, 60, 16, 14), (W2 - 40, 262, 30, 15), (300, 266, 8, 16)):
        shard(cv, x, y, s, seed, 'steel')
    r = rng(40)
    for _ in range(30):
        x, y = int(r.integers(0, W2)), int(r.integers(0, H))
        cv.px(x, y, 'blue', 0.7, emit=True)
    return render(cv, [Light(W2 // 2, -60, 500, 0.3, '#caa9f3')], ambient=0.8)


def main():
    os.makedirs(OUT, exist_ok=True)
    save_png(sky(), f'{OUT}/sky.png')
    save_png(giant(), f'{OUT}/giant.png')
    img, glow, meta = ship()
    save_png(img, f'{OUT}/ship.png')
    save_png(glow, f'{OUT}/light.png')
    save_png(fore(), f'{OUT}/fore.png')
    json.dump({'w': PW, 'h': H, 'parallax': PARALLAX, **meta}, open(f'{OUT}/exterior.json', 'w'), indent=1)
    print('exterior ok')


if __name__ == '__main__':
    main()
