import {
    TilingSprite,
    Rectangle,
    Container,
    Graphics,
    RenderTexture,
    EventBoundary,
    FederatedPointerEvent,
    Ticker,
} from 'pixi.js'
import FD from '../core/factorioData'
import G from '../common/globals'
import { Tile } from '../core/Tile'
import { Entity } from '../core/Entity'
import { Blueprint } from '../core/Blueprint'
import { IConnection } from '../core/WireConnections'
import { IPoint } from '../types'
import { Dialog } from '../UI/controls/Dialog'
import { Viewport } from './Viewport'
import { EntitySprite } from './EntitySprite'
import { WiresContainer } from './WiresContainer'
import { UnderlayContainer } from './UnderlayContainer'
import { EntityContainer } from './EntityContainer'
import { OverlayContainer } from './OverlayContainer'
import { PaintEntityContainer } from './PaintEntityContainer'
import { TileContainer } from './TileContainer'
import { PaintTileContainer } from './PaintTileContainer'
import { PaintWireContainer } from './PaintWireContainer'
import { Axis, IllegalFlipError, PaintContainer } from './PaintContainer'
import { DragBuilder } from './DragBuilder'
import { clipboard } from '../core/clipboard'
import { PaintBlueprintContainer } from './PaintBlueprintContainer'
import { GridData } from './GridData'
import { WiresPanel } from '../UI/WiresPanel'

export enum GridPattern {
    CHECKER = 'checker',
    GRID = 'grid',
}

type MoveDirections = {
    up: boolean
    left: boolean
    down: boolean
    right: boolean
}

export enum EditorMode {
    /** Default */
    NONE,
    /** Active when an entity is being hovered */
    EDIT,
    /** Active when "painting" */
    PAINT,
    /** Active when panning */
    PAN,
    /** Active when selecting multiple entities for copy/stamp */
    COPY,
    /** Active when selecting multiple entities for deletion */
    DELETE,
}

const isTouchLike = (e: FederatedPointerEvent): boolean =>
    e.pointerType === 'touch' || e.pointerType === 'pen'

export class BlueprintContainer extends Container {
    private static _moveSpeed = 10
    private static _gridColor = 0x303030
    private static _gridPattern = GridPattern.GRID
    private static _limitWireReach = true

    /** Nr of cunks */
    private readonly chunks = 32
    /** Chunk offset - from 0,0 - Measured in tiles */
    private readonly chunkOffset = 16
    private readonly size: IPoint = {
        x: this.chunks * 32 * 32,
        y: this.chunks * 32 * 32,
    }
    private readonly anchor: IPoint = {
        x: 0.5,
        y: 0.5,
    }
    private readonly viewport: Viewport = new Viewport(
        this.size,
        {
            x: G.app.screen.width,
            y: G.app.screen.height,
        },
        this.anchor,
        3
    )

    private _mode: EditorMode = EditorMode.NONE
    public readonly bp: Blueprint
    public readonly gridData: GridData

    // Children
    private grid: TilingSprite
    private readonly chunkGrid: TilingSprite
    private readonly tileSprites: Container<EntitySprite>
    private readonly tilePaintSlot: Container<PaintTileContainer>
    public readonly underlayContainer: UnderlayContainer
    private readonly entitySprites: Container<EntitySprite>
    public readonly wiresContainer: WiresContainer
    public readonly overlayContainer: OverlayContainer
    private readonly entityPaintSlot: Container<PaintEntityContainer | PaintBlueprintContainer>
    private readonly wirePaintSlot: Container<PaintWireContainer>

    public hoverContainer: EntityContainer
    public paintContainer: PaintContainer

    private _entityForCopyData: Entity
    private copyModeEntities: Entity[] = []
    private deleteModeEntities: Entity[] = []
    private copyModeUpdateFn: (endX: number, endY: number) => void
    private deleteModeUpdateFn: (endX: number, endY: number) => void
    private copySettingsActive = false
    /** The copy selection also removes the copied entities (cut) */
    /** What the area being dragged is for: copy (Ctrl+C), cut (Ctrl+X), or a selection that waits for an action */
    private copyModeKind: 'copy' | 'cut' | 'select' = 'copy'
    /** Entities selected by dragging an area (touch), waiting for an action (copy, cut, delete...) */
    private _areaSelection: Entity[] = []

    // PIXI properties
    public readonly eventMode = 'static'
    public readonly interactiveChildren = false
    public readonly hitArea = new Rectangle(
        -this.size.x * this.anchor.x,
        -this.size.y * this.anchor.y,
        this.size.x,
        this.size.y
    )
    panStart: () => boolean
    panEnd: () => void
    moveStart: (dir: keyof MoveDirections) => boolean
    moveEnd: (dir: keyof MoveDirections) => void
    buildStart: () => boolean
    buildEnd: () => void
    openEditor: () => boolean
    mineStart: () => boolean
    mineEnd: () => void
    pasteEntitySettingsStart: () => boolean
    pasteEntitySettingsEnd: () => void
    pasteEntitySettingsModifiersStart: () => boolean
    pasteEntitySettingsModifiersEnd: () => void

    public constructor(bp: Blueprint) {
        super()

        this.enableRenderGroup()

        this.bp = bp
        this.gridData = new GridData(this)

        this.grid = this.generateGrid()
        this.chunkGrid = this.generateChunkGrid(this.chunkOffset)
        this.tileSprites = new Container()
        this.tilePaintSlot = new Container()
        this.underlayContainer = new UnderlayContainer()
        this.entitySprites = new Container()
        this.wiresContainer = new WiresContainer(this.bp)
        this.overlayContainer = new OverlayContainer(this)
        this.entityPaintSlot = new Container()
        this.wirePaintSlot = new Container()

        this.tileSprites.enableRenderGroup()
        this.entitySprites.enableRenderGroup()

        this.addChild(
            this.grid,
            this.chunkGrid,
            this.tileSprites,
            this.tilePaintSlot,
            this.underlayContainer,
            this.entitySprites,
            this.wiresContainer,
            this.overlayContainer,
            this.entityPaintSlot,
            this.wirePaintSlot
        )

        const update = (): void => this.syncViewport()
        G.app.ticker.add(update)
        this.on('destroyed', () => {
            G.app.ticker.remove(update)
        })

        // Touch input has no hover; the TouchController takes care of it
        this.on('pointerover', (e: FederatedPointerEvent) => {
            if (isTouchLike(e)) return
            if (this.mode === EditorMode.PAINT) {
                this.paintContainer.show()
            }
            this.updateHoverContainer()
        })
        this.on('pointerout', (e: FederatedPointerEvent) => {
            if (isTouchLike(e)) return
            if (this.mode === EditorMode.PAINT) {
                this.paintContainer.hide()
            }
            this.updateHoverContainer()
        })

        const onUpdate32 = (): void => {
            // Instead of decreasing the global interactionFrequency, call the over and out entity events here
            this.updateHoverContainer()
        }

        this.gridData.on('update32', onUpdate32)

        this.on('destroyed', () => {
            this.gridData.off('update32', onUpdate32)
            this.gridData.destroy()
        })

        {
            const onResize = (): void => {
                this.viewport.setSize(G.app.screen.width, G.app.screen.height)
            }

            window.addEventListener('resize', onResize, false)
            this.on('destroyed', () => {
                window.removeEventListener('resize', onResize, false)
            })
        }

        const panModule = {
            _onPan: (e: FederatedPointerEvent): void => {
                this.viewport.translateBy(e.movement.x, e.movement.y)
            },
            panStart: (): boolean => {
                if (this.mode === EditorMode.NONE) {
                    this.cursor = 'move'
                    this.setMode(EditorMode.PAN)
                    this.on('globalpointermove', panModule._onPan)
                    return true
                }
            },
            panEnd: (): void => {
                if (this.mode === EditorMode.PAN) {
                    this.off('globalpointermove', panModule._onPan)
                    this.setMode(EditorMode.NONE)
                    this.cursor = null
                }
            },
        }
        this.panStart = panModule.panStart
        this.panEnd = panModule.panEnd

        const moveTracker = {
            directions: {
                up: false,
                left: false,
                down: false,
                right: false,
            },
            start: (dir: keyof MoveDirections): boolean => {
                moveTracker.directions[dir] = true
                return true
            },
            end: (dir: keyof MoveDirections): void => {
                moveTracker.directions[dir] = false
            },
        }
        this.moveStart = moveTracker.start
        this.moveEnd = moveTracker.end

        {
            const panCb = (ticker: Ticker): void => {
                if (this.mode !== EditorMode.PAN) {
                    const WSXOR = moveTracker.directions.up !== moveTracker.directions.down
                    const ADXOR = moveTracker.directions.left !== moveTracker.directions.right
                    if (WSXOR || ADXOR) {
                        let mult = ticker.elapsedMS / 16.66
                        const finalSpeed = (this.moveSpeed / (WSXOR && ADXOR ? 1.4142 : 1)) * mult
                        this.viewport.translateBy(
                            (ADXOR ? (moveTracker.directions.left ? 1 : -1) : 0) * finalSpeed,
                            (WSXOR ? (moveTracker.directions.up ? 1 : -1) : 0) * finalSpeed
                        )
                    }
                }
            }

            G.app.ticker.add(panCb)
            this.on('destroyed', () => {
                G.app.ticker.remove(panCb)
            })
        }

        let constraint: boolean
        const build = (_x: number, _y: number, dx: number, dy: number): void => {
            if (constraint === undefined) {
                const cX = Math.abs(Math.sign(dx))
                const cY = Math.abs(Math.sign(dy))
                if (cX !== cY) {
                    constraint = true
                    if (cX === 1) {
                        this.paintContainer.setPosConstraint(Axis.X)
                    } else {
                        this.paintContainer.setPosConstraint(Axis.Y)
                    }
                }
            }
            this.paintContainer.placeEntityContainer()
        }

        let draggingCreateMode = false
        // Entities and pasted selections are built by dragging like in the game (see DragBuilder);
        // tiles are painted freely and wires connect one entity at a time.
        let dragBuilder: DragBuilder | undefined
        const dragBuild = (): void => {
            if (this.mode === EditorMode.PAINT) dragBuilder?.update()
        }
        this.buildStart = (): boolean => {
            if (this.mode !== EditorMode.PAINT) return false

            draggingCreateMode = true

            const pc = this.paintContainer
            if (pc instanceof PaintEntityContainer || pc instanceof PaintBlueprintContainer) {
                dragBuilder = new DragBuilder(this, pc)
                dragBuilder.start()
                this.gridData.on('update32', dragBuild)
                return true
            }

            this.paintContainer.placeEntityContainer()

            this.gridData.on('update32', build)

            return true
        }
        this.buildEnd = (): void => {
            if (!draggingCreateMode) return

            draggingCreateMode = false

            if (dragBuilder) {
                this.gridData.off('update32', dragBuild)
                const builder = dragBuilder
                dragBuilder = undefined
                builder.end()
                return
            }

            constraint = undefined
            this.paintContainer?.setPosConstraint(undefined)

            this.gridData.off('update32', build)
        }

        this.openEditor = (): boolean => {
            if (this.mode === EditorMode.EDIT) {
                if (G.debug) {
                    console.log(this.hoverContainer.entity.serialize())
                }

                Dialog.closeAll()
                G.UI.createEditor(this.hoverContainer.entity)
                return true
            }
            return false
        }

        let remove = false
        this.mineStart = (): boolean => {
            remove = true
            this.gridData.on('update32', mine)
            mine()
            return true
        }
        const mine = (): void => {
            if (remove) {
                if (this.mode === EditorMode.EDIT) {
                    this.bp.removeEntity(this.hoverContainer.entity)
                }
                if (this.mode === EditorMode.PAINT) {
                    this.paintContainer.removeContainerUnder()
                }
            }
        }
        this.mineEnd = (): void => {
            remove = false
            this.gridData.off('update32', mine)
        }

        this.pasteEntitySettingsStart = (): boolean => {
            const isValid = this.pasteEntitySettings()
            if (isValid) this.gridData.on('update32', this.pasteEntitySettings, this)
            return isValid
        }
        this.pasteEntitySettingsEnd = (): void => {
            this.gridData.off('update32', this.pasteEntitySettings, this)
        }
        this.pasteEntitySettingsModifiersStart = (): boolean => {
            this.copySettingsActive = true
            this.updateCopyCursorBox()
            return true
        }
        this.pasteEntitySettingsModifiersEnd = (): void => {
            this.copySettingsActive = false
            this.updateCopyCursorBox()
        }

        const onWheel = (e: WheelEvent): void => {
            e.preventDefault()
            e.stopPropagation()

            if (Math.sign(e.deltaY) === 1) {
                this.zoom(false)
            } else {
                this.zoom(true)
            }
        }

        this.addEventListener('wheel', onWheel, { passive: false })
        this.on('destroyed', () => {
            this.removeEventListener('wheel', onWheel)
        })

        const onPointerDown = (e: FederatedPointerEvent): void => {
            // Touch input is handled by the TouchController
            if (isTouchLike(e)) return
            G.actions.pressButton(e as unknown as PointerEvent)
        }
        this.addEventListener('pointerdown', onPointerDown)
        this.on('destroyed', () => {
            this.removeEventListener('pointerdown', onPointerDown)
            G.actions.releaseAll()
        })
    }

    /** Applies pending viewport changes to this container */
    private syncViewport(): void {
        if (this.viewport.update()) {
            this.gridData.recalculate()
            const t = this.viewport.getTransform()
            this.position.set(t.tx, t.ty)
            this.scale.set(t.a, t.d)
        }
    }

    /** Pans the view by the given amount of screen pixels */
    public panBy(dx: number, dy: number): void {
        this.viewport.translateBy(dx, dy)
        this.syncViewport()
    }

    /** Zooms the view by `factor` around the given screen position */
    public zoomAt(screenX: number, screenY: number, factor: number): void {
        if (!Number.isFinite(factor) || factor <= 0) return
        const [x, y] = this.toWorld(screenX, screenY)
        this.viewport.setScaleCenter(x, y)
        this.viewport.zoomBy(factor - 1)
        this.syncViewport()
    }

    /**
     * Moves the touch pointer to the given screen position.
     * This updates hover (= selection on touch devices) and the position of the paint ghost.
     */
    public touchPointerAt(screenX: number, screenY: number): void {
        this.showGhost()
        this.gridData.setPointer(screenX, screenY)
        this.snapGhost()
        this.updateHoverContainer()
    }

    /** Moves the touch pointer (and with it the ghost of the item in hand) by screen pixels */
    public moveTouchPointerBy(dx: number, dy: number): void {
        const t = this.viewport.getTransform()
        this.showGhost()
        this.gridData.movePointerBy(dx / t.a, dy / t.d)
        this.snapGhost()
        this.updateHoverContainer()
    }

    // A hidden ghost doesn't follow the pointer: show it before the pointer moves, and put it
    // at the pointer afterwards in case the pointer stayed on the same grid cell.
    private showGhost(): void {
        if (this.mode === EditorMode.PAINT && !this.paintContainer.visible) {
            this.paintContainer.show()
        }
    }

    private snapGhost(): void {
        if (this.mode === EditorMode.PAINT) this.paintContainer.moveAtCursor()
    }

    /** True if the screen position is on the ghost of the item in hand */
    public ghostContains(screenX: number, screenY: number): boolean {
        if (this.mode !== EditorMode.PAINT || !this.paintContainer.visible) return false
        const area = this.paintContainer.ghostArea()
        if (!area) return false
        const [wx, wy] = this.toWorld(screenX, screenY)
        return (
            Math.abs(wx / 32 - area.x) <= Math.max(0.5, area.w / 2) &&
            Math.abs(wy / 32 - area.y) <= Math.max(0.5, area.h / 2)
        )
    }

    /**
     * Builds the item in hand where its ghost is and keeps building while the ghost moves,
     * until `buildEnd` (pressing and holding the left mouse button in the game)
     */
    public buildAtGhostStart(): boolean {
        if (this.mode !== EditorMode.PAINT || !this.paintContainer.visible) return false
        const pc = this.paintContainer
        if (!this.buildStart()) return false
        if (pc instanceof PaintBlueprintContainer && pc.lastPlaceBlocked) {
            G.logger({ text: "Can't paste here: something is in the way", type: 'warning' })
        }
        return true
    }

    /** Builds the item in hand where its ghost is */
    public placeAtGhost(): boolean {
        if (!this.buildAtGhostStart()) return false
        this.buildEnd()
        return true
    }

    /** Clears the touch selection */
    public clearTouchPointer(): void {
        this.gridData.deactivatePointer()
        this.updateHoverContainer(true)
    }

    public get entityForCopyData(): Entity {
        return this._entityForCopyData
    }

    public copyEntitySettings(): boolean {
        if (this.mode === EditorMode.EDIT) {
            // Store reference to source entity
            this._entityForCopyData = this.hoverContainer.entity
            this.updateCopyCursorBox()
            return true
        }
        return false
    }

    public pasteEntitySettings(): boolean {
        if (this._entityForCopyData && this.mode === EditorMode.EDIT) {
            // Hand over reference of source entity to target entity for pasting data
            this.hoverContainer.entity.pasteSettings(this._entityForCopyData)
            return true
        }
        return false
    }

    public getViewportScale(): number {
        return this.viewport.getCurrentScale()
    }

    /** screen to world */
    public toWorld(x: number, y: number): [number, number] {
        const t = this.viewport.getTransform()
        return [(x - t.tx) / t.a, (y - t.ty) / t.d]
    }

    /** world to screen */
    public toScreen(x: number, y: number): [number, number] {
        const t = this.viewport.getTransform()
        return [x * t.a + t.tx, y * t.d + t.ty]
    }

    public get mode(): EditorMode {
        return this._mode
    }

    private setMode(mode: EditorMode): void {
        this._mode = mode
        this.emit('mode', mode)
    }

    public rotate(ccw: boolean): void {
        if (this.mode === EditorMode.EDIT) {
            this.hoverContainer.entity.rotate(ccw, true)
        } else if (this.mode === EditorMode.PAINT) {
            if (this.paintContainer.canFlipOrRotateByCopying()) {
                this.respawnCopies(this.paintContainer.rotatedEntities(ccw))
            } else {
                this.paintContainer.rotate(ccw)
            }
        }
    }

    /** Replaces the copy in hand by a rotated/flipped one, keeping its name */
    private respawnCopies(copies: Entity[]): void {
        const old = this.paintContainer
        const label = old instanceof PaintBlueprintContainer ? old.label : undefined
        old.destroy()
        this.spawnPaintContainer(copies, 0)
        if (this.paintContainer instanceof PaintBlueprintContainer) {
            this.paintContainer.label = label
        }
    }

    public flip(vertical: boolean): void {
        if (this.mode === EditorMode.PAINT && this.paintContainer.canFlipOrRotateByCopying()) {
            try {
                this.respawnCopies(this.paintContainer.flippedEntities(vertical))
            } catch (e) {
                if (e instanceof IllegalFlipError) {
                    G.logger({ text: e.message, type: 'warning' })
                } else {
                    throw e
                }
            }
        }
    }

    public pipette(): void {
        if (this.mode === EditorMode.EDIT) {
            const entity = this.hoverContainer.entity
            const itemName = Entity.getItemName(entity.name)
            const direction =
                entity.directionType === 'output' ? (entity.direction + 8) % 16 : entity.direction
            this.spawnPaintContainer(itemName, direction)
        } else if (this.mode === EditorMode.PAINT) {
            this.paintContainer.destroy()
        }
        this.exitCopyMode(true)
        this.exitDeleteMode(true)
    }

    public moveEntity(offset: IPoint) {
        if (this.mode === EditorMode.EDIT) {
            this.hoverContainer.entity.moveBy(offset)
        }
    }

    /**
     * Starts selecting an area to copy (Ctrl+C in the game).
     * With `cut`, the copied entities are also removed (Ctrl+X).
     */
    public enterCopyMode(cut = false): boolean {
        return this.startAreaDrag(cut ? 'cut' : 'copy')
    }

    /**
     * Starts selecting an area. When it ends, the entities in it stay selected (see
     * `areaSelection`) until an action is picked: copy, cut, delete...
     */
    public enterSelectMode(): boolean {
        return this.startAreaDrag('select')
    }

    private startAreaDrag(kind: 'copy' | 'cut' | 'select'): boolean {
        if (this.mode === EditorMode.COPY) return false
        if (this.mode === EditorMode.PAINT) this.paintContainer.destroy()
        this.clearAreaSelection()

        this.updateHoverContainer(true)
        this.setMode(EditorMode.COPY)
        this.copyModeKind = kind

        this.overlayContainer.showSelectionArea(kind === 'cut' ? 0xff8c00 : 0x00d400)

        const startPos = { x: this.gridData.x32, y: this.gridData.y32 }
        this.copyModeUpdateFn = (endX: number, endY: number) => {
            const X = Math.min(startPos.x, endX)
            const Y = Math.min(startPos.y, endY)
            const W = Math.abs(endX - startPos.x) + 1
            const H = Math.abs(endY - startPos.y) + 1

            for (const e of this.copyModeEntities) {
                EntityContainer.mappings.get(e.entityNumber).cursorBox = undefined
            }

            this.copyModeEntities = this.bp.entityPositionGrid.getEntitiesInArea({
                x: X + W / 2,
                y: Y + H / 2,
                w: W,
                h: H,
            })

            for (const e of this.copyModeEntities) {
                EntityContainer.mappings.get(e.entityNumber).cursorBox = 'copy'
            }
        }
        this.copyModeUpdateFn(startPos.x, startPos.y)
        this.gridData.on('update32', this.copyModeUpdateFn, this)

        return true
    }

    public exitCopyMode(cancel = false): void {
        if (this.mode !== EditorMode.COPY) return

        this.overlayContainer.hideSelectionArea()
        this.gridData.off('update32', this.copyModeUpdateFn, this)

        this.setMode(EditorMode.NONE)
        this.updateHoverContainer()

        const entities = this.copyModeEntities
        this.copyModeEntities = []
        const kind = this.copyModeKind
        this.copyModeKind = 'copy'

        if (kind === 'select' && !cancel && entities.length !== 0) {
            // Keep the area and the entities marked until an action is picked
            this._areaSelection = entities
            this.overlayContainer.freezeSelectionArea()
            this.emit('areaselection')
            return
        }

        for (const e of entities) {
            EntityContainer.mappings.get(e.entityNumber).cursorBox = undefined
        }
        if (kind === 'select') return

        if (!cancel && entities.length !== 0) {
            this.copyEntitiesToHand(entities, kind === 'cut')
        }
    }

    /** Takes a copy of the entities in hand and in the clipboard history; with `cut`, removes them */
    private copyEntitiesToHand(entities: Entity[], cut: boolean): void {
        this.spawnPaintContainer(entities)
        if (this.paintContainer instanceof PaintBlueprintContainer) {
            clipboard.push(this.paintContainer.copiedEntities)
        }
        if (cut) {
            this.bp.removeEntities(entities)
        }
    }

    /** The entities selected by dragging an area (that still exist) */
    public get areaSelection(): Entity[] {
        return this._areaSelection.filter(e => this.bp.entities.get(e.entityNumber) === e)
    }

    /** Unmarks the selected area */
    public clearAreaSelection(): void {
        if (this._areaSelection.length === 0) return
        for (const e of this._areaSelection) {
            const ec = EntityContainer.mappings.get(e.entityNumber)
            if (ec) ec.cursorBox = undefined
        }
        this._areaSelection = []
        this.overlayContainer.hideSelectionArea()
        this.emit('areaselection')
    }

    /** Copies (or cuts) the selected area into hand, like Ctrl+C / Ctrl+X in the game */
    public copyAreaSelection(cut = false): boolean {
        const entities = this.areaSelection
        this.clearAreaSelection()
        if (entities.length === 0) return false
        this.copyEntitiesToHand(entities, cut)
        return true
    }

    /** A new blueprint made of the entities in the selected area (for the blueprint library) */
    public areaSelectionBlueprint(): Blueprint | undefined {
        const entities = this.areaSelection
        if (entities.length === 0) return undefined
        const numbers = new Set(entities.map(e => e.entityNumber))
        const wires = this.bp.wireConnections
            .serializeBpWires()
            .filter(w => numbers.has(w[0]) && numbers.has(w[2]))
        return new Blueprint({ entities: entities.map(e => e.serialize(numbers)), wires })
    }

    /** Removes everything in the selected area (one undo step) */
    public deleteAreaSelection(): boolean {
        const entities = this.areaSelection
        this.clearAreaSelection()
        if (entities.length === 0) return false
        this.bp.removeEntities(entities)
        return true
    }

    public enterDeleteMode(): boolean {
        if (this.mode === EditorMode.DELETE) return false
        if (this.mode === EditorMode.PAINT) this.paintContainer.destroy()

        this.updateHoverContainer(true)
        this.setMode(EditorMode.DELETE)

        this.overlayContainer.showSelectionArea(0xff3200)

        const startPos = { x: this.gridData.x32, y: this.gridData.y32 }
        this.deleteModeUpdateFn = (endX: number, endY: number) => {
            const X = Math.min(startPos.x, endX)
            const Y = Math.min(startPos.y, endY)
            const W = Math.abs(endX - startPos.x) + 1
            const H = Math.abs(endY - startPos.y) + 1

            for (const e of this.deleteModeEntities) {
                EntityContainer.mappings.get(e.entityNumber).cursorBox = undefined
            }

            this.deleteModeEntities = this.bp.entityPositionGrid.getEntitiesInArea({
                x: X + W / 2,
                y: Y + H / 2,
                w: W,
                h: H,
            })

            for (const e of this.deleteModeEntities) {
                EntityContainer.mappings.get(e.entityNumber).cursorBox = 'not_allowed'
            }
        }
        this.deleteModeUpdateFn(startPos.x, startPos.y)
        this.gridData.on('update32', this.deleteModeUpdateFn, this)

        return true
    }

    public exitDeleteMode(cancel = false): void {
        if (this.mode !== EditorMode.DELETE) return

        this.overlayContainer.hideSelectionArea()
        this.gridData.off('update32', this.deleteModeUpdateFn, this)

        this.setMode(EditorMode.NONE)
        this.updateHoverContainer()

        if (cancel) {
            for (const e of this.deleteModeEntities) {
                EntityContainer.mappings.get(e.entityNumber).cursorBox = undefined
            }
        } else {
            this.bp.removeEntities(this.deleteModeEntities)
        }

        this.deleteModeEntities = []
    }

    public zoom(zoomIn = true): void {
        const zoomFactor = 0.1
        this.viewport.setScaleCenter(this.gridData.x, this.gridData.y)
        this.viewport.zoomBy(zoomFactor * (zoomIn ? 1 : -1))
    }

    private get isPointerInside(): boolean {
        if (this.gridData.pinned) return this.gridData.pointerActive
        const boundary = new EventBoundary(G.app.stage)
        // hit testing works in screen space (gridData.x/y are world coordinates)
        const container = boundary.hitTest(this.gridData.screenX, this.gridData.screenY)
        return container === this
    }

    private updateHoverContainer(forceRemove = false): void {
        const removeHoverContainer = (): void => {
            this.hoverContainer.pointerOutEventHandler()
            this.hoverContainer = undefined
            this.setMode(EditorMode.NONE)
            this.cursor = 'inherit'
            this.updateCopyCursorBox()
        }

        if (forceRemove || !this.isPointerInside) {
            if (this.hoverContainer) {
                removeHoverContainer()
            }
            return
        }

        if (!this.bp) return

        const entity = this.bp.entityPositionGrid.getEntityAtPosition({
            x: this.gridData.x32,
            y: this.gridData.y32,
        })
        const eC = entity ? EntityContainer.mappings.get(entity.entityNumber) : undefined

        if (eC && this.hoverContainer === eC) return

        if (this.mode === EditorMode.EDIT) {
            removeHoverContainer()
        }

        if (eC && this.mode === EditorMode.NONE) {
            this.hoverContainer = eC
            this.setMode(EditorMode.EDIT)
            this.cursor = 'pointer'
            eC.pointerOverEventHandler()
            this.updateCopyCursorBox()
        }
    }

    private updateCopyCursorBox(): void {
        this.overlayContainer.updateCopyCursorBox(!this.copySettingsActive)
    }

    public get moveSpeed(): number {
        return BlueprintContainer._moveSpeed
    }

    public set moveSpeed(speed: number) {
        BlueprintContainer._moveSpeed = speed
    }

    public get gridColor(): number {
        return BlueprintContainer._gridColor
    }

    public set gridColor(color: number) {
        BlueprintContainer._gridColor = color
        this.grid.tint = color
    }

    public get gridPattern(): GridPattern {
        return BlueprintContainer._gridPattern
    }

    public set gridPattern(pattern: GridPattern) {
        BlueprintContainer._gridPattern = pattern

        const index = this.getChildIndex(this.grid)
        const old = this.grid
        this.grid = this.generateGrid()
        this.addChildAt(this.grid, index)
        old.destroy()
    }

    public get limitWireReach(): boolean {
        return BlueprintContainer._limitWireReach
    }

    public set limitWireReach(limit: boolean) {
        BlueprintContainer._limitWireReach = limit
    }

    private generateGrid(pattern = this.gridPattern): TilingSprite {
        const gridGraphics =
            pattern === 'checker'
                ? new Graphics()
                      .rect(0, 0, 32, 32)
                      .rect(32, 32, 32, 32)
                      .fill(0x808080)
                      .rect(0, 32, 32, 32)
                      .rect(32, 0, 32, 32)
                      .fill(0xffffff)
                : new Graphics().rect(0, 0, 32, 32).fill(0x808080).rect(1, 1, 31, 31).fill(0xffffff)

        const renderTexture = RenderTexture.create({
            width: gridGraphics.width,
            height: gridGraphics.height,
            autoGenerateMipmaps: true,
        })

        G.app.renderer.render({ container: gridGraphics, target: renderTexture })
        renderTexture.source.updateMipmaps()

        const grid = new TilingSprite({
            texture: renderTexture,
            width: this.size.x,
            height: this.size.y,
        })
        grid.anchor.set(this.anchor.x, this.anchor.y)

        grid.tint = this.gridColor

        return grid
    }

    private generateChunkGrid(chunkOffset: number): TilingSprite {
        const W = 32 * 32
        const H = 32 * 32
        const gridGraphics = new Graphics()
            .moveTo(0, 0)
            .lineTo(W, 0)
            .lineTo(W, H)
            .lineTo(0, H)
            .lineTo(0, 0)
            .stroke({ width: 2, color: 0x000000 })

        const renderTexture = RenderTexture.create({
            width: W,
            height: H,
            autoGenerateMipmaps: true,
        })

        G.app.renderer.render({ container: gridGraphics, target: renderTexture })
        renderTexture.source.updateMipmaps()

        // Add one more chunk to the size because of the offset
        const grid = new TilingSprite({
            texture: renderTexture,
            width: this.size.x + W,
            height: this.size.y + H,
        })
        // Offset chunk grid
        grid.position.set(chunkOffset * 32, chunkOffset * 32)
        grid.anchor.set(this.anchor.x, this.anchor.y)

        return grid
    }

    public initBP(): void {
        // Render Bp
        for (const [, e] of this.bp.entities) {
            new EntityContainer(e, false)
        }
        for (const [, t] of this.bp.tiles) {
            new TileContainer(t)
        }

        const onCreateEntity = (entity: Entity): void => {
            new EntityContainer(entity)
            this.updateHoverContainer()
        }
        const onRemoveEntity = (): void => {
            this.updateHoverContainer()
        }
        const onCreateTile = (tile: Tile): TileContainer => new TileContainer(tile)

        this.bp.on('create-entity', onCreateEntity)
        this.bp.on('remove-entity', onRemoveEntity)
        this.bp.on('create-tile', onCreateTile)

        const onConnectionCreated = (hash: string, connection: IConnection): void => {
            this.wiresContainer.connect(hash, connection)
        }
        const onConnectionRemoved = (hash: string, connection: IConnection): void => {
            this.wiresContainer.disconnect(hash, connection)
        }
        this.bp.wireConnections.on('create', onConnectionCreated)
        this.bp.wireConnections.on('remove', onConnectionRemoved)
        this.bp.wireConnections.forEach((connection, hash) =>
            this.wiresContainer.add(hash, connection)
        )

        this.on('destroyed', () => {
            this.bp.off('create-entity', onCreateEntity)
            this.bp.off('remove-entity', onRemoveEntity)
            this.bp.off('create-tile', onCreateTile)

            this.bp.wireConnections.off('create', onConnectionCreated)
            this.bp.wireConnections.off('remove', onConnectionRemoved)
        })

        this.sortEntities()
        this.centerViewport()
    }

    public destroy(): void {
        super.destroy({ children: true })
    }

    public addEntitySprites(entitySprites: EntitySprite[], sort = true): void {
        this.entitySprites.addChild(...entitySprites)
        if (sort) {
            this.sortEntities()
        }
    }

    public addTileSprites(tileSprites: EntitySprite[]): void {
        this.tileSprites.addChild(...tileSprites)
    }

    private sortEntities(): void {
        this.entitySprites.children.sort(EntitySprite.compareFn)
    }

    public transparentEntities(bool = true): void {
        const alpha = bool ? 0.5 : 1
        this.entitySprites.alpha = alpha
        this.wiresContainer.alpha = alpha
        this.overlayContainer.alpha = alpha
    }

    public centerViewport(): void {
        const bounds = this.bp.isEmpty()
            ? new Rectangle(-16 * 32, -16 * 32, 32 * 32, 32 * 32)
            : this.getBlueprintBounds()

        this.viewport.centerViewPort(
            {
                x: bounds.width,
                y: bounds.height,
            },
            {
                x: (this.size.x - bounds.width) / 2 - bounds.x,
                y: (this.size.y - bounds.height) / 2 - bounds.y,
            }
        )
    }

    public getBlueprintBounds(): Rectangle {
        const rect = this.entitySprites
            .getLocalBounds()
            .rectangle.enlarge(this.tileSprites.getLocalBounds().rectangle)

        const X = Math.floor(rect.x / 32) * 32
        const Y = Math.floor(rect.y / 32) * 32
        const W = Math.ceil((rect.width + rect.x - X) / 32) * 32
        const H = Math.ceil((rect.height + rect.y - Y) / 32) * 32
        rect.x = X
        rect.y = Y
        rect.width = W
        rect.height = H

        return rect
    }

    public getPicture(): Promise<Blob> {
        if (this.bp.isEmpty()) return

        const frame = this.getBlueprintBounds()
        const texture = G.app.renderer.generateTexture({
            target: this,
            frame,
            resolution: 1,
            textureSourceOptions: {
                scaleMode: 'linear',
            },
        })

        const canvas = G.app.renderer.extract.canvas(texture)

        return new Promise(resolve => {
            canvas.toBlob(blob => {
                texture.destroy(true)
                resolve(blob)
            })
        })
    }

    public spawnPaintContainer(itemNameOrEntities: string | Entity[], direction = 0): void {
        if (this.mode === EditorMode.PAINT) {
            this.paintContainer.destroy()
        }
        this.clearAreaSelection()

        this.updateHoverContainer(true)
        this.setMode(EditorMode.PAINT)
        this.cursor = 'pointer'

        if (typeof itemNameOrEntities === 'string') {
            const itemData = FD.items[itemNameOrEntities]
            const wireResult = WiresPanel.Wires.includes(itemNameOrEntities) && itemNameOrEntities
            const tileResult = itemData.place_as_tile && itemData.place_as_tile.result
            const placeResult = itemData.place_result || tileResult || wireResult

            if (wireResult) {
                this.paintContainer = this.wirePaintSlot.addChild(
                    new PaintWireContainer(this, placeResult)
                )
            } else if (tileResult) {
                this.paintContainer = this.tilePaintSlot.addChild(
                    new PaintTileContainer(this, placeResult)
                )
            } else {
                this.paintContainer = this.entityPaintSlot.addChild(
                    new PaintEntityContainer(this, placeResult, direction)
                )
            }
        } else {
            this.paintContainer = this.entityPaintSlot.addChild(
                new PaintBlueprintContainer(this, itemNameOrEntities)
            )
        }

        if (!this.isPointerInside) {
            this.paintContainer.hide()
        }

        this.paintContainer.on('destroyed', () => {
            this.paintContainer = undefined
            this.setMode(EditorMode.NONE)
            this.updateHoverContainer()
            this.cursor = 'inherit'
        })
    }
}
