"""
The ship-building kit: reusable architecture and set dressing for the rooms.
Every routine writes form (material + level) into a Canvas; lighting comes
later. Routines take a seed so repeated modules never look stamped.
"""
import math

import numpy as np

from .px import MAT, Canvas, Light, rng, value_noise

FLOOR_TOP = 194   # where the back wall meets the floor
FLOOR_BOTTOM = 270


# --------------------------------------------------------------------------- shapes

def arch_pts(x, y, w, h, pointed=True, steps=18):
    """Outline of an arch: straight sides, pointed (gothic) or round top. (x,y)=top-left of bounding box."""
    r = w / 2
    cx = x + r
    top = y + (r * (1.15 if pointed else 1.0))
    pts = [(x, y + h), (x, top)]
    for i in range(steps + 1):
        t = i / steps
        if pointed:
            # two arcs meeting at a point
            a = math.pi * (1 - t)
            px_ = cx + r * math.cos(a)
            py_ = top - math.sin(a) * r * 1.15 - (r * 0.25 * (1 - abs(1 - 2 * t)))
        else:
            a = math.pi * (1 - t)
            px_ = cx + r * math.cos(a)
            py_ = top - math.sin(a) * r
        pts.append((px_, py_))
    pts += [(x + w, top), (x + w, y + h)]
    return pts


def cut(cv: Canvas, mask):
    """Make a hole (the space view shows through)."""
    cv.mat[mask] = 0
    cv.lvl[mask] = 0
    cv.emit[mask] = False


# --------------------------------------------------------------------------- walls

def plated_wall(cv: Canvas, x0, x1, y0, y1, mat='steel', lvl=0.5, seed=0, rowh=22, colw=(28, 56), seam=0.24, rivet=True, grime=0.18):
    """Hull plating: courses of plates of varied widths, seams in shadow, lit lips, rivets, wear."""
    r = rng(seed)
    cv.rect(x0, y0, x1 - x0, y1 - y0, mat, lvl - seam)
    y = y0
    row = 0
    while y < y1:
        h = min(rowh + int(r.integers(-2, 3)), y1 - y)
        x = x0 - int(r.integers(0, colw[1]))
        while x < x1:
            w = int(r.integers(colw[0], colw[1]))
            l = lvl + float(r.normal(0, 0.035))
            cv.panel(max(x, x0) + 1, y + 1, min(x + w, x1) - max(x, x0) - 1, h - 1, mat, l, lit=0.12, dark=0.16)
            if rivet and w > 20 and h > 10 and r.random() < 0.55:
                for xx in (x + 3, x + w - 4):
                    if x0 < xx < x1:
                        cv.px(xx, y + 3, mat, l + 0.2); cv.px(xx, y + h - 3, mat, l + 0.16)
            # occasional inset service hatch or vent
            k = r.random()
            if k < 0.08 and w > 24 and h > 14:
                vx = max(x, x0) + 5
                for yy in range(y + 4, y + h - 3, 2):
                    cv.rect(vx, yy, min(w - 10, x1 - vx - 2), 1, mat, l - 0.28)
            elif k < 0.14 and w > 24 and h > 14:
                cv.panel(max(x, x0) + 4, y + 4, min(w - 8, x1 - max(x, x0) - 6), h - 8, mat, l - 0.06, lit=0.08, dark=0.14, inset=True)
            x += w
        y += h
        row += 1
    if grime:
        cv.grime(cv.mask_rect(x0, y0, x1 - x0, y1 - y0), grime, seed + 7, cell=10)


def wainscot(cv: Canvas, x0, x1, y0, y1, mat='violet', lvl=0.35, seed=0, step=40):
    """Lower wall: tall recessed panels with a moulded rail on top."""
    cv.rect(x0, y0, x1 - x0, y1 - y0, mat, lvl - 0.1)
    for x in range(x0, x1, step):
        cv.panel(x + 3, y0 + 7, step - 6, y1 - y0 - 11, mat, lvl, inset=True, lit=0.1, dark=0.14)
        cv.panel(x + 6, y0 + 10, step - 12, y1 - y0 - 17, mat, lvl + 0.05, lit=0.08, dark=0.1)
    cv.rect(x0, y0, x1 - x0, 3, mat, lvl + 0.18)
    cv.rect(x0, y0 + 3, x1 - x0, 2, mat, lvl - 0.2)
    cv.rect(x0, y1 - 3, x1 - x0, 3, mat, lvl - 0.25)


def pillar(cv: Canvas, x, w, y0, y1, mat='steel', lvl=0.55, flutes=3, capital=True, base=True):
    """A ribbed column: lit left flank, fluting, capital and plinth."""
    for i in range(w):
        t = i / max(1, w - 1)
        prof = 0.22 * math.cos((t - 0.3) * math.pi) - 0.06
        cv.rect(x + i, y0, 1, y1 - y0, mat, lvl + prof)
    if flutes:
        for k in range(1, flutes + 1):
            fx = x + int(w * k / (flutes + 1))
            cv.rect(fx, y0 + 6, 1, y1 - y0 - 12, mat, lvl - 0.22)
            cv.rect(fx - 1, y0 + 6, 1, y1 - y0 - 12, mat, lvl + 0.08)
    if capital:
        cv.panel(x - 3, y0, w + 6, 6, mat, lvl + 0.05)
        cv.rect(x - 2, y0 + 6, w + 4, 2, mat, lvl - 0.2)
    if base:
        cv.panel(x - 3, y1 - 8, w + 6, 8, mat, lvl)
        cv.rect(x - 4, y1 - 2, w + 8, 2, mat, lvl - 0.25)


def vault(cv: Canvas, x0, x1, top, spring, mat='steel', lvl=0.3, bay=160, seed=0):
    """Ribbed vault: dark ceiling with arched ribs springing from each bay boundary."""
    cv.vgrad(x0, top, x1 - x0, spring - top, mat, lvl * 0.4, lvl)
    r = rng(seed)
    for bx in range(x0 - (x0 % bay), x1 + bay, bay):
        # two ribs from each boundary arcing toward the neighbours' centres
        for d in (-1, 1):
            prev = None
            for i in range(0, bay // 2 + 1):
                t = i / (bay / 2)
                xx = bx + d * i
                yy = spring - (spring - top) * math.sin(t * math.pi / 2) ** 0.8
                p = (int(xx), int(yy))
                if p != prev:
                    for k in range(4):
                        cv.px(p[0], p[1] + k, mat, lvl + 0.25 - k * 0.08)
                    prev = p
        # a boss where ribs meet, and tracery
        cv.ellipse(bx + bay // 2, top + 4, 3, 3, mat, lvl + 0.3)
        if r.random() < 0.7:
            for i in range(6):
                cv.px(bx + bay // 2 - 3 + i, top + 9 + (i % 2), mat, lvl + 0.1)


# --------------------------------------------------------------------------- openings

def arched_window(cv: Canvas, x, y, w, h, frame='steel', lvl=0.55, mullions=2, transom=None, pointed=True):
    """A tall window cut into the wall: thick moulded frame, mullions, transom bars, sill."""
    outer = cv.mask_poly(arch_pts(x - 4, y - 4, w + 8, h + 6, pointed))
    cv.put(outer, frame, lvl + 0.05)
    mid = cv.mask_poly(arch_pts(x - 2, y - 2, w + 4, h + 3, pointed))
    cv.put(mid, frame, lvl - 0.15)
    hole = cv.mask_poly(arch_pts(x, y, w, h, pointed))
    cut(cv, hole)
    # mullions and transoms are part of the frame
    for k in range(1, mullions + 1):
        mx = x + int(w * k / (mullions + 1))
        m = hole & cv.mask_rect(mx - 1, y, 2, h)
        cv.put(m, frame, lvl)
        cv.put(hole & cv.mask_rect(mx, y, 1, h), frame, lvl - 0.18)
    for ty in (transom or [y + int(h * 0.62)]):
        cv.put(hole & cv.mask_rect(x, ty, w, 2), frame, lvl)
        cv.put(hole & cv.mask_rect(x, ty + 1, w, 1), frame, lvl - 0.2)
    cv.panel(x - 7, y + h, w + 14, 5, frame, lvl + 0.08)
    cv.rect(x - 6, y + h + 5, w + 12, 2, frame, lvl - 0.3)
    return hole


def round_window(cv: Canvas, cx, cy, r, frame='steel', lvl=0.55, spokes=6, bolts=12):
    cv.ellipse(cx, cy, r + 5, r + 5, frame, lvl - 0.05)
    cv.ellipse(cx, cy, r + 3, r + 3, frame, lvl + 0.1)
    for i in range(bolts):
        a = i / bolts * math.tau
        cv.px(cx + math.cos(a) * (r + 3.5), cy + math.sin(a) * (r + 3.5), frame, lvl + 0.32)
    hole = cv.mask_ellipse(cx, cy, r, r)
    cut(cv, hole)
    for i in range(spokes):
        a = i / spokes * math.pi
        for t in np.linspace(-r, r, int(2 * r) * 2):
            m = (int(cx + math.cos(a) * t), int(cy + math.sin(a) * t))
            if 0 <= m[1] < cv.h and 0 <= m[0] < cv.w and hole[m[1], m[0]] and abs(t) > r * 0.25:
                cv.px(m[0], m[1], frame, lvl - 0.1)
    return hole


def doorway(cv: Canvas, x, kind, lvl=0.55, mat='steel', trim='violet'):
    """The frame around a door in the back wall (the sliding leaves are separate sprites)."""
    if kind == 'grand':
        w, h = 74, 118
    elif kind == 'lift':
        w, h = 46, 72
    else:
        w, h = 40, 70
    x0, y1 = int(x - w / 2), FLOOR_TOP + 2
    y0 = y1 - h
    if kind == 'grand':
        outer = cv.mask_poly(arch_pts(x0 - 14, y0 - 22, w + 28, h + 22, True))
        cv.put(outer, trim, 0.5)
        cv.put(cv.mask_poly(arch_pts(x0 - 10, y0 - 18, w + 20, h + 18, True)), trim, 0.68)
        cv.put(cv.mask_poly(arch_pts(x0 - 7, y0 - 15, w + 14, h + 15, True)), trim, 0.42)
        # carved tympanum with a five-petal rose
        cv.put(cv.mask_poly(arch_pts(x0 - 3, y0 - 11, w + 6, h + 11, True)), mat, 0.25)
        for i in range(5):
            a = -math.pi / 2 + i / 5 * math.tau
            cv.ellipse(x + math.cos(a) * 7, y0 - 2 + math.sin(a) * 7, 3, 3, trim, 0.75, emit=False)
        cv.ellipse(x, y0 - 2, 3, 3, 'pink', 0.7, emit=True)
        hole = cv.mask_rect(x0, y0 + 6, w, h - 6)
        cv.put(hole, 'space', 0.05)
        # columns either side
        pillar(cv, x0 - 16, 8, y0 - 4, y1, trim, 0.5, flutes=1)
        pillar(cv, x0 + w + 8, 8, y0 - 4, y1, trim, 0.5, flutes=1)
    else:
        cv.panel(x0 - 6, y0 - 6, w + 12, h + 6, mat, lvl + 0.05)
        cv.rect(x0 - 3, y0 - 3, w + 6, h + 3, mat, lvl - 0.25)
        hole = cv.mask_rect(x0, y0, w, h)
        cv.put(hole, 'space', 0.06)
        # lit header strip
        cv.rect(x0 - 4, y0 - 10, w + 8, 3, trim, 0.4)
        cv.rect(x0 + 4, y0 - 9, w - 8, 1, 'teal' if kind == 'lift' else trim, 0.85, emit=True)
        # hazard chevrons on the threshold
        for i in range(0, w, 6):
            cv.rect(x0 + i, y1 - 2, 3, 2, 'warm' if kind == 'lift' else mat, 0.55)
    return (x0, y0, w, h)


# --------------------------------------------------------------------------- floors

def floor(cv: Canvas, x0, x1, mat='steel', lvl=0.42, bay=96, style='plates', seed=0, y0=FLOOR_TOP, y1=FLOOR_BOTTOM):
    """A floor seen at a low angle: courses get deeper toward the viewer, seams fan out from each bay."""
    cv.vgrad(x0, y0, x1 - x0, y1 - y0, mat, lvl + 0.12, lvl - 0.08)
    # course lines (perspective spacing)
    y, k = y0 + 3, 3.0
    rows = []
    while y < y1:
        rows.append(int(y))
        cv.rect(x0, int(y), x1 - x0, 1, mat, lvl - 0.2)
        cv.rect(x0, int(y) + 1, x1 - x0, 1, mat, lvl + 0.16 - (y - y0) * 0.002)
        y += k
        k *= 1.32
    # fanning seams
    for bx in range(x0 - (x0 % bay), x1 + bay, bay):
        cxb = bx + bay / 2
        for sx in range(bx, bx + bay, 24 if style == 'plates' else 12):
            for yy in range(y0, y1):
                t = (yy - y0) / (y1 - y0)
                xx = int(sx + (sx - cxb) * t * 0.9)
                cv.px(xx, yy, mat, lvl - 0.18 - t * 0.05)
    if style == 'grate':
        r = rng(seed)
        for yy in range(y0 + 2, y1, 3):
            for xx in range(x0, x1, 2):
                if (xx // 2 + yy // 3) % 2 == 0:
                    cv.px(xx, yy, mat, lvl - 0.25)
    # polished sheen near the back edge
    cv.rect(x0, y0, x1 - x0, 1, mat, lvl + 0.3)
    cv.rect(x0, y0 + 1, x1 - x0, 1, mat, lvl - 0.25)


def runner(cv: Canvas, x0, x1, mat='violet', lvl=0.4, y0=FLOOR_TOP + 10, y1=FLOOR_BOTTOM - 4, motif='pink'):
    """A ceremonial carpet down the hall: border bands and a repeating lozenge, in perspective."""
    cv.rect(x0, y0, x1 - x0, y1 - y0, mat, lvl)
    cv.rect(x0, y0, x1 - x0, 2, mat, lvl + 0.22)
    cv.rect(x0, y0 + 3, x1 - x0, 1, motif, 0.55)
    cv.rect(x0, y1 - 4, x1 - x0, 1, motif, 0.5)
    cv.rect(x0, y1 - 2, x1 - x0, 2, mat, lvl - 0.25)
    mid = (y0 + y1) // 2
    for x in range(x0 + 10, x1 - 10, 22):
        for i in range(5):
            cv.rect(x - i, mid - 4 + i, 1 + 2 * i, 1, mat, lvl + 0.16)
            cv.rect(x - (4 - i), mid + 1 + i, 1 + 2 * (4 - i), 1, mat, lvl + 0.16)
        cv.px(x, mid, motif, 0.7)


# --------------------------------------------------------------------------- dressing

def pipes(cv: Canvas, x0, x1, y, spec, mat='steel', seed=0):
    """A bundle of horizontal pipes: spec = [(diameter, level), ...] stacked downward, with brackets."""
    yy = y
    for i, (d, l) in enumerate(spec):
        cv.pipe_h(x0, x1, yy, d, mat, l, joints=60, seed=seed + i)
        yy += d + 1
    r = rng(seed)
    x = x0 + int(r.integers(10, 40))
    while x < x1:
        cv.panel(x, y - 2, 4, yy - y + 3, mat, 0.45)
        x += int(r.integers(50, 90))
    return yy


def cables(cv: Canvas, x0, x1, y, n, seed, mat='steel', lvl=0.3, sag=(6, 22), span=(40, 120)):
    r = rng(seed)
    for _ in range(n):
        a = int(r.integers(x0, x1))
        b = a + int(r.integers(*span)) * (1 if r.random() < 0.5 else -1)
        cv.cable(a, y + int(r.integers(-3, 4)), b, y + int(r.integers(-3, 4)), int(r.integers(*sag)), mat, lvl + float(r.uniform(-0.08, 0.1)), width=1 + int(r.random() < 0.3))


def vines(cv: Canvas, x0, x1, y, n, seed, length=(20, 90), leaf=0.55, mat='moss', bloom=None):
    """Hanging vines: wandering stems, leaf clusters lit on top, the odd glowing bloom."""
    r = rng(seed)
    for _ in range(n):
        x = float(r.integers(x0, x1))
        L = int(r.integers(*length))
        drift = r.uniform(-0.3, 0.3)
        yy = y
        for i in range(L):
            x += drift + math.sin(i * 0.25 + seed) * 0.35
            cv.px(x, yy, mat, 0.28 + 0.1 * math.sin(i * 0.4))
            if r.random() < leaf * 0.35:
                side = 1 if r.random() < 0.5 else -1
                lx, ly = int(x) + side, yy
                for k in range(int(r.integers(2, 5))):
                    cv.px(lx + side * k, ly + (k > 1), mat, 0.45 + 0.12 * (k == 0))
                    cv.px(lx + side * k, ly + 1 + (k > 1), mat, 0.32)
            if bloom and r.random() < 0.02:
                cv.px(x, yy + 1, bloom, 0.8, emit=True)
                cv.px(x + 1, yy + 1, bloom, 0.6, emit=True)
            yy += 1


def leaf_clump(cv: Canvas, cx, cy, size, seed, mat='moss', lvl=0.45, dark=False):
    """A cluster of broad leaves (potted plants, overgrowth)."""
    r = rng(seed)
    for _ in range(int(size * 1.8)):
        a = r.uniform(-math.pi, 0) if r.random() < 0.8 else r.uniform(0, math.pi)
        L = r.uniform(size * 0.4, size)
        ex, ey = cx + math.cos(a) * L, cy + math.sin(a) * L * 0.8
        w = max(1.5, L * 0.22)
        pts = [(cx, cy), (cx + (ex - cx) * 0.5 - math.sin(a) * w, cy + (ey - cy) * 0.5 + math.cos(a) * w), (ex, ey), (cx + (ex - cx) * 0.5 + math.sin(a) * w, cy + (ey - cy) * 0.5 - math.cos(a) * w)]
        l = lvl + r.uniform(-0.12, 0.14) - (0.2 if dark else 0)
        cv.poly(pts, mat, l)
        # midrib
        cv.line(cx, cy, cx + (ex - cx) * 0.8, cy + (ey - cy) * 0.8, mat, l - 0.12)


def crystals(cv: Canvas, x, y, size, seed, mat='pink', lit=True):
    """A cluster of crystal shards growing from a point: dark facet, bright facet, glowing tip."""
    r = rng(seed)
    for i in range(int(r.integers(3, 6))):
        a = -math.pi / 2 + r.uniform(-0.7, 0.7)
        L = size * r.uniform(0.5, 1.0)
        w = max(2, L * r.uniform(0.18, 0.28))
        bx, by = x + r.uniform(-size * 0.3, size * 0.3), y
        tx, ty = bx + math.cos(a) * L, by + math.sin(a) * L
        nx, ny = -math.sin(a) * w, math.cos(a) * w
        left = [(bx - nx, by - ny), (tx, ty), (bx, by)]
        right = [(bx, by), (tx, ty), (bx + nx, by + ny)]
        cv.poly(left, mat, 0.55, emit=lit)
        cv.poly(right, mat, 0.32, emit=lit)
        cv.line(bx, by, tx, ty, mat, 0.85, emit=lit)
        cv.px(tx, ty, mat, 1.0, emit=lit)


def console(cv: Canvas, x, y, w, h, screen='teal', mat='steel', lvl=0.45, seed=0, slope=True):
    """A desk console: sloped face with a glowing screen, button rows, a kick panel."""
    r = rng(seed)
    cv.panel(x, y, w, h, mat, lvl)
    if slope:
        cv.poly([(x - 2, y), (x + w + 2, y), (x + w - 2, y - 8), (x + 2, y - 8)], mat, lvl + 0.15)
        sx, sy, sw, sh = x + 5, y - 7, w - 10, 6
    else:
        sx, sy, sw, sh = x + 4, y + 3, w - 8, h // 2
    cv.rect(sx - 1, sy - 1, sw + 2, sh + 2, mat, 0.12)
    cv.vgrad(sx, sy, sw, sh, screen, 0.55, 0.32, emit=True)
    for k in range(int(sw * sh / 14)):
        cv.px(sx + int(r.integers(0, sw)), sy + int(r.integers(0, sh)), screen, 0.85, emit=True)
    for bx in range(x + 4, x + w - 4, 4):
        c = ['pink', 'teal', 'blue', 'warm'][int(r.integers(4))] if r.random() < 0.4 else mat
        cv.px(bx, y + 4, c, 0.75 if c != mat else lvl + 0.25, emit=c != mat)
    cv.rect(x + 3, y + h - 6, w - 6, 1, mat, lvl - 0.25)
    return (sx, sy, sw, sh)


def banner(cv: Canvas, x, y, w, h, mat, lvl=0.45, emblem='pink', seed=0):
    """A hanging cloth banner on a rod: folds, a swallow-tail, an emblem roundel."""
    cv.rect(x - 3, y - 2, w + 6, 2, 'steel', 0.6)
    for i in range(w):
        fold = 0.12 * math.sin(i / w * math.pi * 3 + seed) - (0.12 if i in (0, w - 1) else 0)
        cv.rect(x + i, y, 1, h, mat, lvl + fold)
    # swallow-tail
    cv.poly([(x, y + h), (x + w / 2, y + h - w * 0.45), (x + w, y + h), (x + w, y + h + 1), (x, y + h + 1)], 'none', 0)
    tail = cv.mask_poly([(x - 1, y + h + 1), (x + w / 2, y + h - w * 0.45), (x + w + 1, y + h + 1)])
    cv.mat[tail] = 0
    cy = y + h * 0.35
    cv.ellipse(x + w / 2, cy, w * 0.28, w * 0.28, emblem, 0.7)
    cv.ellipse(x + w / 2, cy, w * 0.14, w * 0.14, mat, lvl - 0.15)
    cv.rect(x + 1, y + 2, w - 2, 1, emblem, 0.55)


def lantern(cv: Canvas, x, y, chain=30, mat='violet', glow='pink'):
    """A hanging lantern on a chain: cage, glowing heart. Returns its light."""
    for i in range(chain):
        cv.px(x, y + i, 'steel', 0.35 + 0.15 * (i % 2))
    yy = y + chain
    cv.poly([(x - 4, yy), (x + 4, yy), (x + 6, yy + 4), (x + 4, yy + 12), (x - 4, yy + 12), (x - 6, yy + 4)], mat, 0.45)
    cv.rect(x - 3, yy + 3, 7, 7, glow, 0.8, emit=True)
    cv.rect(x - 1, yy + 4, 3, 4, glow, 1.0, emit=True)
    cv.rect(x - 6, yy + 4, 13, 1, mat, 0.65)
    cv.px(x, yy + 13, mat, 0.5); cv.px(x, yy + 14, mat, 0.4)
    return yy + 7


def railing(cv: Canvas, x0, x1, y, mat='steel', lvl=0.4, step=14, h=16):
    cv.rect(x0, y, x1 - x0, 2, mat, lvl + 0.2)
    cv.rect(x0, y + 2, x1 - x0, 1, mat, lvl - 0.2)
    cv.rect(x0, y + h // 2, x1 - x0, 1, mat, lvl)
    for x in range(x0, x1, step):
        cv.rect(x, y, 2, h, mat, lvl + 0.05)
        cv.px(x, y, mat, lvl + 0.35)


def reflect(cv: Canvas, hole, mat='blue', lvl=0.22, squash=0.55, y_axis=FLOOR_TOP, strength=1.0, seed=0):
    """Glossy floor: the window shapes mirrored onto the floor, squashed, broken by dithered streaks."""
    ys, xs = np.nonzero(hole)
    r = rng(seed)
    streak = value_noise(cv.h, cv.w, 3, seed + 3, octaves=2)
    for y, x in zip(ys, xs):
        if y > y_axis - 4:
            continue
        ry = int(y_axis + (y_axis - y) * squash) - 14
        if ry <= y_axis or ry >= cv.h:
            continue
        if cv.mat[ry, x] == 0 or not (y_axis <= ry):
            continue
        fade = 1 - (ry - y_axis) / (cv.h - y_axis)
        if streak[ry, x] * fade * strength > 0.38:
            cv.lvl[ry, x] += lvl * fade
