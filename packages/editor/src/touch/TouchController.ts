import { EventBoundary } from 'pixi.js'
import EventEmitter from 'eventemitter3'
import G from '../common/globals'
import { EditorMode } from '../containers/BlueprintContainer'
import { PaintWireContainer } from '../containers/PaintWireContainer'
import { Dialog } from '../UI/controls/Dialog'
import { getArea } from '../UI/layout'

/**
 * What fingers do on the map.
 *
 * One finger, with the `select` tool:
 * - Nothing in hand: drag pans, tap selects an entity (tap it again or long-press to open its
 *   settings).
 * - An item or a copied selection in hand (the "cursor" of the game):
 *   - drag moves its ghost by as much as the finger moves, so the finger stays beside the ghost
 *     instead of covering it. Nothing is built.
 *   - tap anywhere builds it at the ghost: the tap doesn't have to hit the ghost.
 *   - while that finger is down, a second finger is the build button (left click in the game):
 *     each touch builds at the ghost; keep it down and move the first finger to build by
 *     dragging (see DragBuilder: belts follow the drag, undergrounds keep their distance...).
 *     Lifting the second finger stops building.
 *
 * Other tools (one finger):
 * - `delete`: tap or drag removes entities (like holding right click in the game).
 * - `copyArea`: drag a rectangle; the entities in it are copied into your hand (Ctrl+C).
 * - `cutArea`: the same, but the entities are also removed (Ctrl+X).
 * - `deleteArea`: drag a rectangle; the entities in it are removed (deconstruction planner).
 *
 * Several fingers at once:
 * - two fingers moving: pan and pinch-zoom.
 * - two-finger tap: Q in the game. Puts away what is in hand (or the tool in use), otherwise
 *   takes a copy of the selected entity in hand (pipette); the entity stays where it is.
 * - three-finger tap: E in the game, opens or closes the inventory.
 */
export type TouchTool = 'select' | 'delete' | 'copyArea' | 'cutArea' | 'deleteArea'

/** Movement (in CSS px) after which a touch counts as a drag instead of a tap */
const TAP_SLOP = 10
const LONG_PRESS_MS = 450
/**
 * Fingers that touch down within this time of the first one belong to one gesture (a pinch, or
 * a tap with several fingers). With an item in hand, a second finger that comes later is the
 * build button.
 */
const TOGETHER_MS = 120
/** The third finger of a three-finger tap may come this long after the first one */
const THIRD_FINGER_MS = 250
/** A touch with several fingers that ends within this time without moving is a tap */
const MULTI_TAP_MS = 500

interface ITrackedPointer {
    id: number
    x: number
    y: number
    startX: number
    startY: number
    downAt: number
}

type Gesture =
    | { kind: 'pending' }
    | { kind: 'pan' }
    /** An item is in hand: one finger moves its ghost, another one builds */
    | { kind: 'hand' }
    | { kind: 'mine' }
    | { kind: 'copyArea' }
    | { kind: 'deleteArea' }
    /** Several fingers: pan and pinch-zoom, or a tap with several fingers */
    | {
          kind: 'multi'
          ids: number[]
          startedAt: number
          moved: boolean
          dist: number
          midX: number
          midY: number
      }
    /** The rest of this touch sequence is ignored (e.g. after a pinch, or a long-press) */
    | { kind: 'done' }

export interface TouchControllerEvents {
    tool: [tool: TouchTool]
    /** Q in the game: clear the cursor, or pipette the selected entity */
    twoFingerTap: []
    /** E in the game: the inventory */
    threeFingerTap: []
}

const isTouchLike = (e: PointerEvent): boolean =>
    e.pointerType === 'touch' || e.pointerType === 'pen'

export class TouchController extends EventEmitter<TouchControllerEvents> {
    private readonly canvas: HTMLCanvasElement
    private _tool: TouchTool = 'select'
    private readonly pointers = new Map<number, ITrackedPointer>()
    /** Pointers that started on canvas UI (dialogs, quickbar...) - PIXI handles those */
    private readonly uiPointers = new Set<number>()
    private gesture: Gesture | undefined
    private longPressTimer: ReturnType<typeof setTimeout> | undefined
    /** The finger that moves the ghost of the item in hand */
    private moverId: number | undefined
    /** The finger that is building (the second finger while an item is in hand) */
    private builderId: number | undefined

    public constructor(canvas: HTMLCanvasElement) {
        super()
        this.canvas = canvas

        // Capture phase on window: runs before PIXI's own listeners, so we can hit-test
        // against the UI before a dialog reacts to (and possibly closes on) the same event.
        window.addEventListener('pointerdown', this.onPointerDown, true)
        window.addEventListener('pointermove', this.onPointerMove, true)
        window.addEventListener('pointerup', this.onPointerUp, true)
        window.addEventListener('pointercancel', this.onPointerCancel, true)
    }

    public destroy(): void {
        window.removeEventListener('pointerdown', this.onPointerDown, true)
        window.removeEventListener('pointermove', this.onPointerMove, true)
        window.removeEventListener('pointerup', this.onPointerUp, true)
        window.removeEventListener('pointercancel', this.onPointerCancel, true)
        this.removeAllListeners()
    }

    public get tool(): TouchTool {
        return this._tool
    }

    public set tool(tool: TouchTool) {
        if (tool === this._tool) return
        this.cancelGesture()
        this._tool = tool
        // Holding an item or having a selection makes no sense with the delete/area tools
        if (tool !== 'select' && G.BPC.mode === EditorMode.PAINT) {
            G.BPC.paintContainer.destroy()
        }
        if (tool !== 'select' && G.BPC.mode === EditorMode.EDIT && G.BPC.gridData.pinned) {
            G.BPC.clearTouchPointer()
        }
        this.emit('tool', tool)
    }

    private toCanvas(e: PointerEvent): [number, number] {
        const rect = this.canvas.getBoundingClientRect()
        return [e.clientX - rect.left, e.clientY - rect.top]
    }

    private readonly onPointerDown = (e: PointerEvent): void => {
        if (!isTouchLike(e) || e.target !== this.canvas) return

        const [x, y] = this.toCanvas(e)

        const hit = new EventBoundary(G.app.stage).hitTest(x, y)
        if (hit && hit !== G.BPC) {
            // Touch on a canvas UI element (dialog, quickbar...). Let PIXI handle it.
            this.uiPointers.add(e.pointerId)
            return
        }

        e.preventDefault()

        const p: ITrackedPointer = {
            id: e.pointerId,
            x,
            y,
            startX: x,
            startY: y,
            downAt: performance.now(),
        }

        // Tapping the map outside of an open dialog closes it
        if (this.pointers.size === 0 && Dialog.anyOpen()) {
            Dialog.closeAll()
            this.pointers.set(p.id, p)
            this.gesture = { kind: 'done' }
            return
        }

        this.pointers.set(p.id, p)

        if (this.pointers.size === 1) {
            this.gesture = { kind: 'pending' }
            this.moverId = undefined
            this.builderId = undefined

            this.clearLongPress()
            if (this._tool === 'select' && G.BPC.mode !== EditorMode.PAINT) {
                this.longPressTimer = setTimeout(() => this.onLongPress(x, y), LONG_PRESS_MS)
            }
            return
        }

        this.onAnotherFinger(p)
    }

    /** A finger touched down while others are already down */
    private onAnotherFinger(p: ITrackedPointer): void {
        const g = this.gesture
        if (!g || g.kind === 'done') return
        const first = this.firstPointer()
        if (!first || first === p) return

        if (this.holdingBuildable && this._tool === 'select') {
            if (g.kind === 'hand') {
                if (this.builderId === undefined) {
                    // The build button
                    this.startBuilding(p)
                } else if (this.moverId === undefined || !this.pointers.has(this.moverId)) {
                    // Still building, but the finger moving the ghost was lifted: this one
                    // takes over (like lifting a mouse to move it further)
                    this.moverId = p.id
                }
                return
            }
            if (g.kind === 'pending' && p.downAt - first.downAt >= TOGETHER_MS) {
                // The first finger was already holding the ghost: this one builds
                this.clearLongPress()
                this.moverId = first.id
                this.gesture = { kind: 'hand' }
                this.startBuilding(p)
                return
            }
        }

        if (g.kind === 'multi') {
            // A third finger, for a three-finger tap
            if (g.ids.length === 2 && !g.moved && p.downAt - g.startedAt <= THIRD_FINGER_MS) {
                g.ids.push(p.id)
            }
            return
        }

        // Fingers that come down together: pan & pinch-zoom, or a tap with several fingers.
        // Whatever the first finger was doing is cancelled.
        const tapCandidate = g.kind === 'pending'
        this.cancelGesture()
        this.gesture = {
            kind: 'multi',
            ids: [first.id, p.id],
            startedAt: first.downAt,
            moved: !tapCandidate,
            dist: Math.hypot(first.x - p.x, first.y - p.y),
            midX: (first.x + p.x) / 2,
            midY: (first.y + p.y) / 2,
        }
    }

    private readonly onPointerMove = (e: PointerEvent): void => {
        const p = this.pointers.get(e.pointerId)
        if (!p) return
        e.preventDefault()

        const [x, y] = this.toCanvas(e)
        const dx = x - p.x
        const dy = y - p.y
        p.x = x
        p.y = y

        const g = this.gesture
        if (!g) return

        switch (g.kind) {
            case 'pending': {
                if (Math.hypot(x - p.startX, y - p.startY) < TAP_SLOP) return
                this.clearLongPress()
                this.startDrag(p)
                return
            }
            case 'pan':
                G.BPC.panBy(dx, dy)
                return
            case 'hand':
                // The ghost follows the finger's movement, so the finger doesn't cover it.
                // While another finger is down, this builds (by dragging).
                if (p.id === this.moverId) G.BPC.moveTouchPointerBy(dx, dy)
                return
            case 'mine':
            case 'copyArea':
            case 'deleteArea':
                G.BPC.touchPointerAt(x, y)
                return
            case 'multi': {
                if (!g.ids.includes(p.id)) return
                const [a, b] = g.ids.map(id => this.pointers.get(id))
                if (!g.moved) {
                    if (Math.hypot(x - p.startX, y - p.startY) < TAP_SLOP) return
                    g.moved = true
                    // Start panning/zooming from here, so the view doesn't jump
                    if (a && b) {
                        g.dist = Math.hypot(a.x - b.x, a.y - b.y)
                        g.midX = (a.x + b.x) / 2
                        g.midY = (a.y + b.y) / 2
                    }
                    return
                }
                // Three fingers don't pan or zoom
                if (g.ids.length !== 2 || !a || !b) return
                const dist = Math.hypot(a.x - b.x, a.y - b.y)
                const midX = (a.x + b.x) / 2
                const midY = (a.y + b.y) / 2
                if (g.dist > 0 && dist > 0) {
                    G.BPC.zoomAt(g.midX, g.midY, dist / g.dist)
                }
                G.BPC.panBy(midX - g.midX, midY - g.midY)
                g.dist = dist
                g.midX = midX
                g.midY = midY
                return
            }
        }
    }

    private readonly onPointerUp = (e: PointerEvent): void => {
        if (this.uiPointers.delete(e.pointerId)) return
        const p = this.pointers.get(e.pointerId)
        if (!p) return
        e.preventDefault()

        const g = this.gesture
        this.pointers.delete(p.id)

        if (p.id === this.builderId) {
            this.stopBuilding()
        } else if (p.id === this.moverId) {
            this.moverId = undefined
        } else if (g?.kind === 'pending') {
            this.clearLongPress()
            this.onTap(p.startX, p.startY)
            this.gesture = { kind: 'done' }
        } else if (g?.kind === 'multi') {
            // The gesture ends when its last finger is lifted
            if (g.ids.includes(p.id) && !g.ids.some(id => this.pointers.has(id))) {
                if (!g.moved && performance.now() - g.startedAt <= MULTI_TAP_MS) {
                    this.onMultiTap(g.ids.length)
                }
                this.gesture = { kind: 'done' }
            }
        } else if (g?.kind !== 'hand') {
            this.endGesture(false)
        }

        if (this.pointers.size === 0) {
            this.stopBuilding()
            this.gesture = undefined
            this.moverId = undefined
        }
    }

    private readonly onPointerCancel = (e: PointerEvent): void => {
        if (this.uiPointers.delete(e.pointerId)) return
        if (!this.pointers.has(e.pointerId)) return
        if (e.pointerId === this.builderId) {
            // The build so far is kept, as when the finger is lifted
            this.stopBuilding()
        } else if (e.pointerId === this.moverId) {
            this.moverId = undefined
        } else {
            this.cancelGesture()
        }
        this.pointers.delete(e.pointerId)
        if (this.pointers.size === 0) {
            this.stopBuilding()
            this.gesture = undefined
            this.moverId = undefined
        }
    }

    /** The first finger of the current touch sequence that is still down */
    private firstPointer(): ITrackedPointer | undefined {
        let first: ITrackedPointer | undefined
        for (const p of this.pointers.values()) {
            if (!first || p.downAt < first.downAt) first = p
        }
        return first
    }

    /** First finger moved past the tap threshold */
    private startDrag(p: ITrackedPointer): void {
        const bpc = G.BPC

        if (this._tool === 'select') {
            if (this.holdingBuildable) {
                // Dragging moves the ghost; nothing is built until a tap anywhere, a second
                // finger, or the Place button
                if (!this.ghostVisible()) bpc.touchPointerAt(p.startX, p.startY)
                bpc.moveTouchPointerBy(p.x - p.startX, p.y - p.startY)
                this.moverId = p.id
                this.gesture = { kind: 'hand' }
                return
            }
            this.gesture = { kind: 'pan' }
            bpc.panBy(p.x - p.startX, p.y - p.startY)
            return
        }

        bpc.touchPointerAt(p.startX, p.startY)
        switch (this._tool) {
            case 'delete':
                bpc.mineStart()
                this.gesture = { kind: 'mine' }
                break
            case 'copyArea':
            case 'cutArea':
                bpc.enterCopyMode(this._tool === 'cutArea')
                this.gesture = { kind: 'copyArea' }
                break
            case 'deleteArea':
                bpc.enterDeleteMode()
                this.gesture = { kind: 'deleteArea' }
                break
        }
        bpc.touchPointerAt(p.x, p.y)
    }

    /** Builds at the ghost and keeps building while the finger is down */
    private startBuilding(p: ITrackedPointer): void {
        const bpc = G.BPC
        if (!this.ghostVisible()) {
            // Nothing should be built where it can't be seen: bring the ghost back first
            const mover = this.moverId === undefined ? undefined : this.pointers.get(this.moverId)
            const at = mover ?? p
            bpc.touchPointerAt(at.x, at.y)
            return
        }
        if (bpc.buildAtGhostStart()) {
            this.builderId = p.id
            navigator.vibrate?.(10)
        }
    }

    private stopBuilding(): void {
        if (this.builderId === undefined) return
        this.builderId = undefined
        G.BPC.buildEnd()
    }

    /** An item or a copied selection is in hand (not a wire) */
    private get holdingBuildable(): boolean {
        const bpc = G.BPC
        return (
            bpc.mode === EditorMode.PAINT &&
            !!bpc.paintContainer &&
            !(bpc.paintContainer instanceof PaintWireContainer)
        )
    }

    /** The ghost of the item in hand is on the visible part of the map */
    private ghostVisible(): boolean {
        const gd = G.BPC.gridData
        if (!gd.pointerActive || !G.BPC.paintContainer?.visible) return false
        const a = getArea()
        return (
            gd.screenX >= a.x &&
            gd.screenY >= a.y &&
            gd.screenX <= a.x + a.width &&
            gd.screenY <= a.y + a.height
        )
    }

    private onTap(x: number, y: number): void {
        const bpc = G.BPC

        switch (this._tool) {
            case 'select': {
                if (this.holdingBuildable) {
                    // A tap anywhere builds at the ghost. If the ghost isn't visible, the tap
                    // brings it back instead.
                    if (this.ghostVisible()) bpc.placeAtGhost()
                    else bpc.touchPointerAt(x, y)
                    return
                }
                if (bpc.mode === EditorMode.PAINT) {
                    // wires: tap the entities to connect
                    bpc.touchPointerAt(x, y)
                    if (bpc.buildStart()) bpc.buildEnd()
                    return
                }
                const previous = bpc.mode === EditorMode.EDIT ? bpc.hoverContainer : undefined
                bpc.touchPointerAt(x, y)
                // Tapping the selected entity again opens its settings
                if (previous && bpc.mode === EditorMode.EDIT && bpc.hoverContainer === previous) {
                    bpc.openEditor()
                }
                return
            }
            case 'delete':
                bpc.touchPointerAt(x, y)
                bpc.mineStart()
                bpc.mineEnd()
                return
            case 'copyArea':
            case 'cutArea':
                bpc.touchPointerAt(x, y)
                bpc.enterCopyMode(this._tool === 'cutArea')
                this.finishCopyArea()
                return
            case 'deleteArea':
                bpc.touchPointerAt(x, y)
                bpc.enterDeleteMode()
                bpc.exitDeleteMode()
                return
        }
    }

    private onMultiTap(fingers: number): void {
        navigator.vibrate?.(10)
        if (fingers === 2) this.emit('twoFingerTap')
        else if (fingers === 3) this.emit('threeFingerTap')
    }

    private onLongPress(x: number, y: number): void {
        this.longPressTimer = undefined
        if (this.gesture?.kind !== 'pending' || this.pointers.size !== 1) return
        if (this._tool !== 'select' || G.BPC.mode === EditorMode.PAINT) return

        G.BPC.touchPointerAt(x, y)
        if (G.BPC.mode === EditorMode.EDIT && G.BPC.openEditor()) {
            navigator.vibrate?.(15)
            this.gesture = { kind: 'done' }
        }
    }

    private finishCopyArea(): void {
        G.BPC.exitCopyMode()
        // The copied entities are now in hand: switch back so the next tap pastes them
        if (G.BPC.mode === EditorMode.PAINT && this._tool !== 'select') {
            this._tool = 'select'
            this.emit('tool', this._tool)
        }
    }

    /** Drops any touches in progress and selects the default tool (before a new blueprint is loaded) */
    public reset(): void {
        this.cancelGesture()
        this.pointers.clear()
        this.uiPointers.clear()
        this.gesture = undefined
        this.moverId = undefined
        if (this._tool !== 'select') {
            this._tool = 'select'
            this.emit('tool', this._tool)
        }
    }

    /** Ends the current drag, committing what it did */
    private endGesture(cancel: boolean): void {
        this.stopBuilding()
        const g = this.gesture
        if (!g) return
        switch (g.kind) {
            case 'mine':
                G.BPC.mineEnd()
                break
            case 'copyArea':
                if (cancel) G.BPC.exitCopyMode(true)
                else this.finishCopyArea()
                break
            case 'deleteArea':
                G.BPC.exitDeleteMode(cancel)
                break
            case 'multi':
                // Lifting one finger after a pinch shouldn't turn into a pan or a tap
                break
        }
        this.gesture = { kind: 'done' }
    }

    private cancelGesture(): void {
        this.clearLongPress()
        this.endGesture(true)
    }

    private clearLongPress(): void {
        if (this.longPressTimer !== undefined) {
            clearTimeout(this.longPressTimer)
            this.longPressTimer = undefined
        }
    }
}
