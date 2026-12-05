#!/usr/bin/env python3
"""
Generate crisp 4x-supersampled PNG icons and matching SVG favicon for 「暮湾词笺」.
Outputs:
  - icons/apple-touch-icon.png (180x180, opaque — iOS renders transparency as black)
  - icons/icon-192.png (192x192)
  - icons/icon-512.png (512x512)
  - icons/icon-maskable-512.png (512x512 with 20% maskable safe zone)
  - icons/favicon-32.png (32x32)
  - icons/favicon.svg
"""

import math
from pathlib import Path
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
ICONS_DIR = ROOT / "icons"
ICONS_DIR.mkdir(parents=True, exist_ok=True)


def lerp(a: int, b: int, t: float) -> int:
    return int(round(a + (b - a) * t))


def render_icon(size: int, maskable: bool = False) -> Image.Image:
    scale = 4
    S = size * scale
    img = Image.new("RGB", (S, S), (40, 72, 82))
    draw = ImageDraw.Draw(img, "RGBA")

    # Smooth twilight cove vertical gradient: #223E48 -> #355C67 -> #416873
    top_col = (34, 62, 72)
    mid_col = (53, 92, 103)
    bot_col = (44, 77, 88)
    for y in range(S):
        t = y / max(1, S - 1)
        if t < 0.62:
            k = t / 0.62
            c = (lerp(top_col[0], mid_col[0], k), lerp(top_col[1], mid_col[1], k), lerp(top_col[2], mid_col[2], k))
        else:
            k = (t - 0.62) / 0.38
            c = (lerp(mid_col[0], bot_col[0], k), lerp(mid_col[1], bot_col[1], k), lerp(mid_col[2], bot_col[2], k))
        draw.line([(0, y), (S, y)], fill=c)

    # Subtle dusk sun / lantern glow behind the slip
    cx = int(S * 0.68)
    cy = int(S * 0.28)
    max_r = int(S * (0.28 if not maskable else 0.24))
    for r in range(max_r, 0, -4):
        alpha = int(34 * (1 - r / max_r) ** 2)
        draw.ellipse([cx - r, cy - r, cx + r, cy + r], fill=(214, 155, 107, alpha))

    # Scale factor for inner motif (maskable needs safe zone inset)
    pad = 0.23 if maskable else 0.16

    # Back slip (subtle offset card)
    bx0 = int(S * (pad + 0.08))
    by0 = int(S * (pad + 0.03))
    bx1 = int(S * (1 - pad + 0.01))
    by1 = int(S * (1 - pad - 0.04))
    br = int(S * 0.055)
    draw.rounded_rectangle([bx0, by0, bx1, by1], radius=br, fill=(232, 236, 234, 70))

    # Front cotton word slip ("词笺")
    x0 = int(S * pad)
    y0 = int(S * (pad + 0.08))
    x1 = int(S * (1 - pad - 0.07))
    y1 = int(S * (1 - pad + 0.02))
    r_card = int(S * 0.062)

    # Soft shadow under front slip
    sh = int(S * 0.018)
    draw.rounded_rectangle(
        [x0 + sh, y0 + sh * 1.4, x1 + sh, y1 + sh * 1.4],
        radius=r_card,
        fill=(15, 28, 34, 95),
    )

    # Slip paper body (#F9F8F4)
    draw.rounded_rectangle([x0, y0, x1, y1], radius=r_card, fill=(249, 248, 244, 255))

    # Left bookmark ribbon / dusk lantern accent bar inside slip
    bar_w = max(8, int((x1 - x0) * 0.055))
    bar_x0 = x0 + int((x1 - x0) * 0.11)
    bar_y0 = y0 + int((y1 - y0) * 0.16)
    bar_y1 = y0 + int((y1 - y0) * 0.42)
    draw.rounded_rectangle(
        [bar_x0, bar_y0, bar_x0 + bar_w, bar_y1],
        radius=bar_w // 2,
        fill=(168, 107, 67, 255),
    )

    # Abstract typographic word lines on the slip
    line_x0 = bar_x0 + bar_w + int((x1 - x0) * 0.09)
    line_x1 = x1 - int((x1 - x0) * 0.13)
    h1 = max(10, int((y1 - y0) * 0.095))
    draw.rounded_rectangle(
        [line_x0, bar_y0 + int((bar_y1 - bar_y0) * 0.08), line_x1, bar_y0 + int((bar_y1 - bar_y0) * 0.08) + h1],
        radius=h1 // 2,
        fill=(31, 42, 46, 235),
    )

    # Phonetic thin pill line
    h2 = max(6, int((y1 - y0) * 0.052))
    y_l2 = bar_y0 + int((bar_y1 - bar_y0) * 0.62)
    draw.rounded_rectangle(
        [line_x0, y_l2, line_x0 + int((line_x1 - line_x0) * 0.56), y_l2 + h2],
        radius=h2 // 2,
        fill=(85, 100, 106, 170),
    )

    # Divider hairline
    div_y = y0 + int((y1 - y0) * 0.54)
    draw.line(
        [(bar_x0, div_y), (line_x1, div_y)],
        fill=(31, 42, 46, 36),
        width=max(2, S // 260),
    )

    # Cove wave motif at the bottom of the slip
    wave_y_base = y0 + int((y1 - y0) * 0.74)
    wave_amp = int((y1 - y0) * 0.055)
    pts = []
    steps = 64
    for i in range(steps + 1):
        u = i / steps
        px = bar_x0 + u * (line_x1 - bar_x0)
        py = wave_y_base + math.sin(u * math.pi * 2.0) * wave_amp
        pts.append((px, py))
    draw.line(pts, fill=(53, 92, 103, 210), width=max(5, int((y1 - y0) * 0.045)), joint="curve")

    # Second gentler tide ripple
    pts2 = []
    for i in range(steps + 1):
        u = i / steps
        px = bar_x0 + int((line_x1 - bar_x0) * 0.14) + u * (line_x1 - bar_x0) * 0.72
        py = wave_y_base + int((y1 - y0) * 0.10) + math.sin(u * math.pi * 2.0 + 0.8) * (wave_amp * 0.65)
        pts2.append((px, py))
    draw.line(pts2, fill=(59, 110, 88, 175), width=max(4, int((y1 - y0) * 0.032)), joint="curve")

    resample = getattr(Image, "Resampling", Image).LANCZOS
    return img.resize((size, size), resample)


def write_svg_favicon() -> None:
    svg = """<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">
  <defs>
    <linearGradient id="coveBg" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#223E48"/>
      <stop offset="62%" stop-color="#355C67"/>
      <stop offset="100%" stop-color="#2C4D58"/>
    </linearGradient>
    <radialGradient id="duskGlow" cx="68%" cy="28%" r="32%">
      <stop offset="0%" stop-color="#D69B6B" stop-opacity="0.32"/>
      <stop offset="100%" stop-color="#D69B6B" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="128" height="128" rx="28" fill="url(#coveBg)"/>
  <rect width="128" height="128" rx="28" fill="url(#duskGlow)"/>
  <rect x="31" y="24" width="76" height="78" rx="9" fill="#E8ECEA" fill-opacity="0.28"/>
  <rect x="21" y="30" width="76" height="78" rx="9" fill="#F9F8F4"/>
  <rect x="30" y="42" width="4.5" height="20" rx="2.25" fill="#A86B43"/>
  <rect x="41" y="44" width="46" height="7.5" rx="3.75" fill="#1F2A2E"/>
  <rect x="41" y="56" width="26" height="4.5" rx="2.25" fill="#55646A" fill-opacity="0.7"/>
  <line x1="30" y1="72" x2="87" y2="72" stroke="#1F2A2E" stroke-opacity="0.14" stroke-width="1.2"/>
  <path d="M30 88 C42 82, 54 94, 66 88 C74 84, 81 86, 87 88" fill="none" stroke="#355C67" stroke-width="3.4" stroke-linecap="round"/>
  <path d="M38 96 C48 92, 58 100, 68 96 C73 94, 77 95, 81 96" fill="none" stroke="#3B6E58" stroke-width="2.5" stroke-linecap="round" stroke-opacity="0.75"/>
</svg>
"""
    (ICONS_DIR / "favicon.svg").write_text(svg, encoding="utf-8")


def main() -> None:
    specs = [
        ("apple-touch-icon.png", 180, False),
        ("icon-192.png", 192, False),
        ("icon-512.png", 512, False),
        ("icon-maskable-512.png", 512, True),
        ("favicon-32.png", 32, False),
    ]
    for name, sz, maskable in specs:
        out = ICONS_DIR / name
        render_icon(sz, maskable=maskable).save(out, format="PNG", optimize=True)
        print(f"Generated {out.name} ({sz}x{sz})")
    write_svg_favicon()
    print("Generated favicon.svg")


if __name__ == "__main__":
    main()
