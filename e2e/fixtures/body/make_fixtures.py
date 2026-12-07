"""Generates the B7a2 E2E image fixtures (synthetic gradients, no third-party content)."""
import os
import struct

from PIL import Image, ImageDraw

OUT = os.path.dirname(__file__)
OUT = os.path.abspath(OUT)
os.makedirs(OUT, exist_ok=True)


def gradient(size, c1, c2, label):
    w, h = size
    img = Image.new("RGB", size)
    px = img.load()
    for y in range(h):
        t = y / (h - 1)
        row = tuple(int(c1[i] + (c2[i] - c1[i]) * t) for i in range(3))
        for x in range(w):
            px[x, y] = row
    d = ImageDraw.Draw(img)
    d.rectangle([w // 4, h // 4, 3 * w // 4, 3 * h // 4], outline=(255, 255, 255), width=4)
    d.text((10, 10), label, fill=(255, 255, 255))
    return img


# 1. Large landscape image with EXIF (including GPS) so downscaling and metadata stripping are both exercised.
img = gradient((3000, 2000), (60, 40, 120), (190, 160, 240), "exif-gps")
exif = Image.Exif()
exif[0x010F] = "FixtureCam"  # Make
exif[0x0110] = "Synthetic 1"  # Model
exif[0x0112] = 1  # Orientation
gps = exif.get_ifd(0x8825)
gps[1] = "N"
gps[2] = (40.0, 44.0, 54.36)
gps[3] = "W"
gps[4] = (73.0, 59.0, 8.5)
img.save(os.path.join(OUT, "exif-gps.jpg"), "JPEG", quality=80, exif=exif)

# 2. Two small plain images for Compare.
gradient((600, 800), (30, 30, 60), (120, 100, 200), "before").save(
    os.path.join(OUT, "before.jpg"), "JPEG", quality=70
)
gradient((600, 800), (80, 40, 90), (220, 180, 250), "after").save(
    os.path.join(OUT, "after.png"), "PNG", optimize=True
)

# 3. A file that claims to be a JPEG but cannot be decoded.
with open(os.path.join(OUT, "corrupt.jpg"), "wb") as f:
    f.write(b"\xff\xd8\xff\xe0" + b"this is not an image " * 20)

for name in sorted(n for n in os.listdir(OUT) if n.endswith((".jpg", ".png"))):
    print(name, os.path.getsize(os.path.join(OUT, name)))

# Verify the EXIF fixture really has an APP1 segment with GPS.
data = open(os.path.join(OUT, "exif-gps.jpg"), "rb").read()
assert b"\xff\xe1" in data[:4096], "APP1 missing"
assert b"Exif" in data[:4096]
print("APP1 present at", data.find(b"\xff\xe1"))
