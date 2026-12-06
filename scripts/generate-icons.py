#!/usr/bin/env python3
"""
Generate crisp 4x-supersampled Dusk Harbor PNG icons and matching SVG favicon
for Venrin's geometric VK monogram logo.
Aligned with SEEOS Web palette (#08111E / #0E1A2B / #EAE3D2).
"""

from pathlib import Path
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
ICONS_DIR = ROOT / "icons"
ICONS_DIR.mkdir(parents=True, exist_ok=True)
LANCZOS = getattr(Image, "Resampling", Image).LANCZOS

# Optically refined VK monogram polygons on 128x128 grid
# Parallel 5:12 diagonal slopes, balanced stroke weight, crisp vertical negative-space slit
VK_LEFT_128 = [
    (27.0, 28.0),
    (42.0, 28.0),
    (59.0, 68.8),
    (59.0, 28.0),
    (71.5, 28.0),
    (71.5, 100.0),
    (57.0, 100.0),
]

VK_RIGHT_128 = [
    (85.0, 28.0),
    (99.5, 28.0),
    (85.0, 64.0),
    (99.5, 100.0),
    (85.0, 100.0),
    (75.0, 75.2),
    (75.0, 52.8),
]


def lerp(a: int, b: int, t: float) -> int:
    return int(round(a + (b - a) * t))


def scale_points(pts, canvas_size: float, inset_scale: float = 1.0):
    cx = canvas_size / 2.0
    cy = canvas_size / 2.0
    ratio = (canvas_size / 128.0) * inset_scale
    return [(cx + (x - 64.0) * ratio, cy + (y - 64.0) * ratio) for x, y in pts]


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
        c = (
            lerp(top_col[0], bot_col[0], t),
            lerp(top_col[1], bot_col[1], t),
            lerp(top_col[2], bot_col[2], t),
        )
        draw.line([(0, y), (S, y)], fill=c)

    # Subtle warm top-right dusk glow
    cx, cy = int(S * 0.68), int(S * 0.14)
    max_r = int(S * 0.45)
    for r in range(max_r, 0, -6):
        alpha = int(26 * (1 - r / max_r) ** 2)
        draw.ellipse([cx - r, cy - r, cx + r, cy + r], fill=(196, 152, 114, alpha))

    inset_scale = 0.80 if maskable else 1.0
    sand = (234, 227, 210, 255)
    draw.polygon(scale_points(VK_LEFT_128, S, inset_scale), fill=sand)
    draw.polygon(scale_points(VK_RIGHT_128, S, inset_scale), fill=sand)

    return img.resize((size, size), LANCZOS)


def write_svg_favicon() -> None:
    left_str = " ".join(f"{x:g},{y:g}" for x, y in VK_LEFT_128)
    right_str = " ".join(f"{x:g},{y:g}" for x, y in VK_RIGHT_128)
    svg = f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">
  <defs>
    <linearGradient id="duskBg" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#0E1A2B"/>
      <stop offset="100%" stop-color="#08111E"/>
    </linearGradient>
  </defs>
  <rect width="128" height="128" rx="28" fill="url(#duskBg)"/>
  <polygon points="{left_str}" fill="#EAE3D2"/>
  <polygon points="{right_str}" fill="#EAE3D2"/>
</svg>
"""
    (ICONS_DIR / "venrin-vk.svg").write_text(svg, encoding="utf-8")
    (ICONS_DIR / "favicon.svg").write_text(svg, encoding="utf-8")


def main() -> None:
    targets = [
        (("venrin-vk-180.png", "apple-touch-icon.png"), 180, False),
        (("venrin-vk-192.png", "icon-192.png"), 192, False),
        (("venrin-vk-512.png", "icon-512.png"), 512, False),
        (("venrin-vk-maskable-512.png", "icon-maskable-512.png"), 512, True),
        (("venrin-vk-32.png", "favicon-32.png"), 32, False),
    ]
    icon_32 = None
    for filenames, size, maskable in targets:
        icon = render_icon(size, maskable=maskable)
        if size == 32:
            icon_32 = icon
        for filename in filenames:
            icon.save(ICONS_DIR / filename, format="PNG", optimize=True)
    if icon_32 is not None:
        icon_32.save(ROOT / "favicon.ico", format="ICO", sizes=[(32, 32)])
    write_svg_favicon()
    print(f"Generated versioned venrin-vk icons, legacy aliases, and favicon.ico in {ROOT}")


if __name__ == "__main__":
    main()
