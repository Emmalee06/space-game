"""
ELYSIUM palette.

Built outward from the palette card: Phlox #CAA9F3, Verbena #B37AD4,
Periwinkle #7997E6, Atlantis #206ABC, Phthalo Blue #0E155E. Every material
is a hue-shifted ramp (shadows lean violet/indigo, lights lean lilac/white),
so surfaces in light and shadow stay inside the card's family. Teal, pink
and moss are the bioluminescent accents from the references (jellyfish,
crystal cave, overgrown ruins); warm is used sparingly for lamps and skin.
"""

CARD = {'phlox': '#caa9f3', 'verbena': '#b37ad4', 'periwinkle': '#7997e6', 'atlantis': '#206abc', 'phthalo': '#0e155e'}

RAMPS = {
    # cool lavender-steel: walls, hull plating, machinery
    'steel': ['#05061a', '#0a0c26', '#11153a', '#191f4c', '#232a5e', '#313872', '#434b88', '#5a629e', '#7880b8', '#9ea4d2', '#c8caea'],
    # verbena / phlox: trims, banners, upholstery
    'violet': ['#0c0824', '#1c1042', '#2e1a60', '#46287e', '#62389c', '#8452b8', '#b37ad4', '#caa9f3', '#e4d2fa', '#f8f0ff'],
    # atlantis / periwinkle: glass, screens, cool light
    'blue': ['#050824', '#0e155e', '#142a7a', '#1c4898', '#206abc', '#4a86d4', '#7997e6', '#a6b8f2', '#d6e0ff', '#f4f6ff'],
    # bioluminescent teal: crystals, holograms, water
    'teal': ['#03121c', '#062a34', '#0a4450', '#0f6670', '#178c8e', '#2ab4a8', '#55dcc6', '#9af2e0', '#dcfff6'],
    # crystal pink / magenta
    'pink': ['#14051e', '#320a3a', '#561454', '#842070', '#b42e90', '#e04aae', '#ff7cc8', '#ffb4e0', '#ffe6f4'],
    # overgrowth: moss and leaves, leaning teal
    'moss': ['#030f10', '#08201e', '#0e3230', '#154838', '#1e6040', '#2c7c48', '#48a056', '#7ac66c', '#b8e696'],
    # warm lamp / brass / skin light (used sparingly)
    'warm': ['#1a0a1e', '#36142a', '#5c2232', '#8a3a3a', '#b8583e', '#e0844a', '#f6b468', '#ffe0a0', '#fff6dc'],
    # aged wood / leather, violet-brown
    'wood': ['#0e0818', '#1e1024', '#301a30', '#46263a', '#5e3640', '#7a4a48', '#9a6656', '#c08c72'],
    # skin, light and deep, shadows leaning violet
    'skin': ['#1e1024', '#3a1e36', '#5e3444', '#8a5258', '#b8786e', '#dca08a', '#f2c6aa', '#ffe6d2'],
    'skindk': ['#120a1a', '#24142a', '#3a2232', '#56323c', '#744846', '#94604e', '#b47e62', '#d2a07e'],
    # bone / white hair, cool
    'bone': ['#141230', '#2a2850', '#4a4a78', '#7676a4', '#a6a6cc', '#d0d0ea', '#f0f0fc', '#ffffff'],
    # deep space
    'space': ['#020310', '#05061a', '#080a28', '#0c1040', '#0e155e', '#18247a', '#26389a'],
}

FLAT = sorted({c for r in RAMPS.values() for c in r})


def rgb(h):
    h = h.lstrip('#')
    return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16))
