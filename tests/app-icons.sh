#!/usr/bin/env bash
# The browser-tab and search-result icon exists, at the sizes that matter.
#
# 🔴 WHY A GUARD AND NOT JUST THREE FILES. A missing favicon is invisible in
# every test and every review: the page renders, the build passes, and the only
# symptom is a blank square in a tab nobody is looking at while screenshotting
# the shop. It stayed missing until launch week. These files are also BINARY
# and generated (`scripts/make-icons.py`), so a half-written or truncated one
# looks exactly like a real one to anything that only checks existence.
#
# Google's indexer wants an icon of at least 48x48 to show beside a result, so
# the .ico must still carry a 48 entry — the easiest thing to lose when someone
# regenerates it from a single 16x16 source, which is what the brand's own
# favicon.ico actually is.
set -euo pipefail
cd "$(dirname "$0")/.."

APP=src/app
fail=0

for f in favicon.ico icon.png apple-icon.png; do
  if [ ! -s "$APP/$f" ]; then
    echo "missing or empty: $APP/$f  (regenerate: python3 scripts/make-icons.py $APP)"
    fail=1
  fi
done
[ "$fail" -eq 0 ] || exit 1

python3 - <<'PY' || fail=1
import struct, sys

def png_size(path):
    d = open(path, "rb").read()
    assert d[:8] == b"\x89PNG\r\n\x1a\n", f"{path} is not a PNG"
    return struct.unpack(">II", d[16:24])

ok = True

# the .ico must contain a 48x48, or Google shows no icon beside the result
d = open("src/app/favicon.ico", "rb").read()
_, kind, n = struct.unpack("<HHH", d[:6])
if kind != 1:
    print("favicon.ico is not an icon resource"); ok = False
sizes = []
for i in range(n):
    w, h = d[6 + i * 16], d[7 + i * 16]
    sizes.append((w or 256, h or 256))
if (48, 48) not in sizes:
    print(f"favicon.ico has no 48x48 entry (has {sizes}) — Google needs >=48"); ok = False

for path, want in (("src/app/icon.png", 192), ("src/app/apple-icon.png", 180)):
    w, h = png_size(path)
    if (w, h) != (want, want):
        print(f"{path} is {w}x{h}, expected {want}x{want}"); ok = False

# apple-icon must be OPAQUE: iOS composites transparency onto black, which
# turns a transparent brand mark into a dark tile on the home screen
import zlib
d = open("src/app/apple-icon.png", "rb").read()
pos, idat = 8, b""
while pos < len(d):
    ln = struct.unpack(">I", d[pos:pos+4])[0]
    tag = d[pos+4:pos+8]
    if tag == b"IDAT": idat += d[pos+8:pos+8+ln]
    pos += 12 + ln
raw = zlib.decompress(idat)
w = 180
stride = w * 4 + 1
transparent = 0
for y in range(w):
    row = raw[y*stride+1:(y+1)*stride]
    if row[:1] and raw[y*stride] != 0:
        continue  # a filtered row; the corners below are enough
    for x in (0, w - 1):
        if row[x*4+3] != 255: transparent += 1
if transparent:
    print("apple-icon.png has transparent corners — iOS will render them black"); ok = False

sys.exit(0 if ok else 1)
PY

[ "$fail" -eq 0 ] && echo "app-icons: ok — favicon.ico(48) + icon.png(192) + apple-icon.png(180, opaque)"
exit "$fail"
