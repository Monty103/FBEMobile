"""
Runs Factorio's data stage (the Lua prototype definitions that Wube publishes at
https://github.com/wube/factorio-data) and writes data.raw as JSON.

    python load_prototypes.py <factorio-data checkout> <defines.json> <out.json> [<graphics>]

Mods loaded, in the game's order: core, base, elevated-rails, quality, recycler, space-age.
Graphics and sounds are only file names here; they are not part of factorio-data.

<graphics> (optional) is a folder with the game's graphics, one folder per mod ("space-age",
"core"..., any letter case, each the contents of the mod's graphics folder or with a "graphics"
folder in it). Space Age reads the sizes of many sprites from .lua files next to the images;
with this folder those are read, so the sprite definitions are complete.
"""
import json
import os
import re
import sys

import lupa.lua52 as lupa

MODS = ['core', 'base', 'elevated-rails', 'quality', 'recycler', 'space-age']


def graphics_folders(graphics):
    """Mod name -> the folder with its graphics (see the top of this file)"""
    out = {}
    for d in os.listdir(graphics) if graphics else []:
        path = os.path.join(graphics, d)
        if os.path.isdir(path):
            g = os.path.join(path, 'graphics')
            out[d.lower()] = g if os.path.isdir(g) else path
    return out


def main(root: str, defines_path: str, out_path: str, graphics: str = '') -> None:
    gfx = graphics_folders(graphics)
    version = json.load(open(os.path.join(root, 'base', 'info.json')))['version']
    lua = lupa.LuaRuntime(unpack_returned_tuples=True)
    g = lua.globals()

    def read(path: str) -> str:
        with open(path, encoding='utf-8') as f:
            return f.read()

    def find_module(name: str, current_mod: str, current_dir: str):
        """Factorio's require: __mod__/path, then the requiring file's folder, its mod, core/lualib."""
        name = name[:-4] if name.endswith('.lua') else name
        candidates = []
        if name.startswith('__'):
            # __mod__/path/file or __mod__.path.file
            mod, _, rest = name[2:].partition('__')
            rest = rest[1:] if rest[:1] in ('/', '.') else rest
            if '/' not in rest:
                rest = rest.replace('.', '/')
            candidates.append((mod, os.path.join(root, mod, rest)))
            if rest.startswith('graphics/') and mod.lower() in gfx:
                candidates.append((mod, os.path.join(gfx[mod.lower()], rest[len('graphics/'):])))
        else:
            rel = name.replace('.', '/') if '/' not in name else name
            candidates.append((current_mod, os.path.join(current_dir, rel)))
            candidates.append((current_mod, os.path.join(root, current_mod, rel)))
            candidates.append(('core', os.path.join(root, 'core', 'lualib', rel)))
        for mod, base in candidates:
            path = base + '.lua'
            if os.path.isfile(path):
                return mod, os.path.normpath(path)
        # Graphics, sound and menu-simulation scripts ship with the game only, not in factorio-data
        if any(part in name for part in ('graphics', 'sound', 'menu-simulations')):
            return None, None
        raise RuntimeError(f'module not found: {name} (from {current_mod} {current_dir})')

    loaded = {}

    # Graphics files the prototype code reads (sprite sizes in .lua files next to the images)
    graphics_requires = set()

    def py_require(name, current_mod, current_dir):
        # (__mod__/graphics/x or __mod__.graphics.x)
        m = re.match(r'__(.+?)__[/.](graphics[/.].+)', name[:-4] if name.endswith('.lua') else name)
        if m:
            rest = m[2] if '/' in m[2] else m[2].replace('.', '/')
            graphics_requires.add(f'__{m[1]}__/{rest}')
        mod, path = find_module(name, current_mod, current_dir)
        if path is None:
            return None, None, None, False
        return mod, path, read(path), path in loaded

    g.py_require = py_require
    g.py_defines = json.dumps(json.load(open(defines_path)))

    lua.execute(r'''
        local json_defines = py_defines
        -- minimal serpent (used for error messages and a few deep copies)
        local function dump(v, seen)
            if type(v) ~= "table" then return tostring(v) end
            seen = seen or {}
            if seen[v] then return "{...}" end
            seen[v] = true
            local parts = {}
            for k, x in pairs(v) do parts[#parts + 1] = tostring(k) .. " = " .. dump(x, seen) end
            return "{" .. table.concat(parts, ", ") .. "}"
        end
        serpent = { block = dump, line = dump, dump = dump }

        -- Factorio's Lua iterates tables in a fixed order, and its prototype code relies on it:
        -- the recycler adds recipes to data.raw.recipe while it loops over it, which plain Lua
        -- doesn't allow (some recipes would be skipped, differently on every run). This pairs
        -- goes over a sorted copy of the keys, so it is the same on every run and tables can
        -- change while it runs.
        do
            local raw_next, sort, rawget = next, table.sort, rawget
            local function before(a, b)
                local ta, tb = type(a), type(b)
                if ta ~= tb then return ta < tb end
                if ta == "number" or ta == "string" then return a < b end
                return tostring(a) < tostring(b)
            end
            function pairs(t)
                local mt = getmetatable(t)
                if mt and mt.__pairs then return mt.__pairs(t) end
                local keys, n = {}, 0
                for k in raw_next, t do n = n + 1; keys[n] = k end
                sort(keys, before)
                local i = 0
                return function()
                    while i < n do
                        i = i + 1
                        local k = keys[i]
                        local v = rawget(t, k)
                        if v ~= nil then return k, v end
                    end
                end, t, nil
            end
        end
        log = function(...) end
        localised_print = function() end
        table_size = function(t) local n = 0 for _ in pairs(t) do n = n + 1 end return n end
        mods = {}
        settings = { startup = {} }
        feature_flags = { quality = true, rail_bridges = true, space_travel = true, spoiling = true,
                          freezing = true, segmented_units = true, expansion_shaders = true }
        helpers = { compare_versions = function() return 0 end }

        -- Problems are collected instead of stopping the run (graphics-only code may fail here)
        load_errors = {}
        missing_globals = {}
        local stub_mt = {}
        local stub = setmetatable({}, stub_mt)
        local function self() return stub end
        stub_mt.__index = self
        stub_mt.__call = self
        -- game code writes into what it loaded (sprite data...): the stand-in must stay empty
        stub_mt.__newindex = function() end
        for _, m in ipairs({ "__add", "__sub", "__mul", "__div", "__mod", "__pow", "__unm", "__concat" }) do
            stub_mt[m] = self
        end
        stub_mt.__len = function() return 0 end
        STUB = stub
        local function first_line(e) return (tostring(e):match("^[^\n]*")) end

        local cache = {}
        local stack = { { mod = "core", dir = "" } }
        local function current() return stack[#stack] end
        function require(name)
            local c = current()
            local mod, path, src, _ = py_require(name, c.mod, c.dir)
            if path == nil then
                if name:find("graphics") then
                    -- sprite data (util.sprite_load): sizes are read as numbers
                    return setmetatable({ width = 1, height = 1, shift = { 0, 0 }, line_length = 1,
                                          frames = 1, frame_count = 1, direction_count = 1 }, stub_mt)
                end
                -- a stand-in for game-only sound modules: any field or call gives itself
                return stub
            end
            if cache[path] ~= nil then return cache[path] end
            local chunk, err = load(src, "@" .. path, "t", _ENV)
            if not chunk then error(err) end
            stack[#stack + 1] = { mod = mod, dir = path:match("^(.*)/[^/]*$") }
            local ok, result = pcall(chunk)
            stack[#stack] = nil
            if not ok then
                load_errors[#load_errors + 1] = path .. ": " .. first_line(result)
                result = stub
            end
            if result == nil then result = true end
            cache[path] = result
            return result
        end
        function run_file(mod, path, src)
            local chunk, err = load(src, "@" .. path, "t", _ENV)
            if not chunk then error(err) end
            stack[#stack + 1] = { mod = mod, dir = path:match("^(.*)/[^/]*$") }
            local ok, e = pcall(chunk)
            stack[#stack] = nil
            if not ok then load_errors[#load_errors + 1] = path .. ": " .. first_line(e) end
        end
        function enable_missing_globals()
            setmetatable(_G, { __index = function(_, k)
                missing_globals[#missing_globals + 1] = tostring(k)
                return stub
            end })
        end
    ''')

    # defines: a deep table from the game's runtime (stable across versions for prototypes)
    defines = json.load(open(defines_path))

    def to_lua(v):
        if isinstance(v, dict):
            t = lua.table()
            for k, x in v.items():
                t[k] = to_lua(x)
            return t
        if isinstance(v, list):
            t = lua.table()
            for i, x in enumerate(v):
                t[i + 1] = to_lua(x)
            return t
        return v

    # 2.1 moved default_icon_size into defines.constant
    defines.setdefault('constant', {'default_icon_size': defines.get('default_icon_size', 64)})
    g.defines = to_lua(defines)
    for m in MODS:
        g.mods[m] = version
    del g.mods['core']

    # The data loader (data, data.raw, data:extend)
    lua.globals().run_file('core', os.path.join(root, 'core', 'lualib', 'dataloader.lua'),
                           read(os.path.join(root, 'core', 'lualib', 'dataloader.lua')))
    for stage in ['data', 'data-updates', 'data-final-fixes']:
        for m in MODS:
            path = os.path.join(root, m, stage + '.lua')
            if os.path.isfile(path):
                print('running', m, stage, file=sys.stderr)
                lua.globals().run_file(m, path, read(path))

    stub = g.STUB
    rawequal = g.rawequal

    def to_py(v, depth=0):
        if lupa.lua_type(v) == 'table' and rawequal(v, stub):
            return None
        if lupa.lua_type(v) == 'table':
            keys = list(v.keys())
            if keys and all(isinstance(k, int) for k in keys) and sorted(keys) == list(range(1, len(keys) + 1)):
                return [to_py(v[k], depth + 1) for k in sorted(keys)]
            return {str(k): to_py(v[k], depth + 1) for k in keys}
        if lupa.lua_type(v) == 'function':
            return None
        return v

    # Leave the stand-ins out of the result
    g.enable_missing_globals = None
    errors = [g.load_errors[i] for i in range(1, len(g.load_errors) + 1)]
    missing = sorted(set(g.missing_globals[i] for i in range(1, len(g.missing_globals) + 1)))
    print(f'{len(errors)} files had errors:', file=sys.stderr)
    for e in errors[:25]:
        print('  ' + e.replace(root + '/', ''), file=sys.stderr)
    print('missing globals:', ', '.join(missing[:40]), file=sys.stderr)
    raw = to_py(g.data.raw)
    json.dump({'version': version, 'raw': raw, 'graphics_requires': sorted(graphics_requires)},
              open(out_path, 'w'), sort_keys=True)
    print('types', len(raw), file=sys.stderr)


if __name__ == '__main__':
    main(*sys.argv[1:])
