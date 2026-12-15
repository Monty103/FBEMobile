import { EventBoundary } from 'pixi.js'
import EventEmitter from 'eventemitter3'
import G from '../common/globals'
import { EditorMode } from '../containers/BlueprintContainer'
import { PaintWireContainer } from '../containers/PaintWireContainer'
import { Dialog } from '../UI/controls/Dialog'

/**
 * What a single finger does on the map.
 *
 * - `select`: drag pans, tap selects an entity (tap it again or long-press to open its settings).
 *   With an item (or a copied selection) in hand:
 *   - tap places it where you tap (tapping its ghost places it at the ghost),
 *   - drag moves the ghost without building, so you can see where it goes first,
 *   - long-press, then drag builds a row, the way dragging builds in the game
 *     (see DragBuilder: belts follow the drag, undergrounds keep their distance...).
 * - `delete`: tap or drag removes entities (like holding right click in the game).
 * - `copyArea`: drag a rectangle; the entities in it are copied into your hand (Ctrl+C).
 * - `cutArea`: the same, but the entities are also removed (Ctrl+X).
 * - `deleteArea`: drag a rectangle; the entities in it are removed (deconstruction planner).
 *
 * Two fingers always pan and pinch-zoom.
 */
export type TouchTool = 'select' | 'delete' | 'copyArea' | 'cutArea' | 'deleteArea'

/** Movement (in CSS px) after which a touch counts as a drag instead of a tap */
const TAP_SLOP = 10
const LONG_PRESS_MS = 450

interface ITrackedPointer {
    id: number
    x: number
    y: number
    startX: number
    startY: number
}

type Gesture =
    | { kind: 'pending' }
    | { kind: 'pan' }
    /** Moving the ghost of the item in hand */
    | { kind: 'moveGhost' }
    | { kind: 'build' }
    | { kind: 'mine' }
    | { kind: 'copyArea' }
    | { kind: 'deleteArea' }
    | { kind: 'pinch'; dist: number; midX: number; midY: number }
    /** The rest of this touch sequence is ignored (e.g. after a pinch, or a long-press) */
    | { kind: 'done' }

export interface TouchControllerEvents {
    tool: [tool: TouchTool]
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

        // Tapping the map outside of an open dialog closes it
        if (this.pointers.size === 0 && Dialog.anyOpen()) {
            Dialog.closeAll()
            this.pointers.set(e.pointerId, { id: e.pointerId, x, y, startX: x, startY: y })
            this.gesture = { kind: 'done' }
            return
        }

        if (this.pointers.size >= 2) return

        this.pointers.set(e.pointerId, { id: e.pointerId, x, y, startX: x, startY: y })

        if (this.pointers.size === 1) {
            this.gesture = { kind: 'pending' }

            this.clearLongPress()
            this.longPressTimer = setTimeout(() => this.onLongPress(x, y), LONG_PRESS_MS)
        } else {
            // Second finger: whatever the first finger was doing becomes a pinch
            this.cancelGesture()
            const [a, b] = [...this.pointers.values()]
            this.gesture = {
                kind: 'pinch',
                dist: Math.hypot(a.x - b.x, a.y - b.y),
                midX: (a.x + b.x) / 2,
                midY: (a.y + b.y) / 2,
            }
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
            case 'moveGhost':
            case 'build':
                // The ghost follows the finger's movement, so the finger doesn't cover it
                G.BPC.moveTouchPointerBy(dx, dy)
                return
            case 'mine':
            case 'copyArea':
            case 'deleteArea':
                G.BPC.touchPointerAt(x, y)
                return
            case 'pinch': {
                if (this.pointers.size < 2) return
                const [a, b] = [...this.pointers.values()]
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

        if (this.gesture?.kind === 'pending') {
            this.clearLongPress()
            this.onTap(p.startX, p.startY)
            this.gesture = { kind: 'done' }
        } else {
            this.endGesture(false)
        }

        this.pointers.delete(e.pointerId)
        if (this.pointers.size === 0) {
            this.gesture = undefined
        }
    }

    private readonly onPointerCancel = (e: PointerEvent): void => {
        if (this.uiPointers.delete(e.pointerId)) return
        if (!this.pointers.has(e.pointerId)) return
        this.cancelGesture()
        this.pointers.delete(e.pointerId)
        if (this.pointers.size === 0) {
            this.gesture = undefined
        }
    }

    /** First finger moved past the tap threshold */
    private startDrag(p: ITrackedPointer): void {
        const bpc = G.BPC

        if (this._tool === 'select') {
            if (this.holdingBuildable) {
                // Dragging moves the ghost; nothing is built until a tap, the Place button, or a
                // long-press and drag
                if (!this.ghostOnScreen()) bpc.touchPointerAt(p.startX, p.startY)
                bpc.moveTouchPointerBy(p.x - p.startX, p.y - p.startY)
                this.gesture = { kind: 'moveGhost' }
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

    /** An item or a copied selection is in hand (not a wire) */
    private get holdingBuildable(): boolean {
        const bpc = G.BPC
        return (
            bpc.mode === EditorMode.PAINT &&
            !!bpc.paintContainer &&
            !(bpc.paintContainer instanceof PaintWireContainer)
        )
    }

    /** The ghost of the item in hand is visible on screen */
    private ghostOnScreen(): boolean {
        const gd = G.BPC.gridData
        if (!gd.pointerActive) return false
        const rect = this.canvas.getBoundingClientRect()
        return (
            gd.screenX >= 0 &&
            gd.screenY >= 0 &&
            gd.screenX <= rect.width &&
            gd.screenY <= rect.height
        )
    }

    private onTap(x: number, y: number): void {
        const bpc = G.BPC

        switch (this._tool) {
            case 'select': {
                if (this.holdingBuildable) {
                    // Tapping the ghost places it where it is, tapping elsewhere places it there
                    if (!bpc.ghostContains(x, y)) bpc.touchPointerAt(x, y)
                    bpc.placeAtGhost()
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

    private onLongPress(x: number, y: number): void {
        this.longPressTimer = undefined
        if (this.gesture?.kind !== 'pending' || this.pointers.size !== 1) return
        if (this._tool !== 'select') return

        if (this.holdingBuildable) {
            // Long-press: build here, then keep building along the drag
            const bpc = G.BPC
            if (!bpc.ghostContains(x, y)) bpc.touchPointerAt(x, y)
            if (bpc.buildStart()) {
                navigator.vibrate?.(15)
                this.gesture = { kind: 'build' }
            }
            return
        }
        if (G.BPC.mode === EditorMode.PAINT) return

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
        if (this._tool !== 'select') {
            this._tool = 'select'
            this.emit('tool', this._tool)
        }
    }

    /** Ends the current drag, committing what it did */
    private endGesture(cancel: boolean): void {
        const g = this.gesture
        if (!g) return
        switch (g.kind) {
            case 'build':
                G.BPC.buildEnd()
                break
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
            case 'pinch':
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
