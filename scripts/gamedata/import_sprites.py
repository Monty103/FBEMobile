"""
Cuts the images of the new buildings (the ones marked fbe_placeholder in gamedata.json) out of the
game's graphics, for the editor to draw them.

    python import_sprites.py <raw.json> <graphics folder> <data.json>

<raw.json> is written by load_prototypes.py, <graphics folder> is as in import_graphics.py and
<data.json> is the editor's base game data (https://fbe.teoxoy.com/data/data.json).

The game's files are sheets with every frame of an animation. The editor shows still pictures, so
only the frames it needs are kept, as packages/editor/src/data/sprites/*.webp. sprites.json next
to them says how to draw each building. For each one it has a patch that the editor merges into
its prototype:

- fbe_sprites: { direction: layers } for buildings that always look the same. Layers may have
  `fbe_if` ("input"/"output": only drawn if the recipe has fluids of that kind).
- the prototype's own graphics keys for buildings that the editor's draw functions already know
  how to draw (belts, inserters, reactors), with their file names changed.
- circuit connectors, pipe covers and pipe pictures.
- fbe_platform_sprites: how cargo bays look on a space platform, and graphics_set.connections of
  the platform hub: the walls around the hub and the bays there.
- variants for the tiles.

Files that fbe.teoxoy.com has and the graphics folder doesn't are used from there.
Needs Pillow (pip install pillow).
"""
import json
import os
import re
import sys
from concurrent.futures import ProcessPoolExecutor

from PIL import Image

from convert import tile_picture
from import_graphics import game_file, mod_folders

HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(HERE, '..', '..', 'packages', 'editor', 'src', 'data')
OUT = os.path.join(DATA, 'sprites')
PREFIX = '__fbe__/sprite/'
DIRS = ['north', 'north_east', 'east', 'south_east', 'south', 'south_west', 'west', 'north_west']
CARDINALS = ['north', 'east', 'south', 'west']


def cut_sheet(file, parts):
    """Writes the parts (name, box) of a file; returns messages about wrong ones"""
    img = Image.open(file).convert('RGBA')
    outside = []
    for name, (x, y, w, h) in parts:
        if x + w > img.width or y + h > img.height:
            outside.append(f'  {name}: {x},{y} {w}x{h} is outside {img.size}')
        img.crop((x, y, x + w, y + h)).save(os.path.join(OUT, name + '.webp'), quality=90, method=4)
    return outside


class Sprites:
    """Cuts frames out of the game's files and remembers them"""

    def __init__(self, root, online):
        self.mods = mod_folders(root)
        self.online = online
        self.names = {}
        self.missing = set()
        self.images = {}

    def cut(self, path, x, y, w, h):
        """The name of the image with a part of a game file"""
        key = (path, x, y, w, h)
        if key in self.names:
            return self.names[key]
        file = game_file(self.mods, path)
        if not file:
            self.missing.add(path)
            return None
        rest = path.split('/graphics/')[1]
        name = re.sub(r'^entity/', '', rest)[:-len('.png')].replace('/', '-').lower()
        if x or y:
            name += f'-{x}-{y}'
        if name in self.images:
            name += f'-{w}x{h}'
        self.images[name] = (file, x, y, w, h)
        self.names[key] = name
        return name

    def write(self):
        os.makedirs(OUT, exist_ok=True)
        for f in os.listdir(OUT):
            if f.endswith('.webp'):
                os.remove(os.path.join(OUT, f))
        sheets = {}
        for name, (file, *box) in self.images.items():
            sheets.setdefault(file, []).append((name, box))
        with ProcessPoolExecutor() as pool:
            for outside in pool.map(cut_sheet, sheets, sheets.values()):
                for line in outside:
                    print(line, file=sys.stderr)

    # ---- Sprite definitions ----

    def sprite(self, s, direction=0, cols=1, rows=1, frame=None):
        """One sprite definition of the game with only the frame of `direction` (an index), or
        with the cols x rows frames from its start (sheets that the draw functions read)"""
        size = s.get('size')
        size = size if isinstance(size, list) else [size, size]
        w, h = s.get('width') or size[0], s.get('height') or size[1]
        x, y = s.get('x', 0), s.get('y', 0)
        if frame is None:
            frame = s['frame_sequence'][0] - 1 if s.get('frame_sequence') else 0
        frame += direction * s.get('frame_count', 1)
        # (0 or missing: all in one line)
        line = s.get('line_length') or 10 ** 6
        path = s.get('filename')
        row = frame // line
        if not path:
            path = s['filenames'][row // s['lines_per_file']]
            row %= s['lines_per_file']
        x, y = int(x + frame % line * w), int(y + row * h)
        out = {k: s[k] for k in ('shift', 'scale', 'tint', 'apply_runtime_tint') if k in s}
        out.update(width=w, height=h)
        if 'size' in s and cols * rows > 1:
            # (the belt functions read it)
            out['size'] = size[0]
        local = game_file(self.mods, path)
        if not local and path in self.online:
            out.update(filename=path, x=x, y=y)
            return out
        name = self.cut(path, x, y, w * cols, h * rows)
        if not name:
            return None
        out['filename'] = f'{PREFIX}{name}.webp'
        return out

    def layers(self, a, direction=0, shift=None, **more):
        """The layers of an animation (or picture) that the editor draws, as a list"""
        if not a:
            return []
        if isinstance(a, list):
            return [l for x in a for l in self.layers(x, direction, shift, **more)]
        if isinstance(a.get('layers'), list):
            return self.layers(a['layers'], direction, shift, **more)
        if 'sheet' in a:
            return self.layers(a['sheet'], direction, shift, **more)
        if a.get('draw_as_shadow') or a.get('draw_as_glow') or a.get('draw_as_light') \
                or a.get('blend_mode', 'normal') != 'normal':
            return []
        if (a.get('filename') or '').endswith('/empty.png'):
            return []
        s = self.sprite(a, direction if a.get('direction_count', 1) > 1 else 0)
        if not s:
            return []
        if shift and any(shift):
            old = s.get('shift', [0, 0])
            s['shift'] = [old[0] + shift[0], old[1] + shift[1]]
        s.update(more)
        return [s]


def of_dir(v, d):
    """The part of a 4 or 8 way definition for a direction name"""
    if isinstance(v, dict) and 'north' in v:
        return v.get(d) or v['north']
    return v


def visualisations(sp, p, gs, d):
    """(behind, in front) layers of the working visualisations that are always drawn"""
    behind, front = [], []
    # Pipes that belong to the fluid boxes
    pipes = {n: fb.get('production_type') for fb in p.get('fluid_boxes') or []
             for n in fb.get('enable_working_visualisations') or []}
    waypoint = ((gs.get('shift_animation_waypoints') or {}).get(d) or [[0, 0]])[0]
    for v in gs.get('working_visualisations') or []:
        if not v.get('always_draw') or v.get('apply_recipe_tint') or v.get('apply_tint') \
                or v.get('mining_drill_scorch_mark'):
            continue
        if v.get('draw_in_states') and 'idle' not in v['draw_in_states']:
            continue
        # (the wheels of the big mining drill: moving, or still)
        if v.get('enabled_in_animated_shift_during_waypoint_stop') is False:
            continue
        more = {}
        if v.get('enabled_by_name'):
            if v.get('name') not in pipes:
                continue
            more['fbe_if'] = pipes[v['name']]
        x, y = v.get(d + '_position') or [0, 0]
        if v.get('animated_shift'):
            x, y = x + waypoint[0], y + waypoint[1]
        out = sp.layers(v.get(d + '_animation') or v.get('animation'), 0, [x, y], **more)
        order = v.get(d + '_secondary_draw_order', v.get('secondary_draw_order', 0))
        (behind if order < 0 else front).extend(out)
    return behind, front


def crafting_machine(sp, p, d, i):
    gs = p['graphics_set']
    behind, front = visualisations(sp, p, gs, d)
    main = gs.get('idle_animation') if gs.get('always_draw_idle_animation') else gs.get('animation')
    return sp.layers(of_dir(p.get('integration_patch') or gs.get('integration_patch'), d)) + behind \
        + sp.layers(of_dir(main or gs.get('idle_animation'), d)) + front


def turret(sp, p, d, i):
    base = p['graphics_set']['base_visualisation']
    out = []
    for b in base if isinstance(base, list) else [base]:
        if 'folded' in b.get('enabled_states', ['folded']):
            out += sp.layers(of_dir(b['animation'], d))
    folded = p['folded_animation']
    # (4 directions in the sheet, or one definition for each)
    return out + sp.layers(of_dir(folded, d), 0 if 'north' in folded else i // 2)


def agricultural_tower(sp, p, d, i):
    # The top of the crane, turned east. Its arm is left out: it would cover the buildings around.
    crane = p['crane']
    hub = crane['parts'][0]
    turn = hub['rotated_sprite']['direction_count'] // 4
    x, y, z = (a + b / 2 for a, b in zip(crane['origin'], hub['static_length']))
    # (the game draws things z tiles high half as much up)
    return crafting_machine(sp, p, d, i) + sp.layers(hub['rotated_sprite'], turn, [x, y - z / 2])


def asteroid_collector(sp, p, d, i):
    # (below_ground_pictures: the part that hangs under the edge of the space platform)
    gs = p['graphics_set']
    return sp.layers(gs['below_arm_pictures'], i // 2) + sp.layers(of_dir(gs['animation'], d))


def cargo_layers(sp, pictures, hatches):
    """The layers of a cargo building. The editor puts the walls (withCargoConnections) between
    them, so they need their render_layer. Hatches: (layer, back), the pictures that cover them,
    then (layer, front)"""
    pictures = [(x['render_layer'], sp.layers(x, render_layer=x['render_layer'])) for x in pictures]
    covers = ('cargo-hatch', 'above-inserters')
    back, front = ([l for layer, a, shift in side for l in sp.layers(a, 0, shift, render_layer=layer)]
                   for side in hatches)
    return [l for k, ls in pictures if k not in covers for l in ls] + back \
        + [l for k, ls in pictures if k in covers for l in ls] + front


def cargo_bay(sp, p, d, i, graphics='graphics_set'):
    hatches = [('cargo-hatch', h['hatch_graphics'], h['offset']) for h in p.get('hatch_definitions') or []]
    return cargo_layers(sp, of_dir(p[graphics]['picture'], d), (hatches, []))


def platform_hub(sp, p, d, i):
    # (graphics_set.animation: only the lights of the cockpit)
    hatches = p['cargo_station_parameters']['giga_hatch_definitions']
    return cargo_layers(sp, p['graphics_set']['picture'], [
        [(h['hatch_render_layer_' + k], h['hatch_graphics_' + k], None) for h in hatches if 'hatch_graphics_' + k in h]
        for k in ('back', 'front')])


# The names of the wall pieces in the base game data of fbe.teoxoy.com, in the order of `tileset`
WALLS = [
    'top_wall', 'right_wall', 'bottom_wall', 'left_wall',
    *(f'{v}_{h}_{kind}_corner' for kind in ('outer', 'inner') for v in ('top', 'bottom') for h in ('left', 'right')),
]


def cargo_connections(sp, c):
    """The walls around cargo buildings, as in the base game data: { name: [variation] }. The
    variations of straight walls take turns: the first of each kind for even cells, then for odd
    ones, then the second ones"""
    def piece(layers):
        out = []
        for l in layers:
            for q in l.get('layers', [l]):
                if q.get('draw_as_shadow') or q.get('draw_as_glow'):
                    continue
                # (one image with the whole sheet: there are 40 pieces of 4 layers)
                name = sp.cut(q['filename'], 0, 0, q['width'] * 8, q['height'] * 5)
                out.append({**{k: q[k] for k in ('x', 'y', 'width', 'height', 'shift', 'scale')},
                            'filename': f'{PREFIX}{name}.webp', 'render_layer': l['render_layer']})
        return out
    out = {name: [piece(v) for n in range(len(cells[0])) for v in [cell[n] for cell in cells]]
           for name, cells in zip(WALLS, c['tileset'])}
    out.update({k: [piece(v) for v in c[k]] for k in c if k.startswith('bridge_')})
    return out


# How to get the layers of a building in a direction (name and index in DIRS), by type
LAYERS = {
    'agricultural-tower': agricultural_tower,
    'ammo-turret': turret,
    'assembling-machine': crafting_machine,
    'asteroid-collector': asteroid_collector,
    'cargo-bay': cargo_bay,
    'electric-turret': turret,
    'furnace': crafting_machine,
    'fusion-generator': lambda sp, p, d, i: sp.layers(p['graphics_set'][d + '_graphics_set']['animation']),
    'fusion-reactor': lambda sp, p, d, i: sp.layers(p['graphics_set']['structure']),
    'lab': lambda sp, p, d, i: sp.layers(p['off_animation']),
    'lightning-attractor': lambda sp, p, d, i: sp.layers(p['chargable_graphics']['picture']),
    'mining-drill': crafting_machine,
    'space-platform-hub': platform_hub,
    'thruster': crafting_machine,
}


def belt(sp, p):
    """The graphics keys that the editor's functions for belts read"""
    a = p['belt_animation_set']
    out = {'belt_animation_set': {
        **{k: v for k, v in a.items() if k.endswith('_index')},
        # one frame of each direction and curve
        'animation_set': sp.sprite(a['animation_set'], rows=a['animation_set']['direction_count']),
    }}
    if p['type'] == 'splitter':
        for k in ('structure', 'structure_patch'):
            out[k] = {d: (sp.layers(p[k][d]) or [None])[0] for d in CARDINALS}
    elif 'structure' in p:
        out['structure'] = {k: {'sheet': sp.sprite(v['sheet'], cols=4)}
                            for k, v in p['structure'].items() if 'frozen' not in k and 'sheet' in v}
    if 'connector_frame_sprites' in p:
        c = p['connector_frame_sprites']
        out['connector_frame_sprites'] = {
            'frame_main': {'sheet': sp.sprite(c['frame_main']['sheet'], cols=4, rows=7)},
            'frame_back_patch': {'sheet': sp.sprite(c['frame_back_patch']['sheet'], cols=3)},
        }
    return out


def inserter(sp, p):
    return {
        'platform_picture': {'sheet': sp.sprite(p['platform_picture']['sheet'], cols=4)},
        **{k: sp.sprite(p[k]) for k in ('hand_base_picture', 'hand_open_picture')},
    }


def reactor(sp, p):
    n = len(p['heat_buffer']['connections'])
    return {
        'picture': {'layers': sp.layers(p['picture'])},
        **{k: {'sheet': sp.sprite(p[k]['sheet'], cols=n)}
           for k in ('connection_patches_connected', 'connection_patches_disconnected')},
    }


OWN_FUNCTION = {
    'inserter': inserter, 'loader': belt, 'reactor': reactor, 'splitter': belt,
    'transport-belt': belt, 'underground-belt': belt,
}


def fluid_box(sp, fb):
    """Pipe covers and pipe pictures of a fluid box, by direction"""
    out = {}
    if fb.get('pipe_covers'):
        out['pipe_covers'] = {d: {'layers': sp.layers(fb['pipe_covers'][d])[:1]} for d in CARDINALS}
    if fb.get('pipe_picture'):
        pictures = {d: sp.layers(of_dir(fb['pipe_picture'], d)) for d in CARDINALS}
        if any(pictures.values()):
            out['fbe_pipe_pictures'] = pictures
    return out


def connector(sp, c):
    sprites = c.get('sprites') or {}
    return {'sprites': {k: sp.sprite(sprites[k]) for k in ('connector_main', 'wire_pins', 'led_blue_off')
                        if sprites.get(k)}}


def rounded(v):
    if isinstance(v, float):
        return int(v) if v == int(v) else round(v, 5)
    if isinstance(v, dict):
        # (x and y 0, scale 1... are what the editor uses without them)
        return {k: rounded(x) for k, x in v.items() if x is not None and not (k in ('x', 'y') and x == 0)}
    if isinstance(v, list):
        return [rounded(x) for x in v]
    return v


def main(raw_path, root, base_path):
    raw = json.load(open(raw_path))['raw']
    gamedata = json.load(open(os.path.join(DATA, 'gamedata.json')))
    entities = gamedata['entities']
    tiles = [n for n, t in gamedata['tiles'].items() if 'thawed_variant' not in t]
    online = set(re.findall(r'"(__[^"]+\.png)"', open(base_path).read()))
    sp = Sprites(root, online)
    out = {}
    for name, e in sorted(entities.items()):
        if not e.get('fbe_placeholder'):
            continue
        p = raw[e['type']][name]
        if p['type'] in OWN_FUNCTION:
            patch = OWN_FUNCTION[p['type']](sp, p)
        elif p['type'] in LAYERS:
            by_dir = {}
            for i, d in enumerate(DIRS):
                if i % 2 == 0 or 'building-direction-8-way' in p.get('flags', []):
                    by_dir[i * 2] = LAYERS[p['type']](sp, p, d, i)
            if not all(by_dir.values()):
                print(f'{name}: no sprites, it stays a box', file=sys.stderr)
                continue
            # Same in every direction
            if all(v == by_dir[0] for v in by_dir.values()):
                by_dir = {0: by_dir[0]}
            patch = {'fbe_sprites': by_dir}
        else:
            print(f'{name}: unknown type {p["type"]}, it stays a box', file=sys.stderr)
            continue
        if 'platform_graphics_set' in p:
            patch['fbe_platform_sprites'] = {0: cargo_bay(sp, p, 'north', 0, 'platform_graphics_set')}
        if p['type'] == 'space-platform-hub':
            patch['graphics_set'] = {'connections': cargo_connections(sp, p['graphics_set']['connections'])}
        for k in ('input_fluid_box', 'output_fluid_box'):
            if k in p and fluid_box(sp, p[k]):
                patch[k] = fluid_box(sp, p[k])
        if p.get('fluid_boxes'):
            patch['fluid_boxes'] = [fluid_box(sp, fb) for fb in p['fluid_boxes']]
        c = p.get('circuit_connector')
        if c:
            patch['circuit_connector'] = [connector(sp, x) for x in c] if isinstance(c, list) else connector(sp, c)
        out[name] = rounded(patch)
    for name in tiles:
        v = tile_picture(raw, name)
        # (a pattern: the first of its variations)
        pattern = 'material_background' in raw['tile'][name]['variants']
        w, h = (8, 8) if pattern else (v['count'], 1)
        image = f"{PREFIX}{sp.cut(v['picture'], 0, v.get('y', 0), 64 * w, 64 * h)}.webp"
        out[name] = {'variants': {'material_background': {'picture': image, 'count': 1}} if pattern else
                     {'main': [{'picture': image, 'count': v['count'], 'size': 1}]}}
    sp.write()
    json.dump(out, open(os.path.join(OUT, 'sprites.json'), 'w'), separators=(',', ':'), sort_keys=True)
    size = sum(os.path.getsize(os.path.join(OUT, f)) for f in os.listdir(OUT))
    print(f'{len(out) - len(tiles)} buildings, {len(tiles)} tiles, {len(sp.images)} images, {size / 1e6:.1f} MB', file=sys.stderr)
    for m in sorted(sp.missing):
        print(f'  not found: {m}', file=sys.stderr)


if __name__ == '__main__':
    if len(sys.argv) != 4:
        print(__doc__, file=sys.stderr)
        sys.exit(1)
    main(*sys.argv[1:])
