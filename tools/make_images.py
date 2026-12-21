"""Make every Launch Pad picture from the source screenshots.

Usage (from the repo root):  python3 tools/make_images.py
Needs Pillow with WebP support (pip install pillow).

Reads   img/src/<game id>.png   one full-size in-game screenshot per game (1280x720 or bigger, 16:9)
Writes  img/<game id>.jpg + .webp   960x540 card pictures (the card shows them at up to ~540 px wide, so this is sharp on 2x screens)
        img/preview.jpg             1200x630 link preview (Open Graph / Twitter card) from the live games' screenshots
        icons/icon-192.png, icon-512.png, icon-maskable-512.png, apple-touch-icon.png (180)

The game list comes from games.json, so a new game's picture is picked up automatically,
and the preview image uses the first two live games."""
import json, os, sys
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
P = lambda *a: os.path.join(ROOT, *a)
NAVY, DEEP, CARD, RED, GOLD, WHITE = (19, 38, 90), (9, 19, 49), (14, 28, 64), (224, 53, 61), (242, 194, 48), (247, 248, 252)
ANTON = P('fonts', 'anton.woff2')
BARLOW = P('fonts', 'barlow-sc-700.woff2')


def cover(im, w, h):
    """Scale and center-crop to exactly w x h."""
    s = max(w / im.width, h / im.height)
    im = im.resize((round(im.width * s), round(im.height * s)), Image.LANCZOS)
    x, y = (im.width - w) // 2, (im.height - h) // 2
    return im.crop((x, y, x + w, y + h))


def card_pictures(games):
    for g in games:
        src = P('img', 'src', g['id'] + '.png')
        if not os.path.isfile(src):
            print('  no screenshot for', g['id'], '(expected', src + ')')
            continue
        im = cover(Image.open(src).convert('RGB'), 960, 540)
        im.save(P('img', g['id'] + '.jpg'), quality=80, optimize=True, progressive=True)
        im.save(P('img', g['id'] + '.webp'), quality=76, method=6)
        print('  img/%s.jpg %d KB, .webp %d KB' % (g['id'], os.path.getsize(P('img', g['id'] + '.jpg')) // 1024,
                                                   os.path.getsize(P('img', g['id'] + '.webp')) // 1024))


def star(draw, cx, cy, r, fill, inner=0.42):
    import math
    pts = []
    for i in range(10):
        a = -math.pi / 2 + i * math.pi / 5
        rr = r if i % 2 == 0 else r * inner
        pts.append((cx + rr * math.cos(a), cy + rr * math.sin(a)))
    draw.polygon(pts, fill=fill)


def stripes(draw, x0, y0, x1, y1, w=28):
    x = x0
    i = 0
    while x < x1:
        draw.rectangle([x, y0, min(x + w, x1), y1], fill=RED if i % 2 == 0 else WHITE)
        x += w
        i += 1


def framed(im, w, h, angle):
    """A screenshot with a white border and a soft drop shadow, tilted a little."""
    pic = cover(im, w, h)
    b = 10
    f = Image.new('RGBA', (w + 2 * b, h + 2 * b), WHITE + (255,))
    f.paste(pic, (b, b))
    f = f.rotate(angle, resample=Image.BICUBIC, expand=True)
    sh = Image.new('RGBA', (f.width + 60, f.height + 60), (0, 0, 0, 0))
    mask = f.split()[3].point(lambda a: int(a * 0.55))
    sh.paste((0, 0, 0, 255), (30, 42), mask)
    sh = sh.filter(ImageFilter.GaussianBlur(14))
    sh.alpha_composite(f, (30, 30))
    return sh


def preview(games):
    live = [g for g in games if g.get('status') == 'live' and os.path.isfile(P('img', 'src', g['id'] + '.png'))][:2]
    W, H = 1200, 630
    im = Image.new('RGBA', (W, H), DEEP + (255,))
    # navy glow behind everything
    glow = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    ImageDraw.Draw(glow).ellipse([-200, -380, W + 200, 520], fill=(29, 58, 134, 255))
    im.alpha_composite(glow.filter(ImageFilter.GaussianBlur(90)))
    d = ImageDraw.Draw(im)
    for i in range(22):   # scattered stars, same idea as the page's hero
        x, y, s = (i * 211 + 40) % W, (i * 97 + 30) % (H - 60), 5 + (i * 7) % 9
        star(d, x, y, s, GOLD + (150,) if i % 3 == 0 else WHITE + (110,))
    # the two screenshots, tilted toward each other, along the bottom
    shots = [(live[0], -5, 40, 250), (live[1], 4, 600, 262)] if len(live) == 2 else [(live[0], -3, 300, 250)] if live else []
    for g, ang, x, y in shots:
        im.alpha_composite(framed(Image.open(P('img', 'src', g['id'] + '.png')).convert('RGB'), 540, 304, ang), (x, y))
    d = ImageDraw.Draw(im)
    stripes(d, 0, 0, W, 12)
    # title: LAUNCH (white) star (gold) PAD (red), Anton like the page
    f = ImageFont.truetype(ANTON, 150)
    parts = [('LAUNCH', WHITE, f), (' ', WHITE, f), ('PAD', RED, f)]
    widths = [d.textlength(t, font=ft) for t, _, ft in parts]
    sw = 84
    total = sum(widths) + sw
    x = (W - total) / 2
    y = 18
    for (t, col, ft), wdt in zip(parts, widths):
        d.text((x + 5, y + 7), t, font=ft, fill=(0, 0, 0, 110))
        d.text((x, y), t, font=ft, fill=col)
        x += wdt
        if t == 'LAUNCH':
            star(d, x + sw / 2 + 6, y + 92, 38, GOLD)
            x += sw - d.textlength(' ', font=f) + 10
    sub = ImageFont.truetype(BARLOW, 34)
    msg = 'RACE YOUR FRIENDS  \u2022  BEAT THE LEADER'
    d.text(((W - d.textlength(msg, font=sub)) / 2, 196), msg, font=sub, fill=(230, 235, 247))
    out = im.convert('RGB')
    out.save(P('img', 'preview.jpg'), quality=82, optimize=True, progressive=True)
    print('  img/preview.jpg %d KB' % (os.path.getsize(P('img', 'preview.jpg')) // 1024))


def icon(size, maskable=False):
    """Navy tile, gold star, flag stripes along the bottom. Maskable icons keep the art inside the middle 80%."""
    S = 1024
    im = Image.new('RGB', (S, S), NAVY)
    d = ImageDraw.Draw(im)
    if not maskable:
        im = Image.new('RGBA', (S, S), (0, 0, 0, 0))
        d = ImageDraw.Draw(im)
        d.rounded_rectangle([0, 0, S - 1, S - 1], radius=200, fill=NAVY)
    pad = 0.1 * S if maskable else 0
    band_top = S - pad - 0.24 * (S - 2 * pad)
    # stripes band, clipped to the tile
    band = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    bd = ImageDraw.Draw(band)
    for i, y in enumerate(range(int(band_top), S, 52)):
        bd.rectangle([0, y, S, y + 52], fill=(RED if i % 2 == 0 else WHITE) + (255,))
    shape = Image.new('L', (S, S), 0)
    sd = ImageDraw.Draw(shape)
    if maskable:
        sd.rectangle([0, 0, S, S], fill=255)
    else:
        sd.rounded_rectangle([0, 0, S - 1, S - 1], radius=200, fill=255)
    im.paste(band, (0, 0), Image.composite(band.split()[3], Image.new('L', (S, S), 0), shape))
    cy = pad + (band_top - pad) * 0.52
    star(d, S / 2, cy + 18, 0.30 * (S - 2 * pad) + 12, (0, 0, 0))
    star(d, S / 2, cy, 0.30 * (S - 2 * pad) + 12, GOLD)
    return im.resize((size, size), Image.LANCZOS)


def icons():
    os.makedirs(P('icons'), exist_ok=True)
    icon(192).save(P('icons', 'icon-192.png'), optimize=True)
    icon(512).save(P('icons', 'icon-512.png'), optimize=True)
    icon(512, maskable=True).save(P('icons', 'icon-maskable-512.png'), optimize=True)
    icon(180, maskable=True).save(P('icons', 'apple-touch-icon.png'), optimize=True)   # iOS rounds the corners itself
    print('  icons/ 192, 512, maskable 512, apple-touch 180')


if __name__ == '__main__':
    games = json.load(open(P('games.json')))['games']
    os.makedirs(P('img'), exist_ok=True)
    card_pictures(games)
    preview(games)
    if '--no-icons' not in sys.argv:
        icons()
