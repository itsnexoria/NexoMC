"""Draws the in-game menu theme (textures of src/assets/menu-pack). Needs Pillow and numpy."""
import json
import os
import numpy as np
from PIL import Image, ImageDraw

GUI = os.path.join(os.path.dirname(__file__), '..', 'src', 'assets', 'menu-pack', 'assets', 'minecraft', 'textures', 'gui')
RED, DEEP, HOT = (255, 45, 61), (130, 18, 34), (255, 122, 69)
SLATE, EDGE, INK = (32, 26, 42), (92, 78, 112), (10, 7, 15)


def save(img, name, meta=None):
    path = os.path.join(GUI, name + '.png')
    os.makedirs(os.path.dirname(path), exist_ok=True)
    img.save(path, optimize=True)
    if meta:
        with open(path + '.mcmeta', 'w') as f:
            json.dump({'gui': {'scaling': meta}}, f)


def nine(w, h, border, **extra):
    return {'type': 'nine_slice', 'width': w, 'height': h, 'border': border, **extra}


def new(w, h, fill=(0, 0, 0, 0)):
    return Image.new('RGBA', (w, h), fill)


def slab(w, h, fill, edge, lip, top, scale=3):
    """A bevelled block drawn in GUI pixels, then scaled up without smoothing."""
    img = new(w, h)
    d = ImageDraw.Draw(img)
    d.rectangle([0, 0, w - 1, h - 1], INK + (255,))
    d.rectangle([1, 1, w - 2, h - 2], edge)
    d.rectangle([2, 2, w - 3, h - 3], fill)
    d.line([2, 2, w - 3, 2], top)
    d.rectangle([2, h - 4, w - 3, h - 3], lip)
    for x, y in ((0, 0), (w - 1, 0), (0, h - 1), (w - 1, h - 1)):
        img.putpixel((x, y), (0, 0, 0, 0))
    return img.resize((w * scale, h * scale), Image.NEAREST)


def widgets():
    sides = {'left': 3, 'top': 3, 'right': 3, 'bottom': 5}
    looks = {
        'button': (SLATE + (240,), EDGE, DEEP, (58, 49, 74)),
        'button_highlighted': ((214, 30, 50, 255), (255, 214, 218), DEEP, (255, 96, 108)),
        'button_disabled': ((24, 21, 30, 190), (52, 46, 62), (18, 15, 23), (30, 26, 38)),
    }
    for name, look in looks.items():
        save(slab(200, 20, *look), 'sprites/widget/' + name, nine(200, 20, sides))
    for name, edge in (('slider', EDGE), ('slider_highlighted', (255, 214, 218))):
        save(slab(200, 20, (14, 10, 20, 235), edge, (8, 5, 12), (24, 19, 32)), 'sprites/widget/' + name, nine(200, 20, sides))
    for name, fill, edge in (('slider_handle', RED, (255, 140, 148)), ('slider_handle_highlighted', HOT, (255, 255, 255))):
        save(slab(8, 20, fill, edge, DEEP, edge), 'sprites/widget/' + name, nine(8, 20, {'left': 2, 'top': 3, 'right': 2, 'bottom': 5}))

    for name, edge in (('text_field', EDGE), ('text_field_highlighted', RED)):
        img = new(200, 20, INK + (235,))
        ImageDraw.Draw(img).rectangle([0, 0, 199, 19], outline=edge)
        save(img, 'sprites/widget/' + name, nine(200, 20, 1))

    for sel in (False, True):
        for hi in (False, True):
            img = new(20, 20, INK + (235,))
            d = ImageDraw.Draw(img)
            d.rectangle([0, 0, 19, 19], outline=(255, 255, 255) if hi else EDGE, width=2)
            if sel:
                d.rectangle([4, 4, 15, 15], RED)
                d.line([6, 10, 8, 13, 14, 6], (255, 255, 255), width=2)
            save(img, 'sprites/widget/checkbox' + ('_selected' if sel else '') + ('_highlighted' if hi else ''))

        for hi in (False, True):
            img = new(130, 24)
            d = ImageDraw.Draw(img)
            top = 0 if sel else 3
            d.rectangle([0, top, 129, 23], (SLATE if sel else INK) + (245 if sel else 200,), outline=(255, 214, 218) if hi else EDGE)
            if sel:
                d.rectangle([1, 1, 128, 2], RED)
            name = 'tab' + ('_selected' if sel else '') + ('_highlighted' if hi else '')
            save(img, 'sprites/widget/' + name, nine(130, 24, {'left': 2, 'top': 5, 'right': 2, 'bottom': 0}))

    for name, fill, edge in (('scroller', RED, (255, 140, 148)), ('scroller_background', INK, INK)):
        img = new(6, 32, fill + (255,))
        ImageDraw.Draw(img).rectangle([0, 0, 5, 31], outline=edge)
        save(img, 'sprites/widget/' + name, nine(6, 32, 1))

    bg = new(100, 100)
    ImageDraw.Draw(bg).rectangle([8, 8, 91, 91], (18, 13, 26, 244))
    save(bg, 'sprites/tooltip/background', nine(100, 100, 9))
    fr = new(100, 100)
    ImageDraw.Draw(fr).rectangle([8, 8, 91, 91], outline=RED + (255,))
    save(fr, 'sprites/tooltip/frame', nine(100, 100, 10, stretch_inner=True))


def backdrops():
    save(new(16, 16, (10, 6, 16, 130)), 'menu_background')
    save(new(16, 16, (10, 6, 16, 150)), 'inworld_menu_background')
    save(new(16, 16, (6, 3, 10, 140)), 'menu_list_background')
    save(new(16, 16, (6, 3, 10, 150)), 'inworld_menu_list_background')
    save(new(16, 16, (24, 16, 34, 200)), 'tab_header_background')
    for name, rows in (('header', (RED, DEEP)), ('footer', (DEEP, RED))):
        img = new(32, 2)
        for y, c in enumerate(rows):
            ImageDraw.Draw(img).line([0, y, 31, y], c + (255,))
        save(img, name + '_separator')
        save(img, 'inworld_' + name + '_separator')


FONT = {
    'N': ['X...X', 'XX..X', 'XX..X', 'X.X.X', 'X..XX', 'X..XX', 'X...X'],
    'E': ['XXXXX', 'X....', 'X....', 'XXXX.', 'X....', 'X....', 'XXXXX'],
    'X': ['X...X', 'X...X', '.X.X.', '..X..', '.X.X.', 'X...X', 'X...X'],
    'O': ['.XXX.', 'X...X', 'X...X', 'X...X', 'X...X', 'X...X', '.XXX.'],
    'M': ['X...X', 'XX.XX', 'X.X.X', 'X.X.X', 'X...X', 'X...X', 'X...X'],
    'C': ['.XXXX', 'X....', 'X....', 'X....', 'X....', 'X....', '.XXXX'],
    'J': ['..XXX', '...X.', '...X.', '...X.', '...X.', 'X..X.', '.XX..'],
    'A': ['.XXX.', 'X...X', 'X...X', 'XXXXX', 'X...X', 'X...X', 'X...X'],
    'V': ['X...X', 'X...X', 'X...X', 'X...X', 'X...X', '.X.X.', '..X..'],
    'D': ['XXXX.', 'X...X', 'X...X', 'X...X', 'X...X', 'X...X', 'XXXX.'],
    'T': ['XXXXX', '..X..', '..X..', '..X..', '..X..', '..X..', '..X..'],
    'I': ['XXXXX', '..X..', '..X..', '..X..', '..X..', '..X..', 'XXXXX'],
    ' ': ['.....'] * 7,
}


def cells(text):
    x = 0
    for i, ch in enumerate(text):
        for y, row in enumerate(FONT[ch]):
            for c, v in enumerate(row):
                if v == 'X':
                    yield i, x + c, y
        x += 6


def word(img, text, unit, top, colour, depth):
    d = ImageDraw.Draw(img)
    left = (img.width - (len(text) * 6 - 1) * unit) // 2
    pts = list(cells(text))
    boxes = [(i, left + x * unit, top + y * unit, y) for i, x, y in pts]
    for _, x, y, _ in boxes:  # outline
        d.rectangle([x - 6, y - 6, x + unit + 5, y + unit + depth + 5], INK + (255,))
    for k in range(depth, 0, -1):  # extrusion
        for i, x, y, _ in boxes:
            side = tuple(int(c * (0.55 - 0.25 * k / depth)) for c in colour(i, 6))
            d.rectangle([x, y + k, x + unit - 1, y + k + unit - 1], side)
    for i, x, y, row in boxes:
        c = colour(i, row)
        d.rectangle([x, y, x + unit - 1, y + unit - 1], c)
        d.rectangle([x, y, x + unit - 1, y + 2], tuple(min(255, v + 45) for v in c))


def logo():
    img = new(1024, 256)

    def paint(i, row):
        top, bottom = ((255, 255, 255), (178, 170, 196)) if i < 4 else ((255, 82, 92), (196, 22, 48))
        return tuple(int(a + (b - a) * row / 6) for a, b in zip(top, bottom))

    word(img, 'NEXOMC', 22, 10, paint, 16)
    save(img, 'title/minecraft')
    save(img, 'title/minceraft')
    ed = new(512, 64)
    word(ed, 'JAVA EDITION', 6, 6, lambda i, r: (255, 190, 160), 5)
    save(ed, 'title/edition')


def panorama(size=768, reach=150):
    """Ray-casts a voxel night world from one point into the six cube faces."""
    rng = np.random.default_rng(11)
    n, h = 256, 96
    c = n // 2
    grid = np.zeros((n, h, n), np.uint8)
    xs, zs = np.meshgrid(np.arange(n), np.arange(n), indexing='ij')

    def noise(cell):
        g = rng.random((n // cell + 2, n // cell + 2))
        fx, fz = xs / cell, zs / cell
        ix, iz = fx.astype(int), fz.astype(int)
        tx, tz = fx - ix, fz - iz
        tx, tz = tx * tx * (3 - 2 * tx), tz * tz * (3 - 2 * tz)
        return ((g[ix, iz] * (1 - tx) + g[ix + 1, iz] * tx) * (1 - tz)
                + (g[ix, iz + 1] * (1 - tx) + g[ix + 1, iz + 1] * tx) * tz)

    dist = np.hypot(xs - c, zs - c)
    land = 4 + noise(40) * 34 * np.clip(dist / 70, .25, 1) + noise(12) * 6
    land = land.astype(int)
    water = 17
    y = np.arange(h)[None, :, None]
    top = land[:, None, :]
    grid[:] = np.where(y < top - 3, 3, np.where(y < top, 2, np.where(y == top, 1, 0)))
    grid[(grid == 0) & (y <= water)] = 4
    for _ in range(420):  # trees
        x, z = rng.integers(4, n - 4, 2)
        t = land[x, z]
        if t <= water or dist[x, z] < 14:
            continue
        grid[x - 2:x + 3, t + 4:t + 6, z - 2:z + 3] = 6
        grid[x - 1:x + 2, t + 6:t + 8, z - 1:z + 2] = 6
        grid[x, t + 1:t + 6, z] = 5
    for _ in range(90):  # glowing lanterns
        x, z = rng.integers(20, n - 20, 2)
        if land[x, z] > water and dist[x, z] > 10:
            grid[x, land[x, z] + 1, z] = 7
    for ix, iy, iz, r in ((c + 34, 52, c + 46, 9), (c - 52, 60, c + 12, 7), (c + 8, 58, c - 62, 8), (c + 58, 46, c - 20, 6)):
        for k in range(r):
            s = r - k
            grid[ix - s:ix + s, iy - k, iz - s:iz + s] = 1 if k == 0 else 2 if k < 3 else 3
        grid[ix, iy + 1:iy + 5, iz] = 5
        grid[ix - 2:ix + 3, iy + 4:iy + 7, iz - 2:iz + 3] = 6
    colours = np.array([[0, 0, 0], [74, 148, 62], [112, 76, 58], [96, 90, 108], [34, 52, 108], [92, 62, 44], [38, 100, 52], [255, 176, 86]], float)
    eye = np.array([c + .5, max(land[c - 3:c + 4, c - 3:c + 4].max() + 12, 34) + .5, c + .5])
    stars = rng.normal(size=(1400, 3))
    stars /= np.linalg.norm(stars, axis=1)[:, None]
    moon = np.array([.35, .36, 1.0]) / np.linalg.norm([.35, .36, 1.0])

    u = (np.arange(size) + .5) / size * 2 - 1
    a, b = np.meshgrid(u, u)
    one = np.ones_like(a)
    # +z is the front face, +x lies to the left of the viewer's right-hand turn
    faces = [(a * -1, -b, one), (-one, -b, -a), (a, -b, -one), (one, -b, a), (-a, one, b), (-a, -one, -b)]
    for index, f in enumerate(faces):
        d = np.stack(f, -1).reshape(-1, 3)
        d = d / np.linalg.norm(d, axis=1)[:, None]
        d[np.abs(d) < 1e-9] = 1e-9
        count = len(d)
        step = np.sign(d).astype(int)
        cell = np.tile(np.floor(eye).astype(int), (count, 1))
        delta = np.abs(1 / d)
        side = np.where(d > 0, np.floor(eye) + 1 - eye, eye - np.floor(eye)) * delta
        live = np.arange(count)
        hit, axis_hit, t_hit = np.zeros(count, np.uint8), np.zeros(count, int), np.zeros(count)
        for _ in range(reach * 2):
            ax = np.argmin(side[live], axis=1)
            t = side[live, ax]
            cell[live, ax] += step[live, ax]
            side[live, ax] += delta[live, ax]
            p = cell[live]
            inside = (p[:, 0] >= 0) & (p[:, 0] < n) & (p[:, 1] >= 0) & (p[:, 1] < h) & (p[:, 2] >= 0) & (p[:, 2] < n)
            v = np.zeros(len(live), np.uint8)
            v[inside] = grid[p[inside, 0], p[inside, 1], p[inside, 2]]
            found = v > 0
            hit[live[found]], axis_hit[live[found]], t_hit[live[found]] = v[found], ax[found], t[found]
            live = live[~found & inside & (t < reach)]
            if not len(live):
                break

        up = d[:, 1]
        horizon, zenith = np.array([122, 30, 52.]), np.array([12, 6, 20.])
        k = np.clip(up, 0, 1)[:, None] ** .55
        sky = horizon * (1 - k) + zenith * k
        near_star = np.zeros(count, bool)
        for chunk in range(0, len(stars), 200):
            near_star |= (d @ stars[chunk:chunk + 200].T > .999997).any(1)
        sky[near_star & (up > .06)] = (255, 214, 210)
        side_axis = np.cross(moon, [0, 1, 0])
        side_axis /= np.linalg.norm(side_axis)
        up_axis = np.cross(side_axis, moon)
        mu, mv = d @ side_axis, d @ up_axis
        facing = d @ moon > 0
        sky += (np.clip(d @ moon, 0, 1) ** 40)[:, None] * np.array([110, 40, 40.])
        sky[facing & (np.abs(mu) < .06) & (np.abs(mv) < .06)] = (255, 196, 178)

        out = sky.copy()
        solid = hit > 0
        where = eye + d * t_hit[:, None]
        frac = where - np.floor(where)
        other = np.array([[2, 1], [0, 2], [0, 1]])[axis_hit]
        rows = np.arange(count)
        tu, tv = (frac[rows, other[:, 0]] * 8).astype(int), (frac[rows, other[:, 1]] * 8).astype(int)
        block = np.floor(where + d * 1e-4).astype(int)
        grain = ((tu * 7 + tv * 13 + block[:, 0] * 31 + block[:, 1] * 17 + block[:, 2] * 11) * 2654435761 % 997) / 997
        base = colours[hit] * (.82 + grain[:, None] * .36)
        light = np.where(axis_hit == 1, np.where(d[:, 1] < 0, 1.0, .45), np.where(axis_hit == 0, .72, .58))
        light = np.where(hit == 7, 1.15, light * .82)
        shaded = base * light[:, None] + np.array([22, 4, 8.])
        fog = np.clip((t_hit - 30) / (reach - 40), 0, 1)[:, None]
        fog[hit == 7] *= .25
        out[solid] = (shaded * (1 - fog) + horizon * .8 * fog)[solid]
        img = Image.fromarray(np.clip(out, 0, 255).reshape(size, size, 3).astype(np.uint8))
        img.save(os.path.join(GUI, 'title', 'background', f'panorama_{index}.png'), optimize=True)


if __name__ == '__main__':
    widgets()
    backdrops()
    logo()
    panorama()
