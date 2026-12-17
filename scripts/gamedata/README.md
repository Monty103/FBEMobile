# Game data from wube/factorio-data

`load_prototypes.py` runs Factorio's data stage (the Lua prototype files that Wube publishes at
https://github.com/wube/factorio-data, for 2.1 with Quality and Space Age) and writes `data.raw`
as JSON. Graphics and sounds are not in factorio-data; the loader skips them (missing graphics
files are replaced by empty stand-ins, so the prototype files still run).

`convert.py` turns that into the data the editor merges over the base game data from
fbe.teoxoy.com: `packages/editor/src/data/gamedata.json`.

```sh
python3 -m venv .venv && .venv/bin/pip install lupa
git clone --depth 1 https://github.com/wube/factorio-data /path/to/factorio-data
curl -o data.json https://fbe.teoxoy.com/data/data.json
.venv/bin/python -c "import json; json.dump(json.load(open('data.json'))['defines'], open('defines.json', 'w'))"
.venv/bin/python scripts/gamedata/load_prototypes.py /path/to/factorio-data defines.json raw.json
.venv/bin/python scripts/gamedata/convert.py raw.json data.json packages/editor/src/data/gamedata.json
```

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
  `"fbe_placeholder": true`; the editor draws them as labelled boxes.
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

To support another building, add it to `NEW_ENTITIES` and, if Rates should count it in a special
way, to `packages/editor/src/core/rates.ts`.
