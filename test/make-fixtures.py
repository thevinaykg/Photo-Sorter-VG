import sys, os, random, datetime
from PIL import Image, ImageDraw
import piexif
out = sys.argv[1]; os.makedirs(out, exist_ok=True)
random.seed(4)
def img(path, i, when):
    im = Image.new("RGB", (640, 480), (random.randint(20,230), random.randint(20,230), random.randint(20,230)))
    d = ImageDraw.Draw(im)
    for _ in range(6):
        x=random.randint(0,500); y=random.randint(0,380); d.ellipse([x, y, x+random.randint(20,140), y+random.randint(20,100)], fill=tuple(random.randint(0,255) for _ in range(3)))
    exif = piexif.dump({"Exif": {piexif.ExifIFD.DateTimeOriginal: when.strftime("%Y:%m:%d %H:%M:%S").encode()}})
    os.makedirs(os.path.dirname(path), exist_ok=True)
    im.save(path, "JPEG", exif=exif, quality=85)
n = 0
for y in (2021, 2022, 2023):
    for k in range(8):
        when = datetime.datetime(y, random.randint(1,12), random.randint(1,28), 12, k)
        img(f"{out}/trip{y}/IMG_{n:04d}.jpg", n, when); n += 1
import shutil
shutil.copy(f"{out}/trip2021/IMG_0000.jpg", f"{out}/trip2022/copy_of_0000.jpg")   # exact duplicate
open(f"{out}/trip2023/IMG_9000.HEIC", "wb").write(b"not really heic")
open(f"{out}/clip.mp4", "wb").write(b"x")
print(n)
