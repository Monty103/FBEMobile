# Game data from wube/factorio-data

`load_prototypes.py` runs Factorio's data stage (the Lua prototype files that Wube publishes at
https://github.com/wube/factorio-data, for 2.1 with Quality and Space Age) and writes `data.raw`
as JSON. Graphics and sounds are not in factorio-data; the loader skips them (missing graphics
files are replaced by empty stand-ins, so the prototype files still run). Given the game's
graphics folder as a 4th argument, it also reads the sprite sizes Space Age keeps in `.lua` files
next to its images, so the sprite definitions are complete.

The loader runs the game's code in standard Lua, whose `pairs` order is random. Factorio's Lua
has a fixed order, and the recycler relies on it (it adds recipes while it loops over them), so
the loader replaces `pairs` with one that goes over sorted keys: every run gives the same data.

`convert.py` turns that into the data the editor merges over the base game data from
fbe.teoxoy.com: `packages/editor/src/data/gamedata.json`.

```sh
python3 -m venv .venv && .venv/bin/pip install lupa
git clone --depth 1 https://github.com/wube/factorio-data /path/to/factorio-data
curl -o data.json https://fbe.teoxoy.com/data/data.json
.venv/bin/python -c "import json; json.dump(json.load(open('data.json'))['defines'], open('defines.json', 'w'))"
.venv/bin/python scripts/gamedata/load_prototypes.py /path/to/factorio-data defines.json raw.json graphics
.venv/bin/python scripts/gamedata/convert.py raw.json data.json packages/editor/src/data/gamedata.json
```

### Getting the game's graphics

The game's graphics folders are several GB; the editor needs about 160 MB of them.
`collect_graphics.py` copies just those files out of the game: put it in the game's `data` folder
(the one with `base`, `core`, `space-age`...) and run it (`python collect_graphics.py`, or
double-click it; only Python 3 is needed). It writes a `graphics` folder (one folder per mod);
copy that into the repository's main folder. Its list of files is written by `convert.py`: every
icon the editor shows, the sprites of the new buildings (without shadows, which the editor
doesn't draw) and the `.lua` files with sprite sizes that the prototype code reads (recorded by
`load_prototypes.py`). The repository's `graphics` folder is then the `<graphics>` argument of
`load_prototypes.py` and `import_graphics.py`.

### Icon images

`import_graphics.py` copies the icon images listed in `icon-sources.json` (written by
`convert.py`) from the game's graphics into `packages/editor/src/data/icons/`, as 64×64 PNGs
(game icon files also hold smaller copies; only the icon itself is kept). The graphics folder
has one folder per mod, like the game's `data` folder: `core`, `quality`, `space-age`... (any
letter case, with or without the `graphics` folder level).

```sh
.venv/bin/pip install pillow
.venv/bin/python scripts/gamedata/import_graphics.py graphics
.venv/bin/python scripts/gamedata/convert.py raw.json data.json packages/editor/src/data/gamedata.json
```

The last step only updates `missing-icons.md`. The icons fbe.teoxoy.com does have are copied as
well, to `icons/__<mod>__/graphics/...`; the editor uses those first, since the game's are newer.

### Building images

`import_sprites.py` cuts the images of the new buildings out of the game's graphics, into
`packages/editor/src/data/sprites/`. The game's files are animations with up to hundreds of
frames; only the still frames the editor shows are kept, as WebP.

```sh
.venv/bin/python scripts/gamedata/import_sprites.py raw.json graphics data.json
```

It also writes `sprites.json`, which the editor merges into the prototypes of the buildings:

- **Most buildings** get `fbe_sprites`: the layers to draw in each direction. The function for each
  prototype type is in `LAYERS`; pipes that depend on the recipe have `fbe_if`.
- **Belts, inserters and the heating tower** get the prototype's own graphics keys, for the draw
  functions the editor already has (`OWN_FUNCTION`).
- Pipe covers, pipe pictures and circuit connectors.
- **Cargo bays** also get `fbe_platform_sprites`, their look on a space platform, and the
  **platform hub** the wall pieces used there (`graphics_set.connections`).
- **Tiles** get `variants` with their one-tile pictures, or a pattern of 8×8 tiles.

Left out on purpose: shadows and glows (the editor doesn't draw them), the arm of the agricultural
tower (it would cover the buildings around it), and the parts of the asteroid collector under the
edge of a space platform. A building without sprites is drawn as a labelled box.

`defines.json` is the `defines` table of the game (the `defines` key of the editor's `data.json`).
`load_prototypes.py` may report an error for `space-age/prototypes/ambient-sounds.lua` (sounds
only, not needed).

## What `convert.py` does

- **Items, fluids, recipes, signals and the inventory layout** are replaced by the 2.1 ones
  (hidden ones are left out, except recycling recipes). Graphics, sounds and keys the editor
  doesn't use are removed.
- **Buildings the editor already draws** (from fbe.teoxoy.com) get their 2.1 game values (speeds,
  power, module slots, quality fields...).
- **New buildings** (listed in `NEW_ENTITIES`) are added without graphics and marked
  `"fbe_placeholder": true`; their images come from `import_sprites.py`, else the editor draws
  them as labelled boxes.
- **New tiles** (listed in `NEW_TILES`) are added the same way. The frozen versions of tiles are added
  with their `thawed_variant`, whose picture the editor uses.
- **Icons**: a prototype's own icon if fbe.teoxoy.com has the file, else the base game's icon of
  the same name, else its own icon with the missing files renamed to `__fbe__/icon/<file>.png`.
  The editor uses `packages/editor/src/data/icons/<file>.png` for those if it is there, else it
  draws a placeholder (`packages/editor/src/common/placeholders.ts`). Layered icons with missing
  files get `fbe_icon_fallback` (the recycled item, or the recipe's product) for meanwhile.
- **`missing-icons.md`**: the icon images that `packages/editor/src/data/icons/` doesn't have
  yet, and what uses each. Adding an image needs no other step; run `convert.py` again to update
  the list.
- **Names**: the base game's English names, else made from the internal name (factorio-data has
  no locale files).
- Also writes `qualities`, `resources` (mining time, results, required fluid) and `plants`
  (growth time, results) for Rates.

To support another building, add it to `NEW_ENTITIES`, run `import_sprites.py` again and, if Rates should count it in a special
way, to `packages/editor/src/core/rates.ts`.
