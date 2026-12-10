"""
The city: a human city the visitors came to live in, and what the years did
to it. Painted the way Rain World paints its places: plate after plate of
structure receding into the air, each farther plate pulled toward the colour
of the fog, dithered mist banks between them, wet streets holding the lamps,
and a near-black foreground we look past.

Four lights for one place (what kind of years these are):
  night   the default: lamps, rain, the visitors' domes breathing
  dawn    the good years: a low sun and pink air
  ember   occupation and rebellion: fires along the horizon
  cold    control and judgement: blue air, curfew windows, domes gone dark

Layers, 560x270 (the game drifts a 480 window across them in parallax):
  {mood}/sky.png    sky, stars or cloud, the megastructures far off in the air
  {mood}/far.png    the distant towers
  {mood}/mid.png    the middle towers, the Sela domes, cables and vines
  {mood}/near.png   the street: framing blocks, the embassy, lamps, puddles
  {mood}/light.png  lamp, sign and dome glow (additive)
  fore.png          what we look past: rail, pillars, chains, overgrowth
  mist.png          white fog banks, tinted per mood in game; wraps at 560
  wall.png          the district wall (control)
  bloom.png         sky-bridges and roof gardens (the good years)
  sprites.png       the Sela warships, escorts, the sun, the people
  city.json         layer list, blinkers, signs, dome glows, sprite frames

Run: python3 city.py
"""
import json
import math
import os

import numpy as np

from lib import depth, kit
from lib.pal import rgb
from lib.px import Canvas, Light, bayer, blank, glow_layer, over, render, rng, save_png, value_noise
from lib.space import planet, sparkle, stars
from orbit import sela_ship

PW, H = 560, 270
GROUND = 198
OUT = '../public/assets/scenes/city'

MOODS = {
    'night': dict(
        sky=['#05061a', '#080a28', '#0c1040', '#11184a', '#16286a', '#1e1a5c', '#2e1a60', '#46287e', '#62389c'],
        air='#4a3f96', rim='#8452b8', stars=420, lit=0.34, win=('warm', 'warm', 'warm', 'teal'), lamp='#f6b468',
        domes=True, cloud='#2e1a60', cloud_lit='#62389c', ambient=0.62),
    'dawn': dict(
        sky=['#1c1042', '#2e1a60', '#46287e', '#62389c', '#8452b8', '#b42e90', '#e04aae', '#e0844a', '#f6b468', '#ffe0a0'],
        air='#c87aa6', rim='#ffb4e0', stars=60, lit=0.12, win=('warm', 'pink'), lamp=None,
        domes=True, cloud='#842070', cloud_lit='#ffb4e0', ambient=0.9),
    'ember': dict(
        sky=['#0c0824', '#14051e', '#1c1042', '#320a3a', '#561454', '#842070', '#8a3a3a', '#b8583e'],
        air='#6e2a4a', rim='#e0844a', stars=80, lit=0.14, win=('warm',), lamp='#e0844a',
        domes=True, cloud='#320a3a', cloud_lit='#b8583e', ambient=0.55),
    'cold': dict(
        sky=['#020310', '#05061a', '#080a28', '#0c1040', '#0e155e', '#142a7a', '#1c4898'],
        air='#26488c', rim='#7997e6', stars=300, lit=0.1, win=('blue', 'warm'), lamp='#d6e0ff',
        domes=False, cloud='#0e155e', cloud_lit='#4a86d4', ambient=0.55),
}

# How far each plate sits in the air (0 = right here, 1 = all fog), and how it drifts.
FOG = {'mega': 0.0, 'far': 0.62, 'mid': 0.4, 'near': 0.08}
PARALLAX = {'sky': 0.12, 'far': 0.35, 'mid': 0.6, 'near': 1.0, 'fore': 1.3}

DOMES = [(142, 38, 36), (404, 26, 25), (174, 14, 12)]      # (x, half-width, height) in the mid plate
EMBASSY = 272
LAMPS = [110, 196, 354, 430]


# --------------------------------------------------------------------------- sky

def clouds(img, mood, seed):
    """Long banded cloud streaks lit from below by the city (or the sun)."""
    M = MOODS[mood]
    for y0, y1, dens, s in ((70, 98, 0.62, 1), (118, 150, 0.7, 2), (30, 50, 0.4, 3)):
        bank = depth.mist(PW, H, y0, y1, seed + s, density=dens, cell=48, color=M['cloud'], squash=4, tile=0)
        lit = depth.mist(PW, H, y0 + 4, y1 + 2, seed + s, density=dens * 0.9, cell=48, color=M['cloud_lit'], squash=4, tile=0)
        # the underside catches the light: keep the lit bank only where it sits below cloud
        under = lit.copy()
        above = np.vstack([np.zeros((2, PW), bool), bank[:-2, :, 3] > 0])
        under[~above] = 0
        over(img, bank)
        over(img, under)


def megastructures(img, mood):
    """Rain World's scale: colossal old structure far off in the haze, bigger than
    the city; pale where the fog is thick near the ground, darker up in the clear."""
    M = MOODS[mood]
    cv = Canvas(PW, H)
    m = np.zeros((H, PW), bool)
    cx = 402
    # a column out of sight above, ringed by platforms, its foot lost in the towers
    m |= cv.mask_rect(cx - 15, 0, 30, GROUND)
    m |= cv.mask_rect(cx - 19, 0, 38, 8)
    for y, w in ((54, 84), (59, 64), (116, 96), (122, 74)):
        m |= cv.mask_rect(cx - w // 2, y, w, 4)
        for k in range(cx - w // 2 + 3, cx + w // 2 - 2, 6):   # struts under each ring
            m |= cv.mask_poly([(k, y + 4), (k + 1, y + 4), (cx + (k - cx) * 0.4, y + 16)])
    # the great span: a bridge of old structure across the sky, from the column out of frame
    m |= cv.mask_poly([(cx, 22), (560, 12), (560, 30), (cx, 38)])
    m |= cv.mask_poly([(cx, 26), (150, 36), (150, 44), (cx, 34)])
    for x in range(152, 560, 6):
        top = int(44 - (x - 150) * 0.0) if x < cx else int(38 - (x - cx) * 0.05)
        L = 6 + (x * 37) % 40
        for y in range(top, top + L):
            m[y, min(PW - 1, x + int(math.sin(y * 0.15 + x) * 0.6))] = True
    m |= cv.mask_rect(540, 30, 14, GROUND - 30)
    # a spire, and an arch standing alone
    m |= cv.mask_poly([(236, 10), (240, 10), (247, GROUND), (229, GROUND)])
    m |= cv.mask_poly(kit.arch_pts(150, 70, 60, 140)) & ~cv.mask_poly(kit.arch_pts(160, 84, 40, 130)) & cv.mask_rect(0, 0, PW, GROUND)
    yy = np.arange(H, dtype=np.float32)
    krow = np.clip(0.22 + (yy / GROUND) * 0.5, 0, 0.72)
    depth.silhouette(img, m, k=krow, toward=M['air'], speck=(0.004, M['rim']), seed=5, rim=M['rim'])
    # a few lights still burning up there
    r = rng(8)
    ys, xs = np.nonzero(m & (np.indices((H, PW))[0] < 150))
    for i in r.choice(len(ys), 30, replace=False):
        img[ys[i], xs[i], :3] = rgb('#f6b468' if mood != 'cold' else '#a6b8f2')


def sky(mood):
    M = MOODS[mood]
    img = depth.sky_bands(PW, H, M['sky'], seed=11, wobble=0.06, span=GROUND - 20)
    if M['stars']:
        stars(img, 41, M['stars'], area=(0, 0, PW, 120))
        for x, y in ((40, 22), (226, 14), (512, 30)):
            sparkle(img, x, y, 3, '#caa9f3')
    if mood == 'night':
        moon = planet(11, 'bone', 8, light=(-0.6, -0.4), craters=5, atmo='#7676a4')
        over(img, moon, 420 - moon.shape[1] // 2, 52 - moon.shape[0] // 2)
    if mood == 'cold':
        moon = planet(8, 'blue', 18, light=(0.5, -0.5), craters=4, atmo='#4a86d4')
        over(img, moon, 150 - moon.shape[1] // 2, 40 - moon.shape[0] // 2)
    clouds(img, mood, 70)
    megastructures(img, mood)
    if mood == 'ember':
        # the fires beyond the horizon, under the smoke
        n = value_noise(H, PW, 30, 77, 3)
        yy = np.arange(H)[:, None]
        v = np.clip(1 - (GROUND - 30 - yy) / 70, 0, 1) * (yy < GROUND) * (0.4 + n)
        q = v > bayer(H, PW) * 1.2 + 0.25
        img[q, :3] = (img[q, :3] * 0.4 + np.array(rgb('#e0844a')) * 0.6).astype(np.uint8)
    return img


# --------------------------------------------------------------------------- towers

def tower(cv, x, w, top, mats, r, detail, lit_p, win, notes, layer, side=1):
    """One tower: stacked setbacks, slab lines, windows lit in rooms, ledges,
    pipes, roof gear; detail 0 (far) .. 2 (near)."""
    m = mats['body']
    x, w, top = int(x), int(w), int(top)
    segs = [(x, w, top)]
    if w > 14 and r.random() < 0.6:
        inset = int(w * r.uniform(0.15, 0.3))
        y_split = int(top + (GROUND - top) * r.uniform(0.25, 0.45))
        segs = [(x, w, y_split), (x + inset, w - 2 * inset, top)]
    base = 0.3 + r.uniform(-0.05, 0.05)
    for i, (sx, sw, sy) in enumerate(segs):
        y1 = GROUND if i == 0 else segs[0][2]
        if sw < 3:
            continue
        cv.rect(sx, sy, sw, y1 - sy, m, base)
        lx = sx + sw - 1 if side > 0 else sx
        cv.rect(lx, sy, 1, y1 - sy, m, base + 0.16)
        cv.rect(sx + (0 if side > 0 else sw - 2), sy, 2, y1 - sy, m, base - 0.1)
        cv.rect(sx - 1, sy, sw + 2, 1 + (detail > 0), m, base + 0.14)
        cv.rect(sx - 1, sy + 1 + (detail > 0), sw + 2, 1, m, base - 0.12)
        # windows by floor, lit in runs (rooms), never pixel noise
        fh = (4, 6, 8)[detail]
        ww, wh, gap = ((1, 1, 2), (2, 2, 1), (3, 4, 2))[detail]
        for fy in range(sy + 4, y1 - 3, fh):
            if detail:
                cv.rect(sx, fy + wh + 1, sw, 1, m, base - 0.1)
            lit = r.random() < lit_p
            col = win[int(r.integers(len(win)))]
            for wx in range(sx + 2, sx + sw - 2 - ww + 1, ww + gap):
                if r.random() < 0.28:
                    lit = r.random() < lit_p
                    col = win[int(r.integers(len(win)))]
                if lit:
                    wm = mats['win_' + col]
                    cv.rect(wx, fy, ww, wh, wm, r.uniform(0.62, 0.86), emit=True)
                    if detail == 2:
                        cv.rect(wx, fy, ww, 1, wm, 0.95, emit=True)
                        if r.random() < 0.35:  # someone at the window
                            cv.rect(wx + int(r.integers(ww)), fy + 1, 1, wh - 1, m, 0.12)
                elif detail:
                    cv.rect(wx, fy, ww, wh, m, base - 0.16)
                    if detail == 2:
                        cv.px(wx, fy, m, base + 0.05)
        if detail >= 1:
            # ledges and balconies
            for fy in range(sy + 10, y1 - 10, fh * 3):
                if r.random() < 0.4:
                    bx0 = sx - int(r.integers(1, 4)) if r.random() < 0.5 else sx + sw - int(r.integers(6, 12))
                    bw = int(r.integers(6, 14))
                    cv.rect(bx0, fy, bw, 1, m, base + 0.2)
                    cv.rect(bx0, fy + 1, bw, 1, m, base - 0.15)
                    for k in range(bx0, bx0 + bw, 2):
                        cv.px(k, fy - 1, m, base + 0.1)
                    if r.random() < 0.5:
                        kit.vines(cv, bx0, bx0 + bw, fy + 2, int(r.integers(1, 4)), int(r.integers(1_000_000)), length=(4, 18), mat=mats['moss'])
            # pipes down the face
            for _ in range(int(r.integers(0, 3))):
                pxx = int(sx + r.uniform(0.1, 0.85) * sw)
                cv.pipe_v(pxx, sy + 3, y1, 2 if detail == 1 else 3, m, base + 0.08)
            # a vertical sign
            if r.random() < 0.3 and sw > 10:
                sc = 'pink' if r.random() < 0.6 else 'teal'
                gx = sx + (sw - 3 if side > 0 else 1) - 1
                gy, gh = int(sy + 8 + r.uniform(0, 0.4) * (y1 - sy)), int(r.integers(10, 22))
                if gy + gh < y1 - 6:
                    cv.rect(gx - 1, gy - 1, 5, gh + 2, m, base - 0.18)
                    for k in range(gh):
                        on = (k % 4) != 3
                        cv.rect(gx, gy + k, 3, 1, mats['win_' + sc], 0.85 if on else 0.45, emit=True)
                    notes['signs'].append({'x': gx, 'y': gy, 'w': 3, 'h': gh, 'layer': layer, 'c': sc})
    # roof gear on the top segment
    sx, sw, sy = segs[-1]
    if r.random() < 0.65:
        ax = sx + int(r.integers(1, max(2, sw - 1)))
        ah = int(r.integers(5, 16 if detail else 12))
        cv.rect(ax, sy - ah, 1, ah, m, base + 0.2)
        cv.px(ax - 1, sy - ah // 2, m, base + 0.1); cv.px(ax + 1, sy - ah // 2, m, base + 0.1)
        notes['blink'].append({'x': ax, 'y': sy - ah - 1, 'layer': layer})
    if detail and r.random() < 0.5 and sw > 8:
        tx = sx + int(r.integers(1, sw - 6))
        cv.rect(tx, sy - 5, 6, 5, m, base + 0.05)
        cv.rect(tx, sy - 5, 6, 1, m, base + 0.25)
        cv.rect(tx + 1, sy - 3, 4, 1, m, base - 0.1)
    if detail and r.random() < 0.3:
        kit.vines(cv, sx, sx + sw, sy + 2, int(r.integers(2, 5)), int(r.integers(1_000_000)), length=(6, 30), mat=mats['moss'])
    return (sx, sy)


def fog_mats(air, k, win):
    mats = {'body': depth.mat('steel', air, k, lift=0.3), 'moss': depth.mat('moss', air, k, lift=0.3),
            'violet': depth.mat('violet', air, k, lift=0.3), 'pink': depth.mat('pink', air, k * 0.7),
            'teal': depth.mat('teal', air, k * 0.7)}
    for c in ('warm', 'pink', 'teal', 'blue'):
        mats['win_' + c] = depth.mat(c, air, k * 0.7)
    return mats


def far(mood, notes):
    M = MOODS[mood]
    cv = Canvas(PW, H)
    mats = fog_mats(M['air'], FOG['far'], M['win'])
    r = rng(301)
    x = -6
    while x < PW:
        w = int(r.integers(8, 22))
        top = int(r.integers(96, 160))
        tower(cv, x, w, top, mats, r, 0, M['lit'] * 0.9, M['win'], notes, 'far', side=1)
        x += w + int(r.integers(-3, 5))
    for k in range(6):
        a = int(r.integers(0, PW - 60))
        cv.cable(a, int(r.integers(120, 150)), a + int(r.integers(30, 70)), int(r.integers(120, 150)), int(r.integers(4, 12)), mats['body'], 0.42)
    return render(cv, [], ambient=M['ambient'] + 0.2)


def sela_dome(cv, cx, hw, hh, mats, lights, notes, layer, lit, seed):
    """A Sela dwelling: a grown dome with ribs, glowing veins and pods, a horn
    spire with a lantern bulb, roots spreading over the street."""
    r = rng(seed)
    yy, xx = np.mgrid[0:H, 0:PW].astype(np.float32)
    nx = (xx - cx) / hw
    ny = (GROUND - yy) / hh
    d = nx * nx + ny * ny
    inside = (d <= 1) & (yy <= GROUND)
    # lit from the upper left, darkest underneath
    lvl = 0.26 + 0.24 * np.clip(-nx * 0.6 + ny * 0.8, -1, 1) - 0.1 * (d > 0.8)
    cv.put(inside, mats['violet'], lvl)
    # ribs: meridians converging on the crown
    for a in (-0.72, -0.4, -0.1, 0.22, 0.5, 0.78):
        for y in range(int(GROUND - hh), GROUND):
            hwid = hw * math.sqrt(max(0.0, 1 - ((GROUND - y) / hh) ** 2))
            px_ = cx + a * hwid
            cv.px(px_, y, mats['violet'], 0.44 + 0.1 * (a < 0))
            if lit and r.random() < 0.12:
                cv.px(px_ + 1, y, mats['pink'], 0.8, emit=True)
    # pods: luminous blisters low on the dome
    for _ in range(int(hw / 4)):
        a = r.uniform(-0.8, 0.8)
        y = int(GROUND - r.uniform(0.1, 0.5) * hh)
        x = int(cx + a * hw * math.sqrt(max(0.0, 1 - ((GROUND - y) / hh) ** 2)))
        c = mats['teal'] if r.random() < 0.4 else mats['pink']
        cv.rect(x, y, 2, 2, c, 0.85 if lit else 0.3, emit=lit)
        cv.px(x, y, c, 1.0 if lit else 0.4, emit=lit)
    # the door: a low glowing arch
    door = cv.mask_ellipse(cx, GROUND, max(3, hw * 0.16), hh * 0.32) & inside
    cv.put(door, mats['pink'], 0.7 if lit else 0.2, emit=lit)
    # the horn spire, curving, with its lantern bulb
    tx, ty = cx + hw * 0.18, GROUND - hh
    pts = []
    for i in range(int(hh * 0.9)):
        u = i / (hh * 0.9)
        pts.append((tx + math.sin(u * 2.2) * hw * 0.22, ty - i))
    for i, (x, y) in enumerate(pts):
        wdt = max(1, int(3 * (1 - i / len(pts))) + 1)
        cv.rect(int(x) - wdt // 2, int(y), wdt, 1, mats['violet'], 0.4 + 0.1 * (i % 3 == 0))
    bx, by = pts[-1]
    cv.ellipse(bx, by - 2, 2.5, 3, mats['pink'], 0.9 if lit else 0.3, emit=lit)
    cv.px(bx, by - 2, mats['pink'], 1.0, emit=lit)
    # roots over the ground
    for s in (-1, 1):
        x, y = cx + s * hw * 0.9, GROUND - 1
        for i in range(int(hw * 0.6)):
            cv.px(x + s * i, y + (i // 6), mats['violet'], 0.3)
    if lit:
        lights.append(Light(cx, GROUND - hh * 0.4, hw * 2.2, 0, '#e04aae', 0.42, sy=0.7))
        lights.append(Light(bx, by - 2, 12, 0, '#ffb4e0', 0.7))
    notes['domes'].append({'x': int(cx), 'y': int(GROUND - hh * 0.45), 'r': int(hw * 1.3), 'layer': layer, 'bulb': [int(bx), int(by - 2)]})


def mid(mood, notes):
    M = MOODS[mood]
    cv = Canvas(PW, H)
    mats = fog_mats(M['air'], FOG['mid'], M['win'])
    r = rng(402)
    lights = []
    spots = [(-4, 30, 64), (30, 26, 96), (60, 34, 40), (174, 30, 70), (206, 22, 110), (230, 30, 54), (318, 28, 84),
             (348, 34, 36), (436, 26, 74), (462, 30, 48), (540, 26, 92)]
    tops = []
    for x, w, top in spots:
        tops.append(tower(cv, x, w, top, mats, r, 1, M['lit'], M['win'], notes, 'mid', side=1 if x < 280 else -1))
    # cables and wires strung between the towers
    for (x0, y0), (x1, y1) in zip(tops[:-1], tops[1:]):
        if abs(x1 - x0) < 120:
            for k in range(int(r.integers(1, 3))):
                cv.cable(x0 + 2, y0 + 8 + k * 5, x1 + 2, y1 + 10 + k * 4, int(r.integers(6, 18)), mats['body'], 0.36)
    for x, hw, hh in DOMES:
        sela_dome(cv, x, hw, hh, mats, lights, notes, 'mid', M['domes'], seed=x)
    img = render(cv, [Light(470, 20, 420, 0.25, '#ffffff')], ambient=M['ambient'] + 0.1)
    if lights:
        depth.add(img, glow_layer(PW, H, lights, alpha=90))
    return img


# --------------------------------------------------------------------------- the street

def facade(cv, x0, x1, top, m, lvl, r, mood, notes, lights, side):
    """A near block: big framed windows, fire escapes, AC units, a shopfront."""
    M = MOODS[mood]
    cv.rect(x0, top, x1 - x0, GROUND - top, m, lvl)
    edge = x1 - 1 if side > 0 else x0
    cv.rect(edge, top, 1, GROUND - top, m, lvl + 0.2)
    cv.rect(x1 - 3 if side < 0 else x0, top, 3, GROUND - top, m, lvl - 0.08)
    for fy in range(top + 6, GROUND - 30, 14):
        cv.rect(x0, fy - 2, x1 - x0, 1, m, lvl + 0.12)
        cv.rect(x0, fy - 1, x1 - x0, 1, m, lvl - 0.1)
        for wx in range(x0 + 6, x1 - 10, 12):
            cv.rect(wx - 1, fy + 1, 8, 9, m, lvl - 0.12)
            if r.random() < M['lit'] + 0.12:
                c = M['win'][int(r.integers(len(M['win'])))]
                cv.rect(wx, fy + 2, 6, 7, c, r.uniform(0.6, 0.8), emit=True)
                cv.rect(wx, fy + 2, 6, 1, c, 0.95, emit=True)
                cv.rect(wx + 3, fy + 2, 1, 7, m, lvl - 0.05)
                if r.random() < 0.4:
                    cv.rect(wx + 1, fy + 5, 2, 4, m, 0.1)
            else:
                cv.rect(wx, fy + 2, 6, 7, 'blue', 0.16)
                cv.px(wx, fy + 2, 'blue', 0.3)
                cv.rect(wx + 3, fy + 2, 1, 7, m, lvl - 0.05)
            cv.rect(wx - 1, fy + 10, 8, 1, m, lvl + 0.18)
            if r.random() < 0.18:  # an AC unit
                cv.panel(wx + 1, fy + 11, 5, 3, m, lvl + 0.08)
    # a fire escape, zigzagging down
    fx = x0 + (x1 - x0) // 2 - 9
    for fy in range(top + 18, GROUND - 34, 14):
        cv.rect(fx, fy, 18, 1, m, lvl + 0.25)
        for k in range(fx, fx + 18, 2):
            cv.px(k, fy - 3, m, lvl + 0.15)
        cv.rect(fx, fy - 3, 18, 1, m, lvl + 0.1)
        cv.line(fx + 2, fy, fx + 16, fy + 13, m, lvl + 0.18)
    # the shopfront: an awning, a lit display, a door
    sy = GROUND - 26
    cv.rect(x0, sy - 4, x1 - x0, 4, 'violet', 0.4)
    for k in range(x0, x1, 6):
        cv.rect(k, sy - 4, 3, 4, 'pink', 0.5)
    cv.rect(x0, sy, x1 - x0, 1, 'violet', 0.2)
    shop = 'warm' if mood != 'cold' else 'blue'
    lit = mood != 'dawn'
    cv.rect(x0 + 6, sy + 4, x1 - x0 - 26, 16, shop, 0.66 if lit else 0.4, emit=lit)
    cv.rect(x0 + 6, sy + 4, x1 - x0 - 26, 1, shop, 0.9, emit=lit)
    for k in range(x0 + 10, x1 - 22, 7):
        cv.rect(k, sy + 12, 4, 8, m, 0.2)
    dx = x1 - 16 if side > 0 else x0 + 4
    cv.rect(dx, sy + 3, 10, 23, m, 0.1)
    cv.rect(dx + 1, sy + 4, 8, 1, shop, 0.6, emit=lit)
    if lit:
        lights.append(Light(x0 + (x1 - x0) // 2 - 8, sy + 14, 40, 0, M['lamp'] or '#f6b468', 0.4, sy=0.5))
    notes['signs'].append({'x': x0 + 6, 'y': sy + 4, 'w': x1 - x0 - 26, 'h': 1, 'layer': 'near', 'c': shop})


def embassy(cv, cx, mood, lights):
    """The diplomatic centre: a human hall of columns and steps, and over its roof
    the crown the visitors grew for it."""
    M = MOODS[mood]
    lit = mood != 'cold'
    m = 'steel'
    # steps
    for i in range(4):
        cv.rect(cx - 40 + i * 2, GROUND - 4 - i * 2, 80 - i * 4, 2, m, 0.56 - i * 0.04)
        cv.rect(cx - 40 + i * 2, GROUND - 4 - i * 2, 80 - i * 4, 1, m, 0.7)
    body_top = GROUND - 52
    cv.rect(cx - 36, body_top, 72, 44, m, 0.42)
    # tall windows between the columns, lit from inside
    for k in range(5):
        wx = cx - 30 + k * 13
        hole = cv.mask_poly(kit.arch_pts(wx, body_top + 10, 7, 28))
        cv.put(hole, 'warm' if lit else 'blue', 0.7 if lit else 0.24, emit=lit)
        cv.rect(wx + 3, body_top + 12, 1, 26, m, 0.3)
        cv.rect(wx, body_top + 22, 7, 1, m, 0.3)
    for k in range(6):
        kit.pillar(cv, cx - 36 + k * 13 - 1, 4, body_top, GROUND - 8, m, 0.62, flutes=1)
    # entablature and the grown crown over it
    cv.rect(cx - 42, body_top - 6, 84, 6, m, 0.56)
    cv.rect(cx - 42, body_top - 6, 84, 1, m, 0.8)
    cv.rect(cx - 42, body_top - 1, 84, 1, m, 0.3)
    for k in range(cx - 40, cx + 40, 4):
        cv.px(k, body_top - 3, m, 0.38)
    yy, xx = np.mgrid[0:H, 0:PW].astype(np.float32)
    nx, ny = (xx - cx) / 40, (body_top - 6 - yy) / 30
    crown = (nx * nx + ny * ny <= 1) & (yy < body_top - 6)
    cv.put(crown, 'violet', 0.34 + 0.2 * np.clip(-nx * 0.5 + ny * 0.8, -1, 1))
    for a in (-0.75, -0.45, -0.15, 0.15, 0.45, 0.75):
        for y in range(body_top - 36, body_top - 6):
            hw = 40 * math.sqrt(max(0.0, 1 - ((body_top - 6 - y) / 30) ** 2))
            cv.px(cx + a * hw, y, 'violet', 0.55)
            if lit and (y + int(a * 10)) % 5 == 0:
                cv.px(cx + a * hw + 1, y, 'pink', 0.85, emit=True)
    # tendrils draped over the entablature
    r = rng(9)
    for k in range(9):
        x = cx - 38 + k * 9 + int(r.integers(-2, 3))
        L = int(r.integers(6, 16))
        for i in range(L):
            cv.px(x + int(math.sin(i * 0.5 + k) * 1.2), body_top - 6 + i, 'violet', 0.45 - i * 0.01)
        cv.px(x, body_top - 6 + L, 'pink', 0.9 if lit else 0.3, emit=lit)
    # the spire and its lantern
    for i in range(26):
        wdt = 3 if i < 8 else 2 if i < 18 else 1
        cv.rect(cx - wdt // 2, body_top - 36 - i, wdt, 1, 'violet', 0.5)
    cv.ellipse(cx, body_top - 64, 3, 4, 'pink', 0.95 if lit else 0.35, emit=lit)
    cv.px(cx, body_top - 64, 'pink', 1.0, emit=True)
    # banners: the human colours and the visitors'
    kit.banner(cv, cx - 30, body_top + 2, 7, 20, 'blue', 0.45, emblem='warm', seed=1)
    kit.banner(cv, cx + 23, body_top + 2, 7, 20, 'violet', 0.45, emblem='pink', seed=2)
    if lit:
        lights.append(Light(cx, body_top + 20, 70, 0, '#f6b468', 0.36, sy=0.6))
        lights.append(Light(cx, body_top - 30, 52, 0, '#e04aae', 0.4, sy=0.8))
        lights.append(Light(cx, body_top - 64, 14, 0, '#ffb4e0', 0.8))
    return {'x': cx, 'y': body_top + 10, 'top': body_top - 64, 'door': [cx, GROUND - 12]}


def street_lamp(cv, x, side, mood, lights):
    M = MOODS[mood]
    cv.rect(x, GROUND - 40, 2, 40, 'steel', 0.4)
    cv.rect(x, GROUND - 40, 1, 40, 'steel', 0.62)
    cv.rect(x - 2, GROUND - 3, 6, 3, 'steel', 0.45)
    ax = x + side * 8
    cv.line(x, GROUND - 40, ax, GROUND - 44, 'steel', 0.5)
    cv.rect(ax - 3, GROUND - 44, 7, 2, 'steel', 0.55)
    on = M['lamp'] is not None
    cv.rect(ax - 2, GROUND - 42, 5, 1, 'warm' if mood != 'cold' else 'blue', 1.0 if on else 0.4, emit=on)
    if on:
        lights.append(Light(ax, GROUND - 42, 46, 0.9, M['lamp'], 0.55, shape='cone', sy=1.0))
        lights.append(Light(ax, GROUND - 42, 8, 0, M['lamp'], 0.9))
    return (ax, GROUND - 42)


def street(cv, mood, lights, lamps, glows):
    """Wet pavement down to the frame's edge: kerb, slabs, and every lamp and lit
    window held in the puddles as broken streaks."""
    M = MOODS[mood]
    cv.rect(0, GROUND, PW, H - GROUND, 'steel', 0.16)
    cv.rect(0, GROUND, PW, 1, 'steel', 0.5)
    cv.rect(0, GROUND + 1, PW, 1, 'steel', 0.1)
    for x in range(0, PW, 22):
        cv.rect(x, GROUND + 2, 1, 6, 'steel', 0.12)
    cv.rect(0, GROUND + 8, PW, 1, 'steel', 0.28)
    for y in range(GROUND + 12, H, 7):
        for x in range((y * 13) % 34, PW, 34):
            cv.rect(x, y, 14, 1, 'steel', 0.22)
    n = value_noise(H, PW, 5, 61, 2)
    b = bayer(H, PW)
    puddle = value_noise(H, PW, 22, 62, 3) > 0.5
    for gx, gy, half, col in glows:
        for y in range(GROUND + 3, min(H, GROUND + 34)):
            depthk = 1 - (y - GROUND) / 34
            for dx in range(-half, half + 1):
                x = gx + dx
                k = (1 - abs(dx) / (half + 1)) * depthk
                if 0 <= x < PW and puddle[y, x] and n[y, x] * k > b[y, x] * 0.45 + 0.12:
                    cv.px(x, y, col, 0.5 + 0.35 * k, emit=True)
    r = rng(71)
    for _ in range(90):
        x, y = int(r.integers(0, PW)), GROUND + int(r.integers(2, H - GROUND))
        cv.px(x, y, 'moss', 0.3)


def near(mood, notes):
    M = MOODS[mood]
    cv = Canvas(PW, H)
    r = rng(503)
    lights = []
    m = depth.mat('steel', M['air'], FOG['near'])
    facade(cv, -2, 84, -10, m, 0.3, r, mood, notes, lights, side=1)
    facade(cv, 492, PW + 2, 64, m, 0.3, r, mood, notes, lights, side=-1)
    # its roof: a water tank on legs, an aerial, a hoarding
    cv.rect(500, 46, 22, 14, m, 0.32); cv.rect(500, 46, 22, 2, m, 0.55)
    for k in (502, 518):
        cv.rect(k, 60, 2, 4, m, 0.4)
    for k in range(500, 522, 5):
        cv.rect(k, 48, 1, 12, m, 0.22)
    cv.rect(536, 14, 1, 50, m, 0.5)
    for y in range(18, 60, 8):
        cv.rect(533, y, 7, 1, m, 0.4)
    notes['blink'].append({'x': 536, 'y': 13, 'layer': 'near'})
    # lower blocks beside them, with roof plants
    for x0, x1, top in ((84, 122, 118), (452, 492, 140)):
        cv.rect(x0, top, x1 - x0, GROUND - top, m, 0.26)
        cv.rect(x0, top, x1 - x0, 2, m, 0.5)
        for fy in range(top + 8, GROUND - 20, 12):
            for wx in range(x0 + 4, x1 - 6, 9):
                lit = r.random() < M['lit']
                c = M['win'][int(r.integers(len(M['win'])))]
                cv.rect(wx, fy, 5, 6, c if lit else 'blue', 0.7 if lit else 0.14, emit=lit)
        kit.leaf_clump(cv, x0 + 10, top, 9, x0, 'moss', 0.4)
        kit.leaf_clump(cv, x1 - 12, top, 7, x1, 'moss', 0.36)
        kit.vines(cv, x0, x1, top + 2, 5, x0 + 3, length=(10, 40), mat='moss')
    lamps = [street_lamp(cv, x, 1 if i % 2 == 0 else -1, mood, lights) for i, x in enumerate(LAMPS)]
    lampc = 'warm' if mood != 'cold' else 'blue'
    glows = [(x, y, 3, lampc) for x, y in lamps] if M['lamp'] else []
    if mood != 'cold':
        glows += [(EMBASSY - 30 + k * 13 + 3, 0, 2, 'warm') for k in range(5)]
    if mood != 'dawn':
        glows += [(40, 0, 8, lampc), (520, 0, 8, lampc)]
    street(cv, mood, lights, lamps, glows)
    notes['embassy'] = embassy(cv, EMBASSY, mood, lights)
    cv.grime(cv.mat > 0, 0.08, 17)
    img = render(cv, lights, ambient=M['ambient'], ambient_grad=(0.05, -0.1))
    glow = glow_layer(PW, H, [L for L in lights if L.glow > 0])
    return img, glow


# --------------------------------------------------------------------------- what we look past

def fore():
    """Near-black shapes right in front of us, rimmed by the city's light: the
    overpass rail we stand at (sagging where it broke), the pipes under it, an
    edge pillar, a chain and cables hanging into view, overgrowth."""
    fc = Canvas(PW + 80, H)
    W2 = fc.w
    d = 'violet'
    # the overpass deck
    fc.rect(0, 238, W2, H - 238, d, 0.03)
    fc.rect(0, 238, W2, 1, d, 0.2)
    kit.pipes(fc, 0, W2, 246, [(5, 0.08), (3, 0.06)], d, seed=3)
    for x in range(0, W2, 64):
        fc.rect(x, 238, 6, H - 238, d, 0.06)
        fc.rect(x, 238, 1, H - 238, d, 0.16)
    # the rail: posts, a top bar lit along its upper edge, a broken sagging run
    for x in range(0, W2, 18):
        if 250 <= x <= 330:
            continue
        fc.rect(x, 224, 2, 14, d, 0.06)
        fc.px(x, 224, d, 0.24)
    for x0, x1 in ((0, 252), (330, W2)):
        fc.rect(x0, 224, x1 - x0, 2, d, 0.07)
        fc.rect(x0, 224, x1 - x0, 1, d, 0.26)
        fc.rect(x0, 231, x1 - x0, 1, d, 0.05)
    fc.cable(252, 225, 330, 225, 12, d, 0.12, width=2)
    # an edge pillar and its brackets
    for x, w in ((18, 24),):
        fc.rect(x, 0, w, H, d, 0.04)
        fc.rect(x + w - 1, 0, 1, H, d, 0.22)
        for y in range(24, 236, 52):
            fc.rect(x - 3, y, w + 8, 5, d, 0.06)
            fc.rect(x - 3, y, w + 8, 1, d, 0.24)
    # what hangs into view
    for y in range(0, 70):
        fc.px(150 + int(math.sin(y * 0.08) * 1.5), y, 'steel', 0.1 if y % 3 else 0.22)
    fc.ellipse(150, 72, 3, 3, 'steel', 0.12)
    fc.cable(42, 8, 260, 2, 34, d, 0.1, width=2)
    fc.cable(W2 - 10, 34, W2 - 230, 0, 26, d, 0.1, width=1)
    kit.vines(fc, W2 - 170, W2 - 10, 0, 10, 991, length=(16, 70), mat='moss')
    kit.vines(fc, 42, 120, 0, 6, 992, length=(12, 46), mat='moss')
    for x, sz in ((60, 24), (W2 - 90, 30), (W2 - 30, 26), (410, 14)):
        kit.leaf_clump(fc, x, 240, sz, x + 5, 'moss', 0.12, dark=True)
    return render(fc, [Light(W2 // 2, -60, 460, 0.25, '#8452b8')], ambient=0.75)


def wall():
    """Control: the district wall across the middle distance, watchtowers, the gate."""
    cv = Canvas(PW, H)
    m = depth.mat('steel', MOODS['cold']['air'], 0.12)
    top = GROUND - 44
    cv.rect(0, top, PW, GROUND - top + 4, m, 0.24)
    cv.rect(0, top, PW, 2, m, 0.5)
    for x in range(0, PW, 4):
        cv.rect(x, top - 3, 2, 3, m, 0.36)
    for y in (top + 14, top + 28):
        cv.rect(0, y, PW, 1, m, 0.12)
    for x in range(0, PW, 48):
        cv.rect(x, top + 2, 2, GROUND - top, m, 0.38)
        cv.rect(x + 2, top + 2, 5, GROUND - top, m, 0.16)
    towers_ = []
    for x in (60, 250, 470):
        cv.rect(x - 6, top - 34, 12, 34, m, 0.3)
        cv.rect(x - 6, top - 34, 1, 34, m, 0.5)
        cv.rect(x - 9, top - 38, 18, 4, m, 0.42)
        cv.rect(x - 9, top - 38, 18, 1, m, 0.6)
        cv.rect(x - 4, top - 30, 8, 2, 'pink', 0.6, emit=True)
        towers_.append([x, top - 38])
    # the gate
    gx = 330
    cv.rect(gx - 18, top - 6, 36, GROUND - top + 6, m, 0.2)
    cv.rect(gx - 14, top + 6, 28, GROUND - top - 6, m, 0.06)
    for k in range(gx - 14, gx + 14, 6):
        cv.rect(k, top + 6, 2, GROUND - top - 6, m, 0.3)
    for k in range(gx - 18, gx + 18, 4):
        cv.rect(k, top - 6, 2, 2, 'warm', 0.8 if (k // 4) % 2 else 0.2, emit=(k // 4) % 2 == 1)
    img = render(cv, [], ambient=0.7)
    return img, {'towers': towers_, 'gate': [gx, top - 6], 'top': top}


def bloom():
    """The good years: sky-bridges between the towers, gardens on the roofs."""
    cv = Canvas(PW, H)
    m = depth.mat('steel', MOODS['dawn']['air'], 0.2)
    g = depth.mat('moss', MOODS['dawn']['air'], 0.15)
    bridges = [(40, 236, 74), (212, 360, 58), (330, 470, 92), (450, 540, 64)]
    for x0, x1, y in bridges:
        cv.rect(x0, y, x1 - x0, 3, m, 0.4)
        cv.rect(x0, y, x1 - x0, 1, m, 0.75)
        cv.rect(x0, y + 3, x1 - x0, 1, m, 0.2)
        for k in range(x0, x1, 3):
            cv.px(k, y - 1, m, 0.5)
            cv.px(k, y - 2, m, 0.3 if k % 6 else 0.5)
        for k in range(x0 + 6, x1 - 6, 16):
            for i in range(int(r_len(k))):
                cv.px(k + int(math.sin(i * 0.5) * 1), y + 4 + i, g, 0.4)
        for k in range(x0 + 4, x1 - 4, 11):
            cv.rect(k, y - 4, 4, 2, g, 0.55)
            cv.px(k + 1, y - 5, 'pink', 0.8, emit=True)
    r = rng(44)
    for x, y in ((36, 64), (186, 70), (216, 106), (326, 84), (440, 74), (546, 92)):
        for _ in range(6):
            kit.leaf_clump(cv, x + int(r.integers(-8, 9)), y, int(r.integers(4, 8)), int(r.integers(100_000)), g, 0.5)
        cv.px(x, y - 6, 'pink', 0.9, emit=True)
        cv.px(x + 4, y - 4, 'warm', 0.9, emit=True)
    return render(cv, [], ambient=0.95), [[x0, x1, y] for x0, x1, y in bridges]


def r_len(k):
    return 3 + (k * 7) % 9


# --------------------------------------------------------------------------- sprites

def warship(frame):
    """A Sela warship: the lantern-bell grown long and armoured, pink slits, a spined crest,
    tendrils trailing; facing left."""
    w, h = 132, 58
    cv = Canvas(w, h)
    cx, cy = 52, 30
    # tendrils behind (to the right)
    for i in range(7):
        oy = (i - 3) * 4
        for t in range(56):
            x = cx + 34 + t
            y = cy + oy + math.sin(t * 0.2 - frame * 2.1 + i) * (1 + t * 0.07)
            if 0 <= x < w and 0 <= y < h:
                cv.px(x, y, 'pink' if i % 2 else 'violet', max(0.25, 0.7 - t * 0.008), emit=True)
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    nx, ny = (xx - cx) / 46, (yy - cy) / 17
    hull = (nx * nx + ny * ny <= 1) & (xx < cx + 40)
    lvl = 0.3 + 0.25 * np.clip(-ny * 0.9 - nx * 0.2, -1, 1)
    cv.put(hull, 'violet', lvl)
    # armour plates
    for k in range(6):
        x0 = cx - 34 + k * 12
        cv.line(x0, cy - 15 + abs(k - 2), x0 + 6, cy + 14, 'violet', 0.18)
    # the crest: spines along the top
    for k in range(9):
        x = cx - 30 + k * 8
        top = cy - 16 + abs(k - 4) * 0.8
        for i in range(5 + (k % 3) * 2):
            cv.px(x + i // 3, top - i, 'violet', 0.45)
    # pink slits along the flank, and the lantern-heart at the prow
    for k in range(8):
        cv.rect(cx - 30 + k * 8, cy + 2, 4, 1, 'pink', 0.9, emit=True)
    cv.ellipse(cx - 36, cy, 5, 5, 'pink', 0.9, emit=True)
    cv.ellipse(cx - 36, cy, 2.5, 2.5, 'pink', 1.0, emit=True)
    cv.px(cx - 37, cy - 1, 'bone', 1.0, emit=True)
    # underside lights
    for k in range(5):
        cv.px(cx - 20 + k * 10, cy + 15, 'warm', 0.9 if (k + frame) % 2 else 0.5, emit=True)
    return render(cv, [Light(20, -10, 120, 0.6, '#ffb4e0')], ambient=0.6)


def sun():
    S = 72
    img = blank(S, S)
    c = S / 2
    yy, xx = np.mgrid[0:S, 0:S].astype(np.float32)
    d = np.hypot(xx - c + 0.5, yy - c + 0.5)
    b = bayer(S, S)
    for r_, col, lvl in ((35, '#e0844a', 0.25), (28, '#f6b468', 0.4), (21, '#ffe0a0', 0.6)):
        m = (d < r_) & (b < lvl)
        img[m, :3] = rgb(col); img[m, 3] = 255
    for r_, col in ((15, '#ffe0a0'), (13, '#fff6dc')):
        m = d < r_
        img[m, :3] = rgb(col); img[m, 3] = 255
    return img


def person(kind, frame):
    """A tiny citizen, 5x11: humans walking (four coats), the Sela floating."""
    cv = Canvas(5, 11)
    if kind == 'sela':
        cv.ellipse(2, 3, 2, 2.4, 'violet', 0.75, emit=True)
        cv.px(2, 2, 'pink', 1.0, emit=True)
        for i, x in enumerate((0, 2, 4)):
            for y in range(6, 10 - (i + frame) % 2):
                cv.px(x, y, 'pink', 0.6, emit=True)
        return render(cv, [], ambient=1.0)
    coat = {'a': 'warm', 'b': 'blue', 'c': 'violet', 'd': 'teal'}[kind]
    cv.rect(1, 0, 3, 3, 'skin', 0.55)
    cv.rect(1, 0, 3, 1, 'wood', 0.3)
    cv.rect(1, 3, 3, 4, coat, 0.45)
    cv.px(3, 3, coat, 0.65)
    if frame == 0:
        cv.rect(1, 7, 1, 4, 'steel', 0.25); cv.rect(3, 7, 1, 4, 'steel', 0.25)
    else:
        cv.rect(2, 7, 1, 4, 'steel', 0.25); cv.px(1, 10, 'steel', 0.25); cv.px(3, 9, 'steel', 0.25)
    return render(cv, [Light(4, -2, 14, 0.5)], ambient=0.75)


def sprites():
    frames, x = [], 0
    items = [('war_0', warship(0)), ('war_1', warship(1)), ('sun', sun())]
    for s in (1, 2):
        for f in range(3):
            items.append((f'sela{s}_{f}', sela_ship(s, f)))
    for k in ('a', 'b', 'c', 'd', 'sela'):
        for f in range(2):
            items.append((f'p_{k}_{f}', person(k, f)))
    hh = max(im.shape[0] for _, im in items)
    strip = blank(sum(im.shape[1] for _, im in items) + len(items), hh)
    for name, im in items:
        over(strip, im, x, 0)
        frames.append({'name': name, 'x': x, 'y': 0, 'w': im.shape[1], 'h': im.shape[0]})
        x += im.shape[1] + 1
    return strip, frames


# --------------------------------------------------------------------------- main

def main():
    os.makedirs(OUT, exist_ok=True)
    meta = {'w': PW, 'h': H, 'ground': GROUND, 'parallax': PARALLAX, 'moods': {}, 'lamps': LAMPS}
    for mood, M in MOODS.items():
        os.makedirs(f'{OUT}/{mood}', exist_ok=True)
        notes = {'blink': [], 'signs': [], 'domes': []}
        save_png(sky(mood), f'{OUT}/{mood}/sky.png')
        save_png(far(mood, notes), f'{OUT}/{mood}/far.png')
        save_png(mid(mood, notes), f'{OUT}/{mood}/mid.png')
        img, glow = near(mood, notes)
        save_png(img, f'{OUT}/{mood}/near.png')
        save_png(glow, f'{OUT}/{mood}/light.png')
        meta['moods'][mood] = {'air': M['air'], 'rim': M['rim'], **notes}
        print(mood, 'ok')
    save_png(fore(), f'{OUT}/fore.png')
    save_png(depth.mist(PW, H, 150, 206, 12, density=0.5, cell=40), f'{OUT}/mist.png')
    save_png(depth.mist(PW, H, 176, 214, 13, density=0.32, cell=30), f'{OUT}/mist2.png')
    w_img, w_meta = wall()
    save_png(w_img, f'{OUT}/wall.png')
    b_img, b_meta = bloom()
    save_png(b_img, f'{OUT}/bloom.png')
    strip, frames = sprites()
    save_png(strip, f'{OUT}/sprites.png')
    meta.update({'wall': w_meta, 'bridges': b_meta, 'frames': frames})
    json.dump(meta, open(f'{OUT}/city.json', 'w'), indent=1)
    print('city ok')


if __name__ == '__main__':
    main()
