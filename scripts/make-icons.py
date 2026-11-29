"""Draw the Leitor app icons. Requires Pillow."""

from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[1] / "public"
INK = (16, 14, 12, 255)
CREAM = (243, 234, 220, 255)
COPPER = (224, 163, 106, 255)
SPINE = (196, 176, 154, 255)


def draw_icon(size: int, maskable: bool) -> Image.Image:
    image = Image.new("RGBA", (size, size), INK)
    draw = ImageDraw.Draw(image)
    unit = size / 512
    inset = int((132 if maskable else 108) * unit)
    top = int((132 if maskable else 118) * unit)
    bottom = size - top
    gap = max(2, int(8 * unit))
    radius = max(4, int(16 * unit))
    mid = size // 2
    draw.rounded_rectangle((inset, top, mid - gap, bottom), radius=radius, fill=CREAM)
    draw.rounded_rectangle((mid + gap, top, size - inset, bottom), radius=radius, fill=COPPER)
    draw.rectangle((mid - gap - int(7 * unit), top, mid - gap, bottom), fill=SPINE)
    if not maskable:
        ring = max(2, size // 48)
        draw.rounded_rectangle(
            (ring, ring, size - ring - 1, size - ring - 1),
            radius=int(size * 0.22),
            outline=COPPER,
            width=ring,
        )
    return image


def main() -> None:
    ROOT.mkdir(parents=True, exist_ok=True)
    draw_icon(192, False).save(ROOT / "icon-192.png")
    draw_icon(512, False).save(ROOT / "icon-512.png")
    draw_icon(512, True).save(ROOT / "icon-maskable-512.png")
    draw_icon(180, False).save(ROOT / "apple-touch-icon.png")


if __name__ == "__main__":
    main()
