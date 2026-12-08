"""
Enza Home app icons, generated from the brand's own favicon geometry.

The official mark (decoded from enzahome.com.tr's favicon.ico) is a bracket
pair in brand blue on a transparent ground, full-bleed. In sixteenths of the
canvas: bar thickness 3, arm length 6, stem thickness 3. Every edge lands on a
sixteenth, so the shape is reproduced exactly rather than traced.

Stdlib only: the mark is axis-aligned rectangles, so the rasteriser is a
coverage test, and PNG/ICO are written by hand. No dependency, no antialiasing
guesswork on straight edges.
"""
import struct, zlib

BLUE = (0x41, 0x97, 0xC8)   # measured off the official icon
WHITE = (0xFF, 0xFF, 0xFF)

# the mark in a 16x16 unit square, as (x0, y0, x1, y1) rectangles
MARK = [
    (0, 0, 6, 3),    (0, 3, 3, 13),   (0, 13, 6, 16),    # left  [
    (10, 0, 16, 3),  (13, 3, 16, 13), (10, 13, 16, 16),  # right ]
]

def coverage(px, py, size, margin):
    """
    How much of pixel (px,py) the mark covers, by 4x4 supersampling.

    `margin` is the fraction of the canvas left clear on each side, so the
    WHOLE mark is scaled into the middle. (Scaling the sample window instead
    crops the mark to its centre and leaves four thin slivers — which is what
    the first version of this did.)
    """
    hits = 0
    m = margin * size
    draw = size - 2 * m
    for sy in range(4):
        for sx in range(4):
            # pixel -> canvas -> the mark's own 16-unit space
            u = ((px + (sx + 0.5) / 4) - m) / draw * 16
            v = ((py + (sy + 0.5) / 4) - m) / draw * 16
            if any(x0 <= u < x1 and y0 <= v < y1 for x0, y0, x1, y1 in MARK):
                hits += 1
    return hits / 16

def render(size, bg=None, margin=0.0):
    """RGBA rows. bg=None leaves the ground transparent, as the brand's is."""
    rows = []
    for y in range(size):
        row = bytearray()
        for x in range(size):
            a = coverage(x, y, size, margin)
            if bg is None:
                row += bytes(BLUE) + bytes([round(a * 255)])
            else:
                row += bytes(round(bg[i] + (BLUE[i] - bg[i]) * a) for i in range(3)) + b"\xff"
        rows.append(bytes(row))
    return rows

def png(size, rows):
    raw = b"".join(b"\x00" + r for r in rows)
    def chunk(tag, data):
        c = tag + data
        return struct.pack(">I", len(data)) + c + struct.pack(">I", zlib.crc32(c))
    return (b"\x89PNG\r\n\x1a\n"
            + chunk(b"IHDR", struct.pack(">IIBBBBB", size, size, 8, 6, 0, 0, 0))
            + chunk(b"IDAT", zlib.compress(raw, 9))
            + chunk(b"IEND", b""))

def ico(entries):
    """entries: [(size, png_bytes)] — PNG-in-ICO, read by every current browser."""
    head = struct.pack("<HHH", 0, 1, len(entries))
    off = 6 + 16 * len(entries)
    dirs, blobs = b"", b""
    for size, blob in entries:
        dirs += struct.pack("<BBBBHHII", size if size < 256 else 0, size if size < 256 else 0,
                            0, 0, 1, 32, len(blob), off)
        off += len(blob)
        blobs += blob
    return head + dirs + blobs

import sys
out = sys.argv[1].rstrip("/")

# favicon.ico — 16/32/48. 48 is the size Google's indexer wants to find.
ico_sizes = [(s, png(s, render(s))) for s in (16, 32, 48)]
open(f"{out}/favicon.ico", "wb").write(ico(ico_sizes))

# icon.png — 192, for Android home screens and high-DPI tabs
open(f"{out}/icon.png", "wb").write(png(192, render(192)))

# apple-icon.png — 180, OPAQUE and inset: iOS composites transparency onto
# black and rounds the corners, which would both darken the mark and clip its
# tips. So it gets a white ground and breathing room instead of full bleed.
open(f"{out}/apple-icon.png", "wb").write(png(180, render(180, bg=WHITE, margin=0.16)))

for n in ("favicon.ico", "icon.png", "apple-icon.png"):
    import os
    print(f"{n:16} {os.path.getsize(f'{out}/{n}'):>6} B")
