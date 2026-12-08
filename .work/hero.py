# -*- coding: utf-8 -*-
"""Downloads each reference hero slide and samples the backdrop behind its
campaign lockup, so the Georgian overlay panel can be tinted to match."""
import io, json, urllib.request
from collections import Counter
from PIL import Image

SLIDES = [
 ("main",      "cms/2026/09/03/90fced82-979c-424b-a4fe-b779f65bafe5.jpg", "cms/2026/09/03/13062309-34b3-4c3f-b417-b19c0c22bc8d.jpg"),
 ("student",   "cms/2026/09/03/8b79d6a5-f115-4e62-9fdb-c4c536a07f4b.jpg", "cms/2026/09/03/d65ea9c6-a023-4418-a942-0bc7a5c253d1.jpg"),
 ("fitflex-m", "cms/2026/09/03/f38cdbf1-5e20-449c-a9a1-fba8dc64ca76.gif", "cms/2026/09/03/91197bf1-e0aa-4ba7-9fda-01c72007c6ec.gif"),
 ("marsana",   "cms/2026/09/03/21ca0e8d-53d3-4086-82d8-9a2066fcd8ef.gif", "cms/2026/09/03/48da3977-b429-4c10-b2a5-9f05c98fd65f.gif"),
 ("perge",     "cms/2026/09/03/4ecc8ed9-cad0-4c86-842c-4a141e1e600f.gif", "cms/2026/09/03/828822b8-92f1-4e9d-93b8-c8aa20ac4233.gif"),
 ("novas",     "cms/2026/09/03/a68d8612-8b3c-4468-897b-d110d29c3719.gif", "cms/2026/09/03/ad642a84-b3bf-4fc6-8b58-3fd33b30f2d0.gif"),
 ("autumn",    "cms/2026/09/03/418968a2-176f-4c00-8518-c8e23a85f341.gif", "cms/2026/09/03/5c6c8a71-71e6-45ce-a58a-41c1efe422b7.gif"),
 ("bedroom",   "cms/2026/09/03/5f2dbe17-3b4f-42ca-888f-cd61dcc1eb63.jpg", "cms/2026/09/03/aba9d7b8-95e3-40e7-878b-3f5ec8734bcf.jpg"),
 ("corner",    "cms/2026/09/03/3a65946b-38ef-4ae0-86f7-9da22336336b.jpg", "cms/2026/09/03/7868494f-50c1-4c8f-8abd-36aafe2c1870.jpg"),
 ("balcony",   "cms/2026/09/03/80b3e487-44da-4fc3-a4a3-fa4f3978f1c7.jpg", "cms/2026/09/03/6dc72ada-ac8b-4e1a-9c46-27749161fa5b.jpg"),
 ("kalinsta",  "cms/2026/09/03/3577c82d-e143-4825-a0a9-6c2d267ab044.jpg", "cms/2026/09/03/4c2c53c3-acbc-45c0-9d00-d43f959bb1e8.jpg"),
 ("fitflex",   "cms/2026/06/09/733a7666-7dbc-4ac7-83c5-acd48f5b19fa.jpg", "cms/2026/06/09/6bd123c3-882c-4a29-9f56-745cb4389660.jpg"),
]
BASE = "https://akn-enza.a-cdn.akinoncloud.com/"

def load(path):
    with urllib.request.urlopen(BASE + path) as r:
        im = Image.open(io.BytesIO(r.read()))
        im.seek(0)
        return im.convert("RGB")

def dominant(im, box):
    """Most common colour in a region, quantised — the lockup's backdrop."""
    crop = im.crop(box).resize((60, 60))
    q = crop.quantize(colors=8).convert("RGB")
    return Counter(q.getdata()).most_common(1)[0][0]

def luminance(c):
    r, g, b = [v / 255 for v in c]
    return 0.2126 * r + 0.7152 * g + 0.0722 * b

out = []
for name, desktop, mobile in SLIDES:
    im = load(desktop)
    w, h = im.size
    # sample the right quarter and the left quarter; the lockup lives in one of them
    right = dominant(im, (int(w * 0.76), int(h * 0.15), int(w * 0.99), int(h * 0.85)))
    left  = dominant(im, (int(w * 0.02), int(h * 0.15), int(w * 0.26), int(h * 0.85)))
    out.append({
        "id": name, "w": w, "h": h,
        "right": "#%02x%02x%02x" % right, "rightLum": round(luminance(right), 3),
        "left": "#%02x%02x%02x" % left, "leftLum": round(luminance(left), 3),
        "desktop": BASE + desktop, "mobile": BASE + mobile,
    })
    print(f"{name:10s} {w}x{h}  right {out[-1]['right']} (L{out[-1]['rightLum']})  left {out[-1]['left']} (L{out[-1]['leftLum']})")

json.dump(out, open(".work/hero_slides.json", "w"), ensure_ascii=False, indent=1)
