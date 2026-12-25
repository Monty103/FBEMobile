"""
Turns the data.raw that load_prototypes.py writes (Factorio 2.1 with Quality and Space Age) into
the game data the editor merges over its base game data (data.json from fbe.teoxoy.com).

    python convert.py <raw.json> <data.json> <out.json>

- Items, fluids, recipes, virtual signals and the inventory layout are replaced by the 2.1 ones.
- Entities that data.json has keep their graphics; only their game values (crafting speed,
  categories, modules, energy...) are updated to 2.1.
- Space Age buildings are added without graphics (Wube doesn't publish them): the editor draws
  them as labelled placeholders ("fbe_placeholder": true).
- Icon files that fbe.teoxoy.com doesn't have become "__fbe__/icon/<file name>.png". The editor
  uses packages/editor/src/data/icons/<file name>.png for them if it is there, else it draws a
  placeholder. Layered icons with such files get "fbe_icon_fallback", a simpler icon the editor
  uses while a layer's image is missing. The files still missing are listed in missing-icons.md.
- Qualities are added ("qualities").
"""
import json
import os
import re
import sys

ICON = '__fbe__/icon/{}'
HERE = os.path.dirname(os.path.abspath(__file__))
ICON_DIR = os.path.join(HERE, '..', '..', 'packages', 'editor', 'src', 'data', 'icons')
MISSING_LIST = os.path.join(HERE, 'missing-icons.md')
# The game file of each __fbe__/icon/ file (for import_graphics.py)
ICON_SOURCES = os.path.join(HERE, 'icon-sources.json')
# The script that copies the graphics the editor needs out of the game (its list is written here)
COLLECT_SCRIPT = os.path.join(HERE, 'collect_graphics.py')

# Space Age buildings that can be in a blueprint. Vehicles, robots and plants can't; elevated
# rails are drawn by the editor from its own dummy entities.
NEW_ENTITIES = [
    'agricultural-tower', 'asteroid-collector', 'big-mining-drill', 'biochamber', 'biolab',
    'captive-biter-spawner', 'cargo-bay', 'crusher', 'cryogenic-plant', 'electromagnetic-plant',
    'foundry', 'fusion-generator', 'fusion-reactor', 'heating-tower', 'lightning-collector',
    'lightning-rod', 'railgun-turret', 'recycler', 'rocket-turret', 'stack-inserter',
    'tesla-turret', 'thruster', 'turbo-splitter', 'turbo-transport-belt', 'turbo-underground-belt',
    'turbo-loader', 'landing-pad-unloading-bay', 'space-platform-hub',
]
# Space Age tiles that can be in a blueprint (the editor can't load one with a tile that it
# doesn't know). Their frozen versions on Aquilo, and those of the base game's tiles, are added too:
# they have a `thawed_variant`, whose picture the editor uses.
NEW_TILES = [
    'space-platform-foundation', 'foundation', 'ice-platform', 'artificial-yumako-soil',
    'artificial-jellynut-soil', 'overgrowth-yumako-soil', 'overgrowth-jellynut-soil',
]

# Game values of entities that the editor and the rate calculator read. Entities from data.json
# get these from 2.1; everything else (graphics, fluid box layout, wire points) stays as it was.
ENTITY_GAME_KEYS = {
    'max_health', 'crafting_categories', 'crafting_speed', 'energy_usage', 'module_slots',
    'allowed_effects', 'allowed_module_categories', 'effect_receiver', 'fixed_recipe',
    'fixed_quality', 'mining_speed', 'resource_categories', 'resource_drain_rate_percent',
    'uses_force_mining_productivity_bonus', 'distribution_effectivity',
    'distribution_effectivity_bonus_per_quality_level', 'profile', 'beacon_counter',
    'supply_area_distance', 'pumping_speed', 'fluid_usage_per_tick', 'maximum_temperature',
    'effectivity', 'target_temperature', 'energy_consumption', 'consumption', 'neighbour_bonus',
    'production', 'researching_speed', 'science_pack_drain_rate_percent', 'inputs', 'speed',
    'max_distance', 'next_upgrade', 'rocket_parts_required', 'module_slots_quality_bonus',
    'crafting_speed_quality_multiplier', 'energy_usage_quality_multiplier', 'buffer_capacity',
    'max_power_output', 'perceived_performance', 'trash_inventory_size', 'result_inventory_size',
    'source_inventory_size', 'vector_to_place_result',
}
ENERGY_SOURCE_GAME_KEYS = {
    'type', 'usage_priority', 'drain', 'buffer_capacity', 'input_flow_limit', 'output_flow_limit',
    'emissions_per_minute', 'effectivity', 'fuel_categories', 'fuel_inventory_size',
    'burnt_inventory_size', 'max_temperature', 'min_working_temperature', 'specific_heat',
    'max_transfer', 'burns_fluid', 'scale_fluid_usage', 'fluid_usage_per_tick',
}
# Keys that only hold graphics, sounds or effects of an entity (not needed without graphics)
GRAPHICS_KEYS = {
    'graphics_set', 'platform_graphics_set', 'graphics_set_flipped', 'wet_mining_graphics_set', 'pictures', 'picture',
    'animation', 'animations', 'working_visualisations', 'water_reflection', 'integration_patch',
    'corpse', 'dying_explosion', 'damaged_trigger_effect', 'dying_trigger_effect', 'remnants',
    'resistances', 'pipe_covers', 'pipe_picture', 'pipe_picture_frozen', 'smoke', 'light_flicker',
    'frozen_patch', 'radius_visualisation_specification',
    'belt_animation_set', 'structure', 'structure_patch', 'platform_picture',
    'hand_base_picture', 'hand_open_picture', 'hand_closed_picture', 'hand_base_shadow',
    'hand_open_shadow', 'hand_closed_shadow', 'folded_animation', 'preparing_animation',
    'prepared_animation', 'attacking_animation', 'folding_animation', 'ending_attack_animation',
    'starting_attack_animation', 'energy_glow_animation', 'base_picture', 'chargable_graphics',
    'plumes', 'flame_effect', 'heat_glow', 'working_light_picture', 'lower_layer_picture',
    'heat_lower_layer_picture', 'connection_patches_connected', 'connection_patches_disconnected',
    'heat_connection_patches_connected', 'heat_connection_patches_disconnected', 'wire_shadow',
    'alt_icon_draw_specification', 'open_door_trigger_effect', 'close_door_trigger_effect',
    'graphics', 'arm_01_back_animation', 'shadow', 'frozen_patch_in', 'frozen_patch_out',
    'stack_size_bonus_visualisation', 'turret_base_visualisation', 'beam',
    'factoriopedia_simulation', 'factoriopedia_description', 'created_effect', 'crane',
    'arm_color_gradient', 'monitor_visualization_tint', 'harvesting_procedure_points',
    'planting_procedure_points', 'placeable_position_visualization', 'tile_buildability_rules',
}


# Keys of items and recipes that the editor doesn't use (combat, GUI and map details)
UNUSED_KEYS = {
    'crafting_machine_tint', 'enabled', 'unlock_results', 'allow_decomposition', 'auto_recycle',
    'factoriopedia_alternative', 'factoriopedia_simulation', 'factoriopedia_description',
    'hide_from_signal_gui', 'hide_from_player_crafting', 'hide_from_stats', 'attack_parameters',
    'capsule_action', 'ammo_type', 'random_tint_color', 'select', 'alt_select',
    'super_forced_select', 'reverse_select', 'alt_reverse_select', 'spoil_to_trigger_result',
    'default_import_location', 'localised_description', 'requester_paste_multiplier',
    'surface_conditions', 'resistances', 'durability_description_key', 'durability_description_value',
}


def is_sprite(v):
    # (collision masks also have "layers", as a dict)
    return isinstance(v, dict) and ('filename' in v or 'filenames' in v
                                    or isinstance(v.get('layers'), list)
                                    or 'stripes' in v or 'sheet' in v or 'sheets' in v)


def strip(v, depth=0):
    """Removes graphics and sounds; keeps the game values"""
    if isinstance(v, dict):
        out = {}
        for k, x in v.items():
            if k in GRAPHICS_KEYS or 'sound' in k or k.endswith('_sprites') or is_sprite(x):
                continue
            x = strip(x, depth + 1)
            if x is None or x == {} or x == []:
                continue
            out[k] = x
        return out
    if isinstance(v, list):
        out = [strip(x, depth + 1) for x in v if not is_sprite(x)]
        return [x for x in out if x is not None]
    return v


def file_names(v, out):
    if isinstance(v, str):
        if v.endswith('.png'):
            out.add(v)
    elif isinstance(v, dict):
        for x in v.values():
            file_names(x, out)
    elif isinstance(v, list):
        for x in v:
            file_names(x, out)
    return out


def label(name):
    """english-name -> English name (the game's names are sentence case like this)"""
    s = name.replace('-', ' ')
    s = re.sub(r'\bem\b', 'EM', s)
    return s[:1].upper() + s[1:]


def main(raw_path, fbe_path, out_path):
    src = json.load(open(raw_path))
    raw = src['raw']
    fbe = json.load(open(fbe_path))
    available = file_names(fbe, set())

    def proto(kind_types, name):
        for t in kind_types:
            p = raw.get(t, {}).get(name)
            if p:
                return p
        return None

    item_types = sorted(t for t, v in raw.items()
                        if any('stack_size' in p for p in v.values()) and t != 'space-platform-starter-pack')
    all_items = {n: p for t in item_types for n, p in raw[t].items()}

    icon_sources = {}

    def file_of(f):
        """A game icon file, or the editor's name for it if fbe.teoxoy.com doesn't have it"""
        if f in available:
            return f
        icon_sources[f.rsplit('/', 1)[-1]] = f
        return ICON.format(f.rsplit('/', 1)[-1])

    def icon_of(p, fallback):
        """Icon fields of a prototype: its own if fbe.teoxoy.com has the files, else the base
        game's, else its own with the missing files renamed (see file_of)"""
        if p.get('icons'):
            files = [i.get('icon') for i in p['icons']]
            if all(f in available for f in files):
                return {'icons': [{k: v for k, v in i.items() if k != 'floating'} for i in p['icons']]}
        elif p.get('icon') and p['icon'] in available:
            out = {'icon': p['icon']}
            if p.get('icon_size'):
                out['icon_size'] = p['icon_size']
            return out
        if fallback and (fallback.get('icon') or fallback.get('icons')):
            return {k: fallback[k] for k in ('icon', 'icons', 'icon_size') if k in fallback}
        if p.get('icons'):
            return {'icons': [{**{k: v for k, v in i.items() if k != 'floating'}, 'icon': file_of(i['icon'])}
                              for i in p['icons']]}
        if p.get('icon'):
            return {'icon': file_of(p['icon']), 'icon_size': p.get('icon_size', 64)}
        return {'icon': ICON.format(p['name'] + '.png'), 'icon_size': 64}

    def icon_fields(p):
        return {k: p[k] for k in ('icon', 'icons', 'icon_size') if k in p}

    def needs_files(icon):
        return any(f.startswith('__fbe__/') for f in file_names(icon, set()))

    def with_fallback(icon, fallback):
        """Layered icons with missing files: a simpler icon for while they are missing"""
        if icon.get('icons') and len(icon['icons']) > 1 and needs_files(icon) and fallback:
            return {**icon, 'fbe_icon_fallback': fallback}
        return icon

    def with_icon(p, old):
        out = strip({k: v for k, v in p.items() if k not in ('icon', 'icons', 'icon_size', 'pictures',
                                                              'dark_background_icon', 'dark_background_icons')
                     and k not in UNUSED_KEYS})
        out.update(icon_of(p, old))
        if old and old.get('localised_name'):
            out['localised_name'] = old['localised_name']
        else:
            out['localised_name'] = label(p['name'])
        return out

    placeholder_icons = set()

    # ---- Entities ----
    entity_types = {t for t, v in raw.items() if any('collision_box' in p for p in v.values())}
    entities = {}
    for name, old in fbe['entities'].items():
        p = proto(entity_types, name)
        if not p:
            continue
        patch = {k: v for k, v in p.items() if (k in ENTITY_GAME_KEYS or 'quality' in k)}
        for k in ENTITY_GAME_KEYS:
            # 2.1 dropped it (e.g. basic-crafting): remove it here too
            if k in old and k not in p and k not in ('next_upgrade',):
                patch[k] = None
        if isinstance(p.get('energy_source'), dict) and isinstance(old.get('energy_source'), dict):
            es = {k: v for k, v in p['energy_source'].items() if k in ENERGY_SOURCE_GAME_KEYS}
            patch['energy_source'] = {**old['energy_source'], **es}
        patch = {k: v for k, v in strip(patch).items()} | {k: None for k, v in patch.items() if v is None}
        changed = {k: v for k, v in patch.items() if old.get(k) != v}
        if changed:
            entities[name] = changed
    for name in NEW_ENTITIES:
        p = proto(entity_types, name)
        if not p:
            print('missing entity', name, file=sys.stderr)
            continue
        item = all_items.get(name)
        e = strip({k: v for k, v in p.items() if k not in ('icon', 'icons', 'icon_size')})
        e.update(icon_of(p, None))
        e['localised_name'] = label(name)
        e['fbe_placeholder'] = True
        if item and item.get('flags'):
            e.setdefault('flags', [])
        entities[name] = e

    # ---- Items ----
    tiles = {}
    frozen = [n for n, t in raw['tile'].items() if t.get('thawed_variant') in {*fbe['tiles'], *NEW_TILES}]
    for name in NEW_TILES + frozen:
        t = raw['tile'][name]
        tiles[name] = {k: t[k] for k in ('type', 'name', 'order', 'subgroup', 'minable', 'next_direction',
                                         'thawed_variant') if k in t}
        tiles[name]['localised_name'] = label(name)
    items = {}
    for name, p in all_items.items():
        old = fbe['items'].get(name)
        # (the hub is hidden, but its icon is needed)
        if p.get('hidden') and not old and name not in NEW_ENTITIES:
            continue
        i = with_icon(p, old)
        if old:
            # How the editor places it (it draws elevated rails from its own dummy entities)
            for k in ('rails', 'place_result', 'place_as_tile'):
                if k in old:
                    i[k] = old[k]
        # (only items that place a tile the editor knows)
        pat = i.get('place_as_tile')
        if pat and pat.get('result') not in {**fbe['tiles'], **tiles}:
            del i['place_as_tile']
        items[name] = i
    # Items of the base game data that 2.1 doesn't have anymore stay (old blueprints use them)
    for name, old in fbe['items'].items():
        items.setdefault(name, old)

    fluids = {}
    for name, p in raw.get('fluid', {}).items():
        if p.get('hidden') and name not in fbe['fluids']:
            continue
        fluids[name] = with_icon(p, fbe['fluids'].get(name))

    signals = dict(fbe['signals'])
    for name, p in raw.get('virtual-signal', {}).items():
        if name not in signals and not p.get('hidden'):
            signals[name] = with_icon(p, None)

    # ---- Recipes ----
    def main_product(r):
        res = r.get('results') or []
        if r.get('main_product'):
            return r['main_product']
        if len(res) == 1:
            return res[0]['name']
        return None

    recipes = {}
    for name, p in raw.get('recipe', {}).items():
        cats = p.get('categories') or ['crafting']
        if p.get('hidden') and 'recycling' not in cats and name not in fbe['recipes']:
            continue
        r = strip({k: v for k, v in p.items() if k not in ('icon', 'icons', 'icon_size') and k not in UNUSED_KEYS})
        r['categories'] = cats
        r.pop('category', None)
        old = fbe['recipes'].get(name)
        recycled = items.get(name[:-len('-recycling')]) if name.endswith('-recycling') else None
        mp = main_product(p)
        prod = items.get(mp) or fluids.get(mp)
        own = icon_of(p, old) if p.get('icon') or p.get('icons') else None
        if recycled:
            # The recycling icon is the item's icon on a recycling symbol (until we have the
            # symbol's images, just the item's)
            r.update(with_fallback(own, icon_fields(recycled)) if own else icon_fields(recycled))
        elif own and needs_files(own) and prod and not needs_files(icon_fields(prod)):
            # (e.g. casting recipes: the product with the molten metal on top. The product's
            # icon until there are images of the missing layers)
            r.update({**own, 'fbe_icon_fallback': icon_fields(prod)})
        else:
            r.update(with_fallback(own, None) if own else
                     icon_fields(prod) if prod else icon_of(p, old))
        if old and old.get('localised_name'):
            r['localised_name'] = old['localised_name']
        else:
            mp = main_product(p)
            prod = items.get(mp) or fluids.get(mp)
            r['localised_name'] = prod['localised_name'] if prod and not name.endswith('-recycling') \
                else label(name)
            if name.endswith('-recycling') and prod is None:
                base = items.get(name[:-len('-recycling')])
                if base:
                    r['localised_name'] = base['localised_name'] + ' recycling'
        recipes[name] = r

    # ---- Qualities ----
    qualities = {}
    for name, p in raw.get('quality', {}).items():
        if p.get('hidden'):
            continue
        q = with_icon(p, None)
        c = p.get('color', [1, 1, 1])
        if isinstance(c, dict):
            c = [c.get('r', 0), c.get('g', 0), c.get('b', 0)]
        if max(c[:3]) > 1:
            c = [x / 255 for x in c[:3]]
        q['color'] = c[:3]
        qualities[name] = q

    # ---- Inventory layout (groups, subgroups, then entries by order) ----
    groups = raw.get('item-group', {})
    subgroups = raw.get('item-subgroup', {})
    entries = {}

    def add_entry(p, data):
        if p.get('hidden') or p['name'] in entries:
            return
        sg = p.get('subgroup') or ('fluid' if p['type'] == 'fluid' else 'other')
        if sg not in subgroups:
            return
        e = {'name': p['name'], 'order': p.get('order', '')}
        for k in ('icon', 'icons', 'icon_size'):
            if k in data:
                e[k] = data[k]
        entries[p['name']] = (sg, e)

    for name, p in all_items.items():
        if name in items:
            add_entry(p, items[name])
    for name, p in raw.get('fluid', {}).items():
        if name in fluids:
            add_entry(p, fluids[name])
    for name, p in raw.get('virtual-signal', {}).items():
        if name in signals:
            add_entry(p, signals[name])
    for name, p in raw.get('recipe', {}).items():
        if name in recipes and name not in items and name not in fluids:
            sg = p.get('subgroup')
            if not sg:
                mp = main_product(p)
                sg = (all_items.get(mp) or raw.get('fluid', {}).get(mp) or {}).get('subgroup')
            if sg:
                add_entry({**p, 'subgroup': sg}, recipes[name])

    layout = []
    for gname, g in sorted(groups.items(), key=lambda kv: (kv[1].get('order', ''), kv[0])):
        sgs = []
        for sname, s in sorted(subgroups.items(), key=lambda kv: (kv[1].get('order', ''), kv[0])):
            if s.get('group') != gname:
                continue
            its = sorted((e for sg, e in entries.values() if sg == sname),
                         key=lambda e: (e['order'], e['name']))
            if its:
                sgs.append({'name': sname, 'order': s.get('order', ''), 'items': its})
        if not sgs:
            continue
        old = next((x for x in fbe['inventoryLayout'] if x['name'] == gname), None)
        lg = {'name': gname, 'order': g.get('order', ''), 'subgroups': sgs,
              'localised_name': old['localised_name'] if old else label(gname)}
        lg.update(icon_of(g, old))
        layout.append(lg)
    # The editor's creative group (infinity chests, etc.: hidden in the game)
    layout += [g for g in fbe['inventoryLayout'] if g['name'] == 'creative']

    # Icon files fbe.teoxoy.com doesn't have, and what uses them (and if those have a fallback)
    used_by = {}
    for kind, part in (('item', items), ('fluid', fluids), ('recipe', recipes), ('signal', signals),
                       ('entity', entities), ('quality', qualities), ('item group', {g['name']: g for g in layout})):
        for n, x in part.items():
            for f in file_names({k: x.get(k) for k in ('icon', 'icons')}, set()):
                if f.startswith('__fbe__/'):
                    used_by.setdefault(f, set()).add((kind, n, 'fbe_icon_fallback' in x))
    placeholder_icons.update(used_by)
    write_missing_list(used_by)
    used_files = {f.rsplit('/', 1)[-1] for f in used_by}
    json.dump({k: v for k, v in sorted(icon_sources.items()) if k in used_files},
              open(ICON_SOURCES, 'w'), indent=1)

    out = {
        'version': src['version'],
        'mods': ['base', 'elevated-rails', 'quality', 'recycler', 'space-age'],
        'items': items,
        'fluids': fluids,
        'signals': signals,
        'recipes': recipes,
        'entities': entities,
        'tiles': tiles,
        'qualities': qualities,
        'inventoryLayout': layout,
        'resources': resources(raw),
        'plants': {n: {'growth_ticks': p.get('growth_ticks'),
                       'results': (p.get('minable') or {}).get('results', []),
                       'seed': next((i for i, x in all_items.items() if x.get('plant_result') == n), None)}
                   for n, p in raw.get('plant', {}).items()},
    }
    json.dump(out, open(out_path, 'w'), separators=(',', ':'), sort_keys=True)
    needed = needed_graphics(raw, src.get('graphics_requires', []), out, icon_sources)
    write_collect_list(needed)
    print(f"items {len(items)}, fluids {len(fluids)}, recipes {len(recipes)}, "
          f"entities {len(entities)} ({sum(1 for e in entities.values() if e.get('fbe_placeholder'))} new), "
          f"qualities {len(qualities)}, placeholder icons {len(placeholder_icons)}", file=sys.stderr)


# Parts of entity graphics the editor doesn't draw
SKIPPED_GRAPHICS = ('frozen', 'reflection', 'sound', 'smoke', 'remnants', 'corpse', 'explosion',
                    'light', 'glow')
# Entity keys with the graphics the editor draws
ENTITY_GRAPHICS = (
    'graphics_set', 'animation', 'picture', 'pictures', 'structure', 'belt_animation_set',
    'base_picture', 'hand_base_picture', 'hand_open_picture', 'hand_closed_picture',
    'platform_picture', 'folded_animation', 'prepared_animation', 'horizontal_animation',
    'vertical_animation', 'chargable_graphics', 'connection_patches_connected',
    'connection_patches_disconnected', 'structure_patch', 'integration_patch',
    'heat_lower_layer_picture', 'lower_layer_picture', 'fluid_box', 'output_fluid_box',
    'fluid_boxes', 'input_fluid_box', 'energy_source', 'on_animation', 'off_animation',
    'base_animation', 'circuit_connector', 'hatch_definitions', 'platform_graphics_set',
    'cargo_station_parameters',
)


def needed_graphics(raw, graphics_requires, out, icon_sources):
    """The game files the editor needs: every icon it shows (the newest version of the base
    game's too), the sprites of the new buildings (no shadows: the editor doesn't draw them) and
    the .lua files with sprite sizes that the prototype code reads"""
    files = {r + '.lua' for r in graphics_requires}

    def icons(v):
        if isinstance(v, dict):
            for k, x in v.items():
                if k in ('icon', 'dark_background_icon') and isinstance(x, str):
                    f = icon_sources.get(x.rsplit('/', 1)[-1], x) if x.startswith('__fbe__/') else x
                    if not f.startswith('__fbe__/'):
                        files.add(f)
                else:
                    icons(x)
        elif isinstance(v, list):
            for x in v:
                icons(x)
    for part in ('items', 'fluids', 'recipes', 'signals', 'qualities', 'entities', 'inventoryLayout'):
        icons(out[part])

    def sprites(v):
        if isinstance(v, dict):
            if v.get('draw_as_shadow') or v.get('draw_as_light') or v.get('draw_as_glow'):
                return
            for k, x in v.items():
                if not any(s in k for s in SKIPPED_GRAPHICS):
                    sprites(x)
        elif isinstance(v, list):
            for x in v:
                sprites(x)
        elif isinstance(v, str) and v.startswith('__') and v.endswith('.png') \
                and 'shadow' not in v.rsplit('/', 1)[-1]:
            files.add(v)
    for name, e in out['entities'].items():
        if e.get('fbe_placeholder'):
            proto = next((raw[t][name] for t in raw if name in raw[t] and 'collision_box' in raw[t][name]), {})
            for k in ENTITY_GRAPHICS:
                sprites(proto.get(k))
            # (only the top of the crane is drawn)
            sprites(((proto.get('crane') or {}).get('parts') or [{}])[0].get('rotated_sprite'))
    files.update(tile_picture(raw, n)['picture'] for n, t in out['tiles'].items() if 'thawed_variant' not in t)
    return sorted(f for f in files if '/graphics/' in f)


def tile_picture(raw, name):
    """The picture of a tile that the editor uses: a pattern of 8x8 tiles, or else the variants that
    are one tile big"""
    if 'material_background' in raw['tile'][name]['variants']:
        return raw['tile'][name]['variants']['material_background']
    return next(v for v in raw['tile'][name]['variants']['main'] if v.get('size', 1) == 1)


def write_collect_list(needed):
    """Puts the list of needed files into collect_graphics.py"""
    script = open(COLLECT_SCRIPT).read()
    start = script.index('NEEDED = """') + len('NEEDED = """')
    end = script.index('"""', start)
    open(COLLECT_SCRIPT, 'w').write(script[:start] + '\n' + '\n'.join(needed) + '\n' + script[end:])


def write_missing_list(used_by):
    """missing-icons.md: the icon images that packages/editor/src/data/icons doesn't have yet"""
    have = set(os.listdir(ICON_DIR)) if os.path.isdir(ICON_DIR) else set()
    names = {f.rsplit('/', 1)[-1]: v for f, v in used_by.items()}
    missing = {f: v for f, v in names.items() if f not in have}
    # Files only used by layered icons that have a simpler icon meanwhile
    optional = {f for f, v in missing.items() if all(fb for _, _, fb in v)}

    def table(files):
        rows = ['| File | Used by |', '| ---- | ------- |']
        for f in sorted(files):
            users = sorted((k, n) for k, n, _ in missing[f])
            shown = ', '.join(f'{n} ({k})' for k, n in users[:3])
            if len(users) > 3:
                shown += f' and {len(users) - 3} more'
            rows.append(f'| `{f}` | {shown} |')
        return rows

    lines = [
        '# Icons that are still placeholders',
        '',
        'Generated by `convert.py`. fbe.teoxoy.com only has the base game\'s graphics, so the icons',
        'of Space Age, Quality and Elevated rails are drawn as placeholders. Put a PNG with exactly',
        'the file name below in `packages/editor/src/data/icons/` and the editor uses it (nothing',
        'else to do; run `convert.py` again to update this list). Square, 64×64 or larger; a game',
        'icon file with its smaller copies on the right (e.g. 120×64) works too.',
        '',
        f'{len(have & set(names))} added, {len(missing) - len(optional)} needed, {len(optional)} optional.',
        '',
        '## Needed',
        '',
        'These show as a placeholder (coloured tile with initials) until the image is added.',
        '',
        *table(set(missing) - optional),
        '',
        '## Optional',
        '',
        'Layers of icons that already show something real meanwhile: recycling recipes show the',
        'recycled item, casting and similar recipes show their product.',
        '',
        *table(optional),
    ]
    open(MISSING_LIST, 'w').write('\n'.join(lines) + '\n')


def resources(raw):
    """Mining results of resources (for mining drills in the rate calculator)"""
    out = {}
    for name, p in raw.get('resource', {}).items():
        m = p.get('minable') or {}
        results = m.get('results') or ([{'type': 'item', 'name': m['result'], 'amount': m.get('count', 1)}]
                                       if m.get('result') else [])
        out[name] = {
            'category': p.get('category', 'basic-solid'),
            'mining_time': m.get('mining_time', 1),
            'results': results,
            'required_fluid': m.get('required_fluid'),
            'fluid_amount': m.get('fluid_amount', 0),
            'infinite': bool(p.get('infinite')),
            'normal': p.get('normal'),
            'minimum': p.get('minimum'),
        }
    return out


if __name__ == '__main__':
    main(*sys.argv[1:])
