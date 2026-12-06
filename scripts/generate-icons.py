#!/usr/bin/env python3
"""
Generate crisp 4x-supersampled monochrome PNG icons and matching SVG favicon for Venrin.
Outputs:
  - icons/apple-touch-icon.png (180x180, opaque — iOS renders transparency as black)
  - icons/icon-192.png (192x192)
  - icons/icon-512.png (512x512)
  - icons/icon-maskable-512.png (512x512 with 20% maskable safe zone)
  - icons/favicon-32.png (32x32)
  - icons/favicon.svg
"""

from pathlib import Path
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
ICONS_DIR = ROOT / "icons"
ICONS_DIR.mkdir(parents=True, exist_ok=True)
LANCZOS = getattr(Image, "Resampling", Image).LANCZOS


def render_icon(size: int, maskable: bool = False) -> Image.Image:
    scale = 4
    S = size * scale
    img = Image.new("RGB", (S, S), (17, 17, 17))
    draw = ImageDraw.Draw(img, "RGBA")

    # Geometric monochrome "V" emblem centered with generous safe margins
    inset = 0.28 if maskable else 0.22
    top_y = S * (inset + 0.04)
    bot_y = S * (1.0 - inset)
    left_x = S * inset
    right_x = S * (1.0 - inset)
    mid_x = S * 0.5
    stroke = S * (0.095 if maskable else 0.11)

    # Outer V polygon (clean architectural geometric chevron)
    pts = [
        (left_x, top_y),
        (left_x + stroke * 1.18, top_y),
        (mid_x, bot_y - stroke * 1.35),
        (right_x - stroke * 1.18, top_y),
        (right_x, top_y),
        (mid_x + stroke * 0.58, bot_y),
        (mid_x - stroke * 0.58, bot_y),
    ]
    draw.polygon(pts, fill=(255, 255, 255, 255))

    return img.resize((size, size), LANCZOS)


def write_svg_favicon() -> None:
    svg = """<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">
  <rect width="128" height="128" rx="30" fill="#111111"/>
  <polygon points="30,34 46,34 64,82 82,34 98,34 71,98 57,98" fill="#FFFFFF"/>
</svg>
"""
    (ICONS_DIR / "favicon.svg").write_text(svg, encoding="utf-8")


def main() -> None:
    targets = [
        ("apple-touch-icon.png", 180, False),
        ("icon-192.png", 192, False),
        ("icon-512.png", 512, False),
        ("icon-maskable-512.png", 512, True),
        ("favicon-32.png", 32, False),
    ]
    for filename, size, maskable in targets:
        icon = render_icon(size, maskable=maskable)
        icon.save(ICONS_DIR / filename, format="PNG", optimize=True)
    write_svg_favicon()
    print(f"Generated {len(targets)} monochrome PNG icons and favicon.svg in {ICONS_DIR}")


if __name__ == "__main__":
    main()
