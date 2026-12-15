import G from '../common/globals'
import FD from '../core/factorioData'
import { Entity } from '../core/Entity'
import { IPoint } from '../types'
import { Axis } from './PaintContainer'
import { PaintEntityContainer } from './PaintEntityContainer'
import { PaintBlueprintContainer } from './PaintBlueprintContainer'
import type { BlueprintContainer } from './BlueprintContainer'

/**
 * Build by dragging, following the rules of the game (Factorio 1.1 / 2.0):
 *
 * - The line is locked to the axis of the first movement ("lane locked" building).
 * - Belts face the direction of the drag. Belts already in the line are turned that way, so
 *   starting a drag on the end of a belt and dragging sideways makes a turn.
 * - Smart belt building: when a belt reaches an obstacle (any entity that isn't a belt going the
 *   same way, including a crossing belt), it goes under it with the matching underground belts,
 *   if they can reach.
 * - Dragging belts back removes the extra belts built in this drag (2.0).
 * - Underground belts and pipes to ground are placed at their maximum distance: entrance, exit,
 *   entrance right after it, and so on. When the drag ends past an entrance, its exit is placed
 *   where the drag ended, so no entrance is left without an exit.
 * - Electric poles are placed at their maximum wire reach.
 * - Other entities, and pasted selections (blueprints), are placed next to each other.
 * - The whole drag is one undo step (2.0).
 */

type Kind = 'belt' | 'underground' | 'pipeToGround' | 'pole' | 'entity' | 'blueprint'

interface ILineState {
    /** belts: index of the belt in front of the obstacle the line goes under */
    tunnelFrom?: number
    /** belts: the obstacle is wider than the underground belts can reach */
    tooFar?: boolean
    /** belts: an existing underground pair is crossed up to this index */
    skipUntil?: number
    /** undergrounds / pipes to ground: what is placed next */
    next?: 'exit' | 'entrance'
    /** undergrounds / pipes to ground: index of the open entrance, or of the next entrance */
    at?: number
    /** poles: index of the last pole */
    lastPole?: number
}

interface IStep {
    /** State of the line before this step, restored when the step is taken back */
    before: ILineState
    undo?: () => void
}

/** Prototype fields used here (the generated prototype types don't narrow by entity type) */
interface IBuildPrototype {
    type: string
    /** transport belts: the underground belt of the same tier */
    related_underground_belt?: string
    /** underground belts: distance between entrance and exit (centers) */
    max_distance?: number
    /** electric poles */
    maximum_wire_distance?: number
}
const proto = (name: string): IBuildPrototype => FD.entities[name] as unknown as IBuildPrototype

/** 16-step directions: 0 north, 4 east, 8 south, 12 west */
const directionOf = (axis: Axis, sign: number): number =>
    axis === Axis.X ? (sign > 0 ? 4 : 12) : sign > 0 ? 8 : 0

/**
 * Direction items move in on an underground belt. Like belts, both the entrance ('input') and
 * the exit ('output') of a pair face the way items move (the renderer draws the tunnel side of an
 * exit facing back).
 */
const flowOf = (e: Entity): number => e.direction

export class DragBuilder {
    private readonly bpc: BlueprintContainer
    private readonly paint: PaintEntityContainer | PaintBlueprintContainer
    private readonly kind: Kind
    /** Name of the entity in hand (undefined for a blueprint) */
    private readonly name: string | undefined
    /** Tile under the pointer when the drag started */
    private readonly startTile: IPoint
    /** Center of the ghost when the drag started (tiles) */
    private readonly anchor: IPoint
    /** Distance between two placements along x and y (tiles) */
    private readonly stepSize: IPoint
    private axis: Axis | undefined
    private sign = 0
    /** steps[k - 1] is the placement at index k along the line (index 0 is the start) */
    private steps: IStep[] = []
    private state: ILineState = {}
    private warnedTooFar = false

    public constructor(
        bpc: BlueprintContainer,
        paint: PaintEntityContainer | PaintBlueprintContainer
    ) {
        this.bpc = bpc
        this.paint = paint
        this.startTile = { x: bpc.gridData.x32, y: bpc.gridData.y32 }
        this.anchor = paint.gridPosition

        if (paint instanceof PaintBlueprintContainer) {
            this.kind = 'blueprint'
            const size = paint.tileSize
            this.stepSize = { x: Math.max(1, size.x), y: Math.max(1, size.y) }
            return
        }

        this.name = paint.name
        const type = proto(this.name).type
        this.kind =
            type === 'transport-belt'
                ? 'belt'
                : type === 'underground-belt'
                  ? 'underground'
                  : type === 'pipe-to-ground'
                    ? 'pipeToGround'
                    : type === 'electric-pole'
                      ? 'pole'
                      : 'entity'
        const size = paint.entitySize
        this.stepSize =
            this.kind === 'entity'
                ? { x: Math.max(1, size.x), y: Math.max(1, size.y) }
                : { x: 1, y: 1 }
    }

    private get bp(): BlueprintContainer['bp'] {
        return this.bpc.bp
    }

    /** Belt-like lines follow the pointer back and forth; the others only grow */
    private get retracts(): boolean {
        return this.kind === 'belt' || this.kind === 'underground' || this.kind === 'pipeToGround'
    }

    private get direction(): number {
        return directionOf(this.axis, this.sign)
    }

    /** Center of the placement at index k along the line (tiles) */
    private posOf(k: number): IPoint {
        const d = k * this.sign
        return this.axis === Axis.X
            ? { x: this.anchor.x + d * this.stepSize.x, y: this.anchor.y }
            : { x: this.anchor.x, y: this.anchor.y + d * this.stepSize.y }
    }

    private entityAt(pos: IPoint): Entity | undefined {
        return this.bp.entityPositionGrid.getEntityAtPosition(pos)
    }

    private isFree(name: string, pos: IPoint, direction: number): boolean {
        return this.bp.entityPositionGrid.isAreaAvailable(name, pos, direction)
    }

    // ---- Drag lifecycle ----

    /** Places the first entity at the ghost, as a click/tap would */
    public start(): void {
        this.bp.history.startTransaction('Build by dragging')
        this.paint.placeEntityContainer()

        if (this.kind === 'underground' || this.kind === 'pipeToGround') {
            const e = this.entityAt(this.anchor)
            const placed = e && e.name === this.name
            this.state =
                placed && e.directionType !== 'output'
                    ? { next: 'exit', at: 0 }
                    : { next: 'entrance', at: 1 }
        } else if (this.kind === 'pole') {
            const e = this.entityAt(this.anchor)
            this.state = { lastPole: e && e.type === 'electric-pole' ? 0 : undefined }
        }
    }

    /** Call when the pointer moved (to another tile) */
    public update(): void {
        const px = this.bpc.gridData.x32
        const py = this.bpc.gridData.y32

        if (this.axis === undefined) {
            const dx = px - this.startTile.x
            const dy = py - this.startTile.y
            if (dx === 0 && dy === 0) return
            this.axis = Math.abs(dx) >= Math.abs(dy) ? Axis.X : Axis.Y
            // keep the ghost on the line
            this.paint.setPosConstraint(this.axis)
        }

        const along = this.axis === Axis.X ? px + 0.5 - this.anchor.x : py + 0.5 - this.anchor.y
        const t = Math.trunc(along / (this.axis === Axis.X ? this.stepSize.x : this.stepSize.y))
        const newSign = Math.sign(t)

        if (newSign !== 0 && newSign !== this.sign) {
            if (this.sign !== 0) {
                // dragged back past the start: continue on the other side
                if (this.retracts) {
                    this.retractTo(0)
                } else {
                    this.steps = []
                    this.state = { lastPole: this.state.lastPole === undefined ? undefined : 0 }
                }
            }
            this.sign = newSign
            this.turnStart()
        }

        const target = Math.abs(t)
        while (this.steps.length < target) {
            this.buildStep(this.steps.length + 1)
        }
        if (this.retracts) this.retractTo(target)
    }

    public end(): void {
        if (
            this.sign !== 0 &&
            (this.kind === 'underground' || this.kind === 'pipeToGround') &&
            this.state.next === 'exit' &&
            this.steps.length > this.state.at
        ) {
            // the drag ended past an entrance: close it where the drag ended
            this.placeExitAtOrBefore(this.steps.length, this.state.at)
        }

        if (!this.paint.destroyed) this.paint.setPosConstraint(undefined)
        this.bp.history.commitTransaction()

        // Keep building in the direction of the drag with the next tap
        if (
            this.sign !== 0 &&
            this.paint instanceof PaintEntityContainer &&
            !this.paint.destroyed &&
            this.paint.visible
        ) {
            if (this.kind === 'belt' || this.kind === 'underground') {
                this.paint.setHeldDirection(this.direction)
            } else if (this.kind === 'pipeToGround') {
                this.paint.setHeldDirection((this.direction + 8) % 16)
            }
        }
    }

    // ---- Steps ----

    private retractTo(target: number): void {
        while (this.steps.length > target) {
            const step = this.steps.pop()
            step.undo?.()
            this.state = step.before
        }
    }

    /** The drag direction is known (or changed): turn the first piece that way */
    private turnStart(): void {
        const e = this.entityAt(this.anchor)
        if (!e) return
        const dir = this.direction
        if (this.kind === 'belt' && e.type === 'transport-belt') {
            e.direction = dir
        } else if (
            this.kind === 'underground' &&
            e.name === this.name &&
            e.directionType === 'input'
        ) {
            e.direction = dir
        } else if (
            this.kind === 'pipeToGround' &&
            e.name === this.name &&
            this.state.next === 'exit'
        ) {
            e.direction = (dir + 8) % 16
        }
    }

    private buildStep(k: number): void {
        const step: IStep = { before: { ...this.state } }
        this.steps.push(step)
        switch (this.kind) {
            case 'belt':
                step.undo = this.beltStep(k)
                break
            case 'underground':
            case 'pipeToGround':
                step.undo = this.undergroundStep(k)
                break
            case 'pole':
                this.poleStep(k)
                break
            default:
                this.paint.placeAt({ x: this.posOf(k).x * 32, y: this.posOf(k).y * 32 })
        }
    }

    private createBelt(pos: IPoint, direction: number): () => void {
        this.bp.createEntity({ name: this.name, position: pos, direction })
        return () => {
            const e = this.entityAt(pos)
            if (e && e.type === 'transport-belt') this.bp.removeEntity(e)
        }
    }

    /** One tile of a belt line. Returns how to take it back. */
    private beltStep(k: number): (() => void) | undefined {
        const pos = this.posOf(k)
        const dir = this.direction
        const s = this.state

        // Crossing an existing underground pair
        if (s.skipUntil !== undefined) {
            if (k >= s.skipUntil) s.skipUntil = undefined
            return undefined
        }

        // Under an obstacle: build the exit on the first free tile after it
        if (s.tunnelFrom !== undefined) {
            if (!this.isFree(this.name, pos, dir)) return undefined
            const ugName = proto(this.name).related_underground_belt
            const maxDistance = proto(ugName).max_distance
            if (k - s.tunnelFrom > maxDistance) {
                if (!s.tooFar && !this.warnedTooFar) {
                    G.logger({
                        text: 'Too far for the underground belts to connect',
                        type: 'warning',
                    })
                    this.warnedTooFar = true
                }
                s.tooFar = true
                return undefined
            }
            const entrancePos = this.posOf(s.tunnelFrom)
            const before = this.entityAt(entrancePos)
            const beltName = before?.name ?? this.name
            if (before) this.bp.removeEntity(before)
            this.bp.createEntity({
                name: ugName,
                position: entrancePos,
                direction: dir,
                type: 'input',
            })
            this.bp.createEntity({ name: ugName, position: pos, direction: dir, type: 'output' })
            s.tunnelFrom = undefined
            s.tooFar = undefined
            return () => {
                for (const p of [pos, entrancePos]) {
                    const e = this.entityAt(p)
                    if (e && e.name === ugName) this.bp.removeEntity(e)
                }
                this.bp.createEntity({ name: beltName, position: entrancePos, direction: dir })
            }
        }

        const e = this.entityAt(pos)
        if (!e) return this.createBelt(pos, dir)

        if (e.type === 'transport-belt' && e.direction % 8 === dir % 8) {
            // A belt in the line: turn it the way of the drag (or upgrade it)
            if (e.name !== this.name) {
                this.bp.fastReplaceEntity(this.name, dir, e.position)
                return undefined
            }
            const old = e.direction
            if (old === dir) return undefined
            e.direction = dir
            return () => {
                const b = this.entityAt(pos)
                if (b && b.type === 'transport-belt') b.direction = old
            }
        }

        if (e.type === 'underground-belt' && e.directionType === 'input' && flowOf(e) === dir) {
            // An existing underground going our way: continue after its exit
            const exitK = this.findUndergroundExit(e, k)
            if (exitK !== undefined) {
                s.skipUntil = exitK
                return undefined
            }
        }

        if (e.type === 'splitter' && e.direction === dir) return undefined

        // Obstacle: go under it, starting from the belt in front of it
        const prev = this.entityAt(this.posOf(k - 1))
        if (
            prev &&
            prev.type === 'transport-belt' &&
            prev.direction === dir &&
            proto(this.name).related_underground_belt
        ) {
            s.tunnelFrom = k - 1
        }
        return undefined
    }

    private findUndergroundExit(entrance: Entity, k: number): number | undefined {
        const max = proto(entrance.name).max_distance
        for (let i = 1; i <= max; i++) {
            const e = this.entityAt(this.posOf(k + i))
            if (
                e &&
                e.name === entrance.name &&
                e.directionType === 'output' &&
                flowOf(e) === flowOf(entrance)
            ) {
                return k + i
            }
        }
        return undefined
    }

    /** Places an underground belt or pipe to ground at index k */
    private placeUnderground(k: number, piece: 'entrance' | 'exit'): () => void {
        const pos = this.posOf(k)
        const dir = this.direction
        if (this.kind === 'underground') {
            this.bp.createEntity({
                name: this.name,
                position: pos,
                direction: dir,
                type: piece === 'entrance' ? 'input' : 'output',
            })
        } else {
            // a pipe to ground faces its above-ground connection
            this.bp.createEntity({
                name: this.name,
                position: pos,
                direction: piece === 'entrance' ? (dir + 8) % 16 : dir,
            })
        }
        return () => {
            const e = this.entityAt(pos)
            if (e && e.name === this.name) this.bp.removeEntity(e)
        }
    }

    private get undergroundReach(): number {
        return this.kind === 'underground' ? proto(this.name).max_distance : 10
    }

    /** Places the exit for the entrance at `entranceK` at index k, or closer if k is taken */
    private placeExitAtOrBefore(k: number, entranceK: number): (() => void) | undefined {
        for (let j = k; j > entranceK; j--) {
            if (this.isFree(this.name, this.posOf(j), this.direction)) {
                const undo = this.placeUnderground(j, 'exit')
                this.state = { next: 'entrance', at: j + 1 }
                return undo
            }
        }
        return undefined
    }

    private undergroundStep(k: number): (() => void) | undefined {
        const s = this.state
        if (s.next === 'exit') {
            if (k - s.at < this.undergroundReach) return undefined
            return this.placeExitAtOrBefore(k, s.at)
        }
        if (k >= s.at && this.isFree(this.name, this.posOf(k), this.direction)) {
            const undo = this.placeUnderground(k, 'entrance')
            this.state = { next: 'exit', at: k }
            return undo
        }
        return undefined
    }

    private poleStep(k: number): void {
        const s = this.state
        const reach = Math.max(1, Math.floor(proto(this.name).maximum_wire_distance || 1))
        const tryAt = (j: number): boolean => {
            const pos = this.posOf(j)
            this.paint.placeAt({ x: pos.x * 32, y: pos.y * 32 })
            const e = this.entityAt(pos)
            return !!e && e.name === this.name
        }
        if (s.lastPole === undefined) {
            if (tryAt(k)) s.lastPole = k
            return
        }
        if (k - s.lastPole < reach) return
        // the next pole goes at the end of the wire reach, or closer if that spot is taken
        for (let j = k; j > s.lastPole; j--) {
            if (tryAt(j)) {
                s.lastPole = j
                return
            }
        }
    }
}
