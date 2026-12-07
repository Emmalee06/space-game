"""
Minimal Aseprite (.ase/.aseprite) writer: RGBA sprites with named layers,
frames and animation tags. Spec: https://github.com/aseprite/aseprite/blob/main/docs/ase-file-specs.md

Used so every exported PNG has an editable, layered source file that opens
in Aseprite (and LibreSprite / Pixelorama, which import .ase).
"""
import struct
import zlib

import numpy as np

BLEND = {'normal': 0, 'multiply': 1, 'screen': 2, 'addition': 16}


def _string(s):
    b = s.encode('utf-8')
    return struct.pack('<H', len(b)) + b


def _chunk(kind, data):
    return struct.pack('<IH', len(data) + 6, kind) + data


def write_ase(path, width, height, layers, frames, tags=(), durations=None):
    """
    layers: list of (name, blend, opacity 0..255, visible)
    frames: list of frames; each frame is a list (one per layer) of RGBA uint8
            arrays (height x width x 4) or None for an empty cel.
    tags:   list of (name, from_frame, to_frame)
    """
    out_frames = []
    for fi, cels in enumerate(frames):
        chunks = []
        if fi == 0:
            # sRGB colour profile
            chunks.append(_chunk(0x2007, struct.pack('<HHI', 1, 0, 0) + b'\0' * 8))
            for name, blend, opacity, visible in layers:
                flags = (1 if visible else 0) | 2
                data = struct.pack('<HHHHHHB', flags, 0, 0, 0, 0, BLEND.get(blend, 0), opacity) + b'\0' * 3 + _string(name)
                chunks.append(_chunk(0x2004, data))
            if tags:
                data = struct.pack('<H', len(tags)) + b'\0' * 8
                for name, a, b in tags:
                    data += struct.pack('<HHBH', a, b, 0, 0) + b'\0' * 6 + b'\0\0\0' + b'\0' + _string(name)
                chunks.append(_chunk(0x2018, data))
        for li, img in enumerate(cels):
            if img is None:
                continue
            img = np.ascontiguousarray(img, dtype=np.uint8)
            ys, xs = np.nonzero(img[:, :, 3])
            if len(xs) == 0:
                continue
            x0, x1, y0, y1 = xs.min(), xs.max() + 1, ys.min(), ys.max() + 1
            crop = np.ascontiguousarray(img[y0:y1, x0:x1])
            data = struct.pack('<HhhBHh', li, int(x0), int(y0), 255, 2, 0) + b'\0' * 5
            data += struct.pack('<HH', int(x1 - x0), int(y1 - y0)) + zlib.compress(crop.tobytes(), 9)
            chunks.append(_chunk(0x2005, data))
        body = b''.join(chunks)
        dur = (durations[fi] if durations else 100)
        head = struct.pack('<IHHH', len(body) + 16, 0xF1FA, min(len(chunks), 0xFFFF), dur) + b'\0\0' + struct.pack('<I', len(chunks))
        out_frames.append(head + body)
    frames_bytes = b''.join(out_frames)
    header = struct.pack('<IHHHHHIHII', 128 + len(frames_bytes), 0xA5E0, len(frames), width, height, 32, 1, 100, 0, 0)
    header += struct.pack('<B3sHBBhhHH', 0, b'\0\0\0', 0, 1, 1, 0, 0, 16, 16) + b'\0' * 84
    assert len(header) == 128, len(header)
    with open(path, 'wb') as f:
        f.write(header + frames_bytes)
