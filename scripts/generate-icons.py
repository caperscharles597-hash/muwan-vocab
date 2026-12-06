#!/usr/bin/env python3
"""
Generate crisp 4x-supersampled Dusk Harbor PNG icons and matching SVG favicon for Venrin.
Aligned with SEEOS Web palette (#08111E / #111E30 / #EAE3D2 / #E5C29B).
"""

from pathlib import Path
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
ICONS_DIR = ROOT / "icons"
ICONS_DIR.mkdir(parents=True, exist_ok=True)
LANCZOS = getattr(Image, "Resampling", Image).LANCZOS


def lerp(a: int, b: int, t: float) -> int:
    return int(round(a + (b - a) * t))


def render_icon(size: int, maskable: bool = False) -> Image.Image:
    scale = 4
    S = size * scale
    img = Image.new("RGB", (S, S), (8, 17, 30))
    draw = ImageDraw.Draw(img, "RGBA")

    # SEEOS Dusk Harbor vertical gradient (#0E1A2B -> #08111E)
    top_col = (14, 26, 43)
    bot_col = (8, 17, 30)
    for y in range(S):
        t = y / max(1, S - 1)
        c = (lerp(top_col[0], bot_col[0], t), lerp(top_col[1], bot_col[1], t), lerp(top_col[2], bot_col[2], t))
        draw.line([(0, y), (S, y)], fill=c)

    # Subtle warm top-right dusk glow
    cx, cy = int(S * 0.68), int(S * 0.14)
    max_r = int(S * 0.45)
    for r in range(max_r, 0, -6):
        alpha = int(28 * (1 - r / max_r) ** 2)
        draw.ellipse([cx - r, cy - r, cx + r, cy + r], fill=(196, 152, 114, alpha))

    # Geometric Warm Sand (#EAE3D2) "V" emblem
    inset = 0.28 if maskable else 0.22
    top_y = S * (inset + 0.05)
    bot_y = S * (1.0 - inset)
    left_x = S * inset
    right_x = S * (1.0 - inset)
    mid_x = S * 0.5
    stroke = S * (0.095 if maskable else 0.108)

    pts = [
        (left_x, top_y),
        (left_x + stroke * 1.18, top_y),
        (mid_x, bot_y - stroke * 1.35),
        (right_x - stroke * 1.18, top_y),
        (right_x, top_y),
        (mid_x + stroke * 0.58, bot_y),
        (mid_x - stroke * 0.58, bot_y),
    ]
    draw.polygon(pts, fill=(234, 227, 210, 255))

    # Signature SEEOS warm gold dot (#E5C29B) centered above the V valley
    dot_r = S * (0.032 if maskable else 0.036)
    dot_y = S * (inset + 0.09)
    draw.ellipse(
        [mid_x - dot_r, dot_y - dot_r, mid_x + dot_r, dot_y + dot_r],
        fill=(229, 194, 155, 255),
    )

    return img.resize((size, size), LANCZOS)


def write_svg_favicon() -> None:
    svg = """<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">
  <defs>
    <linearGradient id="duskBg" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#0E1A2B"/>
      <stop offset="100%" stop-color="#08111E"/>
    </linearGradient>
  </defs>
  <rect width="128" height="128" rx="30" fill="url(#duskBg)"/>
  <polygon points="30,36 46,36 64,82 82,36 98,36 71,98 57,98" fill="#EAE3D2"/>
  <circle cx="64" cy="40" r="4.5" fill="#E5C29B"/>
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
    print(f"Generated {len(targets)} SEEOS Dusk Harbor PNG icons and favicon.svg in {ICONS_DIR}")


if __name__ == "__main__":
    main()
