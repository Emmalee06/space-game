"""
The Council Chamber in session: the illustrated set for every council.

The delegates sit in high-backed chairs behind a long curved table, facing
us; a hologram turns above the table; through the great window behind them
the planet and the dark. Painted at the ship's pixel scale (480x270, a
little wider for the camera's drift) in layers, so the game can seat the
delegates between them:

  sky    what the great window looks out on
  back   vault, window tracery, pillars, banners, the dais and the chairs
  table  the table and its front, drawn over the seated delegates
  light  the colour of the lamps (additive, breathing in game)
  fore   near-black silhouettes in front of everything (railing, vines)

plus chamber.json: the five places (x, feet y, table top y) and the hologram.

Run: python3 chamber.py
"""
import json
import math
import os

import numpy as np

from lib import kit
from lib.pal import rgb
from lib.px import Canvas, MAT, blank, glow_layer, over, render, rng, save_png, value_noise
from lib.space import ramp_rgb
from lib.space import deep, galaxy, nebula, planet, sparkle, stars
from rooms import lamp_light

W, H = 520, 270
CX = W // 2
OUT = '../public/assets/rooms/chamber'
SEAT_DX = 64
SEATS = [CX + k * SEAT_DX for k in (-2, -1, 0, 1, 2)]


def table_top(x):
    """The table's near edge: a horseshoe whose ends come toward us."""
    return 150 + 22 * ((x - CX) / 176) ** 2


def chair_top(x):
    return 97 + 13 * ((x - CX) / 128) ** 2


# --------------------------------------------------------------------------- the view

def earth(R, seed, clouds=0.62, tex=0.75):
    """Home: oceans and cloud, lit from the upper right; the night side shows its cities."""
    img = planet(R, 'blue', seed, light=(0.78, -0.5), bands=0.0, cloud=tex, atmo='#9fd0ff', rim='#e8f2ff')
    S = img.shape[0]
    c = S / 2
    yy, xx = np.mgrid[0:S, 0:S].astype(np.float32)
    nx, ny = (xx - c + 0.5) / R, (yy - c + 0.5) / R
    inside = nx * nx + ny * ny <= 1
    lam = nx * 0.78 + ny * -0.5 + np.sqrt(np.clip(1 - nx * nx - ny * ny, 0, 1)) * 0.38
    # continents: a few moss-green masses on the day side
    land = value_noise(S, S, R * 0.09, seed + 5, 4) > 0.6
    day = inside & (lam > 0.12)
    g = ramp_rgb('moss')
    img[day & land, :3] = g[np.clip((lam[day & land] * 5).astype(int) + 2, 0, len(g) - 1)]
    # clouds whiten the lit side
    cl = value_noise(S, S, R * 0.05, seed + 7, 4) * 0.7 + value_noise(S, S, R * 0.012, seed + 8, 2) * 0.3
    img[day & (cl > clouds), :3] = rgb('#e8f2ff')
    img[day & (cl > clouds - 0.06) & (cl <= clouds), :3] = rgb('#a6b8f2')
    # city lights on the night side, strung along the coasts
    coast = (value_noise(S, S, R * 0.09, seed + 5, 4) > 0.57) & (value_noise(S, S, 2.5, seed + 11, 2) > 0.6)
    night = inside & (lam < -0.02)
    img[night & coast, :3] = rgb('#ffd27a')
    img[night & coast & (value_noise(S, S, 2, seed + 13, 1) > 0.7), :3] = rgb('#fff1c9')
    # the atmosphere: a bright thin line along the lit limb, fading into the dark side
    d = np.sqrt(nx * nx + ny * ny)
    limb = (d > 1 - 1.6 / R) & (d <= 1 + 1.2 / R)
    img[limb & (lam > -0.15), :3] = rgb('#dcfff6'); img[limb & (lam > -0.15), 3] = 255
    glow = (d > 1) & (d < 1 + 5.0 / R) & (nx * 0.78 + ny * -0.5 > -0.3)
    hb = (np.indices((S, S)).sum(0) % 2) == 0
    img[glow & hb, :3] = rgb('#55dcc6'); img[glow & hb, 3] = 255
    return img


def sky():
    img = deep(W, H, 77, top='#04051a', bottom='#141a5e')
    stars(img, 78, int(W * H / 120))
    over(img, nebula(W, H, 79, [(-40, 40), (W * 0.3, 70), (W * 0.62, 30), (W + 40, 70)], 70, 'violet', 0.9, 52))
    over(img, nebula(W, H, 80, [(W * 0.25, 150), (W * 0.5, 110), (W * 0.8, 140)], 46, 'pink', 0.75, 36, gamma=1.45))
    over(img, nebula(W, H, 81, [(W * 0.45, -20), (W * 0.55, 60)], 30, 'blue', 0.7, 30))
    over(img, galaxy(W, H, int(W * 0.66), 46, 22, 82, tilt=0.35, rot=0.5))
    # Earth below the window, its night side lit by cities
    R = 320
    pl = earth(R, 83)
    pad = (pl.shape[0] - 2 * R) // 2
    over(img, pl, CX - pl.shape[0] // 2 + 40, 104 - pad)
    over(img, planet(9, 'steel', 84, craters=4), int(W * 0.38), 54)
    for x, y, s, c in ((int(W * 0.66), 46, 4, '#ffb4e0'), (CX - 54, 36, 3, '#dcfff6'), (CX + 60, 82, 2, '#caa9f3'), (CX - 20, 60, 2, '#ffe6f4')):
        sparkle(img, x, y, s, c)
    return img


# --------------------------------------------------------------------------- the room behind

def tracery(cv, hole, x, y, w, h):
    """Stone-like ribs inside the great window: four lancets, a rose in the arch head."""
    for k in range(1, 4):
        mx = x + int(w * k / 4)
        cv.put(hole & cv.mask_rect(mx - 1, y + 26, 3, h), 'violet', 0.55)
        cv.put(hole & cv.mask_rect(mx + 1, y + 26, 1, h), 'violet', 0.35)
    for ty in (y + 66, y + 67):
        cv.put(hole & cv.mask_rect(x, ty, w, 1), 'violet', 0.5 if ty % 2 else 0.32)
    # the rose: two rings and eight petals
    rx, ry = x + w // 2, y + 22
    for r, lv in ((19, 0.55), (18, 0.38), (8, 0.55)):
        ring = cv.mask_ellipse(rx, ry, r, r) & ~cv.mask_ellipse(rx, ry, r - 1.2, r - 1.2)
        cv.put(hole & ring, 'violet', lv)
    for i in range(8):
        a = i / 8 * math.tau
        for t in np.linspace(8, 18, 22):
            px, py = int(rx + math.cos(a) * t), int(ry + math.sin(a) * t)
            if hole[py, px]:
                cv.px(px, py, 'violet', 0.5)
    cv.ellipse(rx, ry, 4, 4, 'pink', 0.85, emit=True)
    cv.ellipse(rx, ry, 2, 2, 'pink', 1.0, emit=True)
    # pointed arch tips over each lancet
    for k in range(4):
        lx = x + int(w * (k + 0.5) / 4)
        for i in range(9):
            for s in (-1, 1):
                px, py = lx + s * (9 - i), y + 30 + i
                if 0 <= py < cv.h and hole[py, px]:
                    cv.px(px, py, 'violet', 0.48)


def neon(cv, x, y0, y1, mat='pink', gap=0):
    for y in range(y0, y1):
        if gap and (y // gap) % 4 == 3:
            continue
        cv.px(x, y, mat, 0.85, emit=True)


def chair(cv, x):
    """A high-backed Council chair: a winged back with a neon trim, a crest, a dark centre
    panel (its light strip is lit in game, in the delegate's colour)."""
    top = int(round(chair_top(x)))
    w, h = 36, 66
    l, r = x - w // 2, x + w // 2
    outline = [(l, top + 14), (l + 3, top + 6), (x - 8, top + 1), (x, top - 2), (x + 8, top + 1), (r - 3, top + 6), (r, top + 14), (r, top + h), (l, top + h)]
    cv.poly(outline, 'violet', 0.5)
    inner = [(l + 2, top + 14), (l + 5, top + 8), (x - 8, top + 4), (x, top + 1), (x + 8, top + 4), (r - 5, top + 8), (r - 2, top + 14), (r - 2, top + h), (l + 2, top + h)]
    cv.poly(inner, 'violet', 0.32)
    # quilted wings either side
    for s_ in (-1, 1):
        px0 = x + s_ * 11 - 4
        cv.panel(px0, top + 12, 9, 44, 'violet', 0.4, bevel=1, lit=0.12, dark=0.14)
        for k in range(4):
            cv.px(px0 + 4, top + 18 + k * 10, 'violet', 0.62)
    # centre panel, recessed
    cv.rect(x - 5, top + 8, 10, 50, 'violet', 0.18)
    cv.rect(x - 5, top + 8, 10, 1, 'violet', 0.1)
    # neon trim along the crown
    for i in range(len(outline) - 3):
        (ax, ay), (bx, by) = outline[i], outline[i + 1]
        n = int(max(abs(bx - ax), abs(by - ay))) + 1
        for t in range(n):
            cv.px(ax + (bx - ax) * t / n, ay + (by - ay) * t / n, 'pink', 0.72, emit=True)
    cv.px(x, top - 4, 'pink', 1.0, emit=True)
    cv.px(x, top - 3, 'pink', 0.85, emit=True)
    # arms
    for ax in (l - 4, r - 2):
        cv.rect(ax, top + 40, 6, 3, 'violet', 0.62)
        cv.rect(ax, top + 43, 6, 2, 'violet', 0.34)


def back():
    cv = Canvas(W, H)
    lights = []
    kit.vault(cv, 0, W, 0, 44, 'violet', 0.3, bay=130, seed=901)
    kit.plated_wall(cv, 0, W, 40, 184, 'violet', 0.3, seed=902, rowh=22, colw=(30, 60), grime=0.22)
    # the great window
    gx, gy, gw, gh = CX - 74, 20, 148, 118
    hole = kit.arched_window(cv, gx, gy, gw, gh, 'violet', 0.55, mullions=0, transom=[], pointed=True)
    tracery(cv, hole, gx, gy, gw, gh)
    # side windows
    for x in (50, W - 90):
        kit.arched_window(cv, x, 54, 40, 76, 'violet', 0.52, mullions=1, transom=[96])
    # pillars with neon spines
    for x, w in ((12, 16), (CX - 112, 14), (CX + 98, 14), (W - 28, 16)):
        kit.pillar(cv, x, w, 40, 168, 'violet', 0.46, flutes=2)
        neon(cv, x + w // 2, 58, 156, 'pink', gap=6)
        lights.append(lamp_light(x + w // 2, 108, 50, '#ff7cc8', 0.26, 0.34, 0.03, sy=2.2))
    # banners between the pillars and the window
    for x in (CX - 94, CX + 76):
        kit.banner(cv, x, 50, 18, 62, 'violet', 0.46, emblem='pink', seed=x)
    # hanging holo-ring chandelier
    for i in range(40):
        a = i / 40 * math.tau
        cv.px(CX + math.cos(a) * 32, 12 + math.sin(a) * 4, 'teal', 0.85 if i % 3 else 1.0, emit=True)
    for s_ in (-1, 1):
        for i in range(10):
            cv.px(CX + s_ * 32, i, 'steel', 0.4)
    lights.append(lamp_light(CX, 12, 90, '#9af2e0', 0.18, 0.4, 0.04, sy=0.5))
    # the dais: two shallow steps of dark stone, a pink line on each nose
    for y0, y1, x0, lv in ((150, 168, 64, 0.34), (168, 182, 44, 0.3)):
        cv.rect(x0, y0, W - 2 * x0, y1 - y0, 'violet', lv)
        cv.rect(x0, y0, W - 2 * x0, 1, 'violet', lv + 0.24)
        cv.rect(x0, y0 + 1, W - 2 * x0, 1, 'pink', 0.5, emit=True)
        for x in range(x0 + 20, W - x0, 40):
            cv.rect(x, y0 + 3, 1, y1 - y0 - 3, 'violet', lv - 0.08)
    for x in SEATS:
        chair(cv, x)
    # floor: polished dark stone, a few long highlights, and the Council's seal
    kit.floor(cv, 0, W, 'violet', 0.3, bay=120, seed=903, y0=182, y1=H)
    rr = rng(904)
    for _ in range(14):
        y = int(rr.integers(190, 262)); x = int(rr.integers(0, W - 80)); n = int(rr.integers(20, 90))
        cv.rect(x, y, n, 1, 'violet', 0.42)
    for r, lv in ((90, 0.52), (88, 0.32), (62, 0.46)):
        ring = cv.mask_ellipse(CX, 226, r, r * 0.2) & ~cv.mask_ellipse(CX, 226, r - 1.5, r * 0.2 - 1)
        cv.put(ring & cv.mask_rect(0, 188, W, H), 'pink', lv, emit=lv > 0.4)
    for i in range(8):
        a = i / 8 * math.pi
        for t in np.linspace(-60, 60, 96):
            px, py = int(CX + math.cos(a) * t), int(226 + math.sin(a) * t * 0.2)
            if abs(t) > 10 and 188 < py < H:
                cv.px(px, py, 'pink', 0.36)
    cv.ellipse(CX, 226, 6, 2, 'pink', 0.9, emit=True)
    # light: the window, the hologram, the lanterns
    lights.append(lamp_light(CX, 60, 230, '#a6b8f2', 0.42, 0.24, 0.02, shape='cone', sy=1.0))
    lights.append(lamp_light(CX, 132, 130, '#55dcc6', 0.4, 0.42, 0.06))
    for x in (60, W - 60):
        y = kit.lantern(cv, x, 30, chain=26, glow='pink')
        lights.append(lamp_light(x, y, 70, '#ff7cc8', 0.32, 0.55, 0.05))
    kit.vines(cv, 0, W, 40, 18, 905, length=(8, 50), bloom='pink')
    return cv, lights


# --------------------------------------------------------------------------- the table

def table():
    """A long horseshoe table: a dark glass top with a lit near edge, a panelled front, a
    pink underglow; each seat's screen (seen from behind); the hologram's emitter."""
    tc = Canvas(W, H)
    x0, x1 = 80, W - 80
    for x in range(x0, x1):
        yt = int(round(table_top(x)))
        edge = min(x - x0, x1 - 1 - x)
        top = 10
        front = 18 + int(4 * ((x - CX) / 180) ** 2)
        # the top surface, darker toward the far edge
        tc.rect(x, yt - top, 1, top, 'violet', 0.4)
        tc.rect(x, yt - top, 1, 3, 'violet', 0.3)
        tc.px(x, yt - top, 'violet', 0.55)
        tc.px(x, yt - 2, 'teal', 0.9, emit=True)
        tc.px(x, yt - 1, 'teal', 0.6, emit=True)
        # the front
        tc.rect(x, yt, 1, front, 'violet', 0.3 if edge > 2 else 0.5)
        tc.px(x, yt, 'violet', 0.52)
        tc.px(x, yt + front - 3, 'pink', 0.85 if (x // 3) % 5 else 0.6, emit=True)
        tc.px(x, yt + front - 2, 'pink', 0.55, emit=True)
        tc.px(x, yt + front - 1, 'violet', 0.16)
        if (x - x0) % 36 == 0 and 4 < edge:
            tc.rect(x, yt + 3, 1, front - 7, 'violet', 0.18)
            tc.rect(x + 1, yt + 3, 1, front - 7, 'violet', 0.44)
    # the ends: rounded caps
    for x in (x0, x1 - 1):
        yt = int(round(table_top(x)))
        tc.rect(x, yt - 10, 1, 30, 'violet', 0.55)
    # a carved emblem on the front, under the hologram
    yt = int(table_top(CX))
    tc.ellipse(CX, yt + 8, 7, 5, 'violet', 0.5)
    tc.ellipse(CX, yt + 8, 4, 3, 'pink', 0.75, emit=True)
    tc.ellipse(CX, yt + 8, 1.5, 1.5, 'pink', 1.0, emit=True)
    # each seat's screen (we see its back), papers, a small status light
    r = rng(910)
    for x in SEATS:
        yt = int(round(table_top(x)))
        tc.poly([(x - 10, yt - 4), (x + 10, yt - 4), (x + 8, yt - 13), (x - 8, yt - 13)], 'steel', 0.34)
        tc.rect(x - 8, yt - 13, 16, 1, 'teal', 0.75, emit=True)
        tc.rect(x - 8, yt - 5, 16, 1, 'steel', 0.5)
        side = 1 if r.random() < 0.5 else -1
        tc.rect(x + side * 15 - 3, yt - 6, 7, 3, 'bone', 0.62)
        tc.rect(x + side * 15 - 3, yt - 4, 7, 1, 'bone', 0.4)
        tc.px(x, yt + 5, 'teal', 0.95, emit=True)
    # the hologram's emitter
    yt = int(table_top(CX))
    tc.ellipse(CX, yt - 5, 22, 4, 'steel', 0.46)
    tc.ellipse(CX, yt - 6, 18, 3, 'teal', 0.85, emit=True)
    tc.ellipse(CX, yt - 6, 9, 1.5, 'teal', 1.0, emit=True)
    return tc


def shafts(w, h, seed):
    """Window light falling through the dust: long slanted beams, banded and dithered,
    plus a low haze over the floor (an additive layer, like the lamps' glow)."""
    from lib.px import bayer
    out = np.zeros((h, w, 4), np.float32)
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    b = bayer(h, w)
    dust = value_noise(h, w, 9, seed, 3)
    beams = [  # (x at top, y top, width, slant per px of drop, colour, strength)
        (CX - 52, 30, 26, 0.34, '#a6b8f2', 0.55), (CX - 8, 26, 18, 0.30, '#caa9f3', 0.45), (CX + 34, 30, 22, 0.27, '#a6b8f2', 0.5),
        (70, 70, 14, 0.42, '#caa9f3', 0.35), (W - 70, 70, 14, 0.42, '#caa9f3', 0.35),
    ]
    for x0, y0, bw, sl, col, k in beams:
        cx = x0 + (yy - y0) * sl
        d = np.abs(xx - cx) / (bw / 2)
        along = np.clip((yy - y0) / 190, 0, 1)
        t = np.clip(1 - d, 0, 1) * (1 - along) ** 1.2 * (yy > y0) * (0.6 + 0.6 * dust) * k
        q = np.floor(t * 3 + b * 0.999) / 3
        c = np.array(rgb(col), np.float32)
        out[:, :, :3] += c * q[:, :, None]
        out[:, :, 3] = np.maximum(out[:, :, 3], q)
    haze = np.clip(1 - np.abs(yy - 196) / 26, 0, 1) * (0.25 + 0.35 * dust) * 0.7
    q = np.floor(haze * 3 + b * 0.999) / 3
    out[:, :, :3] += np.array(rgb('#8452b8'), np.float32) * q[:, :, None]
    out[:, :, 3] = np.maximum(out[:, :, 3], q)
    res = np.zeros((h, w, 4), np.uint8)
    res[:, :, :3] = np.clip(out[:, :, :3], 0, 255).astype(np.uint8)
    res[:, :, 3] = (np.clip(out[:, :, 3], 0, 1) * 120).astype(np.uint8)
    return res


# --------------------------------------------------------------------------- in front of everything

def fore():
    fc = Canvas(W + 80, H)
    # the gallery rail we look over
    kit.railing(fc, 0, fc.w, 246, 'violet', 0.14, step=22, h=24)
    fc.rect(0, 262, fc.w, 8, 'violet', 0.1)
    # edge pillars in near-silhouette with a rim light
    for x in (0, fc.w - 22):
        fc.rect(x, 0, 22, H, 'violet', 0.1)
        fc.rect(x + (21 if x == 0 else 0), 0, 1, H, 'violet', 0.3)
        for y in range(24, H, 52):
            fc.rect(x - 2, y, 26, 5, 'violet', 0.14)
    kit.vines(fc, 0, 120, 0, 9, 906, length=(30, 110), mat='moss')
    kit.vines(fc, fc.w - 120, fc.w, 0, 9, 907, length=(30, 100), mat='moss')
    for x, s in ((18, 34), (fc.w - 30, 40)):
        kit.leaf_clump(fc, x, H - 4, s, x + 11, 'moss', 0.16)
    return fc


def main():
    os.makedirs(OUT, exist_ok=True)
    cv, lights = back()
    tc = table()
    fc = fore()
    save_png(sky(), f'{OUT}/sky.png')
    save_png(render(cv, lights, ambient=0.4, ambient_grad=(0.1, -0.06)), f'{OUT}/back.png')
    save_png(render(tc, lights, ambient=0.5), f'{OUT}/table.png')
    glow = glow_layer(W, H, [L for L in lights if L.glow > 0])
    save_png(glow, f'{OUT}/light.png')
    save_png(shafts(W, H, 911), f'{OUT}/shafts.png')
    save_png(render(fc, [], ambient=1.0), f'{OUT}/fore.png')
    meta = {
        'id': 'chamber', 'w': W, 'h': H,
        'seats': [{'x': x, 'top': round(table_top(x), 1), 'chair': round(chair_top(x), 1)} for x in SEATS],
        'holo': {'x': CX, 'y': round(table_top(CX) - 5, 1)},
        'window': {'x': CX - 74, 'y': 20, 'w': 148, 'h': 118},
    }
    json.dump(meta, open(f'{OUT}/chamber.json', 'w'), indent=1)
    print('chamber ok')


if __name__ == '__main__':
    main()
