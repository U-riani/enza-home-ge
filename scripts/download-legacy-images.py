"""Local, resumable image migration. Never loads API credentials or writes a DB."""
import argparse
import hashlib
import io
import json
import re
import time
from collections import Counter
from pathlib import Path
from urllib.parse import urlsplit
from urllib.request import Request, build_opener, HTTPRedirectHandler
from urllib.error import HTTPError, URLError

DEFAULT_HOST = "akn-enza.a-cdn.akinoncloud.com"
MAX_BYTES = 30 * 1024 * 1024
MAX_PIXELS = 40_000_000
FORMATS = {"JPEG": "jpg", "PNG": "png", "WEBP": "webp", "GIF": "gif"}

def sha(data):
    return hashlib.sha256(data).hexdigest()

def load_manifest(folder):
    report = json.loads((folder / "migration-report.json").read_text(encoding="utf-8"))
    raw = (folder / "image-manifest.json").read_bytes()
    if report["sha256"]["image-manifest.json"] != sha(raw):
        raise ValueError("Manifest hash mismatch; use the original verified export")
    manifest = json.loads(raw)
    if len(manifest["entries"]) != report["image_entries"]:
        raise ValueError("Manifest count mismatch")
    paths = set()
    for entry in manifest["entries"]:
        sku, pos = entry["sku"], entry["position"]
        if not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9_-]{0,100}", sku) or re.fullmatch(r"CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9]", sku, re.I):
            raise ValueError("Unsafe SKU in manifest")
        if type(pos) is not int or pos < 1:
            raise ValueError("Invalid image position")
        expected = f"{sku}/{sku}_{pos:02d}.webp"
        if entry["planned_path"] != expected or expected.lower() in paths:
            raise ValueError("Missing or duplicate planned image path")
        paths.add(expected.lower())
    return manifest["entries"], sha(raw)

def source_host(url):
    parsed = urlsplit(url)
    if parsed.scheme != "https" or not parsed.hostname or parsed.username or parsed.password or parsed.port not in (None, 443):
        raise ValueError("Only HTTPS image URLs without credentials are supported")
    return parsed.hostname.lower()

class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None

def fetch_image(url, allowed):
    if source_host(url) not in allowed:
        raise ValueError("Source host not approved")
    opener = build_opener(NoRedirect())
    req = Request(url, headers={"User-Agent": "EnzaCatalogueMigration/1.0", "Accept": "image/*"}, method="GET")
    for attempt in range(3):
        try:
            with opener.open(req, timeout=30) as response:
                content = response.read(MAX_BYTES + 1)
                if not content or len(content) > MAX_BYTES:
                    raise ValueError("Empty or oversized image")
                return content
        except HTTPError as e:
            # Stop on rate limiting; do not bypass CDN restrictions.
            if e.code == 429 or e.code < 500 or attempt == 2:
                raise
        except (URLError, TimeoutError):
            if attempt == 2:
                raise
        time.sleep(2 ** attempt)
    raise RuntimeError("Image request failed")

def atomic_write(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_name(path.name + ".part")
    temporary.write_bytes(data)
    temporary.replace(path)

def convert_image(raw):
    from PIL import Image, ImageOps
    Image.MAX_IMAGE_PIXELS = MAX_PIXELS
    with Image.open(io.BytesIO(raw)) as img:
        fmt = img.format
        if fmt not in FORMATS or img.width * img.height > MAX_PIXELS:
            raise ValueError("Unsupported image format or dimensions")
        if getattr(img, "n_frames", 1) != 1:
            raise ValueError("Animated media requires manual review")
        img.verify()
    with Image.open(io.BytesIO(raw)) as img:
        img = ImageOps.exif_transpose(img)
        img.thumbnail((2000, 2000), Image.Resampling.LANCZOS)
        img = img.convert("RGBA" if "A" in img.getbands() or "transparency" in img.info else "RGB")
        output = io.BytesIO()
        img.save(output, format="WEBP", quality=85, method=4)
        return output.getvalue(), FORMATS[fmt], img.width, img.height

def process_entry(folder, entry, manifest_hash, allowed):
    rel = Path(entry["planned_path"])
    target = folder / "images" / rel
    receipt_path = folder / "image-receipts" / rel.with_suffix(".json")
    if receipt_path.exists():
        try:
            receipt = json.loads(receipt_path.read_text(encoding="utf-8"))
            ext = receipt["original_extension"]
            original = folder / "original-images" / rel.with_suffix("." + ext)
            if (ext in FORMATS.values() and receipt["manifest_sha256"] == manifest_hash
                    and target.is_file() and original.is_file()
                    and sha(target.read_bytes()) == receipt["webp_sha256"]
                    and sha(original.read_bytes()) == receipt["original_sha256"]):
                return "reused", receipt
        except (OSError, ValueError, KeyError, TypeError):
            pass
    raw = fetch_image(entry["source_url"], allowed)
    webp, ext, width, height = convert_image(raw)
    original = folder / "original-images" / rel.with_suffix("." + ext)
    atomic_write(original, raw)
    atomic_write(target, webp)
    receipt = {"manifest_sha256": manifest_hash, "planned_path": entry["planned_path"],
               "original_extension": ext, "original_sha256": sha(raw), "webp_sha256": sha(webp),
               "original_bytes": len(raw), "webp_bytes": len(webp), "width": width, "height": height}
    atomic_write(receipt_path, (json.dumps(receipt, indent=2) + "\n").encode())
    return "downloaded", receipt

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("catalogue", help="Export folder name, e.g. catalogue-01")
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--inspect", action="store_true")
    mode.add_argument("--limit", type=int, help="Process first N manifest entries")
    mode.add_argument("--all", action="store_true")
    parser.add_argument("--authorized", action="store_true", help="Confirm authorization to copy these assets")
    parser.add_argument("--allow-host", action="append", default=[], help="Additional verified image hostname (repeatable)")
    args = parser.parse_args()
    if not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9_-]{0,60}", args.catalogue):
        parser.error("Invalid export folder name")
    folder = Path("legacy-exports") / args.catalogue
    entries, manifest_hash = load_manifest(folder)
    hosts = Counter(source_host(e["source_url"]) for e in entries)
    print("Manifest verified:", len(entries), "planned images")
    for host, count in hosts.most_common():
        print(f"{host}: {count}")
    if args.inspect:
        return 0
    if not args.authorized:
        parser.error("Confirm image reuse authorization using --authorized")
    if args.limit is not None and args.limit < 1:
        parser.error("--limit must be positive")
    from PIL import Image, features
    if not features.check("webp"):
        raise RuntimeError("Pillow lacks WebP support")
    allowed = {DEFAULT_HOST, *(host.lower() for host in args.allow_host)}
    selected = entries if args.all else entries[:args.limit]
    unknown = {source_host(e["source_url"]) for e in selected} - allowed
    if unknown:
        raise ValueError("Review additional image hosts and explicitly approve: " + ", ".join(sorted(unknown)))
    counts = Counter()
    errors = []
    total_original = total_webp = 0
    for i, entry in enumerate(selected, 1):
        try:
            status, receipt = process_entry(folder, entry, manifest_hash, allowed)
            counts[status] += 1
            total_original += receipt["original_bytes"]
            total_webp += receipt["webp_bytes"]
            if status == "downloaded":
                time.sleep(0.25)
        except Exception as e:
            counts["failed"] += 1
            reason = f"HTTP {e.code}" if isinstance(e, HTTPError) else type(e).__name__
            errors.append({"planned_path": entry["planned_path"], "reason": reason})
            print("Failed:", entry["planned_path"], reason, flush=True)
            if isinstance(e, HTTPError) and e.code == 429:
                print("Rate limited; stopping. Retry later without increasing request rate.")
                break
        if i % 25 == 0 or i == len(selected):
            print(f"{i}/{len(selected)} | downloaded={counts['downloaded']} reused={counts['reused']} failed={counts['failed']}", flush=True)
    report = {"manifest_sha256": manifest_hash, "total_manifest": len(entries), "selected": len(selected),
              "downloaded": counts["downloaded"], "reused": counts["reused"], "failed": counts["failed"],
              "not_attempted": len(selected) - sum(counts.values()), "original_bytes": total_original,
              "webp_bytes": total_webp, "failures": errors,
              "complete": counts["downloaded"] + counts["reused"] == len(entries)}
    atomic_write(folder / "image-download-report.json", (json.dumps(report, indent=2) + "\n").encode())
    print(json.dumps({k:v for k,v in report.items() if k != "failures"}, indent=2))
    return 0 if not counts["failed"] and not report["not_attempted"] else 1

if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except (ValueError, OSError, KeyError, ImportError, RuntimeError) as e:
        raise SystemExit(str(e))
