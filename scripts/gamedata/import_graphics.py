"""
Copies the icon images the editor needs from the game's graphics into
packages/editor/src/data/icons/, as small square PNGs.

    python import_graphics.py <graphics folder>

<graphics folder> has one folder per mod of the game, like the game's data folder:
"space-age", "quality", "core"... (any letter case), each either with a "graphics" folder or
being the contents of one. Which files are needed comes from icon-sources.json (written by
convert.py). The icons that fbe.teoxoy.com does have (gamedata.json names their game files) are
copied too, to icons/__<mod>__/graphics/...: the game's are newer. Game icons are a strip of the icon and its smaller copies (mipmaps): only the
icon itself is kept. Needs Pillow (pip install pillow).
"""
import json
import os
import sys

from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', '..', 'packages', 'editor', 'src', 'data', 'icons')
SOURCES = os.path.join(HERE, 'icon-sources.json')
GAMEDATA = os.path.join(OUT, '..', 'gamedata.json')
ICON_PARTS = ('items', 'fluids', 'recipes', 'signals', 'qualities', 'entities', 'inventoryLayout')
MAX_SIZE = 64


def mod_folders(root):
    """Mod name (as in __space-age__) -> its graphics folder under root"""
    out = {}
    for d in os.listdir(root):
        path = os.path.join(root, d)
        if not os.path.isdir(path):
            continue
        g = os.path.join(path, 'graphics')
        out[d.lower()] = g if os.path.isdir(g) else path
    return out


def game_file(mods, path):
    """__space-age__/graphics/icons/x.png -> the file under the graphics folder, or None"""
    if not path.startswith('__'):
        return None
    mod, rest = path[2:].split('__/', 1)
    rest = rest[len('graphics/'):] if rest.startswith('graphics/') else rest
    folder = mods.get(mod.lower())
    if not folder:
        return None
    f = os.path.join(folder, *rest.split('/'))
    return f if os.path.isfile(f) else None


def icon_image(path):
    """The icon without its smaller copies, at most MAX_SIZE square"""
    img = Image.open(path).convert('RGBA')
    side = min(img.width, img.height)
    img = img.crop((0, 0, side, side))
    if side > MAX_SIZE:
        img = img.resize((MAX_SIZE, MAX_SIZE), Image.LANCZOS)
    return img


def game_icons(v, out):
    """The game files (__mod__/graphics/...) used as icons"""
    if isinstance(v, dict):
        for k, x in v.items():
            if k in ('icon', 'dark_background_icon') and isinstance(x, str):
                # (the valves' icons are their building sprites: the editor needs those as they are)
                if '__/graphics/' in x and '__/graphics/entity/' not in x:
                    out.add(x)
            else:
                game_icons(x, out)
    elif isinstance(v, list):
        for x in v:
            game_icons(x, out)
    return out


def main(root):
    # File under OUT -> game file
    sources = json.load(open(SOURCES))
    gamedata = json.load(open(GAMEDATA))
    sources.update({p: p for p in game_icons([gamedata.get(k) for k in ICON_PARTS], set())})
    mods = mod_folders(root)
    os.makedirs(OUT, exist_ok=True)
    done, missing = 0, []
    for name, path in sorted(sources.items()):
        f = game_file(mods, path)
        if not f:
            missing.append(path)
            continue
        out = os.path.join(OUT, *name.split('/'))
        os.makedirs(os.path.dirname(out), exist_ok=True)
        icon_image(f).save(out, optimize=True)
        done += 1
    print(f'{done} icons written to {os.path.normpath(OUT)}', file=sys.stderr)
    if missing:
        print(f'{len(missing)} not found in {root}:', file=sys.stderr)
        for m in missing:
            print(f'  {m}', file=sys.stderr)


if __name__ == '__main__':
    if len(sys.argv) != 2:
        print(__doc__, file=sys.stderr)
        sys.exit(1)
    main(sys.argv[1])
