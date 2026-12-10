"""
2240, high orbit: the night the visitors came. Earth below, humanity's
stations strung along its orbit (a great ring station, the dockyard with its
solar wings, satellites on the orbit line), and, out of the nebula, the Sela:
living ships like lanterns, trailing their tendrils.

Layers for the game (src/world/orbit.ts), 520x270 for a slow drift:
  sky.png      deep space, the nebula the fleet comes out of, the Moon
  earth.png    Earth: oceans, cloud, continents, city lights on the night side
  station.png  the ring station, the dockyard, satellites, the orbit line
  light.png    the stations' and Earth's glow (additive)
  ships.png    sprite strip: the Sela ships (3 sizes x 3 frames) and a human picket craft (2 frames)
  orbit.json   beacon positions, the dock, sprite frames

Run: python3 orbit.py
"""
import json
import math
import os

import numpy as np

from chamber import earth
from lib import kit
from lib.pal import rgb
from lib.px import Canvas, Light, bayer, blank, glow_layer, over, render, rng, save_png, value_noise
from lib.space import put, sparkle, stars, planet

W, H = 520, 270
OUT = '../public/assets/scenes/orbit'

SKY = ['#020310', '#05061a', '#080a28', '#0c1040', '#11184a', '#16286a']


def banded(v, ramp):
    h, w = v.shape
    rr = np.array([rgb(c) for c in ramp], np.float32)
    n = len(ramp)
    b = bayer(h, w) - 0.5
    idx = np.clip(np.floor(v * (n - 1) + 0.5 + b * 0.9), 0, n - 1).astype(int)
    return rr[idx]


def sky():
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    v = 0.18 + (xx / W) * 0.25 + (yy / H) * 0.2 + (value_noise(H, W, 110, 5, 2) - 0.5) * 0.08
    img = blank(W, H)
    img[:, :, :3] = banded(np.clip(v, 0, 1), SKY).astype(np.uint8)
    img[:, :, 3] = 255
    stars(img, 31, 600)
    # the nebula the fleet comes out of: upper left, violet with a pink heart
    n = np.zeros((H, W), np.float32)
    for cx, cy, sx, sy, k in ((40, 40, 120, 60, 1.0), (130, 70, 90, 40, 0.7), (20, 130, 70, 50, 0.5)):
        n += np.exp(-((xx - cx) / sx) ** 2 - ((yy - cy) / sy) ** 2) * k
    n = np.clip(n * (0.3 + value_noise(H, W, 40, 7, 3) * 0.7), 0, 1) ** 1.4 * 0.85
    ramp = ['#1c1042', '#2e1a60', '#46287e', '#62389c', '#842070', '#b42e90', '#e04aae']
    col = banded(n, ramp)
    m = n > 0.12 + bayer(H, W) * 0.12
    img[m, :3] = col[m].astype(np.uint8)
    for x, y, s, c in ((52, 46, 5, '#ffb4e0'), (150, 30, 3, '#caa9f3'), (300, 22, 4, '#dcfff6'), (470, 36, 3, '#caa9f3'), (96, 120, 3, '#ffe6f4')):
        sparkle(img, x, y, s, c)
    moon = planet(13, 'steel', 8, light=(-0.7, -0.5), craters=6, atmo='#5a629e')
    over(img, moon, 196 - moon.shape[1] // 2, 40 - moon.shape[0] // 2)
    return img


def earth_layer():
    img = blank(W, H)
    R = 230
    e = earth(R, 91, clouds=0.7, tex=0.3)
    pad = (e.shape[0] - 2 * R) // 2
    over(img, e, 430 - R - pad, 160 - pad)
    return img


# --------------------------------------------------------------------------- the stations

def ring_station(cv, cx, cy, rx, ry, lights, beacons):
    """A torus seen at an angle: habitat modules around the rim, spokes to a hub, a dock."""
    # the far half of the ring (behind the hub)
    for i in range(180):
        a = math.pi + i / 180 * math.pi
        x, y = cx + math.cos(a) * rx, cy + math.sin(a) * ry
        cv.rect(int(x) - 2, int(y) - 3, 5, 6, 'steel', 0.34)
        cv.px(int(x), int(y) - 3, 'steel', 0.5)
    # spokes
    for a in (math.pi * 0.25, math.pi * 0.75, math.pi * 1.25, math.pi * 1.75):
        x, y = cx + math.cos(a) * rx, cy + math.sin(a) * ry
        cv.line(cx, cy, int(x), int(y), 'steel', 0.42, width=2)
    # the hub: a short cylinder with solar wings and a dock on its sunward side
    cv.panel(cx - 9, cy - 16, 18, 30, 'steel', 0.5, bevel=1, lit=0.2, dark=0.2)
    cv.rect(cx - 9, cy - 16, 18, 2, 'steel', 0.72)
    for s_ in (-1, 1):
        for k in range(3):
            x0 = cx + s_ * (14 + k * 11) - (10 if s_ < 0 else 0)
            cv.rect(x0, cy - 34, 10, 14, 'blue', 0.36)
            for gx in range(x0, x0 + 10, 3):
                cv.rect(gx, cy - 34, 1, 14, 'blue', 0.22)
            cv.rect(x0, cy - 28, 10, 1, 'blue', 0.22)
        cv.rect(cx + (14 if s_ > 0 else -47), cy - 27, 33, 1, 'steel', 0.5)
    cv.rect(cx - 1, cy - 26, 2, 10, 'steel', 0.6)
    # the dock: a bright ring of lights on the hub's face
    dock = (cx - 12, cy - 1)
    cv.rect(cx - 13, cy - 5, 4, 10, 'steel', 0.6)
    for k in range(-4, 5, 2):
        cv.px(cx - 14, cy + k, 'warm', 0.9, emit=True)
    # the near half of the ring, with lit windows
    for i in range(181):
        a = i / 180 * math.pi
        x, y = cx + math.cos(a) * rx, cy + math.sin(a) * ry
        cv.rect(int(x) - 3, int(y) - 4, 7, 8, 'steel', 0.5)
        cv.px(int(x), int(y) - 4, 'steel', 0.78)
        cv.px(int(x), int(y) + 3, 'steel', 0.3)
        if i % 6 == 0:
            cv.px(int(x), int(y) - 1, 'warm', 0.9, emit=True)
            cv.px(int(x) + 1, int(y) - 1, 'warm', 0.75, emit=True)
    # habitat modules: bigger blocks around the ring
    for a in (0.15, 0.5, 0.85, 1.2, 1.55, 1.9, 2.3, 2.7, 3.0):
        x, y = cx + math.cos(a) * rx, cy + math.sin(a) * ry
        cv.panel(int(x) - 5, int(y) - 6, 10, 11, 'steel', 0.56, bevel=1, lit=0.18, dark=0.2)
        cv.px(int(x) - 2, int(y) - 2, 'warm', 1.0, emit=True)
        cv.px(int(x) + 2, int(y) - 2, 'warm', 0.85, emit=True)
    for a in (0.0, math.pi * 0.5, math.pi, math.pi * 1.5):
        beacons.append((int(cx + math.cos(a) * (rx + 4)), int(cy + math.sin(a) * (ry + 4))))
    lights.append(Light(cx, cy, 90, 0.5, '#f6b468', 0.25))
    return dock


def dockyard(cv, x0, y, lights, beacons):
    """A long truss with solar wings, a crane, a half-built hull in its cradle."""
    L = 150
    for x in range(x0, x0 + L):
        cv.px(x, y, 'steel', 0.6); cv.px(x, y + 4, 'steel', 0.42)
        if (x - x0) % 6 == 0:
            cv.line(x, y, x + 6, y + 4, 'steel', 0.4)
            cv.px(x, y + 1, 'steel', 0.5); cv.px(x, y + 2, 'steel', 0.5); cv.px(x, y + 3, 'steel', 0.5)
    # solar wings above and below
    for k, wx in enumerate(range(x0 + 10, x0 + L - 20, 34)):
        for s_ in (-1, 1):
            py = y - 22 if s_ < 0 else y + 7
            cv.rect(wx, py, 22, 15, 'blue', 0.4)
            for gx in range(wx, wx + 22, 4):
                cv.rect(gx, py, 1, 15, 'blue', 0.24)
            for gy in range(py, py + 15, 5):
                cv.rect(wx, gy, 22, 1, 'blue', 0.24)
            cv.rect(wx, py + (14 if s_ < 0 else 0), 22, 1, 'blue', 0.6)
            cv.rect(wx + 10, y - 7 if s_ < 0 else y + 4, 2, 4 if s_ < 0 else 3, 'steel', 0.5)
    # the cradle and the hull being built in it
    hx = x0 + L - 46
    cv.poly([(hx, y - 8), (hx + 30, y - 10), (hx + 40, y - 6), (hx + 30, y - 2), (hx, y - 3)], 'steel', 0.48)
    cv.rect(hx + 4, y - 7, 24, 1, 'steel', 0.66)
    for k in range(6):
        cv.px(hx + 6 + k * 4, y - 6, 'warm', 0.9, emit=True)
    # a habitat module at the near end and a crane arm
    cv.panel(x0 - 14, y - 8, 16, 20, 'steel', 0.52, bevel=1, lit=0.2, dark=0.2)
    for k in range(3):
        cv.px(x0 - 10 + k * 4, y - 2, 'warm', 1.0, emit=True)
    cv.line(x0 + 40, y, x0 + 60, y - 30, 'steel', 0.5, width=1)
    cv.line(x0 + 60, y - 30, x0 + 84, y - 30, 'steel', 0.5, width=1)
    beacons += [(x0 - 14, y - 9), (x0 + L, y + 2), (x0 + 60, y - 31)]
    lights.append(Light(x0 + L // 2, y, 100, 0.4, '#a6b8f2', 0.15, sy=0.4))


def satellite(cv, x, y, s=1):
    cv.rect(x - 1, y - 1, 3, 3, 'steel', 0.6)
    cv.rect(x - 6 * s, y, 4 * s, 1, 'blue', 0.5)
    cv.rect(x + 3, y, 4 * s, 1, 'blue', 0.5)
    cv.px(x, y - 2, 'pink', 0.9, emit=True)


def stations():
    cv = Canvas(W, H)
    lights, beacons = [], []
    # the orbit line: a faint dotted arc around Earth
    for i in range(400):
        a = math.pi * 0.95 + i / 400 * math.pi * 0.62
        x, y = 430 + math.cos(a) * 300, 390 + math.sin(a) * 250
        if i % 3 == 0 and 0 <= x < W and 0 <= y < H:
            cv.px(int(x), int(y), 'blue', 0.34)
    dock = ring_station(cv, 262, 120, 62, 19, lights, beacons)
    dockyard(cv, 352, 54, lights, beacons)
    for x, y in ((170, 186), (330, 200), (470, 128), (120, 230), (500, 96)):
        satellite(cv, x, y)
        beacons.append((x, y - 2))
    return cv, lights, beacons, dock


# --------------------------------------------------------------------------- sprites

def sela_ship(size, frame):
    """A Sela vessel: a glowing bell, a lantern heart, tendrils trailing behind (to the left)."""
    w, h = {0: (60, 34), 1: (40, 24), 2: (24, 15)}[size]
    cv = Canvas(w, h)
    k = {0: 1.0, 1: 0.66, 2: 0.4}[size]
    bx, by = int(w * 0.66), h // 2
    rx, ry = 14 * k + 2, 11 * k + 1.5
    # tendrils first (behind the bell)
    for i in range(5):
        oy = (i - 2) * ry * 0.4
        for t in range(int(36 * k) + 4):
            x = bx - rx * 0.6 - t
            y = by + oy + math.sin(t * 0.32 - frame * 2.1 + i) * (1 + t * 0.06) * k * 2
            if 0 <= x < w and 0 <= y < h:
                cv.px(x, y, 'pink' if i % 2 else 'violet', max(0.3, 0.75 - t * 0.012 / k), emit=True)
    # the bell: a dome facing the way it travels
    bell = cv.mask_ellipse(bx, by, rx, ry) & ~cv.mask_rect(0, 0, int(bx - rx * 0.35), h)
    cv.put(bell, 'violet', 0.62, emit=True)
    inner = cv.mask_ellipse(bx + 1, by, rx - 2, ry - 2) & bell
    cv.put(inner, 'violet', 0.48, emit=True)
    rim = bell & ~cv.mask_ellipse(bx - 1, by, rx - 1, ry - 1)
    cv.put(rim, 'pink', 0.82, emit=True)
    # ribs
    for j in (-1, 0, 1):
        for t in range(int(rx)):
            x = bx - rx * 0.3 + t
            y = by + j * (ry * 0.45) * (1 - t / rx)
            if bell[int(y), min(w - 1, int(x))]:
                cv.px(x, y, 'violet', 0.75, emit=True)
    # the lantern heart, pulsing a little by frame
    hr = max(1.5, 4 * k) + (frame == 1) * 0.6
    cv.ellipse(bx + rx * 0.2, by, hr, hr, 'pink', 0.95, emit=True)
    cv.ellipse(bx + rx * 0.2, by, max(1, hr * 0.5), max(1, hr * 0.5), 'pink', 1.0, emit=True)
    img = render(cv, [], ambient=1.0)
    return img


def picket(frame):
    """A human defence cutter: a grey wedge facing left (toward the visitors), a red light, its drive."""
    cv = Canvas(22, 9)
    cv.poly([(1, 4), (8, 1), (18, 2), (20, 4), (18, 6), (8, 7)], 'steel', 0.55)
    cv.rect(6, 3, 10, 1, 'steel', 0.78)
    cv.rect(8, 6, 9, 1, 'steel', 0.32)
    cv.px(4, 4, 'pink', 1.0, emit=True)
    for k in range(2 + frame):
        cv.px(20 + k, 4, 'teal', 0.95 - k * 0.2, emit=True)
    return render(cv, [Light(4, 0, 30, 0.6)], ambient=0.6)


def main():
    os.makedirs(OUT, exist_ok=True)
    save_png(sky(), f'{OUT}/sky.png')
    save_png(earth_layer(), f'{OUT}/earth.png')
    cv, lights, beacons, dock = stations()
    lights.append(Light(430, 160, 300, 0.0, '#55dcc6', 0.3, sy=0.25))  # Earth's air, as a glow
    save_png(render(cv, lights + [Light(120, 40, 420, 0.5, '#ffb4e0')], ambient=0.55, ambient_grad=(0.05, -0.05)), f'{OUT}/station.png')
    save_png(glow_layer(W, H, [L for L in lights if L.glow > 0]), f'{OUT}/light.png')
    # sprites: one strip, frames left to right
    frames, x = [], 0
    strip = blank(60 * 3 + 40 * 3 + 24 * 3 + 22 * 2, 34)
    for size in (0, 1, 2):
        for f in range(3):
            im = sela_ship(size, f)
            over(strip, im, x, 0)
            frames.append({'name': f'sela{size}_{f}', 'x': x, 'y': 0, 'w': im.shape[1], 'h': im.shape[0]})
            x += im.shape[1]
    for f in range(2):
        im = picket(f)
        over(strip, im, x, 0)
        frames.append({'name': f'picket_{f}', 'x': x, 'y': 0, 'w': im.shape[1], 'h': im.shape[0]})
        x += im.shape[1]
    save_png(strip, f'{OUT}/ships.png')
    json.dump({'w': W, 'h': H, 'beacons': beacons, 'dock': dock, 'frames': frames}, open(f'{OUT}/orbit.json', 'w'), indent=1)
    print('orbit ok')


if __name__ == '__main__':
    main()
