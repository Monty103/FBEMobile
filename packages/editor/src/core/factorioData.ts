import { CircuitConnectorDefinition } from 'factorio:prototype'
import { IconData } from 'factorio:prototype'
import {
    RecipePrototype,
    ItemPrototype,
    VirtualSignalPrototype,
    ModulePrototype,
    FluidPrototype,
    ColorStruct,
    TilePrototype,
    EntityWithOwnerPrototype,
    UtilitySprites,
    UtilityConstants,
    GuiStyle,
    HeatBuffer,
    EnergySource,
    CraftingMachinePrototype,
    AccumulatorPrototype,
    AgriculturalTowerPrototype,
    AmmoTurretPrototype,
    ArithmeticCombinatorPrototype,
    ArtilleryTurretPrototype,
    ArtilleryWagonPrototype,
    AssemblingMachinePrototype,
    AsteroidCollectorPrototype,
    BeaconPrototype,
    BoilerPrototype,
    BurnerGeneratorPrototype,
    CargoBayPrototype,
    CargoLandingPadPrototype,
    CargoWagonPrototype,
    ConstantCombinatorPrototype,
    ConstructionRobotPrototype,
    ContainerPrototype,
    CurvedRailAPrototype,
    CurvedRailBPrototype,
    DeciderCombinatorPrototype,
    CombinatorPrototype,
    DisplayPanelPrototype,
    ElectricEnergyInterfacePrototype,
    ElectricPolePrototype,
    ElectricTurretPrototype,
    ElevatedCurvedRailAPrototype,
    ElevatedCurvedRailBPrototype,
    ElevatedHalfDiagonalRailPrototype,
    ElevatedStraightRailPrototype,
    FluidTurretPrototype,
    FluidWagonPrototype,
    FurnacePrototype,
    FusionGeneratorPrototype,
    FusionReactorPrototype,
    GatePrototype,
    GeneratorPrototype,
    HalfDiagonalRailPrototype,
    HeatInterfacePrototype,
    HeatPipePrototype,
    InfinityCargoWagonPrototype,
    InfinityContainerPrototype,
    InserterPrototype,
    LabPrototype,
    LampPrototype,
    LandMinePrototype,
    LaneSplitterPrototype,
    LegacyCurvedRailPrototype,
    LegacyStraightRailPrototype,
    LightningAttractorPrototype,
    LinkedBeltPrototype,
    LinkedContainerPrototype,
    LoaderPrototype,
    LocomotivePrototype,
    LogisticContainerPrototype,
    LogisticRobotPrototype,
    MiningDrillPrototype,
    OffshorePumpPrototype,
    PipePrototype,
    PipeToGroundPrototype,
    PowerSwitchPrototype,
    ProgrammableSpeakerPrototype,
    ProxyContainerPrototype,
    PumpPrototype,
    RadarPrototype,
    RailRampPrototype,
    RailSignalBasePrototype,
    RailSupportPrototype,
    ReactorPrototype,
    RoboportPrototype,
    RocketSiloPrototype,
    SelectorCombinatorPrototype,
    SolarPanelPrototype,
    SpacePlatformHubPrototype,
    SplitterPrototype,
    StorageTankPrototype,
    StraightRailPrototype,
    ThrusterPrototype,
    TrainStopPrototype,
    TransportBeltPrototype,
    TurretPrototype,
    UndergroundBeltPrototype,
    ValvePrototype,
    WallPrototype,
} from 'factorio:prototype'
import { IPoint } from '../types'
import { WireConnectionPoint } from 'factorio:prototype'
import { BoundingBox } from 'factorio:prototype'
import { MapPosition } from 'factorio:prototype'
import { FluidBox } from 'factorio:prototype'
import { EffectTypeLimitation } from 'factorio:prototype'

function getModulesFor(entityName: string): ModulePrototype[] {
    const e = FD.entities[entityName]
    if (!hasModuleFunctionality(e)) return []
    const allowed_effects = getAllowedEffects(e)
    if (allowed_effects.length === 0) return []
    const allowed_module_categories = e.allowed_module_categories
    return (
        Object.keys(FD.items)
            .map(k => FD.items[k])
            .filter(isModule)
            // filter modules based on entity allowed_effects (ex: beacons don't accept productivity effect)
            .filter(module =>
                Object.keys(module.effect)
                    .filter(effect => module.effect[effect] > 0) // needed or else speed modules can't be placed in beacons, not sure what the game does here
                    .every(effect => allowed_effects.includes(effect))
            )
            .filter(
                module =>
                    !allowed_module_categories ||
                    allowed_module_categories.includes(module.category)
            )
    )
}

/** Categories of a recipe (2.1 has `categories`, older data `category`) */
export function recipeCategories(r: RecipePrototype): readonly string[] {
    const c = r as unknown as { categories?: string[]; category?: string }
    return c.categories ?? [c.category ?? 'crafting']
}

/** Fuel categories of an item (2.1 has `fuel_categories`, older data `fuel_category`) */
export function fuelCategories(item: ItemPrototype | undefined): readonly string[] {
    if (!item) return []
    const i = item as unknown as { fuel_categories?: string[]; fuel_category?: string }
    return i.fuel_categories ?? (i.fuel_category ? [i.fuel_category] : [])
}

/**
 * Buildings without graphics, drawn as labelled boxes: the base game data doesn't have the ones
 * of Space Age, and data/sprites/sprites.json may not have them either
 */
export function isPlaceholder(e: EntityWithOwnerPrototype | undefined): boolean {
    return !!(e as { fbe_placeholder?: boolean } | undefined)?.fbe_placeholder
}

/** Locomotives and wagons: they have an `orientation` (0..1) instead of a `direction` */
export function isRollingStock(e: EntityWithOwnerPrototype): boolean {
    switch (e.type) {
        case 'artillery-wagon':
        case 'cargo-wagon':
        case 'infinity-cargo-wagon':
        case 'fluid-wagon':
        case 'locomotive':
            return true
        default:
            return false
    }
}

export function recipeSupportsModule(recipe: string, module: ModulePrototype): boolean {
    const r = FD.recipes[recipe]
    if (r.allowed_module_categories && !r.allowed_module_categories.includes(module.category))
        return false
    if (module.effect.consumption && !(r.allow_consumption === undefined || r.allow_consumption))
        return false
    if (module.effect.speed && !(r.allow_speed === undefined || r.allow_speed)) return false
    if (module.effect.productivity && !r.allow_productivity) return false
    if (module.effect.pollution && !(r.allow_pollution === undefined || r.allow_pollution))
        return false
    if (module.effect.quality && !(r.allow_quality === undefined || r.allow_quality)) return false
    return true
}

export function isInserter(e: EntityWithOwnerPrototype): e is InserterPrototype {
    const type: InserterPrototype['type'] = 'inserter'
    return e.type === type
}
export function isCraftingMachine(e: EntityWithOwnerPrototype): e is CraftingMachinePrototype {
    switch (e.type) {
        case 'assembling-machine':
        case 'furnace':
        case 'rocket-silo': {
            return true
        }
        default:
            return false
    }
}
export function isTrainStop(e: EntityWithOwnerPrototype): e is TrainStopPrototype {
    const type: TrainStopPrototype['type'] = 'train-stop'
    return e.type === type
}

function isModule(item: ItemPrototype): item is ModulePrototype {
    const type: ModulePrototype['type'] = 'module'
    return item.type === type
}
export function getModule(name: string): ModulePrototype {
    const item = FD.items[name]
    if (isModule(item)) return item
    else throw new Error('Internal Error!')
}

export function getCircuitConnector(
    e: EntityWithOwnerPrototype,
    dir: number,
    isLoaderInputting: () => boolean,
    getBeltConnectionIndex: () => number
): null | CircuitConnectorDefinition {
    switch (e.type) {
        case 'accumulator':
        case 'agricultural-tower':
        case 'artillery-turret':
        case 'cargo-landing-pad':
        case 'container':
        case 'infinity-container':
        case 'logistic-container':
        case 'temporary-container':
        case 'lamp':
        case 'linked-container':
        case 'programmable-speaker':
        case 'proxy-container':
        case 'radar':
        case 'reactor':
        case 'roboport':
        case 'space-platform-hub':
        case 'wall': {
            const e_resolved = e as
                | AccumulatorPrototype
                | AgriculturalTowerPrototype
                | ArtilleryTurretPrototype
                | CargoLandingPadPrototype
                | ContainerPrototype
                | LampPrototype
                | LinkedContainerPrototype
                | ProgrammableSpeakerPrototype
                | ProxyContainerPrototype
                | RadarPrototype
                | ReactorPrototype
                | RoboportPrototype
                | SpacePlatformHubPrototype
                | WallPrototype
            return e_resolved.circuit_connector
        }
        case 'assembling-machine':
        case 'rocket-silo':
        case 'asteroid-collector':
        case 'display-panel':
        case 'furnace':
        case 'inserter':
        case 'mining-drill':
        case 'offshore-pump':
        case 'pump':
        case 'storage-tank':
        case 'train-stop': {
            const e_resolved = e as
                | AssemblingMachinePrototype // also has circuit_connector_flipped
                | AsteroidCollectorPrototype
                | DisplayPanelPrototype
                | FurnacePrototype // also has circuit_connector_flipped
                | InserterPrototype
                | MiningDrillPrototype
                | OffshorePumpPrototype
                | PumpPrototype
                | StorageTankPrototype
                | TrainStopPrototype
            return e_resolved.circuit_connector[dir / 4]
        }
        case 'rail-chain-signal':
        case 'rail-signal': {
            const e_resolved = e as RailSignalBasePrototype
            return e_resolved.ground_picture_set.circuit_connector[dir]
        }
        case 'loader':
        case 'loader-1x1': {
            const e_resolved = e as LoaderPrototype
            // First the four cardinal directions for `direction_out`, followed by the four directions for `direction_in`.
            return e_resolved.circuit_connector[(isLoaderInputting() ? 4 : 0) + dir / 4]
        }
        case 'transport-belt': {
            const e_resolved = e as TransportBeltPrototype
            // Set of 7 CircuitConnectorDefinition in order: X, H, V, SE, SW, NE and NW.
            return e_resolved.circuit_connector[getBeltConnectionIndex()]
        }
        case 'ammo-turret':
        case 'electric-turret':
        case 'fluid-turret':
        case 'turret': {
            const e_resolved = e as TurretPrototype
            // Set of CircuitConnectorDefinition for all directions used by this turret.
            // Required amount of elements is based on other prototype values: 8 elements if
            // building-direction-8-way flag is set, or 16 elements if
            // building-direction-16-way flag is set, or 4 elements if
            // turret_base_has_direction is set to true, or 1 element.
            let d = 0
            if (e.flags && e.flags.includes('building-direction-16-way')) {
                d = dir
            } else if (e.flags && e.flags.includes('building-direction-8-way')) {
                d = dir / 2
            } else if (e_resolved.turret_base_has_direction) {
                d = dir / 4
            }
            return e_resolved.circuit_connector[d]
        }
        default:
            return null
    }
}

export function getWireConnectionPoint(
    e: EntityWithOwnerPrototype,
    dir: number,
    getCombinatorSide: () => 'input' | 'output',
    getPowerSwitchSide: () => 'circuit' | 'left' | 'right'
): null | WireConnectionPoint {
    switch (e.type) {
        case 'arithmetic-combinator':
        case 'decider-combinator':
        case 'selector-combinator': {
            const e_resolved = e as CombinatorPrototype
            if (getCombinatorSide() === 'input') {
                return e_resolved.input_connection_points[dir / 4]
            } else {
                return e_resolved.output_connection_points[dir / 4]
            }
        }
        case 'constant-combinator': {
            const e_resolved = e as ConstantCombinatorPrototype
            return e_resolved.circuit_wire_connection_points[dir / 4]
        }
        case 'electric-pole': {
            const e_resolved = e as ElectricPolePrototype
            return e_resolved.connection_points[dir / 4]
        }
        case 'power-switch': {
            const e_resolved = e as PowerSwitchPrototype
            switch (getPowerSwitchSide()) {
                case 'circuit':
                    return e_resolved.circuit_wire_connection_point
                case 'left':
                    return e_resolved.left_wire_connection_point
                case 'right':
                    return e_resolved.right_wire_connection_point
            }
        }
        default:
            return null
    }
}

export function getFluidBoxes(
    e: EntityWithOwnerPrototype,
    assemblingMachineHasFluidRecipe: boolean
): readonly FluidBox[] {
    const fbs = getInnerFluidBoxes(e, assemblingMachineHasFluidRecipe)
    const es = getEnergySource(e)
    if (es && es.type === 'fluid') {
        fbs.push(es.fluid_box)
    }
    return fbs
}

function getInnerFluidBoxes(
    e: EntityWithOwnerPrototype,
    assemblingMachineHasFluidRecipe: boolean
): FluidBox[] {
    switch (e.type) {
        case 'boiler': {
            const e_resolved = e as BoilerPrototype
            const out = [e_resolved.fluid_box]
            if (e_resolved.mode === 'output-to-separate-pipe') {
                out.push(e_resolved.output_fluid_box)
            }
            return out
        }
        case 'assembling-machine': {
            const e_resolved = e as AssemblingMachinePrototype
            if (
                e_resolved.fluid_boxes_off_when_no_fluid_recipe &&
                !assemblingMachineHasFluidRecipe
            ) {
                return []
            } else {
                return [...(e_resolved.fluid_boxes || [])]
            }
        }
        case 'furnace':
        case 'rocket-silo': {
            const e_resolved = e as CraftingMachinePrototype
            return [...(e_resolved.fluid_boxes || [])]
        }
        case 'fluid-turret':
        case 'generator':
        case 'offshore-pump':
        case 'infinity-pipe':
        case 'pipe':
        case 'pipe-to-ground':
        case 'pump':
        case 'storage-tank':
        case 'valve': {
            const e_resolved = e as
                | FluidTurretPrototype
                | GeneratorPrototype
                | OffshorePumpPrototype
                | PipePrototype
                | PipeToGroundPrototype
                | PumpPrototype
                | StorageTankPrototype
                | ValvePrototype
            return [e_resolved.fluid_box]
        }
        case 'fusion-generator':
        case 'fusion-reactor': {
            const e_resolved = e as FusionGeneratorPrototype | FusionReactorPrototype
            return [e_resolved.input_fluid_box, e_resolved.output_fluid_box]
        }
        case 'mining-drill': {
            const e_resolved = e as MiningDrillPrototype
            const out = []
            // if (e_resolved.input_fluid_box) out.push(e_resolved.input_fluid_box)
            if (e_resolved.output_fluid_box) out.push(e_resolved.output_fluid_box)
            return out
        }
        case 'thruster': {
            const e_resolved = e as ThrusterPrototype
            return [e_resolved.fuel_fluid_box, e_resolved.oxidizer_fluid_box]
        }
        default:
            return []
    }
}

export function getMaxWireDistance(e: EntityWithOwnerPrototype): number {
    switch (e.type) {
        case 'electric-pole': {
            const e_resolved = e as ElectricPolePrototype
            return e_resolved.maximum_wire_distance || 0
        }
        case 'power-switch': {
            const e_resolved = e as PowerSwitchPrototype
            return e_resolved.wire_max_distance || 0
        }
        case 'accumulator':
        case 'agricultural-tower':
        case 'artillery-turret':
        case 'assembling-machine':
        case 'rocket-silo':
        case 'asteroid-collector':
        case 'cargo-landing-pad':
        case 'arithmetic-combinator':
        case 'decider-combinator':
        case 'selector-combinator':
        case 'constant-combinator':
        case 'container':
        case 'infinity-container':
        case 'logistic-container':
        case 'temporary-container':
        case 'display-panel':
        case 'furnace':
        case 'inserter':
        case 'lamp':
        case 'linked-container':
        case 'loader-1x1':
        case 'loader':
        case 'mining-drill':
        case 'offshore-pump':
        case 'programmable-speaker':
        case 'proxy-container':
        case 'pump':
        case 'radar':
        case 'rail-chain-signal':
        case 'rail-signal':
        case 'reactor':
        case 'roboport':
        case 'space-platform-hub':
        case 'storage-tank':
        case 'train-stop':
        case 'transport-belt':
        case 'ammo-turret':
        case 'electric-turret':
        case 'fluid-turret':
        case 'turret':
        case 'wall': {
            const e_resolved = e as
                | AccumulatorPrototype
                | AgriculturalTowerPrototype
                | ArtilleryTurretPrototype
                | AssemblingMachinePrototype
                | AsteroidCollectorPrototype
                | CargoLandingPadPrototype
                | CombinatorPrototype
                | ConstantCombinatorPrototype
                | ContainerPrototype
                | DisplayPanelPrototype
                | FurnacePrototype
                | InserterPrototype
                | LampPrototype
                | LinkedContainerPrototype
                | LoaderPrototype
                | MiningDrillPrototype
                | OffshorePumpPrototype
                | ProgrammableSpeakerPrototype
                | ProxyContainerPrototype
                | PumpPrototype
                | RadarPrototype
                | RailSignalBasePrototype
                | ReactorPrototype
                | RoboportPrototype
                | SpacePlatformHubPrototype
                | StorageTankPrototype
                | TrainStopPrototype
                | TransportBeltPrototype
                | TurretPrototype
                | WallPrototype
            return e_resolved.circuit_wire_max_distance || 0
        }
        default:
            return 0
    }
}

export function mapBoundingBox(bb: BoundingBox): [[number, number], [number, number]] {
    const mapP = (p: MapPosition): [number, number] =>
        Array.isArray(p) ? [p[0], p[1]] : [p.x, p.y]
    if (Array.isArray(bb)) {
        return [mapP(bb[0]), mapP(bb[1])]
    } else {
        return [mapP(bb.left_top), mapP(bb.right_bottom)]
    }
}

export function getEntitySize(e: EntityWithOwnerPrototype, dir: number = 0): IPoint {
    const bb = mapBoundingBox(e.collision_box)
    const w = e.tile_width || Math.ceil(Math.abs(bb[0][0]) + Math.abs(bb[1][0]))
    const h = e.tile_height || Math.ceil(Math.abs(bb[0][1]) + Math.abs(bb[1][1]))
    if (w === h) {
        return { x: w, y: h }
    } else {
        if (e.type === 'curved-rail-a' || e.type === 'curved-rail-b') {
            dir = Math.floor((dir % 8) / 4) * 4
        }
        switch (dir) {
            case 0:
            case 8:
                return { x: w, y: h }
            case 4:
            case 12:
                return { x: h, y: w }
            default:
                // Diagonal railgun turrets
                if (e.flags?.includes('building-direction-8-way')) return { x: w, y: h }
                throw new Error("Can't swap size based on dir!")
        }
    }
}

export function getPossibleRotations(
    e: EntityWithOwnerPrototype,
    assemblingMachineHasFluidRecipe: boolean = false
): number[] {
    if (e.flags && e.flags.includes('not-rotatable')) {
        return []
    }
    if (e.flags && e.flags.includes('building-direction-8-way')) {
        return [0, 2, 4, 6, 8, 10, 12, 14]
    }
    if (e.flags && e.flags.includes('building-direction-16-way')) {
        return [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15]
    }
    switch (e.type) {
        case 'agricultural-tower':
        case 'artillery-turret':
        case 'asteroid-collector':
        case 'boiler':
        case 'burner-generator':
        case 'arithmetic-combinator':
        case 'decider-combinator':
        case 'selector-combinator':
        case 'constant-combinator':
        case 'fusion-generator':
        case 'gate':
        case 'generator':
        case 'inserter':
        case 'lightning-attractor':
        case 'mining-drill':
        case 'offshore-pump':
        case 'pipe-to-ground':
        case 'pump':
        case 'curved-rail-a':
        case 'elevated-curved-rail-a':
        case 'curved-rail-b':
        case 'elevated-curved-rail-b':
        case 'half-diagonal-rail':
        case 'elevated-half-diagonal-rail':
        case 'legacy-curved-rail':
        case 'legacy-straight-rail':
        case 'rail-ramp':
        case 'straight-rail':
        case 'elevated-straight-rail':
        case 'rail-chain-signal':
        case 'rail-signal':
        case 'rail-support':
        case 'simple-entity-with-owner':
        case 'simple-entity-with-force':
        case 'thruster':
        case 'train-stop':
        case 'lane-splitter':
        case 'linked-belt':
        case 'loader-1x1':
        case 'loader':
        case 'splitter':
        case 'transport-belt':
        case 'underground-belt':
        case 'turret':
        case 'ammo-turret':
        case 'electric-turret':
        case 'fluid-turret':
        case 'valve':
        case 'artillery-wagon':
        case 'cargo-wagon':
        case 'infinity-cargo-wagon':
        case 'fluid-wagon':
        case 'locomotive':
        case 'display-panel':
            return [0, 4, 8, 12]
        case 'cargo-bay':
            return (e as { has_direction?: boolean }).has_direction ? [0, 4, 8, 12] : []
        case 'storage-tank':
        case 'fusion-reactor': {
            const e_resolved = e as StorageTankPrototype | FusionReactorPrototype
            if (e_resolved.two_direction_only) {
                return [0, 4]
            } else {
                return [0, 4, 8, 12]
            }
        }
        case 'assembling-machine':
        case 'furnace':
        case 'rocket-silo': {
            const e_resolved = e as CraftingMachinePrototype
            const fbs = getFluidBoxes(e_resolved, assemblingMachineHasFluidRecipe)
            const energy_source = getEnergySource(e_resolved)
            const size = getEntitySize(e_resolved)
            let canBeRotated = false
            if (fbs.length > 0) {
                canBeRotated = true
            } else if (
                energy_source &&
                (energy_source.type === 'heat' || energy_source.type === 'fluid')
            ) {
                canBeRotated = true
            } else if (size.x !== size.y) {
                canBeRotated = true
            }
            if (canBeRotated) {
                return [0, 4, 8, 12]
            } else {
                return []
            }
        }
        default:
            return []
    }
}

export function getHeatBuffer(e: EntityWithOwnerPrototype): null | HeatBuffer {
    switch (e.type) {
        case 'heat-pipe':
        case 'heat-interface':
        case 'reactor': {
            const e_resolved = e as HeatPipePrototype | HeatInterfacePrototype | ReactorPrototype
            return e_resolved.heat_buffer
        }
        default:
            return null
    }
}
export function getEnergySource(e: EntityWithOwnerPrototype): null | EnergySource {
    switch (e.type) {
        case 'agricultural-tower':
        case 'boiler':
        case 'assembling-machine':
        case 'furnace':
        case 'rocket-silo':
        case 'inserter':
        case 'lab':
        case 'mining-drill':
        case 'offshore-pump':
        case 'pump':
        case 'radar':
        case 'reactor':
        case 'loader-1x1':
        case 'loader': {
            const e_resolved = e as
                | AgriculturalTowerPrototype
                | BoilerPrototype
                | CraftingMachinePrototype
                | InserterPrototype
                | LabPrototype
                | MiningDrillPrototype
                | OffshorePumpPrototype
                | PumpPrototype
                | RadarPrototype
                | ReactorPrototype
                | LoaderPrototype
            return e_resolved.energy_source
        }
        case 'accumulator':
        case 'ammo-turret':
        case 'asteroid-collector':
        case 'beacon':
        case 'burner-generator':
        case 'arithmetic-combinator':
        case 'decider-combinator':
        case 'selector-combinator':
        case 'electric-energy-interface':
        case 'electric-turret':
        case 'fusion-generator':
        case 'fusion-reactor':
        case 'generator':
        case 'lamp':
        case 'lightning-attractor':
        case 'programmable-speaker':
        case 'roboport':
        case 'solar-panel': {
            const e_resolved = e as
                | AccumulatorPrototype
                | AmmoTurretPrototype
                | AsteroidCollectorPrototype
                | BeaconPrototype
                | BurnerGeneratorPrototype
                | CombinatorPrototype
                | ElectricEnergyInterfacePrototype
                | ElectricTurretPrototype
                | FusionGeneratorPrototype
                | FusionReactorPrototype
                | GeneratorPrototype
                | LampPrototype
                | LightningAttractorPrototype
                | ProgrammableSpeakerPrototype
                | RoboportPrototype
                | SolarPanelPrototype
            return e_resolved.energy_source
        }
        default:
            return null
    }
}

export function getColor(
    color:
        | ColorStruct
        | readonly [number, number, number]
        | readonly [number, number, number, number]
): ColorWithAlpha {
    if (Array.isArray(color)) {
        return {
            r: color[0],
            g: color[1],
            b: color[2],
            a: color[3] || 1,
        }
    } else {
        return {
            r: color.r || 0,
            g: color.g || 0,
            b: color.b || 0,
            a: color.a || 1,
        }
    }
}

/** A quality (Quality mod). Multipliers that are left out use the game's defaults. */
export interface IQuality {
    name: string
    level: number
    next?: string
    next_probability?: number
    chain_probability?: number
    /** [r, g, b], 0..1 */
    color: [number, number, number]
    localised_name: string
    order?: string
    icon?: string
    icons?: IconData[]
    icon_size?: number
    default_multiplier?: number
    crafting_machine_speed_multiplier?: number
    crafting_machine_energy_usage_multiplier?: number
    beacon_power_usage_multiplier?: number
    mining_drill_resource_drain_multiplier?: number
    module_speed_multiplier?: number
    module_productivity_multiplier?: number
    module_consumption_multiplier?: number
    module_pollution_multiplier?: number
    module_quality_multiplier?: number
}

export interface IResource {
    category: string
    mining_time: number
    results: { type: 'item' | 'fluid'; name: string; amount?: number; probability?: number }[]
    required_fluid?: string
    fluid_amount: number
    infinite: boolean
    normal?: number
}

export interface IPlant {
    growth_ticks: number
    results: { type: 'item'; name: string; amount: number }[]
    seed?: string
}

/** The 2.1 game data (scripts/gamedata/convert.py) merged over the base game data */
export interface IExpansionData {
    version: string
    mods: string[]
    items: Record<string, ItemPrototype>
    fluids: Record<string, FluidPrototype>
    signals: Record<string, VirtualSignalPrototype>
    recipes: Record<string, RecipePrototype>
    /** Patches of game values for entities of the base data, whole entities for new ones */
    entities: Record<string, Record<string, unknown>>
    tiles?: Record<string, Record<string, unknown>>
    qualities: Record<string, IQuality>
    inventoryLayout: InventoryLayoutGroup[]
    resources: Record<string, IResource>
    plants: Record<string, IPlant>
}

const NORMAL_QUALITY: IQuality = {
    name: 'normal',
    level: 0,
    color: [0.7, 0.7, 0.7],
    localised_name: 'Normal',
}

/** A quality by name (normal if it is unknown or not given) */
export function getQuality(name?: string): IQuality {
    return (name && FD.qualities[name]) || FD.qualities.normal || NORMAL_QUALITY
}

/** Qualities from normal to the best one, in the game's order */
export function qualityList(): IQuality[] {
    const list: IQuality[] = []
    let q: IQuality | undefined = getQuality('normal')
    while (q && !list.includes(q)) {
        list.push(q)
        q = q.next ? FD.qualities[q.next] : undefined
    }
    return list
}

type QualityMultiplier =
    | 'crafting_machine_speed_multiplier'
    | 'module_speed_multiplier'
    | 'module_productivity_multiplier'
    | 'module_consumption_multiplier'
    | 'module_pollution_multiplier'
    | 'module_quality_multiplier'
/** A multiplier of a quality; left out means `default_multiplier` (1 + 0.3 × level) */
export function qualityMultiplier(q: IQuality, key?: QualityMultiplier): number {
    return (key && q[key]) ?? q.default_multiplier ?? 1 + 0.3 * q.level
}

// @ts-ignore
const FD: {
    items: Record<string, ItemPrototype>
    fluids: Record<string, FluidPrototype>
    signals: Record<string, VirtualSignalPrototype>
    recipes: Record<string, RecipePrototype>
    entities: Record<string, EntityWithOwnerPrototype>
    tiles: Record<string, TilePrototype>
    inventoryLayout: InventoryLayoutGroup[]
    utilitySprites: UtilitySprites
    utilityConstants: UtilityConstants
    guiStyle: GuiStyle
    defines: typeof defines
    /** Qualities (normal only without the 2.1 data) */
    qualities: Record<string, IQuality>
    /** Mining results of resources (only with the 2.1 data) */
    resources: Record<string, IResource>
    plants: Record<string, IPlant>
    /** Version of the game data (2.1.x with Space Age, or undefined for the base game data) */
    version?: string
    // treesAndRocks: Record<string, TreeOrRock>

    getModulesFor: (entityName: string) => ModulePrototype[]
} = {}

/** `sprites` is data/sprites/sprites.json: the graphics keys of the new buildings */
export function loadData(
    str: string,
    expansion?: IExpansionData,
    sprites: Record<string, object> = {}
): void {
    const data = JSON.parse(str)
    FD.items = data.items
    FD.fluids = data.fluids
    FD.signals = data.signals
    FD.recipes = data.recipes
    FD.entities = data.entities
    FD.tiles = data.tiles
    FD.inventoryLayout = data.inventoryLayout
    FD.utilitySprites = data.utilitySprites
    FD.utilityConstants = data.utilityConstants
    FD.guiStyle = data.guiStyle
    FD.defines = data.defines
    FD.getModulesFor = getModulesFor
    FD.qualities = { normal: NORMAL_QUALITY }
    FD.resources = {}
    FD.plants = {}
    FD.version = undefined

    if (expansion) mergeExpansion(expansion, sprites)

    for (const e of Object.values(FD.entities)) {
        // separate fast_replaceable_group since we don't support fast replacing different types
        if (e.type === 'splitter') {
            e.fast_replaceable_group = 'splitter'
        } else if (e.type === 'underground-belt') {
            e.fast_replaceable_group = 'underground-belt'
        }
    }
}

/** `a` with the values of `b` put in (lists are merged by position) */
function mergeDeep(a: unknown, b: unknown): unknown {
    if (Array.isArray(a) && Array.isArray(b)) {
        return a.map((v, i) => (i in b ? mergeDeep(v, b[i]) : v))
    }
    const isObject = (v: unknown): v is Record<string, unknown> =>
        typeof v === 'object' && v !== null && !Array.isArray(v)
    if (!isObject(a) || !isObject(b)) return b
    const out = { ...a }
    for (const [k, v] of Object.entries(b)) out[k] = k in a ? mergeDeep(a[k], v) : v
    return out
}

/**
 * Puts the 2.1 data (Quality, Space Age) over the base game data: items, fluids, recipes and
 * signals are replaced, entities keep their graphics and get the 2.1 game values, and Space Age
 * buildings are added (drawn as placeholders if there are no sprites of them).
 */
function mergeExpansion(x: IExpansionData, sprites: Record<string, object>): void {
    FD.items = x.items
    FD.fluids = x.fluids
    FD.signals = x.signals
    FD.recipes = x.recipes
    FD.inventoryLayout = x.inventoryLayout
    FD.qualities = Object.keys(x.qualities).length ? x.qualities : FD.qualities
    FD.resources = x.resources ?? {}
    FD.plants = x.plants ?? {}
    FD.version = x.version
    const entities = { ...FD.entities }
    for (const [name, patch] of Object.entries(x.entities)) {
        if (patch.fbe_placeholder) {
            entities[name] = (sprites[name]
                ? mergeDeep(patch, { ...sprites[name], fbe_placeholder: false })
                : patch) as unknown as EntityWithOwnerPrototype
            continue
        }
        const old = entities[name]
        if (!old) continue
        const e = { ...old } as Record<string, unknown>
        for (const [k, v] of Object.entries(patch)) {
            if (v === null) delete e[k]
            else e[k] = v
        }
        entities[name] = e as unknown as EntityWithOwnerPrototype
    }
    FD.entities = entities

    const tiles = { ...FD.tiles }
    for (const [name, tile] of Object.entries(x.tiles ?? {})) {
        // (frozen tiles look like the normal ones; without a picture: concrete)
        const look = (tile.thawed_variant as string) ?? name
        const { variants } = (sprites[look] ?? tiles[look] ?? tiles.concrete) as TilePrototype
        tiles[name] = { ...tile, variants } as unknown as TilePrototype
    }
    FD.tiles = tiles
}

export default FD

export function hasModuleFunctionality(
    e: EntityWithOwnerPrototype
): e is LabPrototype | MiningDrillPrototype | BeaconPrototype | CraftingMachinePrototype {
    switch (e.type) {
        case 'lab':
        case 'mining-drill':
        case 'beacon':
        case 'assembling-machine':
        case 'furnace':
        case 'rocket-silo':
            return true
        default:
            return false
    }
}

function getAllowedEffects(e: EntityWithOwnerPrototype): readonly EffectTypeLimitation[] {
    if (hasModuleFunctionality(e)) {
        const allowed_effects = e.allowed_effects
        if (allowed_effects) {
            return Array.isArray(allowed_effects) ? allowed_effects : [allowed_effects]
        }
    }
    // for defaults
    switch (e.type) {
        case 'lab':
            return ['speed', 'productivity', 'consumption', 'pollution']
        case 'mining-drill':
            return ['speed', 'productivity', 'consumption', 'pollution', 'quality']
        case 'beacon':
        case 'assembling-machine':
        case 'furnace':
        case 'rocket-silo':
            return []
        default:
            throw new Error('Forgot to set a default!')
    }
}

export function hasModuleIconsSuppressed(e: EntityWithOwnerPrototype): boolean {
    switch (e.type) {
        case 'beacon': {
            const e_resolved = e as BeaconPrototype
            return !!e_resolved.graphics_set?.module_icons_suppressed
        }
        default:
            return false
    }
}

export function getModuleInventoryIndex(e: EntityWithOwnerPrototype): null | number {
    switch (e.type) {
        case 'lab':
            return FD.defines.inventory.lab_modules
        case 'mining-drill':
            return FD.defines.inventory.mining_drill_modules
        case 'beacon':
            return FD.defines.inventory.beacon_modules
        case 'assembling-machine':
        case 'furnace':
        case 'rocket-silo':
            return FD.defines.inventory.crafter_modules
        default:
            return null
    }
}

export interface Color {
    r: number
    g: number
    b: number
}

export interface ColorWithAlpha extends Color {
    a: number
}

export interface InventoryLayoutGroup {
    name: string
    icon: string
    icons?: IconData[]
    icon_size?: number
    order: string
    subgroups: InventoryLayoutSubgroup[]
    localised_name: string
}

export interface InventoryLayoutSubgroup {
    name: string
    order: string
    items: InventoryLayoutItem[]
}

export interface InventoryLayoutItem {
    name: string
    icon?: string
    icons?: IconData[]
    order: string
}
