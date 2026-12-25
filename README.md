# FBE Mobile

A phone and tablet version of the [Factorio Blueprint Editor](https://fbe.teoxoy.com/) (FBE),
packaged as an Android/iOS app with [Capacitor](https://capacitorjs.com/). It also works as a
mobile website that can be installed to the home screen.

It is a fork of [Teoxoy/factorio-blueprint-editor](https://github.com/Teoxoy/factorio-blueprint-editor)
(MIT license, see `LICENSE`). The desktop mouse-and-keyboard version still works unchanged.

## Analysis of the original site

|           | fbe.teoxoy.com                                                                                                                                                                                 |
| --------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Stack     | TypeScript, PixiJS 8 (WebGPU/WebGL canvas), Vite, dat.gui for settings                                                                                                                         |
| Code      | `packages/editor` (the editor, everything is drawn on one canvas) and `packages/website` (page, settings, import/export)                                                                       |
| Mobile    | **Blocked on purpose**: on any phone/tablet it shows "Application is not compatible with mobile devices" and stops                                                                             |
| Input     | Built for mouse + keyboard only: hover to select, left/right click, Ctrl/Shift + click, mouse wheel zoom, ~40 keyboard shortcuts (E inventory, R rotate, Q pipette, Ctrl+C/V import/export...) |
| UI        | Fixed-size canvas panels (inventory 404×520 px, quickbar 442 px wide) that don't fit a phone                                                                                                   |
| Game data | `data.json` + sprite sheets (68 MB) belong to Wube Software and "are not for redistribution". The site serves them with `Access-Control-Allow-Origin: *`                                       |
| Status    | The upstream project is marked unmaintained                                                                                                                                                    |

So wrapping the site in an app wasn't possible. The input layer and the layout had to be adapted.

## What was changed

**Editor (`packages/editor`)**

- `src/touch/TouchController.ts`, new: touch gestures (see below). The touch "pointer" stays pinned
  to its world position and acts as the selection, since touch has no hover. With an item in hand
  it is the ghost, moved by dragging anywhere.
- `src/UI/layout.ts`, new: canvas panels lay themselves out around the app's toolbars and shrink
  to fit small screens (dialogs, inventory, quickbar, info panel, wires panel).
- Area selection (`BlueprintContainer.enterSelectMode`, `areaSelection`, `copyAreaSelection`,
  `deleteAreaSelection`, `areaSelectionBlueprint`): a dragged area stays selected until an
  action is picked, as with the game's selection tools.
- `src/Editor.ts`: a public API for buttons (`rotate`, `pipette`, `moveSelected`, `undo`,
  `toggleInventory`, `back`, ...), `getState()` plus a `change` event for the UI, `setUIInsets()`.
- `src/common/config.ts`, new: where game data is loaded from, and how links are fetched.
- Small fixes: hit-testing used world instead of screen coordinates, mouse-only handlers now ignore touch.

**Website (`packages/website`)**

- `src/mobile/ui.ts` + `mobile.css`, new: the touch UI (top bar, tool bar, context bar, menu,
  import/export sheets, settings, help). Layouts for portrait phones, landscape phones and tablets.
- `src/mobile/library.ts` + `libraryUI.ts`, new: the blueprint library (see below).
- `src/mobile/platform.ts`, new: native clipboard, share sheet, saving images, Android back
  button, and link imports without CORS in the app.
- `src/index.ts`: removed the mobile block, shared commands between keyboard and touch, **autosave**
  (the last blueprint reopens, since phones close background apps).

## Using it on a touch screen

| Action                                          | How                                                                                                                                                                              |
| ----------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Move / zoom                                     | Drag with one finger / pinch with two (two fingers also work while holding an item)                                                                                              |
| Pick an item                                    | **Build**, or a **three-finger tap** (E in the game) → tap an item. Its ghost appears in the middle of the screen                                                                |
| Move the ghost                                  | Drag anywhere: the ghost moves as much as your finger, so your finger doesn't cover it. Nothing is built                                                                         |
| Place one                                       | **Tap anywhere**: it is built where the ghost is. Or **Place**                                                                                                                   |
| Place several / build a row                     | Keep the first finger down, tap with a **second finger** to build at the ghost. Hold the second finger and move the first one to build a row; lift it to stop                    |
| Put away what you hold                          | **Two-finger tap** (Q in the game), or **Put away**                                                                                                                              |
| Copy an entity into your hand                   | Tap it to select it, then **two-finger tap** (pipette, Q in the game). The entity stays where it is                                                                              |
| Rotate / flip what you hold                     | Buttons in the bar at the bottom                                                                                                                                                 |
| Select an entity                                | Tap it: rotate, open settings, copy to hand, move with arrows, copy/paste settings, remove                                                                                       |
| Entity settings                                 | Tap the selected entity again, double tap it, or long-press it                                                                                                                   |
| Select an area                                  | **Double tap, keep the finger down on the second tap and drag** (or tap **Select**, then drag). The bar at the bottom shows how many entities are selected                       |
| Do something with the selected area             | **Copy** or **Cut** (into your hand, place it like an item), **Delete**, **To library** (save as a blueprint), **Deselect**. A tap on the map or a two-finger tap also deselects |
| Paste                                           | **Paste** (top bar) takes the last copy again. While holding a copy, **Older/Newer copy** go through the last 20                                                                 |
| Quickbar                                        | While holding an item, tap an empty slot to save it. Tap a slot to take it. **Hold** a slot to empty it                                                                          |
| Rates (Rate Calculator)                         | **Rate** in the bar of a selected area (or the menu, for the whole blueprint), see below                                                                                         |
| Quality                                         | **Quality** in the bar of a selected entity or area: quality of the buildings, their modules and their recipes                                                                   |
| Blueprint library                               | **Blueprints**: your blueprints and blueprint books, like the game's library (see below)                                                                                         |
| Import / export / image / book pages / settings | Menu (☰)                                                                                                                                                                        |
| Back (Android)                                  | Closes windows, puts away the item, clears the selection                                                                                                                         |

### Building like in the game

Building by dragging follows Factorio's rules (from the game's wiki, changelogs and Friday Facts),
for touch (a second finger held down while the first one drags) and for the mouse (hold the left
button and drag):

- The row is locked to the direction you first drag in.
- **Belts** turn to face the direction of the drag. To make a turn, lift the second finger, put it
  down again with the ghost on the last belt and drag the new way: it turns and connects with a
  curve.
- **Smart belt building**: when a belt reaches something in its way (including a crossing belt),
  it goes under it with the underground belts of the same tier, if they can reach.
- Dragging belts **back** removes the ones you just built.
- **Underground belts** are placed at their maximum distance: entrance, exit 4 / 6 / 8 tiles
  further (yellow / red / blue), the next entrance right after it, and so on. **Pipes to ground**
  the same with 9 tiles. If you stop in the middle of a gap, the exit is placed where you stopped.
  An underground pair at maximum distance is shown in green, as in the game.
- **Electric poles** are placed at their maximum wire reach.
- Other entities are placed next to each other. A **copy** is placed repeatedly, spaced by its size.
- Like in the game, a copy is only pasted if nothing is in the way (pasting over the exact same
  entities is fine and updates their settings).
- A whole drag is one undo step.

### Rates (like the Rate Calculator mod)

Select an area and tap **Rate** (the menu has the rates of the whole blueprint):

- **Products**, **intermediates** and **ingredients** of the machines, per second, minute or hour,
  or in yellow / red / blue belts. Intermediates show what is left over or missing, and how many
  more of the machine that makes it would cover the shortfall. Tap a row to see the machines.
- Counts crafting speed, modules and beacons (with the 2.0 beacon falloff), productivity, mining
  drills, pumpjacks, offshore pumps, boilers, heat exchangers, reactors (neighbour bonus),
  steam engines and turbines, solar panels, fuel for burners, and electricity used (with drain).
- **Quality** (2.1 values): quality of buildings (crafting speed, power, beacon strength, energy
  output), of modules (stronger effects) and of recipes. Quality modules split the products into
  qualities with the game's chances, shown with a coloured badge.
- **Space Age** machines: foundry, electromagnetic plant, biochamber, cryogenic plant, recycler,
  crusher, big mining drill, fusion reactor and generator (plasma temperature by neighbours),
  heating tower, thruster (at full thrust), agricultural tower (all plots planted), biolab, and
  their built-in productivity.
- A blueprint doesn't store what a furnace smelts, the ore under a drill, the oil field yield,
  what a recycler recycles, which fluid a pumpjack pumps, what an agricultural tower grows, the
  fuel or research bonuses: those are settings at the bottom of the screen.
- Like the mod, everything is at full speed. Labs (science depends on the research), inserters,
  asteroid collectors, lightning collectors, research bonuses other than mining productivity
  and beacons outside the selection are not counted.

The calculation is in `packages/editor/src/core/rates.ts`, the screen in
`packages/website/src/mobile/ratesUI.ts`.

### Blueprint library

**Blueprints** opens the library, like the game's blueprint library ("My blueprints"):

- It holds blueprints and **blueprint books**; books can hold blueprints and other books, as in
  the game. Records are kept as the game's own JSON (what a blueprint string contains), on the
  device (IndexedDB), so nothing is lost or converted.
- **Add a blueprint**: select an area on the map and tap **To library**, tap **Save editor's
  blueprint**, or **Add string** to paste a blueprint or book string from the game.
- Tap a **blueprint** to take it in hand and build it. Tap a **book** to open it (the path at the
  top goes back). **⋯** has the rest: Edit (open it in the editor; changes are saved back into
  the library while it stays open), Rename, Move (into a book or back to the top), Copy string,
  Share, Delete.
- **Export all for the game** makes one blueprint book string of the whole library.

#### Getting blueprints into the game (and back)

What works today, without anything installed on the PC: **blueprint strings**. In the game's
blueprint library, _Import string_ takes a string copied here (one blueprint, a book, or the whole
library with Export all), and _Export string_ gives a string to add here with Add string.

Syncing the library automatically with the game was looked into:

- Steam has no way in: the game keeps the library in `blueprint-storage-2.dat` in its user data
  folder and Steam Cloud only copies that file between PCs. Steam offers no public API to read or
  write a game's cloud files, and the file format of Factorio 2.0 is not documented.
- A **mod** can read the player's blueprint library (`LuaPlayer.blueprints`, `export_record()`),
  but it cannot add to it: there is no API to write library records. Mods also cannot read files
  or use the internet; they can only write to `script-output` and, when the game is started with
  `--enable-lua-udp`, send and receive UDP on localhost.
- So a sync would need three parts: this app, a small **companion program on the PC** (talking to
  the phone over Wi-Fi), and a **mod** (talking to the companion over localhost UDP). Game → app
  could be automatic. App → game can only put a blueprint in the player's hand (or a mod inventory);
  the player then drops it into the library, because mods cannot write it.

The touch UI turns on automatically on phones, tablets and in the app. Add `?touch=1` or
`?touch=0` to the URL to force it on or off.

## Running and building

Requires **Node 24+** (the Capacitor CLI needs it).

```bash
git clone https://github.com/Monty103/FBEMobile.git
cd FBEMobile
npm install
npm run start:website        # dev server on http://localhost:8080 (also on your LAN, so you can open it on a phone)
npm run build:website        # production web build in packages/website/dist
```

### Android app

```bash
npm run android              # builds the web app, syncs it, opens Android Studio
```

Then press Run in Android Studio (needs Android Studio with JDK 21 and SDK 37).
Without Android Studio: the GitHub Actions workflow `.github/workflows/android.yml`
builds a debug APK on every push. Download it from the workflow run's
**Artifacts** and open it on a phone (allow "install unknown apps").

### iOS app

```bash
npm run ios                  # needs a Mac with Xcode
```

### After changing web code

`npm run build:app` rebuilds the web app and copies it into `android/` and `ios/`.

### Icons and splash screens

Replace the images in `assets/` and run `npm run assets` (generates all Android/iOS sizes).
The website icons are in `packages/website/public/icons/` and `manifest.webmanifest`.

## Game data

The base game's sprites and data are **not included** (icons and the images of the Space Age
buildings are, see below). They are loaded at runtime from
`https://fbe.teoxoy.com/data` (2.0, base game; the app needs internet the first time each sprite
is used).

The **2.1 game values** (Space Age and Quality: items, recipes, machines, qualities, resources) are
included in `packages/editor/src/data/gamedata.json`. It is made from the prototype definitions
Wube publishes at [wube/factorio-data](https://github.com/wube/factorio-data), without graphics,
with the scripts in `scripts/gamedata/` (see its README). It is merged over the base data when the
editor starts (turn it off with `configure({ expansion: false })`).

**Building images**: fbe.teoxoy.com only has the base game's graphics, so the images of the new
buildings are in `packages/editor/src/data/sprites/` (about 4 MB): still pictures cut out of the
game's graphics with `scripts/gamedata/import_sprites.py`, and `sprites.json` with how to draw
each building. Without them, the new buildings are **labelled placeholders** (a hatched box of the
building's size with its name and direction) and the new items a coloured tile with their initials
(`packages/editor/src/common/placeholders.ts`).
Base game entities without a draw function (linked belts, burner generator...) get such a box too.

**Space platforms**: blueprints with a platform hub and platform floor load and are drawn. Cargo
bays get their platform look if the blueprint has a hub or they're on platform floor.

**Floor tiles**: all tiles of Space Age that can be in a blueprint are supported (foundation, ice
platform, artificial and overgrowth soil...). The frozen floors of Aquilo load too, but look like
the normal ones.

**Icon images**: the icons of Space Age, Quality and Elevated rails are 64×64 PNGs in
`packages/editor/src/data/icons/`, copied from the game's graphics with
`scripts/gamedata/import_graphics.py` (see its README). `scripts/gamedata/collect_graphics.py`
copies just the game files that are needed (about 190 MB) into the repository's `graphics`
folder. An icon without an image there is drawn as a placeholder;
`scripts/gamedata/missing-icons.md` lists the files still missing.

The images in `icons/`, `sprites/` and `graphics/` are Wube's graphics: check their terms before publishing
them in the repository or an app.

If fbe.teoxoy.com goes away, or to be independent of it:

1. Export the data with the upstream `packages/exporter` (Rust, needs a Factorio account) or
   copy `packages/exporter/data/output` from the upstream repo.
2. Serve it yourself and build with `VITE_FBE_DATA_URL=https://your-host/data npm run build:app`
   (for the website, copying it to `packages/website/public/data` and using `VITE_FBE_DATA_URL=/data` works).

Check Wube's terms before distributing the data yourself.

## Importing from links (pastebin, gist, factorio.school...)

- In the app this works directly (native HTTP, no CORS).
- On the website it needs the CORS proxy in `functions/corsproxy.js` (works as-is on Cloudflare
  Pages), or set `VITE_CORS_PROXY` to another proxy. Pasting the blueprint string always works.

## Before publishing to an app store

- Change `appId` (`com.fbemobile.app`) and `appName` in `capacitor.config.json` (then re-create
  the native projects, or rename the ids in `android/` and `ios/`).
- "Factorio" is a trademark of Wube Software; keep that in mind for the app name and listing.
- Release builds need your own signing key (Android) / Apple developer account (iOS).

## Where to add things

| What                                       | Where                                                                      |
| ------------------------------------------ | -------------------------------------------------------------------------- |
| New buttons in the touch UI                | `packages/website/src/mobile/ui.ts` (`TEMPLATE`, `run()`, `contextFor()`)  |
| New editor commands for buttons            | `packages/editor/src/Editor.ts` (actions section)                          |
| Gestures                                   | `packages/editor/src/touch/TouchController.ts`                             |
| Blueprint library                          | `packages/website/src/mobile/library.ts` (data), `libraryUI.ts` (screen)   |
| Native features (files, share, haptics...) | `packages/website/src/mobile/platform.ts` + a Capacitor plugin             |
| Colours / layout of the touch UI           | `packages/website/src/mobile/mobile.css`                                   |
| New Factorio version / game values         | `scripts/gamedata/` (regenerates `packages/editor/src/data/gamedata.json`) |
| Images of the Space Age buildings          | `scripts/gamedata/import_sprites.py`                                       |
| Placeholder drawings                       | `packages/editor/src/common/placeholders.ts`                               |
