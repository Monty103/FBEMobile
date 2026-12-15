import EventEmitter from 'eventemitter3'
import { EditorMode, BlueprintContainer } from './BlueprintContainer'

export interface GridDataEvents {
    destroy: []
    update: [x: number, y: number]
    update16: [x: number, y: number]
    update32: [x: number, y: number, dx: number, dy: number]
}

export class GridData extends EventEmitter<GridDataEvents> {
    private readonly bpc: BlueprintContainer

    private _x = 0
    private _y = 0
    private _x16 = 0
    private _y16 = 0
    private _x32 = 0
    private _y32 = 0

    private lastMousePosX = 0
    private lastMousePosY = 0
    private worldX = 0
    private worldY = 0

    /**
     * True while the pointer is driven by touch input (shared by all instances, as a new
     * GridData is created for every loaded blueprint).
     * Touch has no hover, so the "pointer" stays pinned to the world position of the last touch
     * (it doesn't drift when the view is panned/zoomed) and acts as the current selection.
     */
    private static touchInput = false
    /** False when there is no touch position (yet), until the next touch */
    private _pointerActive = !GridData.touchInput

    public constructor(bpc: BlueprintContainer) {
        super()
        this.bpc = bpc

        const onMouseMove = (e: PointerEvent): void => {
            // touch and pen input is handled by the TouchController
            if (e.pointerType === 'touch' || e.pointerType === 'pen') return
            GridData.touchInput = false
            this._pointerActive = true
            this.update(e.clientX, e.clientY)
        }
        window.addEventListener('pointermove', onMouseMove)
        this.on('destroy', () => window.removeEventListener('pointermove', onMouseMove))
    }

    public get pinned(): boolean {
        return GridData.touchInput
    }

    public get pointerActive(): boolean {
        return this._pointerActive
    }

    /** pointer x in screen space */
    public get screenX(): number {
        return this.lastMousePosX
    }
    /** pointer y in screen space */
    public get screenY(): number {
        return this.lastMousePosY
    }

    /** Moves the (touch) pointer to the given screen position */
    public setPointer(screenX: number, screenY: number): void {
        GridData.touchInput = true
        this._pointerActive = true
        this.update(screenX, screenY)
    }

    /** Moves the (touch) pointer by the given amount of world units */
    public movePointerBy(dx: number, dy: number): void {
        const [x, y] = this.bpc.toScreen(this.worldX + dx, this.worldY + dy)
        this.setPointer(x, y)
    }

    /** Clears the touch pointer, so nothing is hovered/selected until the next touch */
    public deactivatePointer(): void {
        GridData.touchInput = true
        this._pointerActive = false
    }

    /** mouse x */
    public get x(): number {
        return this._x
    }
    /** mouse y */
    public get y(): number {
        return this._y
    }
    /** mouse x in 16 pixel size grid */
    public get x16(): number {
        return this._x16
    }
    /** mouse y in 16 pixel size grid */
    public get y16(): number {
        return this._y16
    }
    /** mouse x in 32 pixel size grid */
    public get x32(): number {
        return this._x32
    }
    /** mouse y in 32 pixel size grid */
    public get y32(): number {
        return this._y32
    }

    public destroy(): void {
        this.emit('destroy')
    }

    public recalculate(): void {
        if (GridData.touchInput) {
            // Keep the touch pointer on the same world position when the view changes
            const [x, y] = this.bpc.toScreen(this.worldX, this.worldY)
            this.lastMousePosX = x
            this.lastMousePosY = y
            return
        }
        this.update(this.lastMousePosX, this.lastMousePosY)
    }

    private update(mouseX: number, mouseY: number): void {
        if (!this.bpc) return

        if (this.bpc.mode === EditorMode.PAN) return

        this.lastMousePosX = mouseX
        this.lastMousePosY = mouseY

        const oldX = this._x
        const oldY = this._y
        const [X, Y] = this.bpc.toWorld(mouseX, mouseY)
        this.worldX = X
        this.worldY = Y
        this._x = Math.floor(X)
        this._y = Math.floor(Y)

        const oldX16 = this._x16
        const oldY16 = this._y16
        this._x16 = Math.floor(this._x / 16)
        this._y16 = Math.floor(this._y / 16)

        const oldX32 = this._x32
        const oldY32 = this._y32
        this._x32 = Math.floor(this._x / 32)
        this._y32 = Math.floor(this._y / 32)

        // emit update when mouse changes tile whithin the 1 pixel size grid
        if (!(oldX === this._x && oldY === this._y)) {
            this.emit('update', this._x, this._y)
        }
        // emit update16 when mouse changes tile whithin the 16 pixel size grid
        if (!(oldX16 === this._x16 && oldY16 === this._y16)) {
            this.emit('update16', this._x16, this._y16)
        }
        // emit update32 when mouse changes tile whithin the 32 pixel size grid
        if (!(oldX32 === this._x32 && oldY32 === this._y32)) {
            this.emit('update32', this._x32, this._y32, oldX32 - this._x32, oldY32 - this._y32)
        }
    }
}
