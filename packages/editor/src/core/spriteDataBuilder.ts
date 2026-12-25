import util from '../common/util'
import {
    ArithmeticOperation,
    ComparatorString,
    IPoint,
    ISignal,
    SelectorCombinatorOperation,
} from '../types'
import FD, {
    ColorWithAlpha,
    getHeatBuffer,
    getEnergySource,
    getCircuitConnector,
    getEntitySize,
    getFluidBoxes,
    getPossibleRotations,
    isCraftingMachine,
    isPlaceholder,
} from './factorioData'
import { entityPlaceholderFile, PLACEHOLDER_TILE_PX } from '../common/placeholders'
import { PositionGrid } from './PositionGrid'
import { Entity } from './Entity'
import {
    CircuitConnectorDefinition,
    RailPieceLayers,
    SpriteVariations,
    EntityWithOwnerPrototype,
    TransportBeltAnimationSetWithCorners,
    Sprite as SpriteData,
    CombinatorPrototype,
    HeatConnection,
    Sprite4Way,
    AccumulatorPrototype,
    AmmoTurretPrototype,
    ArithmeticCombinatorPrototype,
    ArtilleryTurretPrototype,
    ArtilleryWagonPrototype,
    AssemblingMachinePrototype,
    BeaconPrototype,
    BoilerPrototype,
    CargoLandingPadPrototype,
    CargoWagonPrototype,
    ConstantCombinatorPrototype,
    ContainerPrototype,
    CurvedRailAPrototype,
    CurvedRailBPrototype,
    DeciderCombinatorPrototype,
    DisplayPanelPrototype,
    ElectricEnergyInterfacePrototype,
    ElectricPolePrototype,
    ElectricTurretPrototype,
    FluidTurretPrototype,
    FurnacePrototype,
    GatePrototype,
    GeneratorPrototype,
    HalfDiagonalRailPrototype,
    HeatInterfacePrototype,
    HeatPipePrototype,
    InfinityContainerPrototype,
    InserterPrototype,
    LabPrototype,
    LampPrototype,
    LandMinePrototype,
    LegacyCurvedRailPrototype,
    LegacyStraightRailPrototype,
    LoaderPrototype,
    LogisticContainerPrototype,
    MiningDrillPrototype,
    OffshorePumpPrototype,
    PipePrototype,
    PipeToGroundPrototype,
    PowerSwitchPrototype,
    ProgrammableSpeakerPrototype,
    PumpPrototype,
    RadarPrototype,
    RailSignalBasePrototype,
    ReactorPrototype,
    RoboportPrototype,
    RocketSiloPrototype,
    RollingStockPrototype,
    SelectorCombinatorPrototype,
    SolarPanelPrototype,
    SplitterPrototype,
    StorageTankPrototype,
    StraightRailPrototype,
    TrainStopPrototype,
    TransportBeltPrototype,
    UndergroundBeltPrototype,
    ValvePrototype,
    WallPrototype,
    RailPrototype,
} from 'factorio:prototype'
import { Animation } from 'factorio:prototype'
import { Animation4Way } from 'factorio:prototype'
import { RotatedSprite } from 'factorio:prototype'

interface IDrawData {
    dir: number
    /** Trains only: 0..1 clockwise from north (`dir` is the closest cardinal direction) */
    orientation?: number

    name: string
    positionGrid: PositionGrid
    position: IPoint
    generateConnector: boolean

    displayPanelIcon: undefined | ISignal
    assemblerHasFluidInputs: boolean
    assemblerHasFluidOutputs: boolean
    dirType: string
    selectorCombinatorSelectMax: boolean
    operator: undefined | ComparatorString | ArithmeticOperation | SelectorCombinatorOperation
    trainStopColor: ColorWithAlpha
    modules: (string | undefined)[]
}

export interface ExtendedSpriteData extends SpriteData {
    /** See `compareFn` in EntitySprite, by default it depends on the entity */
    zIndex?: number
    anchorX?: number
    anchorY?: number
    squishY?: number
    rotAngle?: number
}

const generatorCache = new Map<string, (data: IDrawData) => readonly ExtendedSpriteData[]>()

function getSpriteData(data: IDrawData): readonly ExtendedSpriteData[] {
    if (generatorCache.has(data.name)) {
        return generatorCache.get(data.name)(data)
    }

    const entity = FD.entities[data.name]
    const drawGraphics = isPlaceholder(entity) ? undefined : generateGraphics(entity)
    if (!drawGraphics) {
        // No public graphics or no draw function: a labelled box (common/placeholders.ts)
        const generator = (data: IDrawData): readonly ExtendedSpriteData[] => {
            const dir = data.dir ?? 0
            const size = getEntitySize(entity, getPossibleRotations(entity).includes(dir) ? dir : 0)
            return [
                {
                    filename: entityPlaceholderFile(entity.name, dir),
                    width: size.x * PLACEHOLDER_TILE_PX,
                    height: size.y * PLACEHOLDER_TILE_PX,
                    scale: 32 / PLACEHOLDER_TILE_PX,
                    // Trains can have any angle: turn the box by what `dir` leaves out
                    rotAngle:
                        data.orientation === undefined
                            ? undefined
                            : (data.orientation - dir / 16) * 360,
                },
            ]
        }
        generatorCache.set(data.name, generator)
        return generator(data)
    }
    const generator = (data: IDrawData): readonly ExtendedSpriteData[] => {
        return [
            ...drawGraphics(data),
            ...generateCovers(entity, data),
            ...generateConnection(entity, data),
        ]
    }
    generatorCache.set(data.name, generator)

    return generator(data)
}

/** What scripts/gamedata/import_sprites.py adds to the new buildings */
interface IImportedSprites {
    /** Layers by direction (only 0 if they are always the same) */
    fbe_sprites?: Record<number, (SpriteData & { fbe_if?: 'input' | 'output' })[]>
    /** Cargo bays on a space platform */
    fbe_platform_sprites?: Record<number, SpriteData[]>
    fluid_boxes?: { fbe_pipe_pictures?: Record<string, SpriteData[]> }[]
}

/** Draws a building with the layers in data/sprites/sprites.json, and its pipes */
function draw_imported_sprites(
    e: EntityWithOwnerPrototype
): (data: IDrawData) => readonly SpriteData[] {
    const { fbe_sprites: sprites, fbe_platform_sprites: platform } = e as IImportedSprites
    return (data: IDrawData) => {
        const dir = data.dir ?? 0
        const isUsed = (kind: string): boolean =>
            kind === 'input' ? data.assemblerHasFluidInputs : data.assemblerHasFluidOutputs
        const layers = (sprites[dir] ?? sprites[0]).filter(l => !l.fbe_if || isUsed(l.fbe_if))

        const behind: SpriteData[] = []
        const front: SpriteData[] = []
        if (isCraftingMachine(e)) {
            for (const fb of getFluidBoxes(
                e,
                data.assemblerHasFluidInputs || data.assemblerHasFluidOutputs
            )) {
                const pictures = (fb as IImportedSprites['fluid_boxes'][number]).fbe_pipe_pictures
                if (!pictures || !isUsed(fb.production_type)) continue
                for (const conn of fb.pipe_connections) {
                    const connDir = (dir + conn.direction) % 16
                    const name = util.getDirName(connDir)
                    const pos = util.sumprod(
                        util.rotatePointBasedOnDir(conn.position, dir),
                        util.rotatePointBasedOnDir([0, -1], connDir)
                    )
                    const order =
                        fb.secondary_draw_orders?.[name as 'north'] ?? fb.secondary_draw_order ?? 1
                    const list = order < 0 ? behind : front
                    list.push(...pictures[name].map(l => addToShift(pos, util.duplicate(l))))
                }
            }
        }
        if (e.type === 'space-platform-hub') return withCargoConnections(layers, 8, data, true)
        if (e.type === 'cargo-bay') {
            const onPlatform = !!platform && !!data.positionGrid?.isOnPlatform(data.position)
            return withCargoConnections(onPlatform ? platform[0] : layers, 4, data, onPlatform)
        }
        return [...behind, ...layers, ...front]
    }
}

function generateConnection(e: EntityWithOwnerPrototype, data: IDrawData): readonly SpriteData[] {
    if (!data.generateConnector) return []
    const isLoaderInputting = () => data.dirType === 'input'
    const getBeltConnectionIndex = () =>
        getBeltWireConnectionIndex(data.positionGrid, data.position, data.dir)
    const cc = getCircuitConnector(e, data.dir, isLoaderInputting, getBeltConnectionIndex)
    if (cc?.sprites) {
        const ccs = cc.sprites
        return [ccs.connector_main, ccs.wire_pins, ccs.led_blue_off]
    }
    return []
}
// UTIL FUNCTIONS
function addToShift(shift: IPoint | readonly [number, number], tab: SpriteData): SpriteData {
    const SHIFT: readonly [number, number] = Array.isArray(shift) ? shift : [shift.x, shift.y]

    tab.shift = tab.shift ? [SHIFT[0] + tab.shift[0], SHIFT[1] + tab.shift[1]] : SHIFT

    return tab
}

function setProperty<K extends keyof ExtendedSpriteData>(
    img: ExtendedSpriteData,
    key: K,
    val: ExtendedSpriteData[K]
): ExtendedSpriteData {
    img[key] = val
    return img
}

type PickByType<T, Value> = {
    [P in keyof T as T[P] extends Value ? P : never]: T[P]
}

function setPropertyUsing<
    K0 extends keyof PickByType<ExtendedSpriteData, number>,
    K1 extends keyof PickByType<ExtendedSpriteData, number>,
>(img: ExtendedSpriteData, key0: K0, key1: K1, mult = 1): ExtendedSpriteData {
    if (key1) {
        img[key0] = img[key1] * mult
    }
    return img
}

function duplicateAndSetPropertyUsing<
    K0 extends keyof PickByType<SpriteData, number>,
    K1 extends keyof PickByType<SpriteData, number>,
>(img: SpriteData, key0: K0, key1: K1, mult: number): SpriteData {
    return setPropertyUsing(util.duplicate(img), key0, key1, mult)
}

function generateCovers(e: EntityWithOwnerPrototype, data: IDrawData): readonly SpriteData[] {
    if (e.name === 'pipe' || e.name === 'infinity-pipe') {
        return []
    }

    const fbs = getFluidBoxes(e, data.assemblerHasFluidInputs || data.assemblerHasFluidOutputs)

    const output = []
    for (const fb of fbs) {
        let force_cover =
            isCraftingMachine(e) &&
            ((fb.production_type === 'input' && !data.assemblerHasFluidInputs) ||
                (fb.production_type === 'output' && !data.assemblerHasFluidOutputs))
        if (
            force_cover &&
            e.type === 'assembling-machine' &&
            (e as AssemblingMachinePrototype).fluid_boxes_off_when_no_fluid_recipe
        ) {
            continue
        }
        // (e.g. the plasma connections of fusion reactors)
        if (!fb.pipe_covers) continue
        for (const connection of fb.pipe_connections) {
            if (
                !(
                    connection.connection_type === undefined ||
                    connection.connection_type === 'normal'
                )
            )
                continue

            const dir = (data.dir + connection.direction) % 16

            const offset = connection.position
                ? util.rotatePointBasedOnDir(connection.position, data.dir)
                : util.Point(connection.positions[data.dir / 4])
            const offset2 = util.rotatePointBasedOnDir([0, -1], dir)
            offset.x += offset2.x
            offset.y += offset2.y

            const isConnected = () => {
                if (!data.positionGrid) return false
                const pos = {
                    x: Math.floor(data.position.x + offset.x),
                    y: Math.floor(data.position.y + offset.y),
                }
                const ent = data.positionGrid.getEntityAtPosition(pos)
                return ent && checkFluidConnection(pos.x, pos.y, ent, dir)
            }

            let needs_cover = force_cover || !isConnected()
            if (needs_cover) {
                let temp = fb.pipe_covers[util.getDirName(dir)].layers[0]
                temp = addToShift(offset, util.duplicate(temp))
                output.push(temp)
            }
        }
    }
    return output
}

function checkFluidConnection(x: number, y: number, entity: Entity, relDir: number): boolean {
    const fbs = getFluidBoxes(
        entity.entityData,
        entity.assemblerHasFluidInputs || entity.assemblerHasFluidOutputs
    )
    const connections = fbs
        .filter(
            conn =>
                !isCraftingMachine(entity.entityData) ||
                (entity.assemblerHasFluidInputs && conn.production_type === 'input') ||
                (entity.assemblerHasFluidOutputs && conn.production_type === 'output')
        )
        .flatMap(fb => fb.pipe_connections)
        .filter(conn => conn.connection_type === undefined || conn.connection_type === 'normal')

    for (const connection of connections) {
        const offset = connection.position
            ? util.rotatePointBasedOnDir(connection.position, entity.direction)
            : util.Point(connection.positions[entity.direction / 4])
        if (
            x === Math.floor(entity.position.x + offset.x) &&
            y === Math.floor(entity.position.y + offset.y) &&
            (entity.direction + connection.direction) % 16 === (relDir + 8) % 16
        ) {
            return true
        }
    }

    return false
}

function getFluidConnections(position: IPoint, positionGrid: PositionGrid): boolean[] {
    return positionGrid.getNeighbourData(position).map(({ x, y, entity, relDir }) => {
        if (!entity) {
            return false
        }

        return checkFluidConnection(x, y, entity, relDir)
    })
}

function getHeatConnections(position: IPoint, positionGrid: PositionGrid): boolean[] {
    return positionGrid.getNeighbourData(position).map(({ x, y, entity }) => {
        if (!entity) {
            return false
        }

        const checkConnections = (connections: readonly HeatConnection[]): boolean => {
            return (
                connections
                    .map(conn => util.rotatePointBasedOnDir(conn.position, entity.direction))
                    .filter(
                        offset =>
                            x === Math.floor(entity.position.x + offset.x) &&
                            y === Math.floor(entity.position.y + offset.y)
                    ).length > 0
            )
        }

        // check for heat_buffer first since the reactor has both properties
        const heat_buffer = getHeatBuffer(entity.entityData)
        if (heat_buffer) {
            return checkConnections(heat_buffer.connections)
        }

        const energy_source = getEnergySource(entity.entityData)
        if (energy_source) {
            if (energy_source.type === 'heat') {
                return checkConnections(energy_source.connections)
            }
        }

        return false
    })
}

// X, H, V, SE, SW, NE and NW.
function getBeltWireConnectionIndex(
    positionGrid: PositionGrid,
    position: IPoint,
    dir: number
): 0 | 1 | 2 | 3 | 4 | 5 | 6 {
    let C = positionGrid.getNeighbourData(position).map(d => {
        if (
            d.entity &&
            (d.entity.type === 'transport-belt' ||
                d.entity.type === 'splitter' ||
                ((d.entity.type === 'underground-belt' || d.entity.type === 'loader') &&
                    d.entity.directionType === 'output')) &&
            d.entity.direction === (d.relDir + 8) % 16
        ) {
            return d
        }
    })
    // Rotate directions
    C = [...C, ...C].splice(dir / 4, 4)

    if (!C[1] && C[2] && !C[3]) {
        if (dir === 0 || dir === 8) {
            return 2
        }
        return 1
    }
    if (C[1] && !C[2] && !C[3]) {
        switch (dir) {
            case 0:
                return 5
            case 4:
                return 3
            case 8:
                return 4
            case 12:
                return 6
        }
    }
    if (!C[1] && !C[2] && C[3]) {
        switch (dir) {
            case 0:
                return 6
            case 4:
                return 5
            case 8:
                return 3
            case 12:
                return 4
        }
    }
    return 0
}

function getBeltSprites(
    bas: TransportBeltAnimationSetWithCorners,
    position: IPoint,
    direction: number,
    positionGrid?: PositionGrid,
    start = true,
    end = true,
    forceStraight = false
): readonly SpriteData[] {
    const parts = []

    if (positionGrid) {
        const conn = getConnForPos(positionGrid, position, direction, forceStraight)

        parts.push(getBeltSpriteFromData(bas, direction, conn.curve))

        if (start) {
            let spawn = true

            if (conn.from) {
                const C = getConnForPos(positionGrid, conn.from, conn.from.entity.direction)

                if (
                    (C.from &&
                        C.from.x === Math.floor(position.x) &&
                        C.from.y === Math.floor(position.y)) ||
                    (C.to && C.to.x === Math.floor(position.x) && C.to.y === Math.floor(position.y))
                ) {
                    spawn = false
                }
            }

            if (spawn) {
                parts.push(
                    addToShift(
                        util.rotatePointBasedOnDir([0, 1], direction),
                        getBeltSpriteFromData(bas, direction, 'start')
                    )
                )
            }
        }

        if (end) {
            let spawn = true

            if (conn.to) {
                const C = getConnForPos(positionGrid, conn.to, conn.to.entity.direction)
                if (
                    (C.from &&
                        C.from.x === Math.floor(position.x) &&
                        C.from.y === Math.floor(position.y)) ||
                    (C.to && C.to.x === Math.floor(position.x) && C.to.y === Math.floor(position.y))
                ) {
                    spawn = false
                }
            }

            if (spawn) {
                parts.push(
                    addToShift(
                        util.rotatePointBasedOnDir([0, -1], direction),
                        getBeltSpriteFromData(bas, direction, 'end')
                    )
                )
            }
        }
    } else {
        parts.push(getBeltSpriteFromData(bas, direction, 'straight'))

        if (start) {
            parts.push(
                addToShift(
                    util.rotatePointBasedOnDir([0, 1], direction),
                    getBeltSpriteFromData(bas, direction, 'start')
                )
            )
        }

        if (end) {
            parts.push(
                addToShift(
                    util.rotatePointBasedOnDir([0, -1], direction),
                    getBeltSpriteFromData(bas, direction, 'end')
                )
            )
        }
    }

    return parts

    type BeltShape = 'straight' | 'right' | 'left' | 'start' | 'end'

    interface IFromTo extends IPoint {
        entity: Entity
    }

    interface IConnection {
        from: IFromTo
        to: IFromTo
        curve: BeltShape
    }

    function getConnForPos(
        positionGrid: PositionGrid,
        pos: IPoint,
        direction: number,
        forceStraight = false
    ): IConnection {
        let C = positionGrid.getNeighbourData(pos).map(d => {
            if (
                d.entity &&
                (d.entity.type === 'transport-belt' ||
                    d.entity.type === 'splitter' ||
                    d.entity.type === 'underground-belt' ||
                    d.entity.type === 'loader')
            ) {
                return d
            }
        })
        // Rotate based on belt direction
        C = [...C, ...C].splice(direction / 4, 4)

        // Belt facing this belt
        const C2 = C.map(d => {
            if (
                !d ||
                ((d.entity.type === 'underground-belt' || d.entity.type === 'loader') &&
                    d.entity.directionType === 'input')
            ) {
                return
            }
            if (d.entity.direction === (d.relDir + 8) % 16) {
                return d
            }
        })

        const entAtPos = positionGrid.getEntityAtPosition(pos)
        if (
            forceStraight ||
            entAtPos.type === 'splitter' ||
            entAtPos.type === 'underground-belt' ||
            entAtPos.type === 'loader'
        ) {
            return {
                from: C[2],
                to: C[0],
                curve: 'straight',
            }
        }

        if (C2[1] && !C2[3] && !C2[2]) {
            return {
                from: C[1],
                to: C[0],
                curve: 'right',
            }
        }
        if (C2[3] && !C2[1] && !C2[2]) {
            return {
                from: C[3],
                to: C[0],
                curve: 'left',
            }
        }
        return {
            from: C[2],
            to: C[0],
            curve: 'straight',
        }
    }

    function getBeltSpriteFromData(
        bas: TransportBeltAnimationSetWithCorners,
        dir: number,
        type: BeltShape
    ): SpriteData {
        return duplicateAndSetPropertyUsing(bas.animation_set, 'y', 'size', getIndex() - 1)

        function getIndex(): number {
            switch (type) {
                case 'straight':
                    switch (dir) {
                        case 0:
                            return bas.north_index || 3
                        case 4:
                            return bas.east_index || 1
                        case 8:
                            return bas.south_index || 4
                        case 12:
                            return bas.west_index || 2
                    }
                    break
                case 'right':
                    switch (dir) {
                        case 0:
                            return bas.east_to_north_index || 5
                        case 4:
                            return bas.south_to_east_index || 9
                        case 8:
                            return bas.west_to_south_index || 12
                        case 12:
                            return bas.north_to_west_index || 8
                    }
                    break
                case 'left':
                    switch (dir) {
                        case 0:
                            return bas.west_to_north_index || 7
                        case 4:
                            return bas.north_to_east_index || 6
                        case 8:
                            return bas.east_to_south_index || 10
                        case 12:
                            return bas.south_to_west_index || 11
                    }
                    break
                case 'start':
                    switch (dir) {
                        case 0:
                            return bas.starting_south_index || 13
                        case 4:
                            return bas.starting_west_index || 15
                        case 8:
                            return bas.starting_north_index || 17
                        case 12:
                            return bas.starting_east_index || 19
                    }
                    break
                case 'end':
                    switch (dir) {
                        case 0:
                            return bas.ending_north_index || 18
                        case 4:
                            return bas.ending_east_index || 20
                        case 8:
                            return bas.ending_south_index || 14
                        case 12:
                            return bas.ending_west_index || 16
                    }
            }
        }
    }
}

function getAnimation(a: Animation4Way, dir: number): Animation {
    const ad = a[util.getDirName(dir)]
    if (ad) {
        return ad
    } else if (a['north']) {
        return a['north']
    } else {
        return a as Animation
    }
}

/** The draw function of an entity, undefined if there is none for its type (yet) */
function generateGraphics(
    e: EntityWithOwnerPrototype
): undefined | ((data: IDrawData) => readonly SpriteData[]) {
    if ((e as IImportedSprites).fbe_sprites) return draw_imported_sprites(e)
    switch (e.type) {
        case 'accumulator':
            return draw_accumulator(e as AccumulatorPrototype)
        case 'ammo-turret':
            return draw_ammo_turret(e as AmmoTurretPrototype)
        case 'arithmetic-combinator':
            return draw_arithmetic_combinator(e as ArithmeticCombinatorPrototype)
        case 'artillery-turret':
            return draw_artillery_turret(e as ArtilleryTurretPrototype)
        case 'artillery-wagon':
        case 'cargo-wagon':
        case 'fluid-wagon':
        case 'infinity-cargo-wagon':
        case 'locomotive':
            return draw_rolling_stock(e as RollingStockPrototype)
        case 'assembling-machine':
            return draw_assembling_machine(e as AssemblingMachinePrototype)
        case 'beacon':
            return draw_beacon(e as BeaconPrototype)
        case 'boiler':
            return draw_boiler(e as BoilerPrototype)
        case 'cargo-landing-pad':
            return draw_cargo_landing_pad(e as CargoLandingPadPrototype)
        case 'constant-combinator':
            return draw_constant_combinator(e as ConstantCombinatorPrototype)
        case 'container':
            return draw_container(e as ContainerPrototype)
        case 'decider-combinator':
            return draw_decider_combinator(e as DeciderCombinatorPrototype)
        case 'display-panel':
            return draw_display_panel(e as DisplayPanelPrototype)
        case 'electric-energy-interface':
            return draw_electric_energy_interface(e as ElectricEnergyInterfacePrototype)
        case 'electric-pole':
            return draw_electric_pole(e as ElectricPolePrototype)
        case 'electric-turret':
            return draw_electric_turret(e as ElectricTurretPrototype)
        case 'fluid-turret':
            return draw_fluid_turret(e as FluidTurretPrototype)
        case 'furnace':
            return draw_furnace(e as FurnacePrototype)
        case 'gate':
            return draw_gate(e as GatePrototype)
        case 'generator':
            return draw_generator(e as GeneratorPrototype)
        case 'heat-interface':
            return draw_heat_interface(e as HeatInterfacePrototype)
        case 'heat-pipe':
            return draw_heat_pipe(e as HeatPipePrototype)
        case 'infinity-container':
            return draw_infinity_container(e as InfinityContainerPrototype)
        case 'inserter':
            return draw_inserter(e as InserterPrototype)
        case 'lab':
            return draw_lab(e as LabPrototype)
        case 'lamp':
            return draw_lamp(e as LampPrototype)
        case 'land-mine':
            return draw_land_mine(e as LandMinePrototype)
        case 'curved-rail-a':
        case 'curved-rail-b':
        case 'legacy-curved-rail':
        case 'half-diagonal-rail':
            return draw_rail(e as RailPrototype)
        case 'straight-rail':
        case 'legacy-straight-rail':
            return draw_straight_rail(e as RailPrototype)
        case 'loader-1x1':
        case 'loader':
            return draw_loader(e as LoaderPrototype)
        case 'logistic-container':
            return draw_logistic_container(e as LogisticContainerPrototype)
        case 'mining-drill':
            return draw_mining_drill(e as MiningDrillPrototype)
        case 'offshore-pump':
            return draw_offshore_pump(e as OffshorePumpPrototype)
        case 'pipe':
        case 'infinity-pipe':
            return draw_pipe(e as PipePrototype)
        case 'pipe-to-ground':
            return draw_pipe_to_ground(e as PipeToGroundPrototype)
        case 'power-switch':
            return draw_power_switch(e as PowerSwitchPrototype)
        case 'programmable-speaker':
            return draw_programmable_speaker(e as ProgrammableSpeakerPrototype)
        case 'pump':
            return draw_pump(e as PumpPrototype)
        case 'radar':
            return draw_radar(e as RadarPrototype)
        case 'rail-signal':
        case 'rail-chain-signal':
            return draw_rail_signal_base(e as RailSignalBasePrototype)
        case 'reactor':
            return draw_reactor(e as ReactorPrototype)
        case 'roboport':
            return draw_roboport(e as RoboportPrototype)
        case 'rocket-silo':
            return draw_rocket_silo(e as RocketSiloPrototype)
        case 'selector-combinator':
            return draw_selector_combinator(e as SelectorCombinatorPrototype)
        case 'solar-panel':
            return draw_solar_panel(e as SolarPanelPrototype)
        case 'splitter':
            return draw_splitter(e as SplitterPrototype)
        case 'storage-tank':
            return draw_storage_tank(e as StorageTankPrototype)
        case 'train-stop':
            return draw_train_stop(e as TrainStopPrototype)
        case 'transport-belt':
            return draw_transport_belt(e as TransportBeltPrototype)
        case 'underground-belt':
            return draw_underground_belt(e as UndergroundBeltPrototype)
        case 'valve':
            return draw_valve(e as ValvePrototype)
        case 'wall':
            return draw_wall(e as WallPrototype)
        default:
            return undefined
    }
}

function draw_accumulator(e: AccumulatorPrototype): (data: IDrawData) => readonly SpriteData[] {
    return () => e.chargable_graphics.picture.layers
}
function draw_ammo_turret(e: AmmoTurretPrototype): (data: IDrawData) => readonly SpriteData[] {
    return (data: IDrawData) => [
        ...e.graphics_set.base_visualisation.animation.layers,
        duplicateAndSetPropertyUsing(e.folded_animation.layers[0], 'y', 'height', data.dir / 4),
        duplicateAndSetPropertyUsing(e.folded_animation.layers[1], 'y', 'height', data.dir / 4),
    ]
}
function draw_arithmetic_combinator(
    e: ArithmeticCombinatorPrototype
): (data: IDrawData) => readonly SpriteData[] {
    return (data: IDrawData) => {
        const operatorToSpriteData = (operator: ArithmeticOperation): Sprite4Way => {
            switch (operator) {
                case '+':
                    return e.plus_symbol_sprites
                case '-':
                    return e.minus_symbol_sprites
                case '*':
                    return e.multiply_symbol_sprites
                case '/':
                    return e.divide_symbol_sprites
                case '%':
                    return e.modulo_symbol_sprites
                case '^':
                    return e.power_symbol_sprites
                case '<<':
                    return e.left_shift_symbol_sprites
                case '>>':
                    return e.right_shift_symbol_sprites
                case 'AND':
                    return e.and_symbol_sprites
                case 'OR':
                    return e.or_symbol_sprites
                case 'XOR':
                    return e.xor_symbol_sprites
                default:
                    throw new Error('Internal Error!')
            }
        }
        const out = [...e.sprites[util.getDirName(data.dir)].layers]
        if (data.operator) {
            out.push(
                operatorToSpriteData(data.operator as ArithmeticOperation)[
                    util.getDirName(data.dir)
                ]
            )
        }
        return out
    }
}
function draw_artillery_turret(
    e: ArtilleryTurretPrototype
): (data: IDrawData) => readonly SpriteData[] {
    return (data: IDrawData) => {
        const d = data.dir / 2
        let base = util.duplicate(e.cannon_base_pictures.layers[0])
        base = setProperty(base, 'filename', base.filenames[d])
        base = addToShift([0, -0.6875], base)
        let barrel = util.duplicate(e.cannon_barrel_pictures.layers[0])
        barrel = setProperty(barrel, 'filename', barrel.filenames[d])
        barrel = addToShift([0, -0.6875], barrel)
        barrel = addToShift(getShift(), barrel)
        function getShift(): readonly [number, number] {
            switch (data.dir) {
                case 0:
                    return [0, 1]
                case 4:
                    return [-1, 0.31]
                case 8:
                    return [0, -0.4]
                case 12:
                    return [1, 0.31]
            }
        }
        return [...e.base_picture.layers, barrel, base]
    }
}
/** The layers to draw: without shadows, glows and lights */
function getVisibleLayers<T extends object>(a: T | { layers: readonly T[] }): T[] {
    const layers = 'layers' in a ? (a.layers as readonly T[]).flatMap(getVisibleLayers) : [a as T]
    return (
        layers as (T & SpriteData & { draw_as_glow?: boolean; draw_as_light?: boolean })[]
    ).filter(l => !l.draw_as_shadow && !l.draw_as_glow && !l.draw_as_light)
}

/** The picture of a rotated sprite (its layers) for an orientation (0..1 clockwise from north) */
function getRotated(rs: RotatedSprite, onScreen: number): SpriteData[] {
    // The frames are turned in 3D and seen at 45 degrees from above: find the one that has this
    // angle on the screen
    const a = onScreen * 2 * Math.PI
    const orientation =
        (Math.atan2(Math.sin(a) * Math.SQRT1_2, Math.cos(a)) / (2 * Math.PI) + 1) % 1
    return getVisibleLayers<RotatedSprite>(rs).map(l => {
        // Sprites that look the same from both ends only have the first half turn
        const turns = l.back_equals_front ? 2 : 1
        const frame = Math.round(orientation * turns * l.direction_count) % l.direction_count
        const perFile = l.line_length * l.lines_per_file
        const i = frame % perFile
        return {
            ...(l as SpriteData),
            filename: l.filenames[Math.floor(frame / perFile)],
            x: (i % l.line_length) * l.width,
            y: Math.floor(i / l.line_length) * l.height,
        }
    })
}

function draw_rolling_stock(e: RollingStockPrototype): (data: IDrawData) => readonly SpriteData[] {
    return (data: IDrawData) => {
        const orientation = data.orientation ?? (data.dir ?? 0) / 16
        const angle = orientation * 2 * Math.PI
        const forward = (tiles: number): [number, number] => [
            Math.sin(angle) * tiles,
            -Math.cos(angle) * tiles,
        ]

        const parts = [
            ...[1, -1].flatMap(side =>
                getRotated(e.wheels.rotated, orientation).map(l =>
                    setProperty(addToShift(forward((side * e.joint_distance) / 2), l), 'zIndex', -1)
                )
            ),
            ...getRotated(e.pictures.rotated, orientation),
        ]

        if (e.type === 'cargo-wagon' || e.type === 'infinity-cargo-wagon') {
            // The doors are only separate pictures where the wagon can stop to be (un)loaded
            const { horizontal_doors, vertical_doors } = e as CargoWagonPrototype
            if (orientation % 0.5 === 0) parts.push(...getVisibleLayers<Animation>(vertical_doors))
            if (orientation % 0.5 === 0.25)
                parts.push(...getVisibleLayers<Animation>(horizontal_doors))
        }

        if (e.type === 'artillery-wagon') {
            const wagon = e as ArtilleryWagonPrototype
            // The cannon is at the back, on top of the wagon
            const {
                cannon_base_height: height,
                cannon_base_shift_when_vertical: vertical,
                cannon_base_shift_when_horizontal: horizontal,
            } = wagon
            const [x, y] = forward(horizontal + (vertical - horizontal) * Math.abs(Math.cos(angle)))
            const shift = [x, y - height * Math.SQRT1_2] as const
            for (const pictures of [wagon.cannon_barrel_pictures, wagon.cannon_base_pictures]) {
                for (const l of getRotated(pictures.rotated, orientation))
                    parts.push(addToShift(shift, l))
            }
        }

        const color = data.trainStopColor ?? e.color
        return parts.flatMap(l => {
            if (!l.apply_runtime_tint) return [l]
            const tinted = { ...l, tint: color }
            // The game blends the color as an overlay, which is twice as bright in the dark parts
            return l.tint_as_overlay ? [tinted, { ...tinted, blend_mode: 'additive' }] : [tinted]
        })
    }
}

/** The render layers of the cargo buildings, from the lowest */
const CARGO_LAYERS = [
    'lower-object-above-shadow',
    'lower-object-overlay',
    'object-under',
    'object',
    'cargo-hatch',
    'above-inserters',
]

/** The types of buildings that connect to each other */
const CARGO_TYPES = ['cargo-bay', 'cargo-landing-pad', 'space-platform-hub']

type Layer = SpriteData & { render_layer?: string }

function getLayers(a: unknown, render_layer = 'object'): Layer[] {
    if (Array.isArray(a)) return a.flatMap(x => getLayers(x, render_layer))
    render_layer = (a as Layer).render_layer ?? render_layer
    return getVisibleLayers<Layer>(a as Layer).map(l => ({ ...l, render_layer }))
}

/**
 * The walls around cargo bays and landing pads, and the bridges between touching ones. Each piece
 * fills a cell of 2x2 tiles of the building; which one depends on the cells next to it.
 */
function getCargoConnections(
    size: number,
    data: IDrawData,
    onPlatform: boolean
): { y: number; layers: Layer[] }[] {
    // (scripts/gamedata/import_sprites.py gives the hub's the same names)
    const owner = FD.entities[onPlatform ? 'space-platform-hub' : 'cargo-landing-pad']
    const connections = (owner as CargoLandingPadPrototype)?.graphics_set
        ?.connections as unknown as Record<string, unknown[]>
    if (!connections) return []

    const pos = data.position ?? { x: 0, y: 0 }
    const half = size / 2
    /** What is in the cell with this center: `data` for this building, undefined for nothing */
    const at = (x: number, y: number): unknown => {
        if (Math.abs(x) < half && Math.abs(y) < half) return data
        const e = data.positionGrid?.getEntityAtPosition({ x: pos.x + x, y: pos.y + y })
        return e && CARGO_TYPES.includes(e.type) ? e : undefined
    }

    const pieces: { y: number; layers: Layer[] }[] = []
    const add = (name: string, x: number, y: number): void => {
        const variations = connections[name]
        const cell = [Math.floor((pos.x + x) / 2), Math.floor((pos.y + y) / 2)].map(Math.abs)
        const random = (cell[0] * 7 + cell[1] * 13) % 5
        // Along straight walls two kinds of pieces take turns, with half of the variations each
        const n = name.endsWith('_wall')
            ? (cell[name === 'left_wall' || name === 'right_wall' ? 1 : 0] % 2) + random * 2
            : random
        const layers = getLayers(variations[n % variations.length])
        pieces.push({ y, layers: layers.map(l => addToShift([x, y], l)) })
    }

    for (let y = 1 - half; y < half; y += 2) {
        for (let x = 1 - half; x < half; x += 2) {
            // (the same as `tileset_mapping` in the game, buildings are at least 2 cells wide)
            const v = !at(x, y - 2) ? 'top' : !at(x, y + 2) ? 'bottom' : ''
            const h = !at(x - 2, y) ? 'left' : !at(x + 2, y) ? 'right' : ''
            if (v && h) add(`${v}_${h}_outer_corner`, x, y)
            else if (v || h) add(`${v || h}_wall`, x, y)

            for (const [dy, dv] of [
                [-2, 'top'],
                [2, 'bottom'],
            ] as const) {
                for (const [dx, dh] of [
                    [-2, 'left'],
                    [2, 'right'],
                ] as const) {
                    if (at(x + dx, y) && at(x, y + dy) && !at(x + dx, y + dy))
                        add(`${dv}_${dh}_inner_corner`, x, y)
                }
            }

            // The point where this cell and the ones right and below meet (so only one draws it)
            const [a, b, c, d] = [data, at(x + 2, y), at(x, y + 2), at(x + 2, y + 2)]
            if (b && c && d) {
                const vertical = a !== b || c !== d
                const horizontal = a !== c || b !== d
                if (vertical && horizontal) add('bridge_crossing', x + 1, y + 1)
                else if (vertical) add('bridge_vertical_wide', x + 1, y + 1)
                else if (horizontal) add('bridge_horizontal_wide', x + 1, y + 1)
            }
        }
    }
    return pieces
}

/** A cargo bay or landing pad with its walls: those at the back are behind the building */
function withCargoConnections(
    building: readonly Layer[],
    size: number,
    data: IDrawData,
    onPlatform = false
): ExtendedSpriteData[] {
    const pieces = getCargoConnections(size, data, onPlatform)
    return [
        ...pieces.filter(p => p.y < 0).flatMap(p => p.layers),
        ...building,
        ...pieces.filter(p => p.y >= 0).flatMap(p => p.layers),
    ]
        .sort((a, b) => CARGO_LAYERS.indexOf(a.render_layer) - CARGO_LAYERS.indexOf(b.render_layer))
        .map(l => (l.render_layer === CARGO_LAYERS[0] ? { ...l, zIndex: -1 } : l))
}

function draw_cargo_landing_pad(
    e: CargoLandingPadPrototype
): (data: IDrawData) => readonly SpriteData[] {
    const { picture, animation } = e.graphics_set
    const pictures = getLayers(picture)
    const isAboveHatch = (l: Layer): boolean => l.render_layer === 'above-inserters'
    const hatches = e.cargo_station_parameters.giga_hatch_definitions
    const parts = [
        ...pictures.filter(l => !isAboveHatch(l)),
        ...getLayers(animation),
        ...getLayers(e.robot_animation),
        ...hatches.flatMap(h => getLayers(h.hatch_graphics_back, 'above-inserters')),
        ...pictures.filter(isAboveHatch),
        ...hatches.flatMap(h => getLayers(h.hatch_graphics_front, 'above-inserters')),
    ]
    return (data: IDrawData) => withCargoConnections(parts, 8, data)
}

function draw_assembling_machine(
    e: AssemblingMachinePrototype
): (data: IDrawData) => readonly SpriteData[] {
    return (data: IDrawData) => {
        if (e.graphics_set.always_draw_idle_animation) {
            return e.graphics_set.idle_animation.layers
        } else {
            const out = [...getAnimation(e.graphics_set.animation, data.dir).layers]

            const fbs = getFluidBoxes(
                e,
                data.assemblerHasFluidInputs || data.assemblerHasFluidOutputs
            ).filter(
                conn =>
                    (data.assemblerHasFluidInputs && conn.production_type === 'input') ||
                    (data.assemblerHasFluidOutputs && conn.production_type === 'output')
            )

            for (const fb of fbs) {
                if (!fb.pipe_picture) continue

                for (const conn of fb.pipe_connections) {
                    if (!(conn.connection_type === undefined || conn.connection_type === 'normal'))
                        continue

                    const dir = (data.dir + conn.direction) % 16
                    out.push(
                        addToShift(
                            util.rotatePointBasedOnDir([0, -2], dir),
                            util.duplicate(fb.pipe_picture[util.getDirName(dir)])
                        )
                    )
                }
            }

            return out
        }
    }
}
function draw_beacon(e: BeaconPrototype): (data: IDrawData) => readonly SpriteData[] {
    return (data: IDrawData) => {
        const layers = e.graphics_set.animation_list
            .filter(vis => vis.always_draw)
            .map(vis => vis.animation)
            .flatMap(vis => (vis.layers ? vis.layers : [vis]))

        const modules = (data.modules || []).map(name => FD.items[name])
        const moduleLayers = e.graphics_set.module_visualisations
            .flatMap(vis => vis.slots)
            .flatMap((arr, i) => {
                const module = modules[i]
                if (module) {
                    return arr.map(slot => {
                        const img = util.duplicate(slot.pictures)

                        let variationIndex = module.tier - 1
                        if (slot.has_empty_slot) {
                            variationIndex += 1
                        }
                        setPropertyUsing(img, 'x', 'width', variationIndex)

                        if (slot.apply_module_tint) {
                            let tint = module.beacon_tint[slot.apply_module_tint]
                            if (Array.isArray(tint)) {
                                tint = { r: tint[0], g: tint[1], b: tint[2], a: 1 }
                            }
                            setProperty(img, 'tint', tint)
                        }
                        return img
                    })
                } else {
                    return arr.filter(slot => slot.has_empty_slot).map(slot => slot.pictures)
                }
            })

        return [...layers, ...moduleLayers]
    }
}
function draw_boiler(e: BoilerPrototype): (data: IDrawData) => readonly SpriteData[] {
    return (data: IDrawData) => {
        const patches = []
        let energy_source = getEnergySource(e)
        if (energy_source.type === 'heat') {
            for (const conn of energy_source.connections) {
                let needsEnding = true
                if (data.positionGrid) {
                    const pos = util.rotatePointBasedOnDir(conn.position, data.dir)
                    const c = getHeatConnections(
                        {
                            x: Math.floor(data.position.x + pos.x),
                            y: Math.floor(data.position.y + pos.y),
                        },
                        data.positionGrid
                    )
                    needsEnding = !c[((data.dir + conn.direction) % 16) / 4]
                }
                if (needsEnding) {
                    patches.push(
                        addToShift(
                            util.rotatePointBasedOnDir([0, 1.5], data.dir),
                            util.duplicate(
                                energy_source.pipe_covers[util.getDirName((data.dir + 8) % 16)]
                            )
                        )
                    )
                }
            }
        }
        return [...patches, ...e.pictures[util.getDirName(data.dir)].structure.layers]
    }
}
function draw_constant_combinator(
    e: ConstantCombinatorPrototype
): (data: IDrawData) => readonly SpriteData[] {
    return (data: IDrawData) => {
        return e.sprites[util.getDirName(data.dir)].layers
    }
}
function draw_container(e: ContainerPrototype): (data: IDrawData) => readonly SpriteData[] {
    return () => e.picture.layers
}
function draw_decider_combinator(
    e: DeciderCombinatorPrototype
): (data: IDrawData) => readonly SpriteData[] {
    return (data: IDrawData) => {
        const operatorToSpriteData = (operator: ComparatorString): Sprite4Way => {
            switch (operator) {
                case '<':
                    return e.less_symbol_sprites
                case '>':
                    return e.greater_symbol_sprites
                case '≤':
                    return e.less_or_equal_symbol_sprites
                case '≥':
                    return e.greater_or_equal_symbol_sprites
                case '=':
                    return e.equal_symbol_sprites
                case '≠':
                    return e.not_equal_symbol_sprites
                default:
                    throw new Error('Internal Error!')
            }
        }
        const out = [...e.sprites[util.getDirName(data.dir)].layers]
        if (data.operator) {
            out.push(
                operatorToSpriteData(data.operator as ComparatorString)[util.getDirName(data.dir)]
            )
        }
        return out
    }
}
function draw_display_panel(e: DisplayPanelPrototype): (data: IDrawData) => readonly SpriteData[] {
    return (data: IDrawData) => {
        const out = [...e.sprites[util.getDirName(data.dir)].layers]
        if (data.displayPanelIcon && data.displayPanelIcon.name) {
            // TODO: move this out
            const map = () => {
                switch (data.displayPanelIcon.type) {
                    case undefined:
                    case 'item':
                        return FD.items
                    case 'fluid':
                        return FD.fluids
                    case 'virtual':
                        return FD.signals
                    case 'recipe':
                        return FD.recipes
                    case 'entity':
                        return FD.entities
                    default:
                        throw new Error('Missing signal type mapping!')
                }
            }
            const s = map()[data.displayPanelIcon.name]
            out.push({
                filename: s.icon,
                size: s.icon_size || 64,
                scale: 0.5 * (e.icon_draw_specification?.scale || 1),
                shift: e.icon_draw_specification?.shift,
            })
        }
        return out
    }
}
function draw_electric_energy_interface(
    e: ElectricEnergyInterfacePrototype
): (data: IDrawData) => readonly SpriteData[] {
    return () => e.picture.layers
}
function draw_electric_pole(e: ElectricPolePrototype): (data: IDrawData) => readonly SpriteData[] {
    return (data: IDrawData) => [
        duplicateAndSetPropertyUsing(e.pictures.layers[0], 'x', 'width', data.dir / 4),
    ]
}
function draw_electric_turret(
    e: ElectricTurretPrototype
): (data: IDrawData) => readonly SpriteData[] {
    return (data: IDrawData) => [
        ...e.graphics_set.base_visualisation.animation.layers,
        duplicateAndSetPropertyUsing(e.folded_animation.layers[0], 'y', 'height', data.dir / 4),
        duplicateAndSetPropertyUsing(e.folded_animation.layers[2], 'y', 'height', data.dir / 4),
    ]
}
function draw_fluid_turret(e: FluidTurretPrototype): (data: IDrawData) => readonly SpriteData[] {
    return (data: IDrawData) => [
        ...e.graphics_set.base_visualisation.animation[util.getDirName(data.dir)].layers,
        ...e.folded_animation[util.getDirName(data.dir)].layers,
    ]
}
function draw_furnace(e: FurnacePrototype): (data: IDrawData) => readonly SpriteData[] {
    return () => e.graphics_set.animation.layers
}
function draw_gate(e: GatePrototype): (data: IDrawData) => readonly SpriteData[] {
    return (data: IDrawData) => {
        function getBaseSprites(): readonly SpriteData[] {
            if (data.positionGrid) {
                const size = getEntitySize(e, data.dir)
                const rail = data.positionGrid.findInArea(
                    {
                        x: data.position.x,
                        y: data.position.y,
                        w: size.x,
                        h: size.y,
                    },
                    entity =>
                        entity.type === 'legacy-straight-rail' || entity.type === 'straight-rail'
                )
                if (rail) {
                    if (data.dir % 8 === 0) {
                        if (rail.position.y > data.position.y) {
                            return e.vertical_rail_animation_left.layers
                        }
                        return e.vertical_rail_animation_right.layers
                    } else {
                        if (rail.position.x > data.position.x) {
                            return e.horizontal_rail_animation_left.layers
                        }
                        return e.horizontal_rail_animation_right.layers
                    }
                }
            }

            if (data.dir % 8 === 0) {
                return e.vertical_animation.layers
            }
            return e.horizontal_animation.layers
        }

        if (data.dir % 8 === 0 && data.positionGrid) {
            const wall = data.positionGrid.getEntityAtPosition({
                x: data.position.x,
                y: data.position.y + 1,
            })
            if (wall && wall.type === 'wall') {
                return [...getBaseSprites(), ...e.wall_patch.layers]
            }
        }

        return getBaseSprites()
    }
}
function draw_generator(e: GeneratorPrototype): (data: IDrawData) => readonly SpriteData[] {
    return (data: IDrawData) =>
        data.dir % 8 === 0 ? e.vertical_animation.layers : e.horizontal_animation.layers
}
function draw_heat_interface(
    e: HeatInterfacePrototype
): (data: IDrawData) => readonly SpriteData[] {
    return () => [e.picture]
}
function draw_heat_pipe(e: HeatPipePrototype): (data: IDrawData) => readonly SpriteData[] {
    return (data: IDrawData) => {
        if (data.positionGrid) {
            const getOpt = (): SpriteVariations => {
                const conn = getHeatConnections(data.position, data.positionGrid)
                if (conn[0] && conn[1] && conn[2] && conn[3]) {
                    return e.connection_sprites.cross
                }
                if (conn[0] && conn[1] && conn[3]) {
                    return e.connection_sprites.t_up
                }
                if (conn[1] && conn[2] && conn[3]) {
                    return e.connection_sprites.t_down
                }
                if (conn[0] && conn[1] && conn[2]) {
                    return e.connection_sprites.t_right
                }
                if (conn[0] && conn[2] && conn[3]) {
                    return e.connection_sprites.t_left
                }
                if (conn[0] && conn[2]) {
                    return e.connection_sprites.straight_vertical
                }
                if (conn[1] && conn[3]) {
                    return e.connection_sprites.straight_horizontal
                }
                if (conn[0] && conn[1]) {
                    return e.connection_sprites.corner_right_up
                }
                if (conn[0] && conn[3]) {
                    return e.connection_sprites.corner_left_up
                }
                if (conn[1] && conn[2]) {
                    return e.connection_sprites.corner_right_down
                }
                if (conn[2] && conn[3]) {
                    return e.connection_sprites.corner_left_down
                }
                if (conn[0]) {
                    return e.connection_sprites.ending_up
                }
                if (conn[2]) {
                    return e.connection_sprites.ending_down
                }
                if (conn[1]) {
                    return e.connection_sprites.ending_right
                }
                if (conn[3]) {
                    return e.connection_sprites.ending_left
                }
                return e.connection_sprites.single
            }
            return [util.getRandomItem(getOpt())]
        }
        return [util.getRandomItem(e.connection_sprites.single)]
    }
}
function draw_infinity_container(
    e: InfinityContainerPrototype
): (data: IDrawData) => readonly SpriteData[] {
    return () => e.picture.layers
}
function draw_inserter(e: InserterPrototype): (data: IDrawData) => readonly SpriteData[] {
    return (data: IDrawData) => {
        let ho = util.duplicate(e.hand_open_picture)
        let hb = util.duplicate(e.hand_base_picture)

        const handData = {
            anchorX: 0.5,
            anchorY: 1,
            rotAngle: 0,
            squishY: 1,
            x: 0,
            y: 0,
        }
        const armData = { ...handData }

        const armAngle = 45
        const armAngleLHI = 25

        if (e.name === 'long-handed-inserter') {
            switch (data.dir) {
                case 12:
                    handData.rotAngle = armAngleLHI - 180
                    handData.squishY = 1.5
                    handData.x = -0.275
                    handData.y = -0.7

                    armData.rotAngle = -armAngleLHI
                    armData.squishY = 1.25
                    armData.x = 0.03
                    armData.y = 0.03
                    break
                case 4:
                    handData.rotAngle = -armAngleLHI + 180
                    handData.squishY = 1.5
                    handData.x = 0.275
                    handData.y = -0.7

                    armData.rotAngle = armAngleLHI
                    armData.squishY = 1.25
                    armData.x = -0.03
                    armData.y = 0.03
                    break
                case 8:
                    handData.rotAngle = 180
                    handData.squishY = 1.25
                    handData.y = -0.3

                    armData.squishY = 2.5
                    armData.y = 0.03
                    break
                case 0:
                    handData.rotAngle = 180
                    handData.squishY = 3.5
                    handData.y = -0.95

                    armData.y = 0.05
            }
        } else {
            switch (data.dir) {
                case 12:
                    handData.rotAngle = -armAngle - 90
                    handData.squishY = 2.5
                    handData.x = -0.325
                    handData.y = -0.325

                    armData.rotAngle = -armAngle
                    armData.squishY = 1.9
                    armData.x = 0.03
                    armData.y = 0.03
                    break
                case 4:
                    handData.rotAngle = armAngle + 90
                    handData.squishY = 2.5
                    handData.x = 0.325
                    handData.y = -0.325

                    armData.rotAngle = armAngle
                    armData.squishY = 1.9
                    armData.x = -0.03
                    armData.y = 0.03
                    break
                case 8:
                    handData.rotAngle = 180
                    handData.squishY = 1.75
                    handData.y = 0.03

                    armData.rotAngle = 180
                    armData.squishY = 7
                    armData.y = -0.03
                    break
                case 0:
                    handData.squishY = 3
                    handData.y = -0.5

                    armData.squishY = 1.4
                    armData.y = 0.05
            }
        }

        ho = setProperty(ho, 'anchorX', handData.anchorX)
        ho = setProperty(ho, 'anchorY', handData.anchorY)
        ho = setProperty(ho, 'rotAngle', handData.rotAngle)
        ho = setProperty(ho, 'squishY', handData.squishY)
        ho = addToShift(handData, ho)

        hb = setProperty(hb, 'anchorX', armData.anchorX)
        hb = setProperty(hb, 'anchorY', armData.anchorY)
        hb = setProperty(hb, 'rotAngle', armData.rotAngle)
        hb = setProperty(hb, 'squishY', armData.squishY)
        hb = addToShift(armData, hb)

        return [
            duplicateAndSetPropertyUsing(
                e.platform_picture.sheet,
                'x',
                'width',
                ((data.dir + 8) % 16) / 4
            ),
            ho,
            hb,
        ]
    }
}
function draw_lab(e: LabPrototype): (data: IDrawData) => readonly SpriteData[] {
    return () => e.off_animation.layers
}
function draw_lamp(e: LampPrototype): (data: IDrawData) => readonly SpriteData[] {
    return () => e.picture_off.layers
}
function draw_land_mine(e: LandMinePrototype): (data: IDrawData) => readonly SpriteData[] {
    return () => [e.picture_set]
}
function draw_rail(e: RailPrototype): (data: IDrawData) => readonly SpriteData[] {
    return (data: IDrawData) => {
        const dir = data.dir
        let ps = e.pictures[util.getDirName8Way(dir)]
        if (Object.entries(ps).length === 0) {
            ps = e.pictures[util.getDirName8Way(dir % 8)]
        }
        return [ps.stone_path_background, ps.stone_path, ps.ties, ps.backplates, ps.metals]
    }
}
function draw_straight_rail(e: RailPrototype): (data: IDrawData) => readonly SpriteData[] {
    return (data: IDrawData) => {
        const dir = data.dir
        function getBaseSprites(): SpriteVariations[] {
            let ps = e.pictures[util.getDirName8Way(dir)]
            if (Object.entries(ps).length === 0) {
                ps = e.pictures[util.getDirName8Way(dir % 8)]
            }
            return [ps.stone_path_background, ps.stone_path, ps.ties, ps.backplates, ps.metals]
        }

        if (data.positionGrid && dir % 4 === 0) {
            const size = getEntitySize(e, dir)

            const railBases = data.positionGrid
                .getEntitiesInArea({
                    x: data.position.x,
                    y: data.position.y,
                    w: size.x,
                    h: size.y,
                })
                .filter(e => e.type === 'gate')
                .map(e => util.sumprod(e.position, -1, data.position))
                // Rotate relative to mid point
                .map(p => util.rotatePointBasedOnDir(p, dir).y)
                // Remove duplicates
                .sort()
                .filter((y, i, arr) => i === 0 || y !== arr[i - 1])
                // Reverse rotate relative to mid point
                .map(y => util.rotatePointBasedOnDir([0, y], (16 - dir) % 16))
                // Map positions to SpriteData
                .map(p =>
                    addToShift(
                        p,
                        util.duplicate(
                            dir % 8 === 0
                                ? FD.entities.gate.horizontal_rail_base
                                : FD.entities.gate.vertical_rail_base
                        )
                    )
                )

            return [...getBaseSprites(), ...railBases]
        }
        return getBaseSprites()
    }
}
function draw_loader(e: LoaderPrototype): (data: IDrawData) => readonly SpriteData[] {
    return (data: IDrawData) => {
        const isInput = data.dirType === 'input'
        const dir = isInput ? data.dir : (data.dir + 8) % 16
        const offset = util.rotatePointBasedOnDir([0, 0.5], dir)

        const beltParts = getBeltSprites(
            e.belt_animation_set,
            data.positionGrid ? util.sumprod(data.position, offset) : offset,
            data.dir,
            data.positionGrid,
            isInput,
            !isInput,
            true
        ).map(sprite => addToShift(util.rotatePointBasedOnDir([0, 0.5], dir), sprite))

        let mainBelt = beltParts[0]
        if (dir === 4 || dir === 12) {
            mainBelt = setPropertyUsing(mainBelt, 'width', 'size', 0.5)
        } else {
            mainBelt = setPropertyUsing(mainBelt, 'height', 'size', 0.5)
        }

        if (dir === 4) {
            mainBelt = setProperty(mainBelt, 'anchorX', 1)
        }
        if (dir === 12) {
            mainBelt = setProperty(mainBelt, 'anchorX', 0.5)
        }
        if (dir === 8) {
            mainBelt = setProperty(mainBelt, 'anchorY', 1)
        }
        if (dir === 0) {
            mainBelt = setProperty(mainBelt, 'anchorY', 0.5)
        }

        const structure = e.structure
        const sprites = []

        sprites.push(mainBelt)

        sprites.push(
            duplicateAndSetPropertyUsing(
                isInput ? structure.direction_in.sheet : structure.direction_out.sheet,
                'x',
                'width',
                dir / 4
            )
        )

        if (beltParts[1]) {
            sprites.push(beltParts[1])
        }

        return sprites
    }
}
function draw_logistic_container(
    e: LogisticContainerPrototype
): (data: IDrawData) => readonly SpriteData[] {
    return () => e.animation.layers
}
function draw_mining_drill(e: MiningDrillPrototype): (data: IDrawData) => readonly SpriteData[] {
    switch (e.name) {
        case 'burner-mining-drill':
            return (data: IDrawData) => e.graphics_set.animation[util.getDirName(data.dir)].layers

        case 'pumpjack':
            return (data: IDrawData) => [
                duplicateAndSetPropertyUsing(e.base_picture.sheets[0], 'x', 'width', data.dir / 4),
                ...e.graphics_set.animation.north.layers,
            ]

        case 'electric-mining-drill':
            return (data: IDrawData) => {
                const dir = util.getDirName(data.dir)
                const layers0 = e.graphics_set.animation[dir].layers

                const animDir = `${dir}_animation` as
                    | 'north-animation'
                    | 'east-animation'
                    | 'south-animation'
                    | 'west-animation'

                const layers1 = e.graphics_set.working_visualisations
                    .filter(vis => vis.always_draw)
                    .map(vis => vis[animDir])
                    .filter(vis => !!vis)
                    .flatMap(vis => (vis.layers ? vis.layers : [vis]))

                return [...layers0, ...layers1]
            }
    }
}
function draw_offshore_pump(e: OffshorePumpPrototype): (data: IDrawData) => readonly SpriteData[] {
    return (data: IDrawData) => e.graphics_set.animation[util.getDirName(data.dir)].layers
}
function draw_pipe(e: PipePrototype): (data: IDrawData) => readonly SpriteData[] {
    return (data: IDrawData) => {
        const pictures = e.pictures
        if (data.positionGrid) {
            const conn = getFluidConnections(data.position, data.positionGrid)

            if (conn[0] && conn[1] && conn[2] && conn[3]) {
                return [pictures.cross]
            }
            if (conn[0] && conn[1] && conn[3]) {
                return [pictures.t_up]
            }
            if (conn[1] && conn[2] && conn[3]) {
                return [pictures.t_down]
            }
            if (conn[0] && conn[1] && conn[2]) {
                return [pictures.t_right]
            }
            if (conn[0] && conn[2] && conn[3]) {
                return [pictures.t_left]
            }
            if (conn[0] && conn[2]) {
                return Math.floor(data.position.y) % 2 === 0
                    ? [pictures.straight_vertical]
                    : [pictures.vertical_window_background, pictures.straight_vertical_window]
            }
            if (conn[1] && conn[3]) {
                return Math.floor(data.position.x) % 2 === 0
                    ? [pictures.straight_horizontal]
                    : [pictures.horizontal_window_background, pictures.straight_horizontal_window]
            }
            if (conn[0] && conn[1]) {
                return [pictures.corner_up_right]
            }
            if (conn[0] && conn[3]) {
                return [pictures.corner_up_left]
            }
            if (conn[1] && conn[2]) {
                return [pictures.corner_down_right]
            }
            if (conn[2] && conn[3]) {
                return [pictures.corner_down_left]
            }
            if (conn[0]) {
                return [pictures.ending_up]
            }
            if (conn[2]) {
                return [pictures.ending_down]
            }
            if (conn[1]) {
                return [pictures.ending_right]
            }
            if (conn[3]) {
                return [pictures.ending_left]
            }
        }
        return [pictures.straight_vertical_single]
    }
}
function draw_pipe_to_ground(e: PipeToGroundPrototype): (data: IDrawData) => readonly SpriteData[] {
    return (data: IDrawData) => [e.pictures[util.getDirName(data.dir)]]
}
function draw_power_switch(e: PowerSwitchPrototype): (data: IDrawData) => readonly SpriteData[] {
    return () => [...e.power_on_animation.layers, e.led_off]
}
function draw_programmable_speaker(
    e: ProgrammableSpeakerPrototype
): (data: IDrawData) => readonly SpriteData[] {
    return () => e.sprite.layers
}
function draw_pump(e: PumpPrototype): (data: IDrawData) => readonly SpriteData[] {
    return (data: IDrawData) => [e.animations[util.getDirName(data.dir)]]
}
function draw_radar(e: RadarPrototype): (data: IDrawData) => readonly SpriteData[] {
    return () => e.pictures.layers
}
function draw_rail_signal_base(
    e: RailSignalBasePrototype
): (data: IDrawData) => readonly SpriteData[] {
    return (data: IDrawData) => {
        const dir = data.dir
        let rp = duplicateAndSetPropertyUsing(
            e.ground_picture_set.rail_piece.sprites,
            'x',
            'width',
            dir % e.ground_picture_set.rail_piece.sprites.line_length
        )
        rp = setPropertyUsing(
            rp,
            'y',
            'height',
            Math.floor(dir / e.ground_picture_set.rail_piece.sprites.line_length)
        )
        let a = duplicateAndSetPropertyUsing(
            e.ground_picture_set.structure.layers[0],
            'y',
            'height',
            dir
        )
        const structure_index = e.ground_picture_set.signal_color_to_structure_frame_index.green
        a = setPropertyUsing(a, 'x', 'width', structure_index)
        return [rp, a]
    }
}
function draw_reactor(e: ReactorPrototype): (data: IDrawData) => readonly SpriteData[] {
    return (data: IDrawData) => {
        const patches = []
        for (const [i, conn] of e.heat_buffer.connections.entries()) {
            let patchSheet = e.connection_patches_disconnected.sheet
            if (data.positionGrid) {
                const c = getHeatConnections(
                    {
                        x: Math.floor(data.position.x) + conn.position[0],
                        y: Math.floor(data.position.y) + conn.position[1],
                    },
                    data.positionGrid
                )
                if (c[conn.direction / 4]) {
                    patchSheet = e.connection_patches_connected.sheet
                }
            }
            patchSheet = duplicateAndSetPropertyUsing(patchSheet, 'x', 'width', i)
            patchSheet = addToShift(conn.position, patchSheet)
            patches.push(patchSheet)
        }
        return [...patches, e.lower_layer_picture, ...e.picture.layers]
    }
}
function draw_roboport(e: RoboportPrototype): (data: IDrawData) => readonly SpriteData[] {
    return () => [...e.base.layers, e.door_animation_up, e.door_animation_down, e.base_animation]
}
function draw_rocket_silo(e: RocketSiloPrototype): (data: IDrawData) => readonly SpriteData[] {
    return () => [
        e.door_back_sprite,
        e.door_front_sprite,
        e.base_day_sprite,
        e.arm_01_back_animation,
        e.arm_02_right_animation,
        e.arm_03_front_animation,
        e.satellite_animation,
    ]
}
function draw_selector_combinator(
    e: SelectorCombinatorPrototype
): (data: IDrawData) => readonly SpriteData[] {
    return (data: IDrawData) => {
        const operatorToSpriteData = (operator: SelectorCombinatorOperation): Sprite4Way => {
            switch (operator) {
                case 'select':
                    return data.selectorCombinatorSelectMax
                        ? e.max_symbol_sprites
                        : e.min_symbol_sprites
                case 'count':
                    return e.count_symbol_sprites
                case 'random':
                    return e.random_symbol_sprites
                case 'rocket-capacity':
                    return e.rocket_capacity_sprites
                case 'stack-size':
                    return e.stack_size_sprites
                case 'quality-transfer':
                case 'quality-filter':
                    return e.quality_symbol_sprites
                default:
                    throw new Error('Internal Error!')
            }
        }
        const out = [...e.sprites[util.getDirName(data.dir)].layers]
        if (data.operator) {
            out.push(
                operatorToSpriteData(data.operator as SelectorCombinatorOperation)[
                    util.getDirName(data.dir)
                ]
            )
        }
        return out
    }
}
function draw_solar_panel(e: SolarPanelPrototype): (data: IDrawData) => readonly SpriteData[] {
    return () => e.picture.layers
}
function draw_splitter(e: SplitterPrototype): (data: IDrawData) => readonly SpriteData[] {
    return (data: IDrawData) => {
        const b0Offset = util.rotatePointBasedOnDir([-0.5, 0], data.dir)
        const b1Offset = util.rotatePointBasedOnDir([0.5, 0], data.dir)

        const belt0Parts = getBeltSprites(
            e.belt_animation_set,
            data.positionGrid ? util.sumprod(data.position, b0Offset) : b0Offset,
            data.dir,
            data.positionGrid,
            true,
            true,
            true
        ).map(sd => addToShift(b0Offset, sd))

        const belt1Parts = getBeltSprites(
            e.belt_animation_set,
            data.positionGrid ? util.sumprod(data.position, b1Offset) : b1Offset,
            data.dir,
            data.positionGrid,
            true,
            true,
            true
        ).map(sd => addToShift(b1Offset, sd))

        const dir = util.getDirName(data.dir)
        return [...belt0Parts, ...belt1Parts, e.structure_patch[dir], e.structure[dir]]
    }
}
function draw_storage_tank(e: StorageTankPrototype): (data: IDrawData) => readonly SpriteData[] {
    return (data: IDrawData) => [
        addToShift([0, 1], util.duplicate(e.pictures.window_background)),
        setPropertyUsing(
            util.duplicate(e.pictures.picture.sheets[0]),
            'x',
            'width',
            Math.floor(data.dir / 4) % e.pictures.picture.sheets[0].frames
        ),
    ]
}
function draw_train_stop(e: TrainStopPrototype): (data: IDrawData) => readonly SpriteData[] {
    return (data: IDrawData) => {
        const dir = util.getDirName(data.dir)
        let ta = util.duplicate(e.top_animations[dir].layers[1])
        ta = setProperty(ta, 'tint', data.trainStopColor ? data.trainStopColor : e.color)
        return [
            e.rail_overlay_animations[dir],
            ...e.animations[dir].layers,
            ...e.top_animations[dir].layers,
            ta,
            e.light1.picture[dir],
            e.light2.picture[dir],
        ]
    }
}
function draw_transport_belt(
    e: TransportBeltPrototype
): (data: IDrawData) => readonly SpriteData[] {
    return (data: IDrawData) => {
        if (data.generateConnector && data.positionGrid) {
            const connIndex = getBeltWireConnectionIndex(data.positionGrid, data.position, data.dir)
            const patchIndex = (() => {
                switch (connIndex) {
                    case 1:
                        return 0
                    case 3:
                        return 1
                    case 4:
                        return 2
                    default:
                        return undefined
                }
            })()

            const sprites = []

            if (patchIndex !== undefined) {
                const patch = e.connector_frame_sprites.frame_back_patch.sheet
                sprites.push(duplicateAndSetPropertyUsing(patch, 'x', 'width', patchIndex))
            }

            sprites.push(
                ...getBeltSprites(e.belt_animation_set, data.position, data.dir, data.positionGrid)
            )

            let frame = e.connector_frame_sprites.frame_main.sheet
            frame = duplicateAndSetPropertyUsing(frame, 'x', 'width', 1)
            sprites.push(setPropertyUsing(frame, 'y', 'height', connIndex))

            return sprites
        }
        return [...getBeltSprites(e.belt_animation_set, data.position, data.dir, data.positionGrid)]
    }
}
function draw_underground_belt(
    e: UndergroundBeltPrototype
): (data: IDrawData) => readonly SpriteData[] {
    return (data: IDrawData) => {
        const isInput = data.dirType === 'input'
        const dir = isInput ? data.dir : (data.dir + 8) % 16

        const beltParts = getBeltSprites(
            e.belt_animation_set,
            data.position,
            data.dir,
            data.positionGrid,
            isInput,
            !isInput,
            true
        )

        let mainBelt = beltParts[0]
        if (dir === 4 || dir === 12) {
            mainBelt = setPropertyUsing(mainBelt, 'width', 'size', 0.5)
        } else {
            mainBelt = setPropertyUsing(mainBelt, 'height', 'size', 0.5)
        }

        if (dir === 4) {
            mainBelt = setProperty(mainBelt, 'anchorX', 1)
        }
        if (dir === 12) {
            mainBelt = setProperty(mainBelt, 'anchorX', 0.5)
        }
        if (dir === 8) {
            mainBelt = setProperty(mainBelt, 'anchorY', 1)
        }
        if (dir === 0) {
            mainBelt = setProperty(mainBelt, 'anchorY', 0.5)
        }

        let sideloadingBack = false
        let sideloadingFront = false

        if (data.positionGrid && (dir === 4 || dir === 12)) {
            let C = data.positionGrid.getNeighbourData(data.position).map(d => {
                if (
                    d.entity &&
                    (d.entity.type === 'transport-belt' ||
                        d.entity.type === 'splitter' ||
                        ((d.entity.type === 'underground-belt' || d.entity.type === 'loader') &&
                            d.entity.directionType === 'output'))
                ) {
                    return d
                }
                return undefined
            })

            // Belt facing this belt
            C = C.map(d => {
                if (d && d.entity.direction === (d.relDir + 8) % 16) {
                    return d
                }
                return undefined
            })

            sideloadingBack = C[0] !== undefined
            sideloadingFront = C[2] !== undefined
        }

        const structure = e.structure
        const sprites = []

        if (!sideloadingBack) {
            sprites.push(
                duplicateAndSetPropertyUsing(structure.back_patch.sheet, 'x', 'width', dir / 4)
            )
        }

        sprites.push(mainBelt)

        sprites.push(
            duplicateAndSetPropertyUsing(
                sideloadingFront
                    ? isInput
                        ? structure.direction_in_side_loading.sheet
                        : structure.direction_out_side_loading.sheet
                    : isInput
                      ? structure.direction_in.sheet
                      : structure.direction_out.sheet,
                'x',
                'width',
                dir / 4
            )
        )

        if (!sideloadingFront) {
            sprites.push(
                duplicateAndSetPropertyUsing(structure.front_patch.sheet, 'x', 'width', dir / 4)
            )
        }

        if (beltParts[1]) {
            sprites.push(beltParts[1])
        }

        return sprites
    }
}
function draw_valve(e: ValvePrototype): (data: IDrawData) => readonly SpriteData[] {
    return (data: IDrawData) => [getAnimation(e.animations, data.dir)]
}
function draw_wall(e: WallPrototype): (data: IDrawData) => readonly SpriteData[] {
    return (data: IDrawData) => {
        const pictures = e.pictures

        if (data.positionGrid) {
            const sprites = []

            const conn = data.positionGrid
                .getNeighbourData(data.position)
                .map(
                    ({ entity, relDir }) =>
                        entity &&
                        (entity.type === 'wall' ||
                            (entity.type === 'gate' && entity.direction % 8 === relDir % 8))
                )

            const wall = (() => {
                if (conn[1] && conn[2] && conn[3]) {
                    return pictures.t_up.layers[0]
                } else if (conn[1] && conn[2]) {
                    return pictures.corner_right_down.layers[0]
                } else if (conn[2] && conn[3]) {
                    return pictures.corner_left_down.layers[0]
                } else if (conn[1] && conn[3]) {
                    return pictures.straight_horizontal.layers[0]
                } else if (conn[1]) {
                    return pictures.ending_right.layers[0]
                } else if (conn[2]) {
                    return pictures.straight_vertical.layers[0]
                } else if (conn[3]) {
                    return pictures.ending_left.layers[0]
                } else {
                    return pictures.single.layers[0]
                }
            })()

            sprites.push(
                duplicateAndSetPropertyUsing(
                    wall,
                    'x',
                    'width',
                    util.getRandomInt(0, wall.line_length)
                )
            )

            const neighbourDirections = data.positionGrid
                .getNeighbourData(data.position)
                .filter(
                    ({ entity, relDir }) =>
                        entity && entity.type === 'gate' && entity.direction % 8 === relDir % 8
                )
                .map(({ relDir }) => relDir)

            for (const relDir of neighbourDirections) {
                const patch = duplicateAndSetPropertyUsing(
                    pictures.gate_connection_patch.sheets[0],
                    'x',
                    'width',
                    relDir / 4
                )
                if (relDir === 0) {
                    sprites.unshift(patch)
                } else {
                    sprites.push(patch)
                }
            }

            const spawnFilling = [
                [-1, 0],
                [-1, 1],
                [0, 1],
            ]
                .map(o => {
                    const ent = data.positionGrid.getEntityAtPosition(
                        util.sumprod(data.position, o)
                    )
                    return !!ent && ent.type === 'wall'
                })
                .every(e => e)

            if (spawnFilling) {
                let filling = duplicateAndSetPropertyUsing(
                    pictures.filling,
                    'x',
                    'width',
                    util.getRandomInt(0, pictures.filling.line_length)
                )
                filling = setProperty(filling, 'anchorX', 1.17)
                sprites.push(filling)
            }

            sprites.push(
                ...neighbourDirections.map(relDir =>
                    duplicateAndSetPropertyUsing(e.wall_diode_red.sheet, 'x', 'width', relDir / 4)
                )
            )

            return sprites
        }

        return pictures.single.layers
    }
}

export { getSpriteData, getBeltWireConnectionIndex }
