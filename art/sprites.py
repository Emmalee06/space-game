"""
Walking characters: the five envoys, KITE and the crew, as pixel sprite sheets.

Each character is painted at native size (frames 48x64, feet at y=62, about
56px tall) from a rig of parts: limbs, torso, coat, head, hair and the
signature details of the design. Three facings (side = right, the game mirrors
it for left; front; back), an 8-frame walk and a 4-frame idle each. Parts are
drawn as form (material + level); an automatic pass then lights every part's
upper-left edges and shades its lower-right, so overlapping parts separate
the way hand-placed pixel clusters do, and a selective dark outline closes
the silhouette.

Outputs public/assets/sprites/<id>.png + <id>.json (Aseprite-style frames and
tags) and art/source/sprites/<id>.ase.

Run: python3 sprites.py [id ...]
"""
import json
import math
import os
import sys

import numpy as np

from lib.ase import write_ase
from lib.px import MAT, Canvas, blank, outline, render, save_png

FW, FH = 48, 64
FOOT = 62
CX = 24
OUT = '../public/assets/sprites'
SRC = 'source/sprites'
DIRS = ['side', 'front', 'back']
ANIMS = [('idle', 4, 220), ('walk', 8, 95)]


class Rig(Canvas):
    def __init__(self):
        super().__init__(FW, FH)
        self.part = np.zeros((FH, FW), np.int16)
        self.cur = 1

    def next(self):
        self.cur += 1

    def put(self, mask, mat, lvl, emit=False):
        super().put(mask, mat, lvl, emit)
        self.part[mask] = self.cur

    def px(self, x, y, mat, lvl, emit=False):
        super().px(x, y, mat, lvl, emit)
        x, y = int(x), int(y)
        if 0 <= x < FW and 0 <= y < FH:
            self.part[y, x] = self.cur

    def seg(self, a, b, wa, wb, mat, lvl, cap=True):
        """A tapered limb from a to b."""
        (x0, y0), (x1, y1) = a, b
        dx, dy = x1 - x0, y1 - y0
        L = math.hypot(dx, dy) or 1
        nx, ny = -dy / L, dx / L
        pts = [(x0 + nx * wa / 2, y0 + ny * wa / 2), (x1 + nx * wb / 2, y1 + ny * wb / 2), (x1 - nx * wb / 2, y1 - ny * wb / 2), (x0 - nx * wa / 2, y0 - ny * wa / 2)]
        m = self.mask_poly(pts)
        if cap:
            m |= self.mask_ellipse(x0, y0, wa / 2 - 0.3, wa / 2 - 0.3) | self.mask_ellipse(x1, y1, wb / 2 - 0.3, wb / 2 - 0.3)
        self.put(m, mat, lvl)
        self.next()

    def blob(self, pts, mat, lvl, emit=False):
        self.put(self.mask_poly(pts), mat, lvl, emit)
        self.next()

    def oval(self, cx, cy, rx, ry, mat, lvl, emit=False):
        self.put(self.mask_ellipse(cx, cy, rx, ry), mat, lvl, emit)
        self.next()

    def auto_shade(self, lit=0.16, dark=0.16):
        p = self.part
        drawn = self.mat > 0
        up = np.zeros_like(drawn); up[1:] = p[1:] != p[:-1]; up[0] = True
        left = np.zeros_like(drawn); left[:, 1:] = p[:, 1:] != p[:, :-1]; left[:, 0] = True
        down = np.zeros_like(drawn); down[:-1] = p[:-1] != p[1:]; down[-1] = True
        right = np.zeros_like(drawn); right[:, :-1] = p[:, :-1] != p[:, 1:]; right[:, -1] = True
        em = self.emit
        self.lvl[drawn & (up | left) & ~em] += lit
        self.lvl[drawn & (down | right) & ~(up | left) & ~em] -= dark


# --------------------------------------------------------------------------- the rig

def pose(anim, i, n):
    """Walk/idle parameters for frame i."""
    if anim == 'walk':
        ph = i / n * math.tau
        s, c = math.sin(ph), math.cos(ph)
        return dict(ph=ph, s=s, c=c, moving=1, bob=-round(abs(c) * 1.0), breath=0)
    b = [0, 0, 1, 1][i % 4]
    return dict(ph=0, s=0, c=0, moving=0, bob=0, breath=b)


def Y(y, h):
    """Scale a body height for a taller/shorter character, about the feet."""
    return FOOT - (FOOT - y) * h


def humanoid(S, d, P, blink=False):
    cv = Rig()
    h = S.get('height', 1.0)
    b = S.get('build', 1.0)
    bob = P['bob'] + P['breath'] * 0
    br = P['breath']
    hip_y = Y(40, h) + bob
    sh_y = Y(21, h) + bob + br * 0.5
    head_y = Y(12, h) + bob + br * 0.5
    leg_w = 4.2 * b
    coat = S['coat']
    pants, shoe = S['pants'], S['shoe']
    skin = S['skin']
    sw = P['s'] * P['moving']
    cc = P['c'] * P['moving']
    knee_len = (FOOT - 2 - hip_y) * 0.52
    long = S.get('long', False)
    robe = S.get('robe', False)

    def leg_side(x, swing, lift, far):
        a = swing * 0.42
        knee = (x + math.sin(a) * knee_len, hip_y + math.cos(a) * knee_len)
        a2 = a - max(0, lift) * 0.8
        ank = (knee[0] + math.sin(a2) * knee_len, min(FOOT - 2, knee[1] + math.cos(a2) * knee_len))
        l = pants[1] - (0.14 if far else 0)
        cv.seg((x, hip_y), knee, leg_w + 0.6, leg_w, pants[0], l)
        cv.seg(knee, ank, leg_w, leg_w - 0.8, pants[0], l)
        fy = ank[1] - max(0, lift) * 1.5
        cv.blob([(ank[0] - 2, fy - 1), (ank[0] + 3.5, fy - 1), (ank[0] + 4.5, fy + 2), (ank[0] - 2, fy + 2)], shoe[0], shoe[1] - (0.12 if far else 0))

    def arm_side(x, y, swing, far, hand=True, bend=0.5):
        L = 9.5 * h
        el = (x + math.sin(swing) * L, y + math.cos(swing) * L)
        wr = (el[0] + math.sin(swing + bend) * L * 0.9, el[1] + math.cos(swing + bend) * L * 0.9)
        l = coat[1] - (0.16 if far else 0)
        cv.seg((x, y), el, 4.2 * b, 3.6 * b, coat[0], l)
        cv.seg(el, wr, 3.6 * b, 3.0 * b, S.get('sleeve', coat)[0], l)
        if hand:
            cv.oval(wr[0] + 0.5, wr[1] + 1, 1.6, 1.8, S.get('glove', skin)[0], S.get('glove', skin)[1] - (0.1 if far else 0))
        return wr

    def torso(front):
        w = 7.2 * b
        hem = Y(47, h) + bob if not long else Y(55, h) + bob
        if robe:
            hem = FOOT - 1
        flare = 2.5 if (long or robe) else 0.5
        sway = sw * 1.2 if (long or robe) else 0
        if d == 'side':
            pts = [(CX - w * 0.55, sh_y - 1), (CX + w * 0.6, sh_y - 1), (CX + w * 0.65, hip_y), (CX + w * 0.6 + flare - sway, hem), (CX - w * 0.6 - flare - sway, hem), (CX - w * 0.62, hip_y)]
        else:
            pts = [(CX - w, sh_y), (CX + w, sh_y), (CX + w * 0.82, hip_y - 2), (CX + w * 0.9 + flare, hem), (CX - w * 0.9 - flare, hem), (CX - w * 0.82, hip_y - 2)]
        cv.blob(pts, coat[0], coat[1])
        if (long or robe) and d != 'back':
            # the open front of the coat / robe
            if d == 'side':
                cv.blob([(CX + w * 0.45, hip_y - 2), (CX + w * 0.62, hip_y - 2), (CX + w * 0.6 + flare - sway, hem), (CX + w * 0.2 - sway, hem)], coat[0], coat[1] - 0.16)
            else:
                cv.blob([(CX - 1.5, sh_y), (CX + 1.5, sh_y), (CX + 2, hip_y - 3), (CX - 2, hip_y - 3)], S.get('under', pants)[0], S.get('under', pants)[1])
                cv.blob([(CX - 0.8, hip_y - 3), (CX + 0.8, hip_y - 3), (CX + 2.5, hem), (CX - 2.5, hem)], coat[0], coat[1] - 0.2)
        if 'belt' in S and not robe:
            by = hip_y - 3
            bw = w * 0.62 if d == 'side' else w
            cv.blob([(CX - bw - 0.3, by), (CX + bw + 0.3, by), (CX + bw + 0.3, by + 1.6), (CX - bw - 0.3, by + 1.6)], S['belt'][0], S['belt'][1])
        return w

    def head(front):
        hy = head_y
        if S.get('frog'):
            # Mirrow: broad frog head, eyes on top; the elder wears a hood and antlers
            if S.get('hood'):
                hd = S['hood']
                if d == 'side':
                    cv.blob([(CX - 7.5, hy + 8), (CX - 7.5, hy - 2), (CX - 3, hy - 8.5), (CX + 3, hy - 8), (CX + 1, hy + 8)], hd[0], hd[1])
                else:
                    cv.blob([(CX - 8.5, hy + 8), (CX - 8, hy - 3), (CX, hy - 9.5), (CX + 8, hy - 3), (CX + 8.5, hy + 8)], hd[0], hd[1])
            if S.get('antlers'):
                an = S['antlers']
                for side in (-1, 1):
                    bx = CX + side * 3.5 + (-2 if d == 'side' else 0)
                    tt = hy - 7
                    pts = [(bx, tt + 1), (bx + side * 2.5, tt - 4), (bx + side * 6, tt - 7), (bx + side * 8, tt - 12)]
                    for a, c in zip(pts, pts[1:]):
                        cv.seg(a, c, 1.8, 1.4, an[0], an[1] - (0.12 if d == 'side' and side == 1 else 0))
                    cv.seg(pts[1], (bx + side * 0.5, tt - 9), 1.4, 1.0, an[0], an[1] + 0.05)
                    cv.seg(pts[2], (bx + side * 10, tt - 7), 1.3, 0.9, an[0], an[1] + 0.05)
                    cv.seg(pts[2], (bx + side * 4.5, tt - 13), 1.3, 0.9, an[0], an[1])
            if d == 'back' and S.get('hood'):
                return hy
            cv.oval(CX + (1.5 if d == 'side' else 0), hy + 1, 6.4 * b, 5.2, skin[0], skin[1])
            if d != 'back':
                if d == 'side':
                    cv.oval(CX + 3, hy - 3.5, 2.2, 2.2, skin[0], skin[1] + 0.05)
                    cv.color(CX + 3.5, hy - 3.5, '#f6b468' if not blink else '#154838')
                    cv.color(CX + 3.5, hy - 2.5, '#030f10')
                    for x in range(int(CX + 2), int(CX + 8)):
                        cv.color(x, hy + 3, '#08201e')
                else:
                    for ex in (-3.5, 3.5):
                        cv.oval(CX + ex, hy - 3.5, 2.2, 2.2, skin[0], skin[1] + 0.05)
                        cv.color(CX + ex, hy - 3.5, '#f6b468' if not blink else '#154838')
                        cv.color(CX + ex, hy - 2.5, '#030f10')
                    for x in range(int(CX - 4), int(CX + 5)):
                        cv.color(x, hy + 3, '#08201e')
            return hy
        # neck
        cv.seg((CX + (1 if d == 'side' else 0), sh_y - 1), (CX + (1 if d == 'side' else 0), hy + 4), 3.4, 3.2, skin[0], skin[1] - 0.12)
        if S.get('helmet'):
            hm = S['helmet']
            cv.oval(CX + (1 if d == 'side' else 0), hy, 6.0, 6.2, hm[0], hm[1])
            if d != 'back':
                vx = CX + 3 if d == 'side' else CX
                cv.blob([(vx - (2 if d == 'side' else 4.5), hy - 1.5), (vx + (3.8 if d == 'side' else 4.5), hy - 1.5), (vx + (3.8 if d == 'side' else 4.5), hy + 1.2), (vx - (2 if d == 'side' else 4.5), hy + 1.2)], 'space', 0.25)
                for k in range(-1 if d == 'side' else -3, 3 if d == 'side' else 4):
                    if k % 2 == 0:
                        cv.color(vx + k, hy - 0.5, S.get('visorglow', '#ff7cc8'))
                # respirator
                if d == 'side':
                    cv.oval(CX + 4.5, hy + 4, 2.4, 2.2, 'steel', 0.35)
                    cv.oval(CX + 6, hy + 4.5, 1.2, 1.2, 'steel', 0.6)
                else:
                    cv.oval(CX, hy + 4.5, 3.2, 2.2, 'steel', 0.35)
                    cv.oval(CX - 2, hy + 5, 1.1, 1.1, 'steel', 0.6); cv.oval(CX + 2, hy + 5, 1.1, 1.1, 'steel', 0.6)
            cv.blob([(CX - 6.5, hy - 1), (CX + 7, hy - 1), (CX + 7, hy + 0.2), (CX - 6.5, hy + 0.2)], hm[0], hm[1] + 0.2)
            return hy
        fx = CX + (1.5 if d == 'side' else 0)
        cv.oval(fx, hy, 5.0, 5.8, skin[0], skin[1])
        hair = S['hair']
        style = S.get('hairStyle', 'short')
        if d == 'side':
            # nose and jaw
            cv.px(fx + 5, hy + 0.5, skin[0], skin[1] + 0.1)
            cv.px(fx + 5, hy + 1.5, skin[0], skin[1] - 0.12)
            ey = hy - 0.5
            cv.color(fx + 2.5, ey, S.get('eye', '#1e1024') if not blink else '#8a5258')
            if not blink:
                cv.color(fx + 2.5, ey - 1, '#ffffff' if S.get('eyeshine') else '#5e3444')
            cv.color(fx + 3, hy + 3, '#8a5258')
        elif d == 'front':
            for ex in (-2, 2):
                cv.color(fx + ex, hy - 0.5, S.get('eye', '#1e1024') if not blink else '#8a5258')
                if not blink and S.get('eyeshine'):
                    cv.color(fx + ex, hy - 1.5, '#ffffff')
            cv.color(fx, hy + 1.5, '#b8786e')
            cv.color(fx - 0.5, hy + 3, '#8a5258'); cv.color(fx + 0.5, hy + 3, '#8a5258')
        # hair
        top = hy - 5.6
        if style == 'slick':
            if d == 'side':
                cv.blob([(fx - 5.2, hy + 2), (fx - 5.2, top + 2), (fx - 2, top), (fx + 4, top + 0.4), (fx + 5, top + 2.6), (fx + 1, top + 2.2), (fx - 2.4, hy + 2)], hair[0], hair[1])
            elif d == 'front':
                cv.blob([(fx - 5, hy - 0.5), (fx - 5, top + 2), (fx, top), (fx + 5, top + 2), (fx + 5, hy - 0.5), (fx + 3.5, top + 2.6), (fx - 3.5, top + 2.6)], hair[0], hair[1])
            else:
                cv.oval(fx, hy - 1, 4.8, 5.0, hair[0], hair[1])
        elif style in ('bob', 'long', 'wild'):
            ln = {'bob': 4, 'long': 9, 'wild': 7}[style]
            if d == 'side':
                cv.blob([(fx - 5.5, hy + ln), (fx - 5.5, top + 1.5), (fx - 1, top - 0.5), (fx + 4.5, top + 0.6), (fx + 5.6, top + 3.5), (fx + 3, top + 2.6), (fx + 1, top + 3.2), (fx - 1.6, hy + 1), (fx - 2.4, hy + ln)], hair[0], hair[1])
                if style == 'wild':
                    for k in range(3):
                        cv.blob([(fx - 4 - k, top + 3 + k * 3), (fx - 8 - k, top + 5 + k * 3.5), (fx - 4 - k, top + 6 + k * 3)], hair[0], hair[1] - 0.06 * k)
            elif d == 'front':
                cv.blob([(fx - 5.6, hy + ln), (fx - 5.6, top + 2), (fx, top - 0.5), (fx + 5.6, top + 2), (fx + 5.6, hy + ln), (fx + 4, hy + ln), (fx + 4, top + 3.4), (fx + 1, top + 4.2), (fx - 2, top + 3.2), (fx - 4, top + 4), (fx - 4, hy + ln)], hair[0], hair[1])
            else:
                cv.blob([(fx - 5.6, hy + ln), (fx - 5.6, top + 2), (fx, top - 0.5), (fx + 5.6, top + 2), (fx + 5.6, hy + ln)], hair[0], hair[1])
        elif style in ('crop', 'short'):
            if d == 'back':
                cv.oval(fx, hy - 1.5, 4.8, 4.6, hair[0], hair[1])
            else:
                cv.blob([(fx - 5, hy - 0.5), (fx - 5, top + 1.5), (fx, top - 0.2), (fx + (5 if d == 'front' else 5.2), top + 1.6), (fx + (5 if d == 'front' else 3), top + 3), (fx - 3, top + 2.8), (fx - 3.5, hy - 0.5)], hair[0], hair[1])
        elif style == 'braid':
            if d == 'back':
                cv.oval(fx, hy - 1, 4.8, 5, hair[0], hair[1])
            else:
                cv.blob([(fx - 5, hy), (fx - 5, top + 1.5), (fx, top - 0.3), (fx + 5, top + 1.6), (fx + 4, top + 3), (fx - 3, top + 2.8), (fx - 3.6, hy)], hair[0], hair[1])
            bx = fx - 4 if d == 'side' else fx
            for k in range(5):
                if d != 'front':
                    cv.oval(bx - (0 if d == 'back' else 0.5), hy + 2 + k * 2.4, 1.6, 1.4, hair[0], hair[1] + (0.1 if k % 2 else -0.05))
        elif style == 'bald':
            pass
        # head details
        if S.get('catears'):
            for ex, side in ((-3.6, -1), (3.2, 1)) if d != 'side' else ((-2.4, -1), (1.2, 1)):
                bx = fx + ex
                cv.blob([(bx - 1.8, top + 2.2), (bx + side * 0.6, top - 4.4), (bx + 2.2, top + 2)], hair[0], hair[1] + 0.06)
                if d != 'back':
                    cv.px(bx + side * 0.3, top, 'pink', 0.55)
                    cv.px(bx + side * 0.3, top + 1, 'pink', 0.45)
        if S.get('beard') and d != 'back':
            if d == 'side':
                cv.blob([(fx - 1, hy + 1), (fx + 4.6, hy + 1.5), (fx + 4, hy + 5), (fx + 1, hy + 6), (fx - 1.5, hy + 3)], hair[0], hair[1])
            else:
                cv.blob([(fx - 4.4, hy + 0.5), (fx + 4.4, hy + 0.5), (fx + 3, hy + 5.5), (fx, hy + 6.5), (fx - 3, hy + 5.5)], hair[0], hair[1])
                cv.color(fx - 1, hy + 3, '#5e3444'); cv.color(fx, hy + 3, '#5e3444'); cv.color(fx + 1, hy + 3, '#5e3444')
        if S.get('goggles'):
            gy = top + 2.5
            cv.blob([(fx - 5.4, gy), (fx + 5.4, gy), (fx + 5.4, gy + 1.4), (fx - 5.4, gy + 1.4)], 'wood', 0.3)
            if d == 'front':
                for ex in (-2.2, 2.2):
                    cv.oval(fx + ex, gy, 1.6, 1.4, 'warm', 0.75)
            elif d == 'side':
                cv.oval(fx + 2.6, gy, 1.6, 1.4, 'warm', 0.75)
        if S.get('glasses') and d != 'back':
            for ex in ((-2, 2) if d == 'front' else (2.5,)):
                for k in (-1, 0, 1):
                    cv.color(fx + ex + k, hy - 1.6, '#2a1a3a')
                cv.color(fx + ex - 1, hy - 0.5, '#2a1a3a'); cv.color(fx + ex + 1, hy - 0.5, '#2a1a3a')
        if S.get('visor') and d != 'back':
            vy = hy - 1
            x0, x1 = (fx - 5, fx + 5) if d == 'front' else (fx, fx + 5.5)
            cv.blob([(x0, vy - 0.8), (x1, vy - 0.8), (x1, vy + 0.9), (x0, vy + 0.9)], 'pink', 0.8, emit=True)
        if S.get('scarf'):
            sc = S['scarf']
            cv.blob([(CX - 4.5, sh_y - 2.5), (CX + 5, sh_y - 2.5), (CX + 5, sh_y + 1.2), (CX - 4.5, sh_y + 1.2)], sc[0], sc[1])
            if d == 'side':
                cv.blob([(CX - 4, sh_y), (CX - 1.5, sh_y), (CX - 3.5 - sw * 1.5, sh_y + 8), (CX - 6 - sw * 1.5, sh_y + 7)], sc[0], sc[1] - 0.1)
        if S.get('hood'):
            hd = S['hood']
            if d == 'side':
                cv.blob([(fx - 6.5, hy + 7), (fx - 6.5, hy - 3), (fx - 2, top - 1.5), (fx + 3.5, top - 0.5), (fx + 5.6, hy - 2.5), (fx + 2, hy - 3.5), (fx - 1, hy + 1), (fx - 1, hy + 7)], hd[0], hd[1])
            elif d == 'front':
                cv.blob([(fx - 7, hy + 7), (fx - 6.4, hy - 3), (fx, top - 1.6), (fx + 6.4, hy - 3), (fx + 7, hy + 7), (fx + 5, hy + 7), (fx + 5, hy - 2), (fx, hy - 4.5), (fx - 5, hy - 2), (fx - 5, hy + 7)], hd[0], hd[1])
            else:
                cv.blob([(fx - 7, hy + 7), (fx - 6.4, hy - 3), (fx, top - 1.6), (fx + 6.4, hy - 3), (fx + 7, hy + 7)], hd[0], hd[1])
        if S.get('antlers'):
            an = S['antlers']
            for side in (-1, 1):
                if d == 'side' and side == 1:
                    continue
                bx = fx + side * 3 + (-1 if d == 'side' else 0)
                pts = [(bx, top + 1), (bx + side * 2, top - 3), (bx + side * 5, top - 6), (bx + side * 7, top - 11)]
                for a, c in zip(pts, pts[1:]):
                    cv.seg(a, c, 1.6, 1.3, an[0], an[1], cap=True)
                cv.seg(pts[1], (bx + side * 0.5, top - 7), 1.3, 1.0, an[0], an[1] + 0.05)
                cv.seg(pts[2], (bx + side * 8.5, top - 6), 1.2, 0.9, an[0], an[1] + 0.05)
                cv.seg(pts[2], (bx + side * 4, top - 11), 1.2, 0.9, an[0], an[1])
        return hy

    # ---------------------------------------------------------------- assemble per facing
    if d == 'side':
        arm_back = arm_side(CX - 1, sh_y + 1, -sw * 0.55 + 0.05, True)
        if not robe:
            leg_side(CX - 1, -sw, -cc, True)
            leg_side(CX + 1, sw, cc, False)
        else:
            for k, sgn in ((CX - 1, -1), (CX + 1, 1)):
                ax = k + sgn * sw * 2.2
                cv.blob([(ax - 2, FOOT - 1), (ax + 3.5, FOOT - 1), (ax + 4, FOOT + 1), (ax - 2, FOOT + 1)], shoe[0], shoe[1])
        if S.get('sword') and d != 'front':
            cv.seg((CX - 6, sh_y - 4), (CX + 6, hip_y + 4), 2.0, 2.0, 'steel', 0.7, cap=False)
            cv.seg((CX - 7.5, sh_y - 6), (CX - 5, sh_y - 2), 2.4, 2.4, 'wood', 0.5)
        torso(False)
        if S.get('pauldrons'):
            pd = S['pauldrons']
            cv.blob([(CX - 3.5, sh_y - 2.5), (CX + 3, sh_y - 3), (CX + 5, sh_y + 2), (CX + 3.5, sh_y + 5), (CX - 3.5, sh_y + 4.5)], pd[0], pd[1])
            cv.px(CX + 1, sh_y - 1, pd[0], pd[1] + 0.3)
        if S.get('apron'):
            ap = S['apron']
            cv.blob([(CX + 2, sh_y + 4), (CX + 5.2, sh_y + 4), (CX + 5.6, hip_y + 7), (CX + 2.6, hip_y + 7)], ap[0], ap[1])
        if S.get('tools'):
            cv.blob([(CX - 5, hip_y - 3), (CX + 5, hip_y - 3), (CX + 5, hip_y), (CX - 5, hip_y)], 'wood', 0.3)
            for x in (-3, 0, 3):
                cv.blob([(CX + x, hip_y), (CX + x + 1.6, hip_y), (CX + x + 1.6, hip_y + 3.5), (CX + x, hip_y + 3.5)], 'steel', 0.6)
        head(False)
        hold = S.get('hold')
        if hold == 'tablet':
            wr = arm_side(CX + 1.5, sh_y + 1, -0.9, False, bend=1.4)
            cv.blob([(wr[0] - 1, wr[1] - 4), (wr[0] + 3, wr[1] - 4), (wr[0] + 3, wr[1] + 1), (wr[0] - 1, wr[1] + 1)], 'teal', 0.65, emit=True)
        elif hold == 'staff':
            wr = arm_side(CX + 1.5, sh_y + 1, -0.6 + sw * 0.15, False, bend=1.0)
            sx = wr[0] + 1
            cv.seg((sx + 0.5, wr[1] - 16), (sx - 0.5, FOOT), 1.6, 1.6, 'wood', 0.55, cap=False)
            cv.blob([(sx - 1, wr[1] - 21), (sx + 1.5, wr[1] - 25), (sx + 3, wr[1] - 20), (sx + 1, wr[1] - 16)], S.get('crystal', 'teal'), 0.75, emit=True)
        elif hold == 'cigarette':
            wr = arm_side(CX + 1.5, sh_y + 1, 0.0 + sw * 0.25, False, bend=0.45)
        else:
            arm_side(CX + 1.5, sh_y + 1, sw * 0.55 + 0.05, False)
        if S.get('cigarette'):
            cy_ = head_y + 3
            cv.blob([(CX + 5, cy_), (CX + 8, cy_), (CX + 8, cy_ + 0.9), (CX + 5, cy_ + 0.9)], 'bone', 0.8)
            cv.px(CX + 8, cy_, 'warm', 0.95, emit=True)
    else:
        front = d == 'front'
        # legs: alternate lift; the stepping foot rises, the other plants
        for side in (-1, 1):
            lift = max(0, side * P['s']) * P['moving']
            x = CX + side * 2.3 * b
            ky = hip_y + knee_len - lift * 1.6
            fy = FOOT - 2 - lift * 2.2
            if not robe:
                cv.seg((x, hip_y), (x + side * 0.3, ky), leg_w + 0.4, leg_w, pants[0], pants[1] - (0.06 if side > 0 else 0))
                cv.seg((x + side * 0.3, ky), (x + side * 0.3, fy), leg_w, leg_w - 0.8, pants[0], pants[1] - (0.06 if side > 0 else 0))
            cv.blob([(x - 2.2, fy - 0.5), (x + 2.2, fy - 0.5), (x + 2.4, fy + 2.2 - (0 if front else 0.6)), (x - 2.4, fy + 2.2 - (0 if front else 0.6))], shoe[0], shoe[1])
        if S.get('sword') and not front:
            pass
        w = torso(front)
        if S.get('sword') and not front:
            cv.seg((CX - 6, sh_y - 5), (CX + 5, hip_y + 4), 2.0, 2.0, 'steel', 0.65, cap=False)
            cv.seg((CX - 7, sh_y - 6.5), (CX - 4.6, sh_y - 3), 2.4, 2.4, 'wood', 0.5)
        if S.get('apron') and front:
            ap = S['apron']
            cv.blob([(CX - 4.5, sh_y + 4), (CX + 4.5, sh_y + 4), (CX + 5, hip_y + 7), (CX - 5, hip_y + 7)], ap[0], ap[1])
        if S.get('tools'):
            cv.blob([(CX - w, hip_y - 3), (CX + w, hip_y - 3), (CX + w, hip_y), (CX - w, hip_y)], 'wood', 0.3)
            if front:
                for x in (-5, -1, 3):
                    cv.blob([(CX + x, hip_y), (CX + x + 1.6, hip_y), (CX + x + 1.6, hip_y + 3.5), (CX + x, hip_y + 3.5)], 'steel', 0.6)
        if front and not (S.get('long') or robe) and 'under' in S:
            u = S['under']
            cv.blob([(CX - 2, sh_y), (CX + 2, sh_y), (CX + 1.4, hip_y - 4), (CX - 1.4, hip_y - 4)], u[0], u[1])
        # arms hang at the sides and swing (front: hands rise/fall)
        for side in (-1, 1):
            swing = -side * P['s'] * P['moving']
            ax = CX + side * (w + 1.2)
            el = (ax + side * 0.6, sh_y + 8.5 * h)
            wr = (ax + side * 0.4, sh_y + 17 * h - swing * 1.4 * (1 if front else -1))
            cv.seg((ax, sh_y + 1), el, 4.0 * b, 3.5 * b, coat[0], coat[1] - (0.05 if side > 0 else 0))
            cv.seg(el, wr, 3.5 * b, 3.0 * b, S.get('sleeve', coat)[0], coat[1] - (0.05 if side > 0 else 0))
            g = S.get('glove', skin)
            cv.oval(wr[0], wr[1] + 1, 1.7, 1.8, g[0], g[1])
            if S.get('hold') == 'staff' and side == 1:
                cv.seg((wr[0] + 0.5, wr[1] - 16), (wr[0] + 0.5, FOOT), 1.6, 1.6, 'wood', 0.55, cap=False)
                cv.blob([(wr[0] - 1.5, wr[1] - 21), (wr[0] + 0.5, wr[1] - 25), (wr[0] + 2.5, wr[1] - 21), (wr[0] + 0.5, wr[1] - 16)], S.get('crystal', 'teal'), 0.75, emit=True)
            if S.get('hold') == 'tablet' and side == 1 and front:
                cv.blob([(wr[0] - 2, wr[1] - 3), (wr[0] + 2, wr[1] - 3), (wr[0] + 2, wr[1] + 1), (wr[0] - 2, wr[1] + 1)], 'teal', 0.65, emit=True)
        if S.get('pauldrons'):
            pd = S['pauldrons']
            for side in (-1, 1):
                ax = CX + side * (w + 0.5)
                cv.blob([(ax - 3.5, sh_y - 2), (ax + 3.5, sh_y - 2), (ax + side * 4.5, sh_y + 3.5), (ax - side * 2, sh_y + 4)], pd[0], pd[1])
        head(front)
        if S.get('cigarette') and front:
            cv.blob([(CX + 1.5, head_y + 3), (CX + 4, head_y + 3), (CX + 4, head_y + 3.9), (CX + 1.5, head_y + 3.9)], 'bone', 0.8)
            cv.px(CX + 4, head_y + 3, 'warm', 0.95, emit=True)
    cv.auto_shade()
    return cv


def floater(S, d, P, i, anim):
    cv = Rig()
    t = i / (8 if anim == 'walk' else 4) * math.tau
    bob = math.sin(t) * 1.5
    if S['kind'] == 'jelly':
        cy = 22 + bob
        # tentacles: long, drifting
        for k in range(7):
            x0 = CX - 8 + k * 2.7
            pts = []
            for j in range(14):
                yy = cy + 6 + j * 2.4
                xx = x0 + math.sin(t + j * 0.5 + k) * (0.6 + j * 0.12) - (j * 0.25 if (d == 'side' and anim == 'walk') else 0)
                pts.append((xx, yy))
            for a, c in zip(pts, pts[1:]):
                cv.seg(a, c, 1.2, 1.0, 'teal' if k % 2 else 'violet', 0.55 - 0.02 * k, cap=False)
            cv.next()
        # oral arms
        for k in (-2, 2):
            cv.blob([(CX + k - 1.5, cy + 5), (CX + k + 1.5, cy + 5), (CX + k + 1 + math.sin(t) * 1.5, cy + 22), (CX + k - 1 + math.sin(t) * 1.5, cy + 22)], 'pink', 0.6, emit=True)
        # the bell
        squash = 1 + math.sin(t) * 0.06
        cv.put(cv.mask_ellipse(CX, cy, 12 * squash, 9 / squash) & cv.mask_rect(0, 0, FW, cy + 4), 'violet', 0.6, emit=True)
        cv.next()
        cv.put(cv.mask_ellipse(CX, cy - 1, 9, 6) & cv.mask_rect(0, 0, FW, cy + 2), 'violet', 0.78, emit=True)
        cv.next()
        # the four-leaf gonads, glowing
        for ang in (0.0, 1.57, 3.14, 4.71):
            cv.oval(CX + math.cos(ang + 0.3) * 3.5, cy - 1 + math.sin(ang + 0.3) * 1.6, 1.8, 1.2, 'pink', 0.85, emit=True)
        # a frill on the rim
        for x in range(int(CX - 12), int(CX + 13), 2):
            cv.px(x, cy + 4, 'teal', 0.8, emit=True)
        if d != 'back':
            cv.color(CX - 3, cy + 0, '#ffffff'); cv.color(CX + 3, cy + 0, '#ffffff')
    elif S['kind'] == 'planet':
        # the Sad Little Planet: grey, cratered, a thin ring, drooping eyes
        cy = 26 + bob
        cv.oval(CX, cy, 10, 10, 'steel', 0.5)
        cv.next()
        cv.oval(CX - 4, cy - 4, 2.2, 1.6, 'steel', 0.36)
        cv.oval(CX + 5, cy + 3, 1.6, 1.2, 'steel', 0.36)
        cv.oval(CX - 2, cy + 6, 1.3, 1.0, 'steel', 0.38)
        cv.next()
        for x in range(int(CX - 16), int(CX + 17)):
            yy = cy + 1 + (x - CX) * 0.18
            if abs(x - CX) > 8 or d == 'back':
                cv.px(x, round(yy), 'violet', 0.62, emit=True)
        if d != 'back':
            ex = 2 if d == 'side' else 0
            for k in (-3, 3):
                cv.color(CX + k + ex, cy - 1, '#ffffff')
                cv.color(CX + k + ex - (1 if k < 0 else -1), cy - 2, '#9e9ec8')
            cv.color(CX - 1 + ex, cy + 3, '#141238'); cv.color(CX + ex, cy + 2, '#141238'); cv.color(CX + 1 + ex, cy + 3, '#141238')
            if i % 4 < 2:
                cv.px(CX - 3 + ex, cy + 1 + (i % 2), 'teal', 0.9, emit=True)
    elif S['kind'] == 'fluffy':
        # Fluffy: a small white horse with six wings
        cy = 30 + bob
        fl = math.sin(t * 2)
        for pair, (wy, ln) in enumerate(((-6, 13), (-2, 15), (2, 11))):
            for side in (-1, 1):
                if d == 'side' and side == 1:
                    continue
                tip = (CX + side * ln, cy + wy - 6 - fl * 3 + pair)
                cv.blob([(CX + side * 2, cy + wy - 2), tip, (CX + side * (ln - 3), cy + wy + 2 - fl), (CX + side * 2, cy + wy + 2)], 'violet' if pair == 1 else 'bone', 0.7, emit=pair == 1)
        cv.next()
        hx = 7 if d == 'side' else 0
        for lx in (-6, -2, 3, 7):
            cv.seg((CX + lx, cy + 4), (CX + lx + fl * 0.6, cy + 12), 1.6, 1.3, 'bone', 0.66)
            cv.px(CX + lx + round(fl * 0.6), cy + 13, 'steel', 0.4)
        cv.oval(CX, cy + 1, 10, 6, 'bone', 0.78)
        cv.next()
        cv.seg((CX + hx * 0.6, cy - 2), (CX + hx, cy - 8), 3.4, 3.0, 'bone', 0.78)
        cv.oval(CX + hx + (2 if d == 'side' else 0), cy - 10, 4, 3.4, 'bone', 0.82)
        for k in range(5):
            cv.px(CX + hx - 3 + k * 0.4, cy - 13 + k * 2, 'pink', 0.7, emit=True)
            cv.px(CX + hx - 2 + k * 0.4, cy - 13 + k * 2, 'pink', 0.6, emit=True)
        cv.seg((CX - 9, cy), (CX - 13, cy + 6 + fl), 1.8, 1.2, 'pink', 0.66)
        if d != 'back':
            cv.color(CX + hx + (4 if d == 'side' else -2), cy - 11, '#14122a')
            if d == 'front':
                cv.color(CX + hx + 2, cy - 11, '#14122a')
    elif S['kind'] == 'shroom':
        # the Mushroom Librarian: tall stalk, broad spotted cap, spectacles
        cy = 20 + bob * 0.4
        cv.blob([(CX - 5, cy + 8), (CX + 5, cy + 8), (CX + 7, 62), (CX - 7, 62)], 'bone', 0.62)
        cv.next()
        cv.seg((CX - 5, cy + 18), (CX - 10, cy + 28 + bob), 1.6, 1.2, 'bone', 0.55)
        cv.seg((CX + 5, cy + 18), (CX + 10, cy + 26 - bob), 1.6, 1.2, 'bone', 0.55)
        cv.blob([(CX + 8, cy + 22 - bob), (CX + 14, cy + 22 - bob), (CX + 14, cy + 30 - bob), (CX + 8, cy + 30 - bob)], 'violet', 0.42)
        cv.next()
        cv.put(cv.mask_ellipse(CX, cy + 6, 19, 12) & cv.mask_rect(0, 0, FW, cy + 8), 'pink', 0.5)
        cv.next()
        for (sx, sy, r) in ((-9, 0, 2.2), (2, -3, 2.6), (11, 2, 1.8), (-3, 4, 1.4)):
            cv.oval(CX + sx, cy + sy, r, r * 0.8, 'bone', 0.85, emit=True)
        for x in range(int(CX - 18), int(CX + 19), 3):
            cv.px(x, cy + 8, 'teal', 0.6 + 0.3 * ((i + x) % 2), emit=True)
        if d != 'back':
            ex = 2 if d == 'side' else 0
            for k in (-3, 3):
                cv.oval(CX + k + ex, cy + 13, 2, 2, 'warm', 0.7)
                cv.color(CX + k + ex, cy + 13, '#14122a')
    else:
        # KITE: a little survey drone: ring, lens, fins
        cy = 26 + bob
        cv.oval(CX, cy, 8, 8, 'steel', 0.55)
        cv.oval(CX, cy, 5.5, 5.5, 'steel', 0.3)
        lx = CX + (3 if d == 'side' else 0)
        if d != 'back':
            cv.oval(lx, cy, 3.4, 3.4, 'teal', 0.7, emit=True)
            cv.oval(lx + 0.6, cy - 0.6, 1.4, 1.4, 'teal', 1.0, emit=True)
        else:
            cv.oval(CX, cy, 3, 3, 'steel', 0.45)
            cv.px(CX, cy, 'pink', 0.9, emit=True)
        fl = math.sin(t * 2) * 1.2
        for side in (-1, 1):
            if d == 'side' and side == 1:
                continue
            cv.blob([(CX + side * 7, cy - 2), (CX + side * 14, cy - 5 + fl), (CX + side * 13, cy + 1 + fl), (CX + side * 7, cy + 2)], 'violet', 0.5)
        cv.seg((CX, cy + 8), (CX, cy + 12), 1.2, 1.0, 'steel', 0.5)
        cv.px(CX, cy + 13, 'teal', 0.9, emit=True)
        cv.px(CX, cy - 10, 'pink', 0.9 if i % 2 else 0.5, emit=True)
        cv.seg((CX, cy - 8), (CX, cy - 10), 1, 1, 'steel', 0.5)
    cv.auto_shade(0.12, 0.12)
    return cv


# --------------------------------------------------------------------------- the cast

def m(name, lvl):
    return (name, lvl)


CAST = {
    # the envoys
    'varga': dict(skin=m('skin', 0.66), hair=m('steel', 0.3), coat=m('steel', 0.42), under=m('bone', 0.45), pants=m('steel', 0.28), shoe=m('space', 0.3), long=True, hairStyle='slick', scarf=m('blue', 0.45), cigarette=True, hold='cigarette', eye='#14122a', height=1.02, belt=m('wood', 0.3)),
    'halloran': dict(skin=m('skindk', 0.55), hair=m('wood', 0.3), coat=m('wood', 0.45), pants=m('steel', 0.32), shoe=m('wood', 0.25), helmet=m('warm', 0.72), visorglow='#ff7cc8', long=True, scarf=m('pink', 0.45), glove=m('wood', 0.32), sleeve=m('wood', 0.4), height=1.05, build=1.12, belt=m('warm', 0.4)),
    'quill': dict(skin=m('skin', 0.72), hair=m('bone', 0.78), coat=m('space', 0.45), pants=m('space', 0.4), shoe=m('steel', 0.3), hairStyle='wild', pauldrons=m('warm', 0.6), sword=True, eye='#e04aae', eyeshine=True, glove=m('steel', 0.4), belt=m('warm', 0.5), height=0.98, sleeve=m('steel', 0.36)),
    'oru': dict(skin=m('moss', 0.55), hair=m('moss', 0.4), coat=m('moss', 0.36), pants=m('moss', 0.3), shoe=m('moss', 0.25), frog=True, hood=m('teal', 0.38), antlers=m('bone', 0.6), robe=True, hold='staff', crystal='teal', glove=m('moss', 0.55), height=0.88, build=1.1),
    'lumen': dict(kind='jelly', floats=True),
    'kite': dict(kind='drone', floats=True),
    # the crew
    'ilse': dict(skin=m('skin', 0.7), hair=m('bone', 0.72), coat=m('blue', 0.32), pants=m('space', 0.45), shoe=m('space', 0.25), long=True, hairStyle='bob', eye='#142a7a', belt=m('violet', 0.6)),
    'bram': dict(skin=m('skindk', 0.62), hair=m('space', 0.3), coat=m('warm', 0.46), pants=m('wood', 0.35), shoe=m('wood', 0.2), hairStyle='crop', beard=True, goggles=True, tools=True, build=1.2, height=1.04, under=m('wood', 0.5)),
    'tamsin': dict(skin=m('skin', 0.62), hair=m('violet', 0.38), coat=m('violet', 0.46), pants=m('space', 0.45), shoe=m('space', 0.25), hairStyle='braid', glasses=True, hold='tablet', long=True),
    'dov': dict(skin=m('skin', 0.6), hair=m('wood', 0.45), coat=m('steel', 0.4), pants=m('steel', 0.3), shoe=m('space', 0.25), hairStyle='bald', beard=True, apron=m('bone', 0.66), build=1.3, height=0.94),
    'nim': dict(skin=m('moss', 0.6), hair=m('moss', 0.5), coat=m('teal', 0.42), pants=m('moss', 0.3), shoe=m('wood', 0.25), frog=True, apron=m('wood', 0.55), height=0.84, build=0.96),
    # Zib the electric frog, little Pip
    'zib': dict(skin=m('moss', 0.62), hair=m('moss', 0.5), coat=m('teal', 0.5), pants=m('moss', 0.36), shoe=m('moss', 0.3), frog=True, crystal='teal', glove=m('teal', 0.7), height=0.66, build=0.9),
    'pip': dict(skin=m('skin', 0.66), hair=m('warm', 0.55), coat=m('wood', 0.5), pants=m('steel', 0.4), shoe=m('wood', 0.25), hairStyle='wild', eye='#142a7a', height=0.74, build=0.9, under=m('bone', 0.5)),
    'planet': dict(kind='planet', floats=True),
    'fluffy': dict(kind='fluffy', floats=True),
    'shroom': dict(kind='shroom', floats=True),
    'pell': dict(skin=m('skin', 0.56), hair=m('pink', 0.62), coat=m('space', 0.4), pants=m('space', 0.35), shoe=m('space', 0.2), hairStyle='crop', visor=True, build=1.08, belt=m('pink', 0.5), under=m('steel', 0.4)),
}

OUTLINE = '#08061a'


def frame(who, d, anim, i, n):
    S = CAST[who]
    blink = anim == 'idle' and i == 3
    if S.get('floats'):
        cv = floater(S, d, pose(anim, i, n), i, anim)
    else:
        cv = humanoid(S, d, pose(anim, i, n), blink)
    img = render(cv, [], ambient=1.0, dither=0.25)
    return outline(img, OUTLINE)


def build(who):
    frames, tags, durs = [], [], []
    for d in DIRS:
        for anim, n, ms in ANIMS:
            start = len(frames)
            for i in range(n):
                frames.append(frame(who, d, anim, i, n))
                durs.append(ms)
            tags.append((f'{anim}_{d}', start, len(frames) - 1))
    cols = 8
    rows = math.ceil(len(frames) / cols)
    sheet = blank(cols * FW, rows * FH)
    meta_frames = []
    for k, f in enumerate(frames):
        x, y = (k % cols) * FW, (k // cols) * FH
        sheet[y:y + FH, x:x + FW] = f
        meta_frames.append({'frame': {'x': x, 'y': y, 'w': FW, 'h': FH}, 'duration': durs[k]})
    os.makedirs(OUT, exist_ok=True)
    os.makedirs(SRC, exist_ok=True)
    save_png(sheet, f'{OUT}/{who}.png')
    meta = {
        'frames': meta_frames,
        'meta': {'image': f'{who}.png', 'size': {'w': sheet.shape[1], 'h': sheet.shape[0]}, 'frameSize': {'w': FW, 'h': FH}, 'foot': [CX, FOOT],
                 'frameTags': [{'name': t, 'from': a, 'to': b, 'direction': 'forward'} for t, a, b in tags], 'floats': bool(CAST[who].get('floats'))},
    }
    json.dump(meta, open(f'{OUT}/{who}.json', 'w'))
    write_ase(f'{SRC}/{who}.ase', FW, FH, [('body', 'normal', 255, True)], [[f] for f in frames], tags, durs)
    return sheet


if __name__ == '__main__':
    names = sys.argv[1:] or list(CAST)
    for w in names:
        build(w)
        print(w)
