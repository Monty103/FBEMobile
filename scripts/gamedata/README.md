# Game data from wube/factorio-data

`load_prototypes.py` runs Factorio's data stage (the Lua prototype files that Wube publishes at
https://github.com/wube/factorio-data, for 2.1 with Quality and Space Age) and writes `data.raw`
as JSON. Graphics and sounds are not in factorio-data; the loader skips them.

```sh
python3 -m venv .venv && .venv/bin/pip install lupa
git clone --depth 1 https://github.com/wube/factorio-data /path/to/factorio-data
.venv/bin/python scripts/gamedata/load_prototypes.py /path/to/factorio-data defines.json raw.json
```

`defines.json` is the `defines` table of the game (for example the `defines` key of the editor's
`data.json`).
