// import pixi modules first (they will register themselves as extensions)
import 'pixi.js/app'
import 'pixi.js/events'
import 'pixi.js/filters'
import 'pixi.js/sprite-tiling'
import 'pixi.js/text'
import 'pixi.js/graphics'
import 'pixi.js/basis'

import {
    Application,
    TextureSource,
    setBasisTranscoderPath,
    Assets,
    Container,
    Sprite,
} from 'pixi.js'
import EventEmitter from 'eventemitter3'
import basisTranscoderJS from './basis/transcoder.1.16.4.js?url'
import basisTranscoderWASM from './basis/transcoder.1.16.4.wasm?url'
import { IExpansionData, loadData, qualityList } from './core/factorioData'
import G, { Logger } from './common/globals'
import { Entity } from './core/Entity'
import { Blueprint, oilOutpostSettings, IOilOutpostSettings } from './core/Blueprint'
import { BlueprintContainer, GridPattern } from './containers/BlueprintContainer'
import { PaintTileContainer } from './containers/PaintTileContainer'
import { UIContainer } from './UI/UIContainer'
import { Dialog } from './UI/controls/Dialog'
import { ActionRegistry, MouseButton } from './actions'
import { EditorMode } from './containers/BlueprintContainer'
import { PaintBlueprintContainer } from './containers/PaintBlueprintContainer'
import { PaintWireContainer } from './containers/PaintWireContainer'
import { IEditorConfig, configure, config } from './common/config'
import { IInsets, getArea, setInsets } from './UI/layout'
import { clipboard } from './core/clipboard'
import { TouchController } from './touch/TouchController'
import FD from './core/factorioData'
import { calculateRates, IRateOptions, IRateResult } from './core/rates'
import F from './UI/controls/functions'

/** Snapshot of what the editor is doing, for host UIs (e.g. the mobile toolbars) */
export interface IEditorState {
    /**
     * - `idle`: nothing selected, nothing in hand
     * - `selected`: an entity is selected (touch) / hovered (mouse)
     * - `holding`: an item, tile, wire or copied selection is in hand
     * - `copyArea` / `deleteArea` / `pan`: a drag is in progress
     */
    mode: 'idle' | 'selected' | 'holding' | 'copyArea' | 'deleteArea' | 'pan'
    /** Number of entities in the selected area (selected by double tap, hold and drag) */
    areaSelectionCount: number
    /** The next one-finger drag selects an area (the Select button) */
    selectArmed: boolean
    /** Name of the selected entity */
    selectedName?: string
    selectedLabel?: string
    /** Item in hand (`blueprint` for a copied selection) */
    holdingName?: string
    holdingLabel?: string
    /** The item in hand is a tile (its brush size can be changed) */
    holdingTile: boolean
    /** The item in hand can be flipped */
    holdingCanFlip: boolean
    holdingWire: boolean
    /** The copied selection in hand comes from the clipboard (copy, cut, paste) */
    holdingPaste: boolean
    /** Number of copies in the clipboard history (newest first, at most 20) */
    clipboardCount: number
    /** Selected copy in the clipboard history (0 = newest) */
    clipboardIndex: number
    canUndo: boolean
    canRedo: boolean
    /** A canvas dialog (inventory, entity settings) is open */
    dialogOpen: boolean
}

export interface EditorEvents {
    /** Fired (possibly many times per frame) when IEditorState may have changed */
    change: []
}

const MODE_NAMES: Record<EditorMode, IEditorState['mode']> = {
    [EditorMode.NONE]: 'idle',
    [EditorMode.EDIT]: 'selected',
    [EditorMode.PAINT]: 'holding',
    [EditorMode.PAN]: 'pan',
    [EditorMode.COPY]: 'copyArea',
    [EditorMode.DELETE]: 'deleteArea',
}

const itemLabel = (itemName: string): string => {
    if (itemName === 'blueprint') return 'Copied selection'
    const item = FD.items[itemName] || FD.fluids[itemName] || FD.recipes[itemName]
    const label = (item?.localised_name ?? FD.entities[itemName]?.localised_name) as
        | string
        | undefined
    return label || itemName.replace(/-/g, ' ')
}

const iconCache = new Map<string, Promise<string>>()

export class Editor {
    public readonly events = new EventEmitter<EditorEvents>()
    /** Touch input (pinch zoom, tools...). Available after `init`. */
    public touch: TouchController

    public async init(
        canvas: HTMLCanvasElement,
        logger?: Logger,
        options: Partial<IEditorConfig> = {}
    ): Promise<void> {
        configure(options)
        setBasisTranscoderPath({ jsUrl: basisTranscoderJS, wasmUrl: basisTranscoderWASM })

        TextureSource.defaultOptions.scaleMode = 'linear'
        TextureSource.defaultOptions.addressMode = 'repeat'

        if (logger) {
            G.logger = logger
        }

        const app = new Application()

        await Promise.all([
            Promise.all([
                fetch(`${config.dataUrl}/data.json`).then(res => {
                    if (!res.ok) throw new Error(`Failed to load game data (${res.status})`)
                    return res.text()
                }),
                // 2.1 game values, Quality and Space Age (scripts/gamedata), bundled with the app
                config.expansion
                    ? import('./data/gamedata.json').then(
                          m => m.default as unknown as IExpansionData,
                          err => {
                              console.error('Space Age data not loaded', err)
                              return undefined
                          }
                      )
                    : undefined,
                // Graphics of the new buildings (they are labelled boxes without them)
                config.expansion
                    ? import('./data/sprites/sprites.json').then(
                          m => m.default as unknown as Record<string, object>,
                          err => {
                              console.error('Space Age graphics not loaded', err)
                              return undefined
                          }
                      )
                    : undefined,
            ]).then(([base, expansion, sprites]) => loadData(base, expansion, sprites)),
            app.init({
                canvas,
                preference: 'webgpu',
                resolution: window.devicePixelRatio,
                autoDensity: true,
                skipExtensionImports: true,
                roundPixels: true,
                bezierSmoothness: 0.75,
                hello: true,
            }),
            Assets.init(),
        ])

        G.app = app

        G.app.renderer.resize(window.innerWidth, window.innerHeight)
        window.addEventListener(
            'resize',
            () => G.app.renderer.resize(window.innerWidth, window.innerHeight),
            false
        )

        this.initActions()

        G.bp = new Blueprint()
        G.BPC = new BlueprintContainer(G.bp)
        G.app.stage.addChild(G.BPC)

        G.UI = new UIContainer()
        G.app.stage.addChild(G.UI)
        G.UI.showDebuggingLayer = G.debug

        this.touch = new TouchController(canvas)
        G.touch = this.touch
        Dialog.onOpenChange = () => this.emitChange()
        this.touch.on('twoFingerTap', () => this.clearCursorOrPipette())
        this.touch.on('threeFingerTap', () => this.toggleInventory())
        this.touch.on('selectArmed', () => this.emitChange())
        this.watchBlueprintContainer()
    }

    private emitChange(): void {
        this.events.emit('change')
    }

    /** Forwards state changes of the current BlueprintContainer (it is replaced on every load) */
    private watchBlueprintContainer(): void {
        const bpc = G.BPC
        const bp = G.bp
        const onMode = (mode: EditorMode): void => {
            // Picking an item cancels the Select button
            if (mode === EditorMode.PAINT) this.touch?.armSelect(false)
            // An item was picked (e.g. from the inventory) while using touch and there is no
            // touch position yet: show the ghost in the middle of the screen.
            if (mode === EditorMode.PAINT && bpc.gridData.pinned && !bpc.gridData.pointerActive) {
                queueMicrotask(() => {
                    if (G.BPC !== bpc || bpc.mode !== EditorMode.PAINT || !bpc.paintContainer)
                        return
                    if (bpc.gridData.pointerActive) return
                    const a = getArea()
                    bpc.touchPointerAt(a.x + a.width / 2, a.y + a.height / 2)
                })
            }
            this.emitChange()
        }
        const onBpChange = (): void => this.emitChange()
        bpc.on('mode', onMode)
        bpc.on('areaselection', onBpChange)
        bp.on('create-entity', onBpChange)
        bp.on('remove-entity', onBpChange)
        bpc.on('destroyed', () => {
            bpc.off('mode', onMode)
            bpc.off('areaselection', onBpChange)
            bp.off('create-entity', onBpChange)
            bp.off('remove-entity', onBpChange)
        })
        this.emitChange()
    }

    public getState(): IEditorState {
        const bpc = G.BPC
        const mode = MODE_NAMES[bpc.mode]
        const state: IEditorState = {
            mode,
            areaSelectionCount: bpc.areaSelection.length,
            selectArmed: this.touch?.selectArmed ?? false,
            holdingTile: false,
            holdingCanFlip: false,
            holdingWire: false,
            holdingPaste: false,
            clipboardCount: clipboard.count,
            clipboardIndex: clipboard.index,
            canUndo: G.bp.history.canUndo,
            canRedo: G.bp.history.canRedo,
            dialogOpen: Dialog.anyOpen(),
        }
        if (bpc.mode === EditorMode.EDIT && bpc.hoverContainer) {
            const name = bpc.hoverContainer.entity.name
            state.selectedName = name
            state.selectedLabel = itemLabel(Entity.getItemName(name))
        }
        if (bpc.mode === EditorMode.PAINT && bpc.paintContainer) {
            const pc = bpc.paintContainer
            state.holdingName = pc.getItemName()
            state.holdingLabel =
                (pc instanceof PaintBlueprintContainer && pc.label) || itemLabel(state.holdingName)
            state.holdingTile = pc instanceof PaintTileContainer
            state.holdingWire = pc instanceof PaintWireContainer
            state.holdingCanFlip =
                pc instanceof PaintBlueprintContainer && pc.canFlipOrRotateByCopying()
            state.holdingPaste = pc instanceof PaintBlueprintContainer && !pc.label
        }
        return state
    }

    /** Reserves screen space for host UI; canvas panels and dialogs lay out around it */
    public setUIInsets(insets: Partial<IInsets>): void {
        setInsets(insets)
        window.dispatchEvent(new Event('resize'))
    }

    // ---- Actions (for buttons on touch devices; keyboard/mouse users have keybinds) ----

    /** Takes an item in hand, as picking it from the inventory does */
    public pickItem(itemName: string, direction = 0): boolean {
        if (!FD.items[itemName]) return false
        G.BPC.spawnPaintContainer(itemName, direction)
        this.emitChange()
        return true
    }

    /** Screen position (CSS px, relative to the canvas) of a map position given in tiles */
    public tileToScreen(x: number, y: number): [number, number] {
        return G.BPC.toScreen(x * 32, y * 32)
    }

    /** Builds the item in hand where its ghost is (the "Place" button) */
    public placeHeld(): void {
        G.BPC.placeAtGhost()
        this.emitChange()
    }

    /** Takes the selected copy of the clipboard history in hand (Ctrl+V in the game) */
    public paste(): boolean {
        const entities = clipboard.current()
        if (!entities) return false
        G.BPC.spawnPaintContainer(entities, 0)
        this.emitChange()
        return true
    }

    /** While pasting: switches to an older (+1) or newer (-1) copy of the clipboard history */
    public cyclePaste(step: 1 | -1): void {
        if (!(G.BPC.paintContainer instanceof PaintBlueprintContainer)) return
        const entities = clipboard.cycle(step)
        if (entities) G.BPC.spawnPaintContainer(entities, 0)
        this.emitChange()
    }

    /** Opens the inventory, or closes the topmost dialog if one is open */
    public toggleInventory(): void {
        if (Dialog.anyOpen()) {
            Dialog.closeLast()
        } else {
            G.UI.createInventory('Inventory', undefined, G.BPC.spawnPaintContainer.bind(G.BPC))
        }
    }

    public get anyDialogOpen(): boolean {
        return Dialog.anyOpen()
    }

    /** Rotates the selected entity or the item in hand */
    public rotate(ccw = false): void {
        G.BPC.rotate(ccw)
        this.emitChange()
    }

    /** Flips the copied selection in hand */
    public flip(vertical: boolean): void {
        G.BPC.flip(vertical)
        this.emitChange()
    }

    /** Copies (or cuts) the selected area into hand (Ctrl+C / Ctrl+X in the game) */
    public copyAreaSelection(cut = false): void {
        G.BPC.copyAreaSelection(cut)
        this.emitChange()
    }

    /** A new blueprint made of the entities in the selected area */
    public areaSelectionBlueprint(): Blueprint | undefined {
        return G.BPC.areaSelectionBlueprint()
    }

    /**
     * Takes a blueprint in hand to build it (like picking a blueprint from the library in the
     * game). Resolves to false if it has no entities.
     */
    public pickBlueprint(bp: Blueprint): boolean {
        const entities = bp.entities.valuesArray()
        if (entities.length === 0) return false
        G.BPC.spawnPaintContainer(entities, 0)
        if (G.BPC.paintContainer instanceof PaintBlueprintContainer) {
            G.BPC.paintContainer.label = bp.name || 'Blueprint'
        }
        this.emitChange()
        return true
    }

    /**
     * Production and consumption rates of the selected area, like the Rate Calculator mod
     * (all of the blueprint if nothing is selected)
     */
    public rates(options?: IRateOptions): IRateResult {
        const selected = G.BPC.areaSelection
        return calculateRates(selected.length ? selected : G.bp.entities.valuesArray(), options)
    }

    /** Qualities of the game data, from normal to the best (only normal without Quality) */
    public qualities(): { name: string; label: string; color: [number, number, number] }[] {
        return qualityList().map(q => ({ name: q.name, label: q.localised_name, color: q.color }))
    }

    /** The entities that quality changes apply to: the area selection, else the selected one */
    private qualityTargets(): Entity[] {
        const bpc = G.BPC
        if (bpc.areaSelection.length) return bpc.areaSelection
        if (bpc.mode === EditorMode.EDIT && bpc.hoverContainer) return [bpc.hoverContainer.entity]
        return []
    }

    /**
     * Quality of the selected entities, their modules and their recipes: a quality name, ''
     * if they differ, or undefined if there are none (no modules, no recipes).
     */
    public selectionQuality(): { entity?: string; modules?: string; recipe?: string } {
        const targets = this.qualityTargets()
        const same = (values: string[]): string | undefined =>
            values.length === 0 ? undefined : values.every(v => v === values[0]) ? values[0] : ''
        return {
            entity: same(targets.map(e => e.quality)),
            modules: same(targets.flatMap(e => e.moduleQualities.filter(Boolean))),
            recipe: same(targets.filter(e => e.recipe).map(e => e.recipeQuality)),
        }
    }

    /** Sets the quality of the selected entities, of their modules or of their recipes */
    public setSelectionQuality(part: 'entity' | 'modules' | 'recipe', quality: string): void {
        const targets = this.qualityTargets()
        if (!targets.length) return
        G.bp.history.startTransaction('Change quality')
        for (const e of targets) {
            if (part === 'entity') e.quality = quality
            else if (part === 'modules') e.setModulesQuality(quality)
            else if (e.recipe) e.recipeQuality = quality
        }
        G.bp.history.commitTransaction()
        this.emitChange()
    }

    /** Display name of an item, fluid, recipe or entity */
    public label(name: string): string {
        return itemLabel(name)
    }

    /** The icon of an item, fluid, recipe or entity as an image (data URL), or '' if it has none */
    public iconURL(name: string, size = 32): Promise<string> {
        const key = `${name}@${size}`
        let p = iconCache.get(key)
        if (!p) {
            p = this.renderIcon(name, size).catch(() => '')
            iconCache.set(key, p)
        }
        return p
    }

    private async renderIcon(name: string, size: number): Promise<string> {
        const iconName =
            FD.items[name] || FD.fluids[name] || FD.recipes[name] || FD.qualities[name]
                ? name
                : Entity.getItemName(name)
        const icon = F.CreateIcon(iconName, size, false)
        // Textures load in the background: wait for them
        const sprites: Sprite[] = []
        const walk = (c: Container): void => {
            if (c instanceof Sprite) sprites.push(c)
            for (const child of c.children) walk(child as Container)
        }
        walk(icon)
        for (let i = 0; i < 100 && sprites.some(s => s.texture.dynamic); i++) {
            await new Promise(resolve => setTimeout(resolve, 50))
        }
        const holder = new Container()
        holder.addChild(icon)
        const url = await G.app.renderer.extract.base64({
            target: holder,
            frame: undefined,
            resolution: 2,
        })
        holder.destroy({ children: true })
        return url
    }

    /** Removes everything in the selected area */
    public deleteAreaSelection(): void {
        G.BPC.deleteAreaSelection()
        this.emitChange()
    }

    public clearAreaSelection(): void {
        G.BPC.clearAreaSelection()
        this.emitChange()
    }

    /**
     * The Select button: the next one-finger drag on the map selects an area (the same as a
     * double tap, holding the second tap and dragging). Toggles if `armed` is not given.
     */
    public armAreaSelect(armed?: boolean): void {
        if (!this.touch) return
        const on = armed ?? !this.touch.selectArmed
        if (on) {
            // Selecting doesn't work with something in hand
            if (G.BPC.mode === EditorMode.PAINT) G.BPC.paintContainer?.destroy()
            if (G.BPC.areaSelection.length !== 0) G.BPC.clearAreaSelection()
        }
        this.touch.armSelect(on)
        this.emitChange()
    }

    /** Takes the selected entity "in hand" (or drops what is in hand) */
    public pipette(): void {
        G.BPC.pipette()
        this.emitChange()
    }

    /**
     * Q in the game: puts away what is in hand (an item, a copy or a wire) or deselects the
     * selected area, otherwise takes a copy of the selected entity in hand (pipette). The entity
     * itself stays where it is.
     */
    public clearCursorOrPipette(): void {
        const bpc = G.BPC
        if (bpc.areaSelection.length !== 0) {
            bpc.clearAreaSelection()
        } else if (bpc.mode === EditorMode.PAINT) {
            bpc.pipette()
            // Nothing was tapped, so nothing should look selected where the ghost was
            if (bpc.gridData.pinned) bpc.clearTouchPointer()
        } else if (bpc.mode === EditorMode.EDIT) {
            bpc.pipette()
        } else {
            G.logger({
                text: 'Tap something to select it, then tap with two fingers to copy it into your hand',
                type: 'info',
            })
        }
        this.emitChange()
    }

    /** Opens the settings window of the selected entity */
    public openSelectedEntitySettings(): boolean {
        return G.BPC.openEditor()
    }

    public deleteSelected(): void {
        if (G.BPC.mode === EditorMode.EDIT && G.BPC.hoverContainer) {
            G.bp.removeEntity(G.BPC.hoverContainer.entity)
        }
    }

    /** Moves the selected entity by whole tiles */
    public moveSelected(dx: number, dy: number): void {
        const bpc = G.BPC
        if (bpc.mode !== EditorMode.EDIT || !bpc.hoverContainer) return
        const entity = bpc.hoverContainer.entity
        const { x, y } = entity.position
        bpc.moveEntity({ x: dx, y: dy })
        const moved = entity.position.x !== x || entity.position.y !== y
        // Keep the touch selection on the entity
        if (moved && bpc.gridData.pinned) {
            bpc.gridData.movePointerBy(dx * 32, dy * 32)
        }
    }

    public copySelectedSettings(): boolean {
        return G.BPC.copyEntitySettings()
    }

    public pasteSettingsToSelected(): boolean {
        return G.BPC.pasteEntitySettings()
    }

    public get hasCopiedSettings(): boolean {
        return !!G.BPC.entityForCopyData
    }

    /**
     * Tells the editor that input comes from a touch screen (there is no pointer position
     * until the first touch). Mouse movement switches back automatically.
     */
    public enableTouchMode(): void {
        G.BPC.clearTouchPointer()
    }

    /** Clears the touch selection */
    public clearSelection(): void {
        G.BPC.clearTouchPointer()
        this.emitChange()
    }

    /**
     * Steps back one level: closes a dialog, drops the item in hand, clears the selection or
     * switches back to the default tool.
     * @returns false if there was nothing to go back from
     */
    public back(): boolean {
        if (Dialog.anyOpen()) {
            Dialog.closeLast()
            return true
        }
        if (this.touch?.selectArmed) {
            this.touch.armSelect(false)
            return true
        }
        const bpc = G.BPC
        if (bpc.mode === EditorMode.PAINT) {
            bpc.paintContainer.destroy()
            if (bpc.gridData.pinned) bpc.clearTouchPointer()
            return true
        }
        if (bpc.areaSelection.length !== 0) {
            bpc.clearAreaSelection()
            return true
        }
        if (bpc.mode === EditorMode.EDIT && bpc.gridData.pinned) {
            this.clearSelection()
            return true
        }
        return false
    }

    public undo(): void {
        G.bp.history.undo()
        this.emitChange()
    }

    public redo(): void {
        G.bp.history.redo()
        this.emitChange()
    }

    /** Fits the blueprint on screen */
    public centerView(): void {
        G.BPC.centerViewport()
    }

    /** Zooms around the middle of the free screen area */
    public zoomBy(factor: number): void {
        const a = getArea()
        G.BPC.zoomAt(a.x + a.width / 2, a.y + a.height / 2, factor)
    }

    /** Grows/shrinks the brush when a tile is in hand */
    public changeTileBrushSize(grow: boolean): void {
        if (G.BPC.paintContainer instanceof PaintTileContainer) {
            if (grow) G.BPC.paintContainer.increaseSize()
            else G.BPC.paintContainer.decreaseSize()
        }
    }

    /** Toggles the "alt mode" overlay (recipes, filters... drawn on top of entities) */
    public toggleEntityInfoOverlay(): void {
        G.BPC.overlayContainer.toggleEntityInfoVisibility()
    }

    public get moveSpeed(): number {
        return G.BPC.moveSpeed
    }
    public set moveSpeed(speed: number) {
        G.BPC.moveSpeed = speed
    }

    public get gridColor(): number {
        return G.BPC.gridColor
    }
    public set gridColor(color: number) {
        G.BPC.gridColor = color
    }

    public get gridPattern(): GridPattern {
        return G.BPC.gridPattern
    }
    public set gridPattern(pattern: GridPattern) {
        G.BPC.gridPattern = pattern
    }

    public get quickbarItems(): string[] {
        return G.UI.quickbarPanel.serialize()
    }
    public set quickbarItems(items: string[]) {
        G.UI.quickbarPanel.generateSlots(items)
    }

    public get limitWireReach(): boolean {
        return G.BPC.limitWireReach
    }
    public set limitWireReach(limit: boolean) {
        G.BPC.limitWireReach = limit
    }

    public get oilOutpostSettings(): IOilOutpostSettings {
        return oilOutpostSettings
    }
    public set oilOutpostSettings(settings: IOilOutpostSettings) {
        for (const key in oilOutpostSettings) {
            if (settings[key]) {
                oilOutpostSettings[key] = settings[key]
            }
        }
    }

    public get debug(): boolean {
        return G.debug
    }
    public set debug(debug: boolean) {
        G.debug = debug
        G.UI.showDebuggingLayer = debug
        if (G.bp) {
            G.bp.history.logging = debug
        }
    }

    public getPicture(): Promise<Blob> {
        return G.BPC.getPicture()
    }

    public haveBlueprint(): boolean {
        return !G.bp.isEmpty()
    }

    public async appendBlueprint(bp: Blueprint): Promise<void> {
        const result = bp.entities.valuesArray().map(e => new Entity(e.rawEntity, G.BPC.bp))

        G.BPC.spawnPaintContainer(result, 0)
    }

    public async loadBlueprint(bp: Blueprint): Promise<void> {
        this.touch?.reset()

        const last = G.BPC
        const i = G.app.stage.getChildIndex(last)

        G.bp = bp

        G.BPC = new BlueprintContainer(bp)
        G.BPC.initBP()
        Dialog.closeAll()
        G.app.stage.addChildAt(G.BPC, i)
        last.destroy()

        this.watchBlueprintContainer()
    }

    private initActions(): void {
        G.actions = new ActionRegistry({
            // NONE -> PAN
            pan: {
                trigger: {
                    button: MouseButton.Left,
                },
                callbacks: {
                    onPress: () => G.BPC.panStart(),
                    onRelease: () => G.BPC.panEnd(),
                },
            },
            // PAINT
            build: {
                trigger: {
                    button: MouseButton.Left,
                },
                callbacks: {
                    onPress: () => G.BPC.buildStart(),
                    onRelease: () => G.BPC.buildEnd(),
                },
            },
            // PAINT | EDIT
            mine: {
                trigger: {
                    button: MouseButton.Right,
                },
                callbacks: {
                    onPress: () => G.BPC.mineStart(),
                    onRelease: () => G.BPC.mineEnd(),
                },
            },
            // EDIT
            openEntityGUI: {
                trigger: {
                    button: MouseButton.Left,
                },
                callbacks: {
                    onPress: () => G.BPC.openEditor(),
                },
            },
            // EDIT
            copyEntitySettings: {
                trigger: {
                    button: MouseButton.Right,
                },
                modifiers: {
                    shift: true,
                },
                callbacks: {
                    onPress: () => G.BPC.copyEntitySettings(),
                },
            },
            // EDIT
            pasteEntitySettings: {
                trigger: {
                    button: MouseButton.Left,
                },
                modifiers: {
                    shift: true,
                },
                callbacks: {
                    onPress: () => G.BPC.pasteEntitySettingsStart(),
                    onRelease: () => G.BPC.pasteEntitySettingsEnd(),
                },
                modifierCallbacks: {
                    onPress: () => G.BPC.pasteEntitySettingsModifiersStart(),
                    onRelease: () => G.BPC.pasteEntitySettingsModifiersEnd(),
                },
            },
            // any -> COPY
            copySelection: {
                trigger: {
                    button: MouseButton.Left,
                },
                modifiers: {
                    control: true,
                },
                callbacks: {
                    onPress: () => G.BPC.enterCopyMode(),
                    onRelease: () => G.BPC.exitCopyMode(),
                },
            },
            // any -> DELETE
            deleteSelection: {
                trigger: {
                    button: MouseButton.Right,
                },
                modifiers: {
                    control: true,
                },
                callbacks: {
                    onPress: () => G.BPC.enterDeleteMode(),
                    onRelease: () => G.BPC.exitDeleteMode(),
                },
            },

            moveUp: {
                trigger: {
                    code: 'KeyW',
                },
                callbacks: {
                    onPress: () => G.BPC.moveStart('up'),
                    onRelease: () => G.BPC.moveEnd('up'),
                },
            },
            moveLeft: {
                trigger: {
                    code: 'KeyA',
                },
                callbacks: {
                    onPress: () => G.BPC.moveStart('left'),
                    onRelease: () => G.BPC.moveEnd('left'),
                },
            },
            moveDown: {
                trigger: {
                    code: 'KeyS',
                },
                callbacks: {
                    onPress: () => G.BPC.moveStart('down'),
                    onRelease: () => G.BPC.moveEnd('down'),
                },
            },
            moveRight: {
                trigger: {
                    code: 'KeyD',
                },
                callbacks: {
                    onPress: () => G.BPC.moveStart('right'),
                    onRelease: () => G.BPC.moveEnd('right'),
                },
            },
            showInfo: {
                trigger: {
                    code: 'AltLeft',
                },
                callbacks: {
                    onPress: () => {
                        G.BPC.overlayContainer.toggleEntityInfoVisibility()
                        return true
                    },
                },
            },
            closeWindow: {
                trigger: {
                    code: 'Escape',
                },
                callbacks: {
                    onPress: () => {
                        Dialog.closeLast()
                        return true
                    },
                },
            },
            inventory: {
                trigger: {
                    code: 'KeyE',
                },
                callbacks: {
                    onPress: () => {
                        // If there is a dialog open, assume user wants to close it
                        if (Dialog.anyOpen()) {
                            Dialog.closeLast()
                        } else {
                            G.UI.createInventory(
                                'Inventory',
                                undefined,
                                G.BPC.spawnPaintContainer.bind(G.BPC)
                            )
                        }
                        return true
                    },
                },
            },
            focus: {
                trigger: {
                    code: 'KeyF',
                },
                callbacks: {
                    onPress: () => {
                        G.BPC.centerViewport()
                        return true
                    },
                },
            },
            rotate: {
                trigger: {
                    code: 'KeyR',
                },
                callbacks: {
                    onPress: () => {
                        G.BPC.rotate(false)
                        return true
                    },
                },
            },
            reverseRotate: {
                trigger: {
                    code: 'KeyR',
                },
                modifiers: { shift: true },
                callbacks: {
                    onPress: () => {
                        G.BPC.rotate(true)
                        return true
                    },
                },
            },
            flipHorizontal: {
                trigger: {
                    code: 'KeyF',
                },
                modifiers: { shift: true },
                callbacks: {
                    onPress: () => {
                        G.BPC.flip(false)
                        return true
                    },
                },
            },
            flipVertical: {
                trigger: {
                    code: 'KeyG',
                },
                modifiers: { shift: true },
                callbacks: {
                    onPress: () => {
                        G.BPC.flip(true)
                        return true
                    },
                },
            },
            pipette: {
                trigger: {
                    code: 'KeyQ',
                },
                callbacks: {
                    onPress: () => {
                        G.BPC.pipette()
                        return true
                    },
                },
            },
            increaseTileBuildingArea: {
                trigger: {
                    code: 'BracketRight',
                },
                callbacks: {
                    onPress: () => {
                        if (G.BPC.paintContainer instanceof PaintTileContainer) {
                            G.BPC.paintContainer.increaseSize()
                        }
                        return true
                    },
                },
            },
            decreaseTileBuildingArea: {
                trigger: {
                    code: 'BracketLeft',
                },
                callbacks: {
                    onPress: () => {
                        if (G.BPC.paintContainer instanceof PaintTileContainer) {
                            G.BPC.paintContainer.decreaseSize()
                        }
                        return true
                    },
                },
            },
            undo: {
                trigger: {
                    code: 'KeyZ',
                },
                modifiers: { control: true },
                callbacks: {
                    onPress: () => {
                        G.bp.history.undo()
                        return true
                    },
                },
            },
            redo: {
                trigger: {
                    code: 'KeyY',
                },
                modifiers: { control: true },
                callbacks: {
                    onPress: () => {
                        G.bp.history.redo()
                        return true
                    },
                },
            },
            moveEntityUp: {
                trigger: {
                    code: 'ArrowUp',
                },
                callbacks: {
                    onPress: () => {
                        G.BPC.moveEntity({ x: 0, y: -1 })
                        return true
                    },
                },
            },
            moveEntityLeft: {
                trigger: {
                    code: 'ArrowLeft',
                },
                callbacks: {
                    onPress: () => {
                        G.BPC.moveEntity({ x: -1, y: 0 })
                        return true
                    },
                },
            },
            moveEntityDown: {
                trigger: {
                    code: 'ArrowDown',
                },
                callbacks: {
                    onPress: () => {
                        G.BPC.moveEntity({ x: 0, y: 1 })
                        return true
                    },
                },
            },
            moveEntityRight: {
                trigger: {
                    code: 'ArrowRight',
                },
                callbacks: {
                    onPress: () => {
                        G.BPC.moveEntity({ x: 1, y: 0 })
                        return true
                    },
                },
            },
            quickbar1: {
                trigger: { code: 'Digit1' },
                callbacks: { onPress: () => bindKeyToSlot(0) },
            },
            quickbar2: {
                trigger: { code: 'Digit2' },
                callbacks: { onPress: () => bindKeyToSlot(1) },
            },
            quickbar3: {
                trigger: { code: 'Digit3' },
                callbacks: { onPress: () => bindKeyToSlot(2) },
            },
            quickbar4: {
                trigger: { code: 'Digit4' },
                callbacks: { onPress: () => bindKeyToSlot(3) },
            },
            quickbar5: {
                trigger: { code: 'Digit5' },
                callbacks: { onPress: () => bindKeyToSlot(4) },
            },
            quickbar6: {
                trigger: { code: 'Digit1' },
                modifiers: { shift: true },
                callbacks: { onPress: () => bindKeyToSlot(5) },
            },
            quickbar7: {
                trigger: { code: 'Digit2' },
                modifiers: { shift: true },
                callbacks: { onPress: () => bindKeyToSlot(6) },
            },
            quickbar8: {
                trigger: { code: 'Digit3' },
                modifiers: { shift: true },
                callbacks: { onPress: () => bindKeyToSlot(7) },
            },
            quickbar9: {
                trigger: { code: 'Digit4' },
                modifiers: { shift: true },
                callbacks: { onPress: () => bindKeyToSlot(8) },
            },
            quickbar10: {
                trigger: { code: 'Digit5' },
                modifiers: { shift: true },
                callbacks: { onPress: () => bindKeyToSlot(9) },
            },
            changeActiveQuickbar: {
                trigger: { code: 'KeyX' },
                callbacks: {
                    onPress: () => {
                        G.UI.quickbarPanel.changeActiveQuickbar()
                        return true
                    },
                },
            },
        })

        const bindKeyToSlot = (slot: number): boolean => {
            G.UI.quickbarPanel.bindKeyToSlot(slot)
            return true
        }

        const pointerup = (e: PointerEvent): void => {
            if (e.pointerType === 'touch' || e.pointerType === 'pen') return
            G.actions.releaseButton(e)
        }

        window.addEventListener('pointerup', pointerup)

        const keydown = (e: KeyboardEvent): void => {
            if (e.repeat) return
            if (e.target instanceof HTMLInputElement) return
            if (e.target instanceof HTMLTextAreaElement) return
            G.actions.pressKey(e)
        }

        const keyup = (e: KeyboardEvent): void => {
            if (e.target instanceof HTMLInputElement) return
            if (e.target instanceof HTMLTextAreaElement) return
            G.actions.releaseKey(e)
        }

        const releaseAll = (): void => {
            G.actions.releaseAll()
        }

        window.addEventListener('keydown', keydown)
        window.addEventListener('keyup', keyup)
        window.addEventListener('blur', releaseAll)
    }
}
