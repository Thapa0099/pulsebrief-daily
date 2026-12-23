#!/usr/bin/env python3
import json, os
from pathlib import Path
from PIL import Image, ImageOps

ROOT = Path("/workspace/pulsebrief-daily")
IMG_DIR = ROOT / "assets" / "images"
OPT_DIR = IMG_DIR / "opt"
OPT_DIR.mkdir(parents=True, exist_ok=True)

TARGET_WIDTHS = [480, 800, 1200]
manifest = {}
orig_bytes = 0
opt_bytes = 0
count = 0

for p in sorted(IMG_DIR.iterdir()):
    if not p.is_file():
        continue
    if p.suffix.lower() not in (".jpg", ".jpeg", ".png", ".webp"):
        continue
    if p.name in ("logo.png", "og-default.png", "favicon.png"):
        continue
    rel = f"assets/images/{p.name}"
    orig_bytes += p.stat().st_size
    try:
        with Image.open(p) as im:
            im = ImageOps.exif_transpose(im)
            w, h = im.size
            if im.mode not in ("RGB", "RGBA"):
                im = im.convert("RGB")
            variants = []
            for tw in TARGET_WIDTHS:
                if w <= tw and variants:
                    continue
                nw = min(w, tw)
                nh = max(1, round(h * (nw / w)))
                out_name = f"{p.stem}-{nw}w.webp"
                out_path = OPT_DIR / out_name
                if not out_path.exists():
                    resized = im.resize((nw, nh), Image.Resampling.LANCZOS) if nw < w else im
                    q = 76 if nw <= 480 else (80 if nw <= 800 else 82)
                    resized.save(out_path, "WEBP", quality=q, method=6)
                opt_bytes += out_path.stat().st_size
                variants.append({"w": nw, "h": nh, "path": f"assets/images/opt/{out_name}"})
            manifest[rel] = {"width": w, "height": h, "variants": variants}
            count += 1
    except Exception as e:
        print(f"SKIP {p.name}: {e}")

manifest_path = ROOT / "data" / "image-manifest.json"
manifest_path.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
print(json.dumps({
    "processed": count,
    "origKiB": round(orig_bytes / 1024),
    "optAllVariantsKiB": round(opt_bytes / 1024),
    "manifestEntries": len(manifest),
}))
