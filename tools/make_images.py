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
FLOOR, PANEL, WHITE = (11, 13, 18), (20, 24, 33), (245, 246, 250)
FILL = ['#36d1ff', '#8b6cff', '#3ee07f', '#ffb020', '#ff4d6d']   # same padding colors as launchpad.js


def hexrgb(h):
    return tuple(int(h[i:i + 2], 16) for i in (1, 3, 5))


def palette(games):
    """The arcade mix, exactly as the page builds it: each game's accent in list order, padded to five."""
    out = []
    for c in [g.get('colors', {}).get('accent', '') for g in games] + FILL:
        c = c.lower()
        if len(c) == 7 and c.startswith('#') and c not in out:
            out.append(c)
    return [hexrgb(c) for c in out[:5]]


def mix_band(w, h, pal):
    """A horizontal gradient through the palette, like the page's --mix."""
    band = Image.new('RGB', (w, 1))
    n = len(pal) - 1
    for x in range(w):
        t = x / max(1, w - 1) * n
        i = min(int(t), n - 1)
        f = t - i
        a, b = pal[i], pal[i + 1]
        band.putpixel((x, 0), tuple(round(a[k] + (b[k] - a[k]) * f) for k in range(3)))
    return band.resize((w, h))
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


def star(draw, cx, cy, r, fill, inner=0.42, points=None):
    """A star; with a small inner ratio (< 0.3) it is drawn as a four-point spark, like the page's."""
    import math
    n = points or (4 if inner < 0.3 else 5)
    pts = []
    for i in range(2 * n):
        a = -math.pi / 2 + i * math.pi / n
        rr = r if i % 2 == 0 else r * inner
        pts.append((cx + rr * math.cos(a), cy + rr * math.sin(a)))
    draw.polygon(pts, fill=fill)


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
    pal = palette(games)
    W, H = 1200, 630
    im = Image.new('RGBA', (W, H), FLOOR + (255,))
    d = ImageDraw.Draw(im)
    for y in range(0, H, 22):   # the page's faint dot grid
        for x in range(0, W, 22):
            d.point((x, y), fill=(255, 255, 255, 30))
    for i in range(14):   # a few stars in the games' colors
        x, y, s_ = (i * 211 + 40) % W, (i * 97 + 30) % 220, 5 + (i * 7) % 8
        star(d, x, y, s_, pal[i % len(pal)] + (150,))
    shots = [(live[0], -5, 40, 250), (live[1], 4, 600, 262)] if len(live) == 2 else [(live[0], -3, 300, 250)] if live else []
    for g, ang, x, y in shots:
        im.alpha_composite(framed(Image.open(P('img', 'src', g['id'] + '.png')).convert('RGB'), 540, 304, ang), (x, y))
    im.paste(mix_band(W, 10, pal), (0, 0))
    d = ImageDraw.Draw(im)
    # title: LAUNCH in white, a spark, PAD painted with the mix
    f = ImageFont.truetype(ANTON, 150)
    wl, wp, gap = d.textlength('LAUNCH', font=f), d.textlength('PAD', font=f), 90
    x0 = (W - (wl + gap + wp)) / 2
    y = 18
    d.text((x0 + 5, y + 7), 'LAUNCH', font=f, fill=(0, 0, 0, 140))
    d.text((x0, y), 'LAUNCH', font=f, fill=WHITE)
    sx = x0 + wl + gap / 2
    star(d, sx, y + 98, 34, pal[2], inner=0.28)
    px = x0 + wl + gap
    d.text((px + 5, y + 7), 'PAD', font=f, fill=(0, 0, 0, 140))
    mask = Image.new('L', (W, H), 0)
    ImageDraw.Draw(mask).text((px, y), 'PAD', font=f, fill=255)
    grad = mix_band(int(wp) + 4, H, pal)
    layer = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    layer.paste(grad, (int(px), 0))
    im.paste(layer, (0, 0), mask)
    d = ImageDraw.Draw(im)
    sub = ImageFont.truetype(BARLOW, 34)
    msg = 'RACE YOUR FRIENDS  \u2022  BEAT THE LEADER'
    d.text(((W - d.textlength(msg, font=sub)) / 2, 196), msg, font=sub, fill=(228, 231, 239))
    out = im.convert('RGB')
    out.save(P('img', 'preview.jpg'), quality=82, optimize=True, progressive=True)
    print('  img/preview.jpg %d KB' % (os.path.getsize(P('img', 'preview.jpg')) // 1024))


def icon(size, pal, maskable=False):
    """Dark arcade tile, a white four-point spark, and the games' color band along the bottom.
    Maskable icons fill the square and keep the art inside the middle 80%."""
    S = 1024
    pad = 0.1 * S if maskable else 0
    im = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    shape = Image.new('L', (S, S), 0)
    sd = ImageDraw.Draw(shape)
    if maskable:
        sd.rectangle([0, 0, S, S], fill=255)
    else:
        sd.rounded_rectangle([0, 0, S - 1, S - 1], radius=200, fill=255)
    tile = Image.new('RGBA', (S, S), PANEL + (255,))
    band_top = int(S - pad - 0.2 * (S - 2 * pad))
    tile.paste(mix_band(S, S - band_top, pal), (0, band_top))
    im.paste(tile, (0, 0), shape)
    d = ImageDraw.Draw(im)
    cy = pad + (band_top - pad) * 0.5
    r = 0.33 * (S - 2 * pad) + 20
    star(d, S / 2 + 10, cy + 16, r, (0, 0, 0, 160), inner=0.24)
    star(d, S / 2, cy, r, WHITE, inner=0.24)
    return im.resize((size, size), Image.LANCZOS)


def icons(games):
    pal = palette(games)
    os.makedirs(P('icons'), exist_ok=True)
    icon(192, pal).save(P('icons', 'icon-192.png'), optimize=True)
    icon(512, pal).save(P('icons', 'icon-512.png'), optimize=True)
    icon(512, pal, maskable=True).save(P('icons', 'icon-maskable-512.png'), optimize=True)
    icon(180, pal, maskable=True).convert('RGB').save(P('icons', 'apple-touch-icon.png'), optimize=True)   # iOS rounds the corners itself
    print('  icons/ 192, 512, maskable 512, apple-touch 180')


if __name__ == '__main__':
    games = json.load(open(P('games.json')))['games']
    os.makedirs(P('img'), exist_ok=True)
    card_pictures(games)
    preview(games)
    if '--no-icons' not in sys.argv:
        icons(games)
