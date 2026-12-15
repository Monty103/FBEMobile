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
- `src/Editor.ts`: a public API for buttons (`rotate`, `pipette`, `moveSelected`, `undo`,
  `toggleInventory`, `back`, ...), `getState()` plus a `change` event for the UI, `setUIInsets()`.
- `src/common/config.ts`, new: where game data is loaded from, and how links are fetched.
- Small fixes: hit-testing used world instead of screen coordinates, mouse-only handlers now ignore touch.

**Website (`packages/website`)**

- `src/mobile/ui.ts` + `mobile.css`, new: the touch UI (top bar, tool bar, context bar, menu,
  import/export sheets, settings, help). Layouts for portrait phones, landscape phones and tablets.
- `src/mobile/platform.ts`, new: native clipboard, share sheet, saving images, Android back
  button, and link imports without CORS in the app.
- `src/index.ts`: removed the mobile block, shared commands between keyboard and touch, **autosave**
  (the last blueprint reopens, since phones close background apps).

## Using it on a touch screen

| Action                                          | How                                                                                                                                                           |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Move / zoom                                     | Drag with one finger / pinch with two (two fingers also work while holding an item)                                                                           |
| Pick an item                                    | **Build**, or a **three-finger tap** (E in the game) → tap an item. Its ghost appears in the middle of the screen                                             |
| Move the ghost                                  | Drag anywhere: the ghost moves as much as your finger, so your finger doesn't cover it. Nothing is built                                                      |
| Place one                                       | **Tap anywhere**: it is built where the ghost is. Or **Place**                                                                                                |
| Place several / build a row                     | Keep the first finger down, tap with a **second finger** to build at the ghost. Hold the second finger and move the first one to build a row; lift it to stop |
| Put away what you hold                          | **Two-finger tap** (Q in the game), or **Put away**                                                                                                           |
| Copy an entity into your hand                   | Tap it to select it, then **two-finger tap** (pipette, Q in the game). The entity stays where it is                                                           |
| Rotate / flip what you hold                     | Buttons in the bar at the bottom                                                                                                                              |
| Select an entity                                | Tap it: rotate, open settings, copy to hand, move with arrows, copy/paste settings, remove                                                                    |
| Entity settings                                 | Tap the selected entity again, or long-press it                                                                                                               |
| Remove                                          | **Delete** tool: tap or drag over entities. Tap a quickbar slot to empty it                                                                                   |
| Copy / cut                                      | **Copy** or **Cut**: drag a rectangle. The copy is now in your hand, place it like an item                                                                    |
| Paste                                           | **Paste** (top bar) takes the last copy again. While holding a copy, **Older/Newer copy** go through the last 20                                              |
| Clear an area                                   | **Clear**: drag a rectangle                                                                                                                                   |
| Leave a tool (Delete, Copy, Cut, Clear)         | **Done**, or a **two-finger tap**                                                                                                                             |
| Quickbar                                        | While holding an item, tap an empty slot to save it. Tap a slot to take it                                                                                    |
| Import / export / image / book pages / settings | Menu (☰)                                                                                                                                                     |
| Back (Android)                                  | Closes windows, puts away the item, clears the selection                                                                                                      |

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

The Factorio sprites and data are **not included**. They are loaded at runtime from
`https://fbe.teoxoy.com/data` (the app needs internet the first time each sprite is used). If
that site goes away, or to be independent of it:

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

| What                                       | Where                                                                     |
| ------------------------------------------ | ------------------------------------------------------------------------- |
| New buttons in the touch UI                | `packages/website/src/mobile/ui.ts` (`TEMPLATE`, `run()`, `contextFor()`) |
| New editor commands for buttons            | `packages/editor/src/Editor.ts` (actions section)                         |
| Gestures                                   | `packages/editor/src/touch/TouchController.ts`                            |
| Native features (files, share, haptics...) | `packages/website/src/mobile/platform.ts` + a Capacitor plugin            |
| Colours / layout of the touch UI           | `packages/website/src/mobile/mobile.css`                                  |
