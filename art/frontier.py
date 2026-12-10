"""
The frontier: the worlds humanity raced for, three hundred years out. Seen
from the edge of an asteroid field, past the rock of a mining moon with an
outpost on it, the way Rain World stacks its plates: nebula far off, dust
lanes in front of it, the worlds, two belts of rock at different depths
(the farther one pulled into the nebula's colour), and a near-black rim of
rock we look past.

Two skies for one place:
  calm   blue and violet: the race, the treaties, the union
  war    the nebula burnt pink and ember: rivalry, uprising, the crushing

Layers, 560x270 (the game drifts a 480 window across them):
  {sky}/sky.png  deep space and the nebula
  {sky}/dust.png dust lanes and wisps (in front of the nebula)
  worlds.png     the six worlds (positions in frontier.json)
  rocks.png      the far belt
  belt.png       the near belt
  fore.png       the mining moon's rim, the outpost, a spire of rock
  light.png      the outpost's lights (additive)
  sprites.png    craft in the five factions' colours
  frontier.json

Run: python3 frontier.py
"""
import json
import math
import os

import numpy as np

from lib import depth, kit
from lib.pal import rgb
from lib.px import Canvas, Light, bayer, blank, glow_layer, over, render, rng, save_png, value_noise
from lib.space import asteroid, galaxy, nebula, planet, sparkle, stars

PW, H = 560, 270
OUT = '../public/assets/scenes/frontier'
PARALLAX = {'sky': 0.1, 'dust': 0.25, 'worlds': 0.45, 'rocks': 0.7, 'belt': 1.0, 'fore': 1.3}
FACTIONS = ['#5ee8f0', '#ff5fb4', '#ffc46a', '#a8f0a0', '#b48ae6']

# (x, y, R, kind, seed) in the worlds plate
WORLDS = [(96, 132, 30, 'ice', 9), (196, 60, 20, 'foundry', 51), (286, 150, 14, 'moon', 3),
          (370, 78, 25, 'amber', 71), (466, 140, 19, 'mire', 12), (514, 40, 10, 'shard', 33)]
LANES = [[0, 1], [1, 3], [0, 2], [2, 4], [3, 4], [3, 5], [1, 2]]

SKIES = {
    'calm': dict(base=['#020310', '#05061a', '#080a28', '#0c1040', '#11184a'], neb=('violet', 'blue'), dust='#080a28', wisp='#2e1a60'),
    'war': dict(base=['#020310', '#0c0824', '#14051e', '#1c1042', '#320a3a'], neb=('pink', 'violet'), dust='#0c0824', wisp='#561454'),
}


def sky(name):
    S = SKIES[name]
    img = depth.sky_bands(PW, H, S['base'], seed=21, wobble=0.12)
    stars(img, 7, 700 if name == 'calm' else 380)
    gal = galaxy(90, 60, 45, 30, 30, 21, tilt=0.4, rot=0.5)
    over(img, gal, 30, 8)
    over(img, nebula(PW, H, 31, [(-20, 230), (140, 150), (300, 170), (440, 90), (580, 60)], 70, S['neb'][0], strength=0.95, cell=70))
    over(img, nebula(PW, H, 32, [(260, -20), (420, 40), (580, 20)], 46, S['neb'][1], strength=0.8, cell=50))
    for x, y, s in ((160, 30, 4), (330, 120, 3), (520, 180, 3), (60, 200, 3)):
        sparkle(img, x, y, s, '#caa9f3' if name == 'calm' else '#ffb4e0')
    return img


def dust(name):
    """Dark dust lanes across the nebula, and a few lit wisps (in front of it)."""
    S = SKIES[name]
    img = blank(PW, H)
    over(img, depth.mist(PW, H, 150, 230, 41, density=0.62, cell=60, color=S['dust'], squash=3, tile=0))
    over(img, depth.mist(PW, H, 0, 60, 42, density=0.4, cell=50, color=S['dust'], squash=3, tile=0))
    over(img, depth.mist(PW, H, 140, 170, 43, density=0.3, cell=40, color=S['wisp'], squash=4, tile=0))
    over(img, depth.mist(PW, H, 40, 70, 44, density=0.22, cell=40, color=S['wisp'], squash=4, tile=0))
    return img


def world(kind, R, seed):
    L = (-0.65, -0.45)
    if kind == 'ice':
        im = planet(R, 'blue', seed, light=L, bands=0.12, cloud=0.45, atmo='#d6e0ff', rim='#f4f6ff')
    elif kind == 'foundry':
        im = planet(R, 'warm', seed, light=L, craters=7, atmo='#e0844a', rim='#ffe0a0')
    elif kind == 'moon':
        im = planet(R, 'steel', seed, light=L, craters=6, atmo='#5a629e')
    elif kind == 'amber':
        im = planet(R, 'warm', seed, light=L, bands=0.35, ring=('violet', 0.42, 0.28), atmo='#f6b468', rim='#fff6dc')
    elif kind == 'mire':
        im = planet(R, 'moss', seed, light=L, cloud=0.5, atmo='#55dcc6', rim='#b8e696')
    else:
        im = planet(R, 'teal', seed, light=L, craters=3, atmo='#9af2e0')
    # colonies: a few lights strung along the night side
    S = im.shape[0]
    c = S / 2
    r = rng(seed + 5)
    for _ in range(int(R * 0.6)):
        a = r.uniform(0.1, 1.4)
        d = r.uniform(0.35, 0.92) * R
        x, y = int(c + math.cos(a) * d), int(c + math.sin(a) * d * 0.9)
        if im[y, x, 3] and kind != 'shard':
            im[y, x, :3] = rgb('#ffd27a' if r.random() < 0.7 else '#fff1c9')
    if kind == 'foundry':  # the forges glowing through the dark side
        for _ in range(int(R * 0.8)):
            a = r.uniform(0.2, 1.3)
            d = r.uniform(0.3, 0.9) * R
            x, y = int(c + math.cos(a) * d), int(c + math.sin(a) * d)
            if im[y, x, 3]:
                im[y, x, :3] = rgb('#e0844a'); im[min(S - 1, y + 1), x, :3] = rgb('#b8583e')
    return im


def worlds():
    img = blank(PW, H)
    meta = []
    for x, y, R, kind, seed in WORLDS:
        im = world(kind, R, seed)
        over(img, im, x - im.shape[1] // 2, y - im.shape[0] // 2)
        meta.append({'x': x, 'y': y, 'R': R, 'kind': kind})
    return img, meta


def belt(n, size, y0, y1, seed, fog, air, slope=0.18, dark=False):
    """A belt of rock: asteroids along a tilted band, the farther ones sunk in the air."""
    img = blank(PW, H)
    r = rng(seed)
    a = np.array(rgb(air), np.float32)
    for _ in range(n):
        s = int(r.integers(*size))
        x = int(r.integers(-10, PW))
        y = int(y0 + (y1 - y0) * r.random() - (x - PW / 2) * slope)
        im = asteroid(s + 2, max(3, int(s * r.uniform(0.6, 1.0))), int(r.integers(1_000_000)))
        on = im[:, :, 3] > 0
        im[on, :3] = (im[on, :3].astype(np.float32) * (1 - fog) + a * fog).astype(np.uint8)
        if dark:
            lum = im[:, :, :3].astype(np.float32).mean(2)
            lit = on & (lum > np.percentile(lum[on], 80)) if on.any() else on
            im[on & ~lit, :3] = (im[on & ~lit, :3] * 0.35).astype(np.uint8)
            im[lit, :3] = (im[lit, :3] * 0.5 + np.array(rgb('#8452b8')) * 0.5).astype(np.uint8)
        over(img, im, x, y)
    return img


def fore():
    """The mining moon's rim, near-black, its edge catching the nebula's light; an
    outpost on it; a spire of rock on the right; loose stones hanging in front."""
    cv = Canvas(PW + 80, H)
    W2 = cv.w
    lights = []
    yy, xx = np.mgrid[0:H, 0:W2].astype(np.float32)
    horizon = 214 + ((xx - 200) / 420) ** 2 * 40 + (value_noise(H, W2, 18, 5, 3) - 0.5) * 8
    ground = yy >= horizon
    cv.put(ground, 'steel', 0.12 - np.clip((yy - horizon) / 50, 0, 0.08))
    rim = ground & ~np.vstack([np.zeros((1, W2), bool), ground[:-1]])
    cv.put(rim, 'violet', 0.45)
    cv.grime(ground, 0.05, 9)
    r = rng(12)
    for _ in range(26):  # craters on the rim, lit on their far lip
        x = int(r.integers(0, W2))
        top = int(214 + ((x - 200) / 420) ** 2 * 40)
        y, s = top + int(r.integers(6, 50)), int(r.integers(3, 9))
        cv.ellipse(x, y, s, s * 0.35, 'steel', 0.06)
        cv.rect(x - s + 1, y + int(s * 0.3), s * 2 - 2, 1, 'steel', 0.2)
    # boulders on the skyline, lit along their upper-left edge
    for _ in range(18):
        x = int(r.integers(0, W2))
        top = int(214 + ((x - 200) / 420) ** 2 * 40 + (value_noise(H, W2, 18, 5, 3)[0, x] - 0.5) * 8)
        s = int(r.integers(3, 10))
        cv.ellipse(x, top + 1, s, s * 0.6, 'steel', 0.1)
        for k in range(-s + 1, 1):
            cv.px(x + k, top + 1 - int(s * 0.6 * math.sqrt(max(0, 1 - (k / s) ** 2))), 'violet', 0.4)
    # the outpost: a ribbed habitat dome, tanks, a hangar, a mast and dish, pad lights, a craft
    ox = 150
    base = 214 + int(((ox - 200) / 420) ** 2 * 40)
    cv.rect(ox - 70, base - 1, 150, 4, 'steel', 0.2)
    cv.rect(ox - 70, base - 1, 150, 1, 'steel', 0.42)
    dome = cv.mask_ellipse(ox, base, 20, 16) & cv.mask_rect(0, 0, W2, base)
    cv.put(dome, 'steel', 0.32)
    cv.shade(dome & cv.mask_ellipse(ox - 7, base - 10, 10, 5), 0.18)
    for a in (-0.7, -0.35, 0.0, 0.35, 0.7):
        for y in range(base - 16, base):
            hw = 20 * math.sqrt(max(0.0, 1 - ((base - y) / 16) ** 2))
            cv.px(ox + a * hw, y, 'steel', 0.2)
    for k in (-12, -5, 2, 9):
        cv.rect(ox + k, base - 6, 3, 3, 'warm', 0.85, emit=True)
        cv.px(ox + k, base - 6, 'warm', 1.0, emit=True)
    cv.rect(ox - 2, base - 11, 4, 2, 'teal', 0.9, emit=True)
    for tx in (ox - 44, ox - 34):
        cv.rect(tx, base - 14, 8, 14, 'steel', 0.3)
        cv.rect(tx, base - 14, 2, 14, 'steel', 0.5)
        cv.rect(tx, base - 15, 8, 1, 'steel', 0.55)
        cv.rect(tx, base - 8, 8, 1, 'steel', 0.18)
    cv.pipe_h(ox - 26, ox - 18, base - 5, 2, 'steel', 0.4)
    cv.rect(ox + 22, base - 12, 38, 12, 'steel', 0.24)
    cv.rect(ox + 22, base - 12, 38, 1, 'steel', 0.5)
    cv.rect(ox + 30, base - 8, 18, 8, 'warm', 0.62, emit=True)
    cv.rect(ox + 30, base - 8, 18, 1, 'warm', 0.9, emit=True)
    cv.rect(ox + 38, base - 6, 3, 6, 'steel', 0.15)
    mx = ox - 56
    cv.rect(mx, base - 44, 1, 44, 'steel', 0.45)
    cv.line(mx, base - 30, mx - 6, base, 'steel', 0.3)
    cv.line(mx, base - 30, mx + 6, base, 'steel', 0.3)
    cv.poly([(mx - 7, base - 46), (mx + 1, base - 52), (mx + 3, base - 44), (mx - 5, base - 40)], 'steel', 0.5)
    cv.px(mx - 1, base - 47, 'steel', 0.75)
    for k in range(7):
        cv.px(ox + 64 + k * 6, base + 1, 'teal', 0.9, emit=True)
    cv.poly([(ox + 72, base - 2), (ox + 80, base - 6), (ox + 94, base - 5), (ox + 98, base - 2)], 'steel', 0.45)
    cv.rect(ox + 80, base - 6, 12, 1, 'steel', 0.7)
    cv.px(ox + 70, base - 3, 'teal', 0.9, emit=True)
    lights += [Light(ox, base - 6, 42, 0, '#f6b468', 0.45, sy=0.5), Light(ox + 39, base - 4, 26, 0, '#f6b468', 0.4, sy=0.6),
               Light(ox + 82, base + 1, 26, 0, '#55dcc6', 0.35, sy=0.4)]
    # a spire of rock on the right, and a ledge of it at the top left
    sx = W2 - 132
    spire = cv.mask_poly([(sx - 30, H), (sx - 10, 200), (sx + 2, 170), (sx + 14, 138), (sx + 22, 132), (sx + 30, 150), (sx + 44, 176), (sx + 60, 186), (sx + 80, 214), (sx + 110, H)])
    cv.put(spire, 'steel', 0.08)
    left = spire & ~np.hstack([np.zeros((H, 1), bool), spire[:, :-1]])
    top = spire & ~np.vstack([np.zeros((1, W2), bool), spire[:-1]])
    cv.put(left | top, 'violet', 0.4)
    cv.grime(spire, 0.05, 13)
    ledge = cv.mask_poly([(0, 0), (130, 0), (110, 10), (70, 16), (30, 30), (0, 40)])
    cv.put(ledge, 'steel', 0.06)
    low = ledge & ~np.vstack([ledge[1:], np.zeros((1, W2), bool)])
    cv.put(low, 'violet', 0.32)
    # stones hanging in the air right in front of us
    for x, y, s in ((236, 30, 7), (262, 46, 4), (420, 24, 5), (sx - 50, 110, 6)):
        cv.ellipse(x, y, s, s * 0.7, 'steel', 0.08)
        cv.rect(x - s + 2, y - int(s * 0.7), s, 1, 'violet', 0.36)
    img = render(cv, [Light(-40, 100, 400, 0.3, '#8452b8')], ambient=0.85)
    glow = glow_layer(W2, H, lights)
    return img, glow, [mx - 1, base - 48]


def craft(col, frame):
    """A small ship, 9x5, facing right, its drive flickering."""
    img = blank(9, 5)
    body = [(2, 2), (3, 1), (3, 2), (3, 3), (4, 1), (4, 2), (4, 3), (5, 1), (5, 2), (5, 3), (6, 2), (7, 2)]
    for x, y in body:
        img[y, x] = (*rgb('#7880b8'), 255)
    for x, y in ((3, 1), (4, 1), (5, 1)):
        img[y, x] = (*rgb('#c8caea'), 255)
    img[2, 5] = (*rgb(col), 255)
    img[2, 6] = (*rgb('#ffffff'), 255)
    img[2, 1] = (*rgb(col), 255)
    if frame:
        img[2, 0] = (*rgb(col), 255)
    return img


def station(stage):
    """The shared station, three stages built: a spindle, then a ring around it."""
    cv = Canvas(48, 40)
    cv.rect(21, 6, 6, 28, 'steel', 0.45)
    cv.rect(21, 6, 2, 28, 'steel', 0.7)
    cv.rect(16, 17, 16, 6, 'steel', 0.5)
    cv.rect(16, 17, 16, 1, 'steel', 0.75)
    for k, c in enumerate(('teal', 'pink', 'warm', 'moss', 'violet')):
        cv.px(23, 9 + k * 5, c, 0.95, emit=True)
    if stage >= 1:
        for s_ in (-1, 1):
            cv.rect(24 + s_ * 12 - 4, 18, 8, 4, 'blue', 0.45)
            for k in range(0, 8, 2):
                cv.rect(24 + s_ * 12 - 4 + k, 18, 1, 4, 'blue', 0.28)
    if stage >= 2:
        for i in range(96):
            a = i / 96 * math.pi * 2
            x, y = 24 + math.cos(a) * 21, 20 + math.sin(a) * 7
            if math.sin(a) < 0 and abs(math.cos(a)) < 0.2:
                continue
            cv.px(x, y, 'steel', 0.55 + 0.2 * (math.sin(a) > 0))
            if i % 8 == 0:
                cv.px(x, y, ('teal', 'pink', 'warm', 'moss', 'violet')[i // 8 % 5], 0.95, emit=True)
    return render(cv, [Light(10, 0, 50, 0.6)], ambient=0.7)


def main():
    os.makedirs(OUT, exist_ok=True)
    for name, S in SKIES.items():
        os.makedirs(f'{OUT}/{name}', exist_ok=True)
        save_png(sky(name), f'{OUT}/{name}/sky.png')
        save_png(dust(name), f'{OUT}/{name}/dust.png')
    w_img, w_meta = worlds()
    save_png(w_img, f'{OUT}/worlds.png')
    save_png(belt(70, (3, 8), 150, 200, 3, 0.55, '#2e1a60', 0.12), f'{OUT}/rocks.png')
    save_png(belt(14, (9, 22), 168, 222, 4, 0.1, '#2e1a60', 0.1, dark=True), f'{OUT}/belt.png')
    f_img, f_glow, mast = fore()
    save_png(f_img, f'{OUT}/fore.png')
    save_png(f_glow, f'{OUT}/light.png')
    items = [(f'craft{i}_{f}', craft(c, f)) for i, c in enumerate(FACTIONS) for f in range(2)]
    items += [(f'station{s}', station(s)) for s in range(3)]
    hh = max(im.shape[0] for _, im in items)
    strip = blank(sum(im.shape[1] + 1 for _, im in items), hh)
    frames, x = [], 0
    for name, im in items:
        over(strip, im, x, 0)
        frames.append({'name': name, 'x': x, 'y': 0, 'w': im.shape[1], 'h': im.shape[0]})
        x += im.shape[1] + 1
    save_png(strip, f'{OUT}/sprites.png')
    json.dump({'w': PW, 'h': H, 'parallax': PARALLAX, 'worlds': w_meta, 'lanes': LANES, 'factions': FACTIONS, 'mast': mast, 'frames': frames},
              open(f'{OUT}/frontier.json', 'w'), indent=1)
    print('frontier ok')


if __name__ == '__main__':
    main()
