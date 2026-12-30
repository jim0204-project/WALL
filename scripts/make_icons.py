"""由 assets/icon-source.webp 產生 App 圖示。

原圖四角是白底；手機會自己套圓角遮罩，所以先把白角補成藍底，做成滿版方形。
"""
import sys
from pathlib import Path

from PIL import Image

root = Path(sys.argv[1])
src = Image.open(root / "assets" / "icon-source.webp").convert("RGB")
w, h = src.size

# 裁掉外圍白邊
cut = round(w * 0.04)
img = src.crop((cut, cut, w - cut, h - cut))
w, h = img.size
px = img.load()
blue = px[round(w * 0.5) + 12, round(h * 0.1)]

# 從四角往內補色：每一列由外向內，遇到夠藍的像素就停
corner = round(w * 0.24)
for y in list(range(corner)) + list(range(h - corner, h)):
    for xs in (range(0, corner), range(w - 1, w - corner - 1, -1)):
        run = 0
        for x in xs:
            r, g, b = px[x, y]
            if r < 60 and b > 120:
                run += 1
                if run > 4:
                    break
            else:
                run = 0
            px[x, y] = blue

out = root / "public"
out.mkdir(exist_ok=True)
for name, size in (("icon-512.png", 512), ("icon-192.png", 192), ("apple-touch-icon.png", 180), ("favicon.png", 48)):
    img.resize((size, size), Image.LANCZOS).save(out / name)
print("ok", blue)
