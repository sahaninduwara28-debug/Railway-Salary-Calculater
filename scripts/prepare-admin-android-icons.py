#!/usr/bin/env python3
"""Generate Android launcher resources from admin/icon.webp."""
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "admin" / "icon.webp"
RES = ROOT / "android" / "app" / "src" / "main" / "res"

if not SOURCE.is_file():
    raise SystemExit(f"ERROR: Admin icon not found: {SOURCE}")

image = Image.open(SOURCE).convert("RGBA")
if image.width != image.height:
    raise SystemExit("ERROR: Admin launcher icon must be square.")

densities = {
    "mdpi": 48,
    "hdpi": 72,
    "xhdpi": 96,
    "xxhdpi": 144,
    "xxxhdpi": 192,
}

for density, size in densities.items():
    folder = RES / f"mipmap-{density}"
    folder.mkdir(parents=True, exist_ok=True)

    # Legacy launcher assets use the complete supplied artwork.
    legacy = image.resize((size, size), Image.Resampling.LANCZOS)
    legacy.save(folder / "ic_launcher.png", optimize=True)
    legacy.save(folder / "ic_launcher_round.png", optimize=True)

    # Adaptive foreground keeps the yellow frame inside Android's safe zone.
    foreground_size = round(size * 2.25)
    canvas = Image.new("RGBA", (foreground_size, foreground_size), (0, 0, 0, 0))
    artwork = image.resize(
        (round(foreground_size * 0.76), round(foreground_size * 0.76)),
        Image.Resampling.LANCZOS,
    )
    offset = ((foreground_size - artwork.width) // 2,
              (foreground_size - artwork.height) // 2)
    canvas.alpha_composite(artwork, offset)
    canvas.save(folder / "ic_launcher_foreground.png", optimize=True)

adaptive = RES / "mipmap-anydpi-v26"
adaptive.mkdir(parents=True, exist_ok=True)
adaptive_xml = """<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@color/salarypro_admin_launcher_background" />
    <foreground android:drawable="@mipmap/ic_launcher_foreground" />
</adaptive-icon>
"""
(adaptive / "ic_launcher.xml").write_text(adaptive_xml, encoding="utf-8")
(adaptive / "ic_launcher_round.xml").write_text(adaptive_xml, encoding="utf-8")

values = RES / "values"
values.mkdir(parents=True, exist_ok=True)
(values / "salarypro_admin_launcher_colors.xml").write_text(
    """<?xml version="1.0" encoding="utf-8"?>
<resources>
    <color name="salarypro_admin_launcher_background">#08111F</color>
</resources>
""",
    encoding="utf-8",
)

print("Generated Salary Pro Admin launcher icons (legacy and adaptive) from admin/icon.webp.")
