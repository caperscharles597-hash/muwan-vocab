#!/usr/bin/env python3
"""
Generate all Venrin PWA, iOS apple-touch-icon, and browser favicon assets
directly from the user's original logo image (icons/logo-source.png).
"""

from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
ICONS_DIR = ROOT / "icons"
ICONS_DIR.mkdir(parents=True, exist_ok=True)
SOURCE_PATH = ICONS_DIR / "logo-source.png"
LANCZOS = getattr(Image, "Resampling", Image).LANCZOS


def load_opaque_source() -> Image.Image:
    src = Image.open(SOURCE_PATH)
    if src.mode in ("RGBA", "LA") or (src.mode == "P" and "transparency" in src.info):
        rgba = src.convert("RGBA")
        bg = Image.new("RGBA", rgba.size, (255, 255, 255, 255))
        bg.alpha_composite(rgba)
        return bg.convert("RGB")
    return src.convert("RGB")


def render_icon(base: Image.Image, size: int, maskable: bool = False) -> Image.Image:
    if not maskable:
        return base.resize((size, size), LANCZOS)
    canvas = Image.new("RGB", (size, size), (255, 255, 255))
    inner = int(round(size * 0.82))
    resized = base.resize((inner, inner), LANCZOS)
    offset = (size - inner) // 2
    canvas.paste(resized, (offset, offset))
    return canvas


def main() -> None:
    if not SOURCE_PATH.exists():
        raise FileNotFoundError(f"Missing logo source image: {SOURCE_PATH}")

    base = load_opaque_source()
    targets = [
        (("venrin-logo-180.png", "venrin-vk-180.png", "apple-touch-icon.png"), 180, False),
        (("venrin-logo-192.png", "venrin-vk-192.png", "icon-192.png"), 192, False),
        (("venrin-logo-512.png", "venrin-vk-512.png", "icon-512.png"), 512, False),
        (("venrin-logo-maskable-512.png", "venrin-vk-maskable-512.png", "icon-maskable-512.png"), 512, True),
        (("venrin-logo-32.png", "venrin-vk-32.png", "favicon-32.png"), 32, False),
    ]

    icon_32 = None
    for filenames, size, maskable in targets:
        icon = render_icon(base, size, maskable=maskable)
        if size == 32:
            icon_32 = icon
        for filename in filenames:
            icon.save(ICONS_DIR / filename, format="PNG", optimize=True)

    if icon_32 is not None:
        icon_32.save(ROOT / "favicon.ico", format="ICO", sizes=[(32, 32)])

    print(f"Generated all Venrin icons from {SOURCE_PATH.name} in {ROOT}")


if __name__ == "__main__":
    main()
