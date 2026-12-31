"""Fetch Sentinel-2 cloudless tiles (EOX) and crop one square ground texture per place.

Display-only colour for the ground plane. Collision, roads and buildings still come from OSM/DEM.
Imagery: Sentinel-2 cloudless 2023 by EOX IT Services GmbH (contains modified Copernicus Sentinel data 2023),
CC BY-NC-SA 4.0. Override the source with SAT_TILE_URL (template with {z} {x} {y}) if you hold a licence
for better imagery; never put a key in this file.
"""
import io, json, math, os, sys, urllib.request
from PIL import Image, ImageEnhance, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PLACES = os.path.join(ROOT, 'data', 'geo', 'places')
OUT = os.path.join(ROOT, 'visual-v4', 'public', 'assets', 'satellite')
CACHE = os.path.join(ROOT, 'backups', 'satellite-tiles')
URL = os.environ.get('SAT_TILE_URL', 'https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2023_3857/default/g/{z}/{y}/{x}.jpg')
Z, SIZE = 15, 512

def tile(x, y):
    p = os.path.join(CACHE, f'{Z}-{x}-{y}.jpg')
    if not os.path.exists(p):
        os.makedirs(CACHE, exist_ok=True)
        req = urllib.request.Request(URL.format(z=Z, x=x, y=y), headers={'User-Agent': 'GalliBound-local-build/1.0'})
        with urllib.request.urlopen(req, timeout=30) as r:
            open(p, 'wb').write(r.read())
    return Image.open(p).convert('RGB')

def build(place):
    lat, lon, half = place['origin']['lat'], place['origin']['lon'], place['half']
    n = 2 ** Z
    fx = (lon + 180) / 360 * n
    fy = (1 - math.log(math.tan(math.radians(lat)) + 1 / math.cos(math.radians(lat))) / math.pi) / 2 * n
    mpp = 156543.03392 * math.cos(math.radians(lat)) / n          # ground metres per tile pixel
    span = 2 * half / mpp / 256                                   # texture span in tiles
    x0, x1 = int(math.floor(fx - span / 2 - .05)), int(math.floor(fx + span / 2 + .05))
    y0, y1 = int(math.floor(fy - span / 2 - .05)), int(math.floor(fy + span / 2 + .05))
    mosaic = Image.new('RGB', (256 * (x1 - x0 + 1), 256 * (y1 - y0 + 1)))
    for ty in range(y0, y1 + 1):
        for tx in range(x0, x1 + 1):
            mosaic.paste(tile(tx, ty), (256 * (tx - x0), 256 * (ty - y0)))
    cx, cy = (fx - x0) * 256, (fy - y0) * 256
    side = 2 * half / mpp                                          # source pixels across the place
    k = side / SIZE
    # Output pixel (u,v) -> source: x east = +u, z south = +v (image rows go south).
    img = mosaic.transform((SIZE, SIZE), Image.AFFINE, (k, 0, cx - side / 2, 0, k, cy - side / 2), Image.BICUBIC)
    # 10 m Sentinel pixels are coarse: smooth the JPEG block seams and keep broad land colour only.
    img = img.filter(ImageFilter.GaussianBlur(2.4))
    return ImageEnhance.Color(img).enhance(1.12)

if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    index = json.load(open(os.path.join(PLACES, 'index.json'), encoding='utf-8'))['places']
    only = set(sys.argv[1:])
    for entry in index:
        if only and entry['id'] not in only:
            continue
        place = json.load(open(os.path.join(PLACES, entry['id'] + '.json'), encoding='utf-8'))
        try:
            build(place).save(os.path.join(OUT, entry['id'] + '.jpg'), quality=84, optimize=True)
            print('ok  ', entry['id'])
        except Exception as e:
            print('FAIL', entry['id'], e)
