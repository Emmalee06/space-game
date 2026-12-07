"""
Title screen: a layered pixel-art vista of deep space for the home screen.
Layers (back to front, each drifts at its own parallax rate in game):
  deep     : space gradient, the faint star field
  nebula   : the great nebula band and the spiral galaxy
  planets  : the gas giant, its moons, the ringed world
  fore     : asteroids drifting close, bright sparkles
"""
import json
import os

from lib.ase import write_ase
from lib.px import blank, over, save_png
from lib.space import asteroid, cross, deep, galaxy, nebula, planet, put, sparkle, stars

W, H = 528, 300  # a little larger than the 480x270 screen, for parallax drift
OUT = '../public/assets/title'
SRC = 'source/title.ase'


def build():
    d = deep(W, H, 3)
    stars(d, 11, 900)
    # the nebula: a river of light from lower-left to upper-right, plus a second, fainter band
    neb = blank(W, H)
    over(neb, nebula(W, H, 33, [(280, -40), (390, 30), (520, 60), (600, 50)], 64, 'blue', 0.9, 44))
    over(neb, nebula(W, H, 21, [(-60, 340), (90, 250), (220, 214), (330, 150), (450, 96), (600, 20)], 104, 'violet', 1.15, 70))
    over(neb, nebula(W, H, 27, [(40, 300), (160, 236), (250, 222)], 44, 'pink', 0.9, 30, gamma=1.3))
    over(neb, nebula(W, H, 45, [(-30, 30), (70, 66), (170, 50)], 40, 'teal', 0.75, 30))
    gal = galaxy(W, H, 300, 138, 70, 5, tilt=0.36, rot=-0.42)
    over(neb, gal)
    # the galaxy's jet, as in the reference: a thin beam out of the core
    for i in range(34):
        x, y = 300 - i * 0.55, 138 - i
        put(neb, int(x), int(y), '#ffe6f4' if i < 14 else ('#ff7cc8' if i < 24 else '#b42e90'))
        if i < 20:
            put(neb, int(x) + 1, int(y), '#e04aae')
    sparkle(neb, 300, 138, 7, '#ffb4e0')
    stars(neb, 12, 220, cols=('#f4f6ff', '#ffe6f4', '#dcfff6'))
    pl = blank(W, H)
    giant = planet(84, 'blue', 4, light=(-0.55, -0.62), bands=0.2, cloud=0.25, atmo='#4a86d4', rim='#a6b8f2')
    over(pl, giant, 372, 150)
    moon = planet(14, 'steel', 8, light=(-0.8, -0.4), craters=7, atmo='#5a629e')
    over(pl, moon, 350, 140)
    ringed = planet(16, 'violet', 6, light=(-0.6, -0.7), bands=0.35, ring=('pink', 0.5, 0.3))
    over(pl, ringed, 40, 24)
    tiny = planet(5, 'teal', 9, light=(-0.7, -0.6), atmo='#2ab4a8')
    over(pl, tiny, 188, 34)
    fore = blank(W, H)
    for i, (x, y, w, h) in enumerate([(-6, 248, 46, 34), (34, 270, 30, 22), (72, 256, 16, 13), (98, 280, 22, 18), (500, 26, 18, 14), (476, 270, 12, 10), (22, 236, 9, 8)]):
        over(fore, asteroid(w, h, 70 + i), x, y)
    twinkles = []
    for (x, y, s) in [(96, 60, 6), (438, 52, 5), (210, 248, 4), (262, 46, 3), (60, 156, 4), (500, 120, 3), (330, 236, 3), (172, 104, 2)]:
        sparkle(fore, x, y, s)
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
    L = build()
    flat = blank(W, H)
    for v in L.values():
        over(flat, v)
    save_png(flat, '/tmp/claude-0/s/454635430638/scratchpad/title_flat.png')
