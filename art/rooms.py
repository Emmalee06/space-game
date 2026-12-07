"""
Ship rooms. Each room is painted at native resolution as layers:
  sky   : what the windows look out on (drifts slowly behind)
  room  : walls, floor, furniture, windows cut through to the sky
  light : the colour of the lamps, additive, flickered in game
  fore  : near-black silhouettes in front of the actors (pillars, foliage), drifts faster
plus a room.json (size, lights for flicker, ambient tint) and an editable
layered source file in art/source/rooms/<id>.ase.

Run: python3 rooms.py [room ...]
"""
import json
import math
import os
import sys

import numpy as np

from lib import kit
from lib.ase import write_ase
from lib.kit import FLOOR_TOP
from lib.px import Canvas, Light, blank, glow_layer, over, render, rng, save_png, value_noise
from lib.space import asteroid, deep, galaxy, nebula, planet, sparkle, stars, put

H = 270
LAYOUT = json.load(open(os.path.join(os.path.dirname(__file__), '../src/world/layout.json')))
OUT = '../public/assets/rooms'
SRC = 'source/rooms'
SKY_PARALLAX = 0.15
FORE_PARALLAX = 1.25


def sky_width(w):
    return int(math.ceil(480 + (w - 480) * SKY_PARALLAX)) + 4


# --------------------------------------------------------------------------- skies

def sky(kind, w, seed):
    W = sky_width(w)
    img = deep(W, H, seed)
    stars(img, seed + 1, int(W * H / 140))
    if kind == 'nebula':
        over(img, nebula(W, H, seed + 2, [(-40, 220), (W * 0.35, 120), (W * 0.7, 80), (W + 60, 20)], 80, 'violet', 1.0, 56))
        over(img, nebula(W, H, seed + 3, [(W * 0.2, -30), (W * 0.45, 60), (W * 0.6, 160)], 40, 'blue', 0.8, 40))
        over(img, nebula(W, H, seed + 4, [(W * 0.55, 270), (W * 0.8, 180), (W + 40, 150)], 36, 'pink', 0.8, 30, gamma=1.4))
        over(img, galaxy(W, H, int(W * 0.62), 92, 40, seed + 5, tilt=0.4, rot=-0.3))
        sparkle(img, int(W * 0.62), 92, 5, '#ffb4e0')
        over(img, planet(30, 'violet', seed + 6, bands=0.3, ring=('pink', 0.5, 0.3)), int(W * 0.18), 70)
    elif kind == 'giant':
        over(img, nebula(W, H, seed + 2, [(-40, 60), (W * 0.5, 30), (W + 40, 90)], 50, 'blue', 0.8, 50))
        over(img, planet(150, 'blue', seed + 3, light=(-0.5, -0.7), bands=0.25, cloud=0.25, atmo='#4a86d4', rim='#a6b8f2'), int(W * 0.58), 230)
        over(img, planet(12, 'steel', seed + 4, craters=6), int(W * 0.22), 64)
        over(img, planet(5, 'teal', seed + 5, atmo='#2ab4a8'), int(W * 0.82), 40)
    elif kind == 'mire':
        # Mire, the ocean world, under the ship
        over(img, nebula(W, H, seed + 2, [(-40, 40), (W * 0.6, 20), (W + 40, 70)], 40, 'teal', 0.6, 40))
        over(img, planet(220, 'teal', seed + 3, light=(-0.4, -0.8), bands=0.15, cloud=0.45, atmo='#55dcc6', rim='#9af2e0'), int(W * 0.5), 330)
    elif kind == 'stars':
        over(img, nebula(W, H, seed + 2, [(-40, 200), (W * 0.5, 140), (W + 40, 60)], 60, 'blue', 0.7, 50))
        for i in range(5):
            r = rng(seed + 20 + i)
            over(img, asteroid(int(r.integers(8, 20)), int(r.integers(6, 16)), seed + 30 + i), int(r.integers(0, W)), int(r.integers(20, 240)))
    return img


# --------------------------------------------------------------------------- shared room pieces

def side_shadows(lights, w):
    return lights


def finish(id_, cv, lights, fore, sky_img, ambient=0.5, grad=(0.15, -0.1), extra=None):
    w = cv.w
    room = render(cv, lights, ambient=ambient, ambient_grad=grad)
    glow = glow_layer(w, H, [L for L in lights if L.glow > 0])
    d = f'{OUT}/{id_}'
    os.makedirs(d, exist_ok=True)
    os.makedirs(SRC, exist_ok=True)
    save_png(sky_img, f'{d}/sky.png')
    save_png(room, f'{d}/room.png')
    save_png(glow, f'{d}/light.png')
    save_png(fore, f'{d}/fore.png')
    meta = {
        'id': id_, 'w': w, 'h': H,
        'layers': [
            {'id': 'sky', 'src': 'sky.png', 'parallax': SKY_PARALLAX},
            {'id': 'room', 'src': 'room.png', 'parallax': 1},
            {'id': 'light', 'src': 'light.png', 'parallax': 1, 'blend': 'lighter'},
            {'id': 'fore', 'src': 'fore.png', 'parallax': FORE_PARALLAX},
        ],
        'lights': [{'x': L.x, 'y': L.y, 'r': L.r, 'color': L.color, 'flicker': getattr(L, 'flicker', 0.04)} for L in lights if L.glow > 0],
    }
    if extra:
        meta.update(extra)
    json.dump(meta, open(f'{d}/room.json', 'w'), indent=1)
    sw = sky_img.shape[1]
    big = max(w, sw)

    def pad(a):
        o = blank(big, H)
        over(o, a)
        return o
    write_ase(f'{SRC}/{id_}.ase', big, H, [('sky', 'normal', 255, True), ('room', 'normal', 255, True), ('light', 'addition', 255, True), ('fore', 'normal', 255, True)], [[pad(sky_img), pad(room), pad(glow), pad(fore)]])
    return {'sky': sky_img, 'room': room, 'light': glow, 'fore': fore}


def fore_canvas(w):
    return Canvas(int(w * FORE_PARALLAX) + 240, H)


def fore_pillar(cv, x, w=18, mat='steel', lvl=0.1):
    """A foreground column in near-silhouette with a faint rim light."""
    cv.rect(x, 0, w, H, mat, lvl)
    cv.rect(x + w - 2, 0, 1, H, mat, lvl + 0.18)
    cv.rect(x + 3, 0, 1, H, mat, lvl + 0.06)
    for y in range(20, H, 46):
        cv.rect(x - 2, y, w + 4, 5, mat, lvl + 0.04)
        cv.rect(x - 2, y + 5, w + 4, 1, mat, lvl - 0.05)


def fore_foliage(cv, x, y, size, seed, mat='moss'):
    kit.leaf_clump(cv, x, y, size, seed, mat, 0.16, dark=False)


def lamp_light(x, y, r=90, color='#ffb4e0', k=0.55, glow=0.5, flicker=0.05, shape='round', sy=1.0):
    L = Light(x, y, r, k, color, glow, shape, sy)
    L.flicker = flicker
    return L



def edge_exit(cv, left, top=52, mat='steel', trim='violet'):
    """An open archway at the end of a room, leading on: dark passage, lit jamb."""
    w = cv.w
    x = 0 if left else w - 34
    cv.rect(x, top, 34, FLOOR_TOP - top, mat, 0.1)
    for i in range(10):
        cv.rect(x + (i if left else 33 - i) * 3 // 1 // 1 if False else x, top + 8 + i * 12, 34, 1, mat, 0.16)
    cv.rect(x + (32 if left else 0), top, 2, FLOOR_TOP - top, mat, 0.55)
    cv.rect(x, top - 6, 34, 6, trim, 0.5)
    cv.rect(x + (30 if left else 2), top + 4, 2, 6, 'teal', 0.9, emit=True)


def place_doors(cv, A, top=52, trim='violet'):
    for d in A['doors']:
        if d['kind'] == 'edge':
            edge_exit(cv, d['x'] < 100, top, trim=trim)
        else:
            kit.doorway(cv, d['x'], d['kind'], trim=trim)


def pot_plant(cv, x, seed, size=18, y=194):
    cv.poly([(x - 9, y), (x + 9, y), (x + 7, y - 16), (x - 7, y - 16)], 'wood', 0.5)
    cv.rect(x - 10, y - 18, 20, 3, 'wood', 0.65)
    kit.leaf_clump(cv, x, y - 22, size, seed, 'moss', 0.5)


def bulkhead_ribs(cv, xs, top, mat='steel', lvl=0.4, w=12):
    for x in xs:
        cv.rect(x, top, w, FLOOR_TOP - top, mat, lvl)
        cv.rect(x, top, 2, FLOOR_TOP - top, mat, lvl + 0.18)
        cv.rect(x + w - 2, top, 2, FLOOR_TOP - top, mat, lvl - 0.2)
        for y in range(top + 6, FLOOR_TOP - 4, 10):
            cv.px(x + w // 2, y, mat, lvl + 0.25)


def ceiling(cv, top, mat='steel', lvl=0.3, seed=0):
    cv.vgrad(0, 0, cv.w, top, mat, lvl * 0.4, lvl)
    r = rng(seed)
    for x in range(0, cv.w, 32):
        cv.rect(x, 0, 2, top, mat, lvl + 0.1)
    cv.rect(0, top - 3, cv.w, 3, mat, lvl + 0.22)
    cv.rect(0, top, cv.w, 1, mat, lvl - 0.2)


# --------------------------------------------------------------------------- rooms

def concourse():
    A = LAYOUT['areas']['concourse']
    w = A['w']
    cv = Canvas(w, H)
    lights = []
    r = rng(101)
    # ceiling vault and clerestory
    kit.vault(cv, 0, w, 0, 46, 'steel', 0.42, bay=130, seed=4)
    kit.pipes(cv, 0, w, 40, [(5, 0.45), (3, 0.38), (2, 0.5)], seed=5)
    # upper wall: grand bays, each a tall pointed window between columns
    kit.plated_wall(cv, 0, w, 52, 150, 'steel', 0.42, seed=6, rowh=20)
    bays = list(range(40, w - 40, 130))
    holes = []
    for i, bx in enumerate(bays):
        cx = bx + 65
        if abs(cx - 520) < 90 or abs(cx - 846) < 50:
            continue
        holes.append(kit.arched_window(cv, cx - 26, 64, 52, 82, 'steel', 0.55, mullions=2, transom=[110, 128]))
    for bx in bays:
        kit.pillar(cv, bx - 7, 14, 46, 194, 'violet', 0.42, flutes=2)
    # rose window above the council doors
    kit.round_window(cv, 520, 46, 22, 'violet', 0.55, spokes=5)
    # lower wall: violet wainscot
    kit.wainscot(cv, 0, w, 150, FLOOR_TOP, 'violet', 0.33, seed=7, step=44)
    # floor: polished plates with a ceremonial runner
    kit.floor(cv, 0, w, 'steel', 0.44, bay=130, seed=8)
    kit.runner(cv, 0, w, 'violet', 0.36, y0=FLOOR_TOP + 14, y1=FLOOR_TOP + 46)
    for hmask in holes:
        kit.reflect(cv, hmask, seed=12)
    cv.grime(cv.mask_rect(0, FLOOR_TOP, w, H - FLOOR_TOP), 0.12, 13, cell=8)
    # doors
    for d in A['doors']:
        if d['kind'] == 'edge':
            x = 0 if d['x'] < 100 else w - 34
            cv.rect(x, 52, 34, FLOOR_TOP - 52, 'steel', 0.12)
            cv.rect(x + (32 if x == 0 else 0), 52, 2, FLOOR_TOP - 52, 'steel', 0.5)
            cv.rect(x, 46, 34, 6, 'violet', 0.5)
        else:
            kit.doorway(cv, d['x'], d['kind'])
    # set dressing: banners between bays, lanterns, the archive, notices, plaque
    for i, bx in enumerate(bays[1:-1]):
        if abs(bx - 520) < 60 or abs(bx - 846) < 40:
            continue
        kit.banner(cv, bx - 9, 58, 18, 60, ['violet', 'blue', 'teal'][i % 3], 0.42, emblem=['pink', 'teal', 'violet'][i % 3], seed=i)
    for x in (180, 390, 650, 780, 960):
        y = kit.lantern(cv, x, 46, chain=int(r.integers(26, 44)), glow='pink' if x % 3 else 'warm')
        lights.append(lamp_light(x, y, 120, '#ff7cc8' if x % 3 else '#f6b468', 0.65, 0.8, 0.06))
    # the grand doors' own lamps
    for x in (460, 580):
        cv.rect(x - 2, 120, 5, 10, 'violet', 0.55)
        cv.rect(x - 1, 122, 3, 5, 'teal', 0.9, emit=True)
        lights.append(lamp_light(x, 124, 70, '#55dcc6', 0.4, 0.5, 0.03))
    # archive cabinets at 300
    ax = 300
    cv.panel(ax - 40, 122, 80, 72, 'wood', 0.45)
    for k in range(4):
        for j in range(5):
            cv.panel(ax - 36 + k * 19, 126 + j * 13, 17, 11, 'wood', 0.55, inset=True)
            cv.px(ax - 28 + k * 19, 131 + j * 13, 'warm', 0.7)
    cv.rect(ax - 42, 118, 84, 4, 'wood', 0.6)
    kit.console(cv, ax - 14, 168, 28, 26, 'teal', seed=3)
    lights.append(lamp_light(ax, 158, 60, '#55dcc6', 0.35, 0.45, 0.02))
    # notice board at 690
    nx = 690
    cv.panel(nx - 30, 104, 60, 44, 'wood', 0.42)
    cv.rect(nx - 26, 108, 52, 36, 'wood', 0.28)
    for k in range(7):
        px_, py_ = nx - 24 + int(r.integers(0, 40)), 110 + int(r.integers(0, 26))
        cv.rect(px_, py_, int(r.integers(8, 13)), int(r.integers(8, 12)), 'steel', 0.85 + float(r.uniform(-0.1, 0.05)))
        cv.px(px_ + 3, py_, 'pink', 0.8)
        for ln in range(2, 8, 2):
            cv.rect(px_ + 2, py_ + ln, 6, 1, 'steel', 0.5)
    # plaque at 110
    cv.panel(110 - 20, 112, 40, 26, 'warm', 0.5)
    cv.panel(110 - 17, 115, 34, 20, 'warm', 0.62, inset=True)
    for ln in range(118, 133, 3):
        cv.rect(96, ln, 28, 1, 'warm', 0.4)
    # potted trees along the wall
    for x in (230, 420, 610, 740, 920):
        cv.poly([(x - 9, 194), (x + 9, 194), (x + 7, 178), (x - 7, 178)], 'wood', 0.5)
        cv.rect(x - 10, 176, 20, 3, 'wood', 0.65)
        kit.leaf_clump(cv, x, 172, 18, x, 'moss', 0.5)
    # overgrowth: vines hanging from the cornice
    kit.vines(cv, 0, w, 52, 46, 9, length=(8, 70), bloom='teal')
    kit.cables(cv, 0, w, 47, 14, 10)
    # window light pooling on the floor
    for bx in bays:
        cx = bx + 65
        if abs(cx - 520) < 90 or abs(cx - 846) < 50:
            continue
        lights.append(lamp_light(cx, 150, 70, '#7997e6', 0.28, 0.0, 0, sy=0.6))
    # foreground
    fc = fore_canvas(w)
    for x in (330, 1240):
        fore_pillar(fc, x)
    for x in (120, 520, 980):
        fore_foliage(fc, x, H + 8, 46, x)
    kit.vines(fc, 0, fc.w, 0, 22, 77, length=(10, 50), mat='moss')
    fore = render(fc, [], ambient=1.0)
    return finish('concourse', cv, lights, fore, sky('nebula', w, 300), ambient=0.48)



def bridge():
    A = LAYOUT['areas']['bridge']
    w = A['w']
    cv = Canvas(w, H)
    lights = []
    r = rng(201)
    # the great forward window: a long, curved glass band from wall to wall, ribbed
    ceiling(cv, 26, 'steel', 0.35, 1)
    kit.plated_wall(cv, 0, w, 26, 150, 'steel', 0.4, seed=21, rowh=18)
    glass = cv.mask_poly([(40, 34), (w - 60, 34), (w - 40, 70), (w - 60, 132), (40, 132), (24, 70)])
    cv.put(cv.mask_poly([(32, 28), (w - 52, 28), (w - 30, 70), (w - 52, 140), (32, 140), (14, 70)]), 'steel', 0.55)
    cv.put(cv.mask_poly([(36, 31), (w - 56, 31), (w - 35, 70), (w - 56, 136), (36, 136), (19, 70)]), 'steel', 0.3)
    kit.cut(cv, glass)
    for x in range(70, w - 60, 56):
        cv.put(glass & cv.mask_rect(x - 2, 0, 4, H), 'steel', 0.45)
        cv.put(glass & cv.mask_rect(x + 1, 0, 1, H), 'steel', 0.25)
    cv.put(glass & cv.mask_rect(0, 84, w, 2), 'steel', 0.4)
    # HUD reticle etched in the glass
    for i in range(36):
        a = i / 36 * math.tau
        if i % 3:
            cv.px(300 + math.cos(a) * 20, 80 + math.sin(a) * 20, 'teal', 0.7, emit=True)
    cv.rect(296, 80, 9, 1, 'teal', 0.8, emit=True); cv.rect(300, 76, 1, 9, 'teal', 0.8, emit=True)
    kit.wainscot(cv, 0, w, 150, FLOOR_TOP, 'steel', 0.32, step=36)
    kit.floor(cv, 0, w, 'steel', 0.4, bay=96, style='grate', seed=22)
    place_doors(cv, A, 30)
    # captain's lectern at 128
    cv.poly([(116, 194), (140, 194), (136, 160), (120, 160)], 'wood', 0.5)
    cv.poly([(110, 160), (146, 160), (142, 150), (114, 150)], 'wood', 0.62)
    cv.rect(118, 152, 20, 5, 'steel', 0.85)
    cv.rect(127, 152, 1, 5, 'wood', 0.3)
    lights.append(lamp_light(128, 140, 50, '#f6b468', 0.4, 0.6, 0.08))
    cv.rect(127, 128, 3, 12, 'warm', 0.4); cv.rect(126, 138, 5, 3, 'warm', 0.95, emit=True)
    # helm: the raised pilot's console, centre stage
    cv.panel(252, 176, 80, 18, 'steel', 0.5)
    cv.panel(258, 170, 68, 8, 'steel', 0.6)
    kit.console(cv, 262, 160, 60, 10, 'blue', seed=24)
    cv.rect(284, 150, 16, 2, 'steel', 0.5); cv.rect(291, 150, 2, 10, 'steel', 0.45)
    lights.append(lamp_light(292, 150, 80, '#7997e6', 0.45, 0.6, 0.03))
    # side consoles
    for x, c in ((190, 'teal'), (380, 'blue')):
        kit.console(cv, x, 172, 40, 22, c, seed=x)
        lights.append(lamp_light(x + 20, 164, 50, '#55dcc6' if c == 'teal' else '#7997e6', 0.3, 0.45, 0.04))
    # comms array at 470: a rack of receivers, a dish, blinking lights, headset
    cv.panel(446, 108, 48, 86, 'steel', 0.42)
    for j in range(7):
        cv.panel(450, 112 + j * 11, 40, 9, 'steel', 0.5, inset=True)
        for k in range(5):
            if r.random() < 0.6:
                cv.px(453 + k * 7, 116 + j * 11, ['teal', 'pink', 'blue'][int(r.integers(3))], 0.85, emit=True)
    cv.ellipse(470, 98, 14, 6, 'steel', 0.6); cv.ellipse(470, 97, 11, 4, 'steel', 0.35)
    cv.rect(469, 92, 2, 6, 'steel', 0.7); cv.px(470, 90, 'pink', 1.0, emit=True)
    kit.cables(cv, 446, 520, 120, 6, 25, sag=(10, 30), span=(20, 60))
    lights.append(lamp_light(470, 140, 70, '#ff7cc8', 0.35, 0.55, 0.12))
    # chairs
    for x in (210, 400):
        cv.poly([(x - 6, 194), (x + 6, 194), (x + 4, 184), (x - 4, 184)], 'steel', 0.3)
        cv.panel(x - 8, 174, 16, 10, 'violet', 0.42)
        cv.panel(x - 7, 156, 14, 18, 'violet', 0.48)
    kit.pipes(cv, 0, w, 144, [(3, 0.45), (2, 0.5)], seed=26)
    kit.cables(cv, 0, w, 24, 10, 27)
    # starlight through the glass
    lights.append(lamp_light(300, 120, 260, '#a6b8f2', 0.25, 0.0, 0, sy=0.5))
    fc = fore_canvas(w)
    cv2 = fc
    for x in (40, 660):
        cv2.panel(x, 214, 120, 60, 'steel', 0.12)
        cv2.rect(x, 214, 120, 1, 'steel', 0.3)
    fore = render(fc, [], ambient=1.0)
    return finish('bridge', cv, lights, fore, sky('stars', w, 400), ambient=0.42)


def council_room():
    A = LAYOUT['areas']['council']
    w = A['w']
    cv = Canvas(w, H)
    lights = []
    kit.vault(cv, 0, w, 0, 40, 'violet', 0.32, bay=180, seed=31)
    kit.plated_wall(cv, 0, w, 40, 150, 'violet', 0.34, seed=32, rowh=22, colw=(30, 60))
    # the great rose window
    kit.round_window(cv, 300, 92, 58, 'violet', 0.55, spokes=8, bolts=24)
    cv.ellipse(300, 92, 9, 9, 'violet', 0.55)
    cv.ellipse(300, 92, 5, 5, 'pink', 0.8, emit=True)
    for x in (110, 490):
        kit.arched_window(cv, x - 16, 58, 32, 80, 'violet', 0.55, mullions=1, transom=[100])
    for x in (60, 170, 430, 540, 690):
        kit.pillar(cv, x - 6, 12, 40, 194, 'violet', 0.45, flutes=2)
    kit.wainscot(cv, 0, w, 150, FLOOR_TOP, 'wood', 0.38, step=40)
    kit.floor(cv, 0, w, 'violet', 0.36, bay=140, seed=33)
    # inlaid floor rose
    for k in range(5):
        a = k / 5 * math.pi
        cv.line(300 - math.cos(a) * 80, 232 - math.sin(a) * 12, 300 + math.cos(a) * 80, 232 + math.sin(a) * 12, 'pink', 0.45)
    cv.mask_ellipse(300, 232, 90, 18)
    place_doors(cv, A, 40)
    # the council's round table, seen from the side: a long curved bench of seats
    cv.poly([(220, 194), (420, 194), (412, 182), (228, 182)], 'wood', 0.42)
    cv.rect(212, 176, 216, 6, 'wood', 0.6)
    cv.rect(212, 176, 216, 1, 'wood', 0.78)
    for i, x in enumerate(range(236, 420, 36)):
        cv.panel(x - 8, 150, 16, 26, 'violet', 0.5)
        cv.rect(x - 6, 152, 12, 2, ['pink', 'teal', 'blue', 'warm', 'violet', 'pink'][i], 0.7)
    # emblem hologram above the table
    for i in range(24):
        a = i / 24 * math.tau
        cv.px(320 + math.cos(a) * 12, 162 + math.sin(a) * 4, 'teal', 0.8, emit=True)
    lights.append(lamp_light(320, 164, 70, '#55dcc6', 0.4, 0.6, 0.06))
    # chandeliers
    for x in (180, 440):
        y = kit.lantern(cv, x, 40, chain=28, glow='pink')
        lights.append(lamp_light(x, y, 120, '#ff7cc8', 0.55, 0.7, 0.05))
    for x in (60, 600):
        kit.banner(cv, x + 14, 60, 18, 70, 'violet', 0.48, emblem='pink', seed=x)
    kit.vines(cv, 0, w, 42, 22, 34, length=(10, 60), bloom='pink')
    lights.append(lamp_light(300, 120, 140, '#caa9f3', 0.4, 0.3, 0.02))
    fc = fore_canvas(w)
    fore_pillar(fc, 40, 22, 'violet')
    fore_pillar(fc, 860, 22, 'violet')
    fore = render(fc, [], ambient=1.0)
    return finish('council', cv, lights, fore, sky('giant', w, 500), ambient=0.42)


def observatory():
    A = LAYOUT['areas']['observatory']
    w = A['w']
    cv = Canvas(w, H)
    lights = []
    # a dome of glass: ribbed, almost the whole wall
    cv.rect(0, 0, w, FLOOR_TOP, 'steel', 0.3)
    dome = cv.mask_poly([(40, 186), (40, 90)] + [(320 + math.cos(math.pi - t * math.pi) * 280, 90 - math.sin(t * math.pi) * 84) for t in np.linspace(0, 1, 40)] + [(600, 90), (600, 186)])
    cv.put(cv.mask_poly([(32, 194), (32, 88)] + [(320 + math.cos(math.pi - t * math.pi) * 290, 88 - math.sin(t * math.pi) * 90) for t in np.linspace(0, 1, 40)] + [(608, 88), (608, 194)]), 'steel', 0.55)
    kit.cut(cv, dome)
    for k in range(1, 10):
        a = math.pi - k / 10 * math.pi
        x0, y0 = 320 + math.cos(a) * 280, 90 - math.sin(a) * 84
        cv.put(dome & cv.mask_rect(int(x0) - 1, int(y0), 3, H), 'steel', 0.45)
        cv.put(dome & cv.mask_rect(int(x0), int(y0), 1, H), 'steel', 0.25)
    for yy in (60, 120, 160):
        cv.put(dome & cv.mask_rect(0, yy, w, 2), 'steel', 0.4)
    place_doors(cv, A, 40)
    kit.floor(cv, 0, w, 'steel', 0.4, bay=120, seed=41)
    kit.railing(cv, 40, 600, 172, 'steel', 0.45)
    # bench at 230
    cv.panel(196, 182, 68, 6, 'wood', 0.55)
    cv.rect(200, 188, 4, 6, 'wood', 0.4); cv.rect(256, 188, 4, 6, 'wood', 0.4)
    # the telescope at 448
    cv.poly([(440, 194), (456, 194), (452, 160), (444, 160)], 'steel', 0.45)
    cv.poly([(420, 140), (432, 132), (488, 104), (494, 116), (436, 146)], 'warm', 0.5)
    cv.ellipse(491, 110, 6, 8, 'warm', 0.65)
    cv.ellipse(491, 110, 3, 5, 'blue', 0.8, emit=True)
    cv.ellipse(448, 152, 8, 8, 'warm', 0.42)
    for x in (100, 540):
        pot_plant(cv, x, x)
    kit.vines(cv, 40, 600, 4, 14, 44, length=(20, 80))
    lights.append(lamp_light(320, 140, 300, '#a6b8f2', 0.35, 0.0, 0, sy=0.5))
    lights.append(lamp_light(448, 150, 50, '#f6b468', 0.3, 0.5, 0.05))
    fc = fore_canvas(w)
    fore = render(fc, [], ambient=1.0)
    return finish('observatory', cv, lights, fore, sky('giant', w, 600), ambient=0.4)


def lower():
    A = LAYOUT['areas']['lower']
    w = A['w']
    cv = Canvas(w, H)
    lights = []
    r = rng(701)
    ceiling(cv, 56, 'steel', 0.28, 71)
    kit.pipes(cv, 0, w, 24, [(7, 0.42), (4, 0.5), (3, 0.36)], seed=72)
    kit.cables(cv, 0, w, 44, 26, 73, sag=(4, 18))
    kit.plated_wall(cv, 0, w, 56, 160, 'steel', 0.36, seed=74, rowh=16, colw=(20, 44), grime=0.3)
    bulkhead_ribs(cv, range(60, w, 120), 56, 'steel', 0.42)
    for x in (150, 360, 680, 840):
        kit.round_window(cv, x, 104, 14, 'steel', 0.5, spokes=0, bolts=10)
    kit.wainscot(cv, 0, w, 160, FLOOR_TOP, 'steel', 0.28, step=24)
    kit.floor(cv, 0, w, 'steel', 0.36, bay=80, style='grate', seed=75)
    place_doors(cv, A, 58, trim='warm')
    # mural at 612: a painted Earth and Mire hand in hand
    cv.panel(574, 80, 76, 60, 'wood', 0.35)
    cv.rect(578, 84, 68, 52, 'blue', 0.35)
    cv.ellipse(596, 108, 12, 12, 'blue', 0.6)
    cv.ellipse(628, 108, 12, 12, 'teal', 0.55)
    cv.line(604, 116, 620, 116, 'warm', 0.7, width=1)
    for i in range(30):
        cv.px(580 + int(r.integers(0, 64)), 86 + int(r.integers(0, 48)), 'steel', 0.95)
    # shuttle hatch at 900
    cv.ellipse(900, 150, 24, 30, 'steel', 0.5)
    cv.ellipse(900, 150, 20, 26, 'steel', 0.3)
    cv.rect(880, 148, 40, 3, 'warm', 0.6)
    for i in range(8):
        a = i / 8 * math.tau
        cv.px(900 + math.cos(a) * 22, 150 + math.sin(a) * 28, 'steel', 0.8)
    cv.rect(896, 116, 8, 2, 'pink', 0.9, emit=True)
    # crates and laundry, life
    for x in (60, 320, 540, 720):
        for j in range(int(r.integers(1, 3))):
            cv.panel(x + j * 4, 176 - j * 16, 22, 16, 'wood', 0.42 + j * 0.05)
            cv.rect(x + j * 4 + 2, 183 - j * 16, 18, 1, 'wood', 0.3)
    for x in (120, 140, 160, 186, 205):
        cv.rect(x, 78 + int(r.integers(0, 4)), int(r.integers(8, 14)), int(r.integers(10, 18)), ['violet', 'blue', 'pink'][int(r.integers(3))], 0.45)
    cv.cable(110, 76, 220, 76, 6, 'steel', 0.45)
    for x in range(40, w, 110):
        cv.rect(x, 56, 10, 4, 'steel', 0.6)
        cv.rect(x + 2, 60, 6, 2, 'warm', 0.95, emit=True)
        lights.append(lamp_light(x + 5, 62, 110, '#f6b468', 0.5, 0.55, 0.1, shape='cone', sy=1.2))
    for x in (420, 800):
        pot_plant(cv, x, x)
    kit.vines(cv, 0, w, 56, 30, 76, length=(6, 40))
    fc = fore_canvas(w)
    for x in (280, 900):
        fc.pipe_v(x, 0, H, 12, 'steel', 0.12)
    fore = render(fc, [], ambient=1.0)
    return finish('lower', cv, lights, fore, sky('stars', w, 700), ambient=0.5)


def quarters():
    A = LAYOUT['areas']['quarters']
    w = A['w']
    cv = Canvas(w, H)
    lights = []
    r = rng(801)
    ceiling(cv, 50, 'wood', 0.3, 81)
    kit.plated_wall(cv, 0, w, 50, 160, 'violet', 0.32, seed=82, rowh=14, colw=(24, 40), rivet=False, grime=0.1)
    kit.wainscot(cv, 0, w, 160, FLOOR_TOP, 'wood', 0.38, step=30)
    kit.floor(cv, 0, w, 'wood', 0.42, bay=64, seed=83)
    for x in (300, 460):
        kit.round_window(cv, x, 86, 13, 'wood', 0.55, spokes=0, bolts=8)
    place_doors(cv, A, 50, trim='warm')
    # bunks at 232: stacked berths with curtains
    for j, y in enumerate((112, 152)):
        cv.panel(176, y, 112, 34, 'wood', 0.45)
        cv.rect(180, y + 4, 104, 26, 'wood', 0.2)
        cv.rect(182, y + 20, 100, 8, 'violet', 0.55)
        cv.rect(184, y + 16, 18, 6, 'steel', 0.8)
        for i in range(0, 40, 3):
            cv.rect(244 + i, y + 3, 2, 28, 'pink' if j else 'blue', 0.42 + 0.08 * math.sin(i))
        cv.rect(190, y + 6, 4, 3, 'warm', 0.9, emit=True)
        lights.append(lamp_light(192, y + 8, 36, '#f6b468', 0.35, 0.55, 0.08))
    cv.rect(286, 108, 3, 86, 'wood', 0.5)
    for k in range(5):
        cv.rect(288, 116 + k * 14, 8, 1, 'wood', 0.6)
    # mess table at 384
    cv.rect(344, 170, 80, 5, 'wood', 0.6)
    cv.rect(348, 175, 4, 19, 'wood', 0.35); cv.rect(416, 175, 4, 19, 'wood', 0.35)
    for x in (356, 372, 396):
        cv.rect(x, 166, 5, 4, 'steel', 0.75)
    cv.rect(380, 162, 3, 8, 'warm', 0.7)
    cv.px(381, 160, 'warm', 1.0, emit=True)
    y = kit.lantern(cv, 384, 50, chain=50, glow='warm')
    lights.append(lamp_light(384, y, 110, '#f6b468', 0.6, 0.75, 0.07))
    # message terminal at 530 with pinned letters and photos
    kit.console(cv, 510, 150, 40, 44, 'blue', seed=84, slope=False)
    for i in range(9):
        cv.rect(500 + int(r.integers(0, 56)), 80 + int(r.integers(0, 50)), 9, 11, ['steel', 'warm', 'pink'][i % 3], 0.75)
    lights.append(lamp_light(530, 160, 60, '#7997e6', 0.35, 0.5, 0.05))
    kit.leaf_clump(cv, 140, 160, 14, 85, 'moss', 0.45)
    cv.rect(132, 160, 16, 34, 'wood', 0.4)
    fc = fore_canvas(w)
    fore = render(fc, [], ambient=1.0)
    return finish('quarters', cv, lights, fore, sky('stars', w, 800), ambient=0.46)


def engineering():
    A = LAYOUT['areas']['engineering']
    w = A['w']
    cv = Canvas(w, H)
    lights = []
    r = rng(901)
    ceiling(cv, 30, 'steel', 0.24, 91)
    kit.plated_wall(cv, 0, w, 30, 170, 'steel', 0.32, seed=92, rowh=18, grime=0.35)
    for y, spec in ((36, [(9, 0.42), (5, 0.5)]), (64, [(4, 0.45), (3, 0.4), (3, 0.5)])):
        kit.pipes(cv, 0, w, y, spec, seed=y)
    for x in range(20, w, 70):
        cv.pipe_v(x, 30, 194, 5 + (x % 3), 'steel', 0.4, joints=40, seed=x)
    kit.wainscot(cv, 0, w, 170, FLOOR_TOP, 'steel', 0.26, step=20)
    kit.floor(cv, 0, w, 'steel', 0.34, bay=70, style='grate', seed=93)
    place_doors(cv, A, 34, trim='warm')
    # reactor at 320: a tall glass column of teal plasma held in a cage
    cv.panel(266, 170, 108, 24, 'steel', 0.45)
    cv.panel(276, 20, 88, 20, 'steel', 0.45)
    cv.rect(286, 40, 68, 130, 'steel', 0.15)
    core = cv.mask_rect(290, 40, 60, 130)
    n = value_noise(H, w, 6, 94, octaves=3)
    yy, xx = np.mgrid[0:H, 0:w]
    lvl = 0.45 + 0.5 * (1 - np.abs(xx - 320) / 30) * n
    cv.put(core, 'teal', lvl.astype(np.float32), emit=True)
    for x in (286, 306, 334, 352):
        cv.rect(x, 40, 2, 130, 'steel', 0.55)
    for y in (60, 100, 140):
        cv.rect(284, y, 72, 3, 'steel', 0.6)
    lights.append(lamp_light(320, 110, 220, '#55dcc6', 0.8, 0.9, 0.08))
    # workbench at 120
    cv.rect(80, 168, 80, 4, 'wood', 0.6)
    cv.rect(84, 172, 4, 22, 'wood', 0.35); cv.rect(152, 172, 4, 22, 'wood', 0.35)
    for x in (90, 104, 130):
        cv.rect(x, 160, int(r.integers(6, 12)), 8, 'steel', 0.6)
    for x in range(86, 156, 8):
        cv.rect(x, 120, 2, int(r.integers(10, 22)), 'steel', 0.65)
    cv.rect(82, 118, 76, 2, 'wood', 0.55)
    lights.append(lamp_light(120, 140, 60, '#f6b468', 0.45, 0.55, 0.12, shape='cone'))
    # the council relay at 560: a cabinet of vote lines, five lamps, one access panel
    cv.panel(520, 100, 80, 94, 'steel', 0.45)
    cv.panel(528, 108, 64, 40, 'steel', 0.35, inset=True)
    for i, c in enumerate(['blue', 'warm', 'pink', 'teal', 'violet']):
        cv.ellipse(536 + i * 12, 120, 3, 3, c, 0.85, emit=True)
        cv.rect(535 + i * 12, 128, 2, 14, c, 0.5)
    cv.panel(540, 156, 40, 30, 'steel', 0.52)
    cv.rect(574, 168, 3, 6, 'warm', 0.6)
    cv.rect(544, 160, 28, 2, 'warm', 0.55)
    kit.cables(cv, 520, 600, 98, 8, 95, sag=(6, 30), span=(10, 50))
    lights.append(lamp_light(560, 122, 70, '#caa9f3', 0.4, 0.6, 0.05))
    # steam vent / hazard lamps
    for x in (440, 680):
        cv.rect(x, 80, 6, 6, 'warm', 0.95, emit=True)
        lights.append(lamp_light(x + 3, 83, 60, '#e0844a', 0.35, 0.6, 0.25))
    kit.vines(cv, 0, w, 30, 12, 96, length=(10, 30))
    fc = fore_canvas(w)
    for x in (120, 520, 900):
        fc.pipe_v(x, 0, H, 14, 'steel', 0.12, joints=60, seed=x)
    fc.pipe_h(0, fc.w, 250, 10, 'steel', 0.1)
    fore = render(fc, [], ambient=1.0)
    return finish('engineering', cv, lights, fore, sky('stars', w, 900), ambient=0.42)


def garden():
    A = LAYOUT['areas']['garden']
    w = A['w']
    cv = Canvas(w, H)
    lights = []
    r = rng(1001)
    kit.vault(cv, 0, w, 0, 40, 'steel', 0.3, bay=160, seed=101)
    kit.plated_wall(cv, 0, w, 40, 160, 'steel', 0.34, seed=102, grime=0.3)
    kit.round_window(cv, 250, 96, 46, 'steel', 0.55, spokes=6, bolts=16)
    kit.wainscot(cv, 0, w, 160, FLOOR_TOP, 'wood', 0.32, step=32)
    kit.floor(cv, 0, w, 'moss', 0.32, bay=90, seed=103)
    place_doors(cv, A, 44, trim='warm')
    # seed trays at 104: shelves of seedlings under grow lamps
    for j, y in enumerate((110, 140, 170)):
        cv.rect(64, y, 80, 3, 'wood', 0.55)
        for x in range(68, 140, 8):
            kit.leaf_clump(cv, x, y - 1, 4 + j, x + y, 'moss', 0.6)
        cv.rect(68, y - 22, 72, 2, 'pink', 0.85, emit=True)
        lights.append(lamp_light(104, y - 18, 40, '#ff7cc8', 0.3, 0.6, 0.03, shape='cone'))
    # the still pool at 410: a sunken basin with teal light and lilies
    cv.ellipse(410, 214, 70, 12, 'steel', 0.45)
    cv.ellipse(410, 214, 64, 9, 'teal', 0.4, emit=True)
    for i in range(10):
        x = 410 + int(r.integers(-55, 55))
        cv.ellipse(x, 214 + int(r.integers(-4, 4)), 4, 1.5, 'moss', 0.55)
    cv.rect(360, 213, 26, 1, 'teal', 0.75, emit=True)
    lights.append(lamp_light(410, 212, 100, '#55dcc6', 0.5, 0.7, 0.05, sy=0.6))
    # crystals growing from the walls (Mire's gift)
    for x, y, s, c in ((330, 194, 18, 'pink'), (480, 194, 24, 'teal'), (160, 194, 14, 'pink'), (520, 140, 10, 'pink'), (20, 194, 22, 'teal')):
        kit.crystals(cv, x, y, s, x + y, c)
        lights.append(lamp_light(x, y - s // 2, s * 3, '#ff7cc8' if c == 'pink' else '#55dcc6', 0.4, 0.7, 0.05))
    # overgrowth everywhere
    kit.vines(cv, 0, w, 40, 70, 104, length=(10, 120), leaf=0.9, bloom='pink')
    for x in range(0, w, 60):
        kit.leaf_clump(cv, x + int(r.integers(0, 30)), 196, int(r.integers(14, 26)), x + 3, 'moss', 0.42)
    lights.append(lamp_light(250, 120, 140, '#9af2e0', 0.35, 0.2, 0.02))
    fc = fore_canvas(w)
    for x in range(0, fc.w, 140):
        fore_foliage(fc, x + int(r.integers(0, 60)), H + 10, int(r.integers(36, 60)), x)
    kit.vines(fc, 0, fc.w, 0, 30, 105, length=(20, 90), mat='moss')
    fore = render(fc, [], ambient=1.0)
    return finish('garden', cv, lights, fore, sky('mire', w, 1000), ambient=0.4)


ROOMS = {'concourse': concourse, 'bridge': bridge, 'council': council_room, 'observatory': observatory, 'lower': lower, 'quarters': quarters, 'engineering': engineering, 'garden': garden}

if __name__ == '__main__':
    names = sys.argv[1:] or list(ROOMS)
    for n in names:
        L = ROOMS[n]()
        w = L['room'].shape[1]
        for i, cam in enumerate(range(0, max(1, w - 479), 400)):
            cam = min(cam, w - 480)
            flat = blank(480, H)
            over(flat, L['sky'], -int(cam * SKY_PARALLAX))
            over(flat, L['room'], -cam)
            g = L['light'][:, cam:cam + 480].astype(np.int32)
            a = g[:, :, 3:4] / 255.0
            flat[:, :, :3] = np.clip(flat[:, :, :3] + g[:, :, :3] * a, 0, 255).astype(np.uint8)
            over(flat, L['fore'], -int(cam * FORE_PARALLAX))
            from PIL import Image
            Image.fromarray(flat).resize((960, 540), Image.NEAREST).save(f'/tmp/claude-0/s/454635430638/scratchpad/room_{n}_{i}.png')
        print(n, 'ok')
