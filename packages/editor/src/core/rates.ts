import FD, { getModule, hasModuleFunctionality, recipeSupportsModule } from './factorioData'
import { Entity } from './Entity'

/**
 * Production and consumption rates of a group of entities, like the Rate Calculator mod: what
 * the machines make and use per second when they all run at full speed, with their modules and
 * the beacons around them, plus their power.
 *
 * A blueprint doesn't know some things the game knows (what a furnace smelts, the ore under a
 * drill, research bonuses, the fuel in burners); those come from `IRateOptions`.
 */

export interface IRateOptions {
    /** Recipe of furnaces that have none (blueprints don't store what a furnace smelts) */
    furnaceRecipe: string
    /** Resource under mining drills for solid resources */
    ore: string
    /** Yield of the oil fields under pumpjacks, in percent */
    oilYield: number
    /** Fuel burnt by burner entities (boilers, stone furnaces, burner drills...) */
    fuel: string
    /** Mining productivity research bonus, in percent */
    miningProductivity: number
}

export const DEFAULT_RATE_OPTIONS: IRateOptions = {
    furnaceRecipe: 'iron-plate',
    ore: 'iron-ore',
    oilYield: 100,
    fuel: 'coal',
    miningProductivity: 0,
}

/** Solid resources of the base game: they aren't in the editor's data */
export const ORES: Record<string, { miningTime: number; fluid?: string; fluidPerOre?: number }> = {
    'iron-ore': { miningTime: 1 },
    'copper-ore': { miningTime: 1 },
    coal: { miningTime: 1 },
    stone: { miningTime: 1 },
    'uranium-ore': { miningTime: 2, fluid: 'sulfuric-acid', fluidPerOre: 1 },
}

/** One machine type (and recipe) that makes or uses something */
export interface IRateSource {
    /** Entity name */
    entity: string
    recipe?: string
    count: number
    /** Per second, all of them together */
    rate: number
}

export interface IRateFlow {
    name: string
    kind: 'item' | 'fluid'
    /** Per second */
    produced: number
    consumed: number
    producers: IRateSource[]
    consumers: IRateSource[]
}

export interface IPowerSource {
    entity: string
    count: number
    /** Watts, all of them together */
    watts: number
}

export interface IRateResult {
    flows: IRateFlow[]
    /** Electricity the machines use at full speed (W), drain included */
    powerUse: number
    /** Electricity produced (W): steam engines, turbines, solar panels at noon */
    powerMade: number
    /** Heat made by reactors (W) */
    heatMade: number
    powerUsers: IPowerSource[]
    powerMakers: IPowerSource[]
    /** Machines that make or use something */
    machineCount: number
    /** Which options were used (to show only the ones that matter) */
    uses: { furnaceRecipe: boolean; ore: boolean; oilYield: boolean; fuel: boolean }
    /** Things that aren't counted, for the user */
    notes: string[]
}

interface IEffects {
    speed: number
    productivity: number
    consumption: number
}

/** "150kW", "4MJ" -> 150000, 4000000 */
export function parseEnergy(s: string | number | undefined): number {
    if (typeof s === 'number') return s
    if (!s) return 0
    const m = /^([\d.]+)\s*([kMGTP]?)[WJ]$/.exec(s)
    if (!m) return 0
    const mult: Record<string, number> = { '': 1, k: 1e3, M: 1e6, G: 1e9, T: 1e12, P: 1e15 }
    return Number(m[1]) * mult[m[2]]
}

const isFluid = (name: string): boolean => !!FD.fluids[name]

/** Smelting recipes (for the furnace option) */
export function furnaceRecipes(): string[] {
    return Object.values(FD.recipes)
        .filter(r => r.category === 'smelting')
        .map(r => r.name)
}

/** Items that can be burnt in chemical burners (for the fuel option) */
export function chemicalFuels(): string[] {
    return Object.values(FD.items)
        .filter(i => i.fuel_category === 'chemical' && parseEnergy(i.fuel_value) > 0)
        .sort((a, b) => parseEnergy(a.fuel_value) - parseEnergy(b.fuel_value))
        .map(i => i.name)
}

interface IBox {
    x1: number
    y1: number
    x2: number
    y2: number
}
function boxOf(e: Entity, grow = 0): IBox {
    const { x, y } = e.position
    const { x: w, y: h } = e.size
    return {
        x1: x - w / 2 - grow,
        y1: y - h / 2 - grow,
        x2: x + w / 2 + grow,
        y2: y + h / 2 + grow,
    }
}
const overlaps = (a: IBox, b: IBox): boolean =>
    a.x1 < b.x2 && b.x1 < a.x2 && a.y1 < b.y2 && b.y1 < a.y2

function moduleEffects(modules: (string | undefined)[], recipe?: string): IEffects {
    const fx: IEffects = { speed: 0, productivity: 0, consumption: 0 }
    for (const name of modules) {
        if (!name || !FD.items[name]) continue
        const m = getModule(name)
        if (recipe && FD.recipes[recipe] && !recipeSupportsModule(recipe, m)) continue
        fx.speed += m.effect.speed ?? 0
        fx.productivity += m.effect.productivity ?? 0
        fx.consumption += m.effect.consumption ?? 0
    }
    return fx
}

export function calculateRates(
    entities: Entity[],
    options: IRateOptions = DEFAULT_RATE_OPTIONS
): IRateResult {
    const flows = new Map<string, IRateFlow>()
    const powerUsers = new Map<string, IPowerSource>()
    const powerMakers = new Map<string, IPowerSource>()
    const uses = { furnaceRecipe: false, ore: false, oilYield: false, fuel: false }
    const notes = new Set<string>()
    let heatMade = 0
    let machineCount = 0

    const flow = (name: string): IRateFlow => {
        let f = flows.get(name)
        if (!f) {
            f = {
                name,
                kind: isFluid(name) ? 'fluid' : 'item',
                produced: 0,
                consumed: 0,
                producers: [],
                consumers: [],
            }
            flows.set(name, f)
        }
        return f
    }
    /** One machine (of `entity`, running `recipe`) makes and uses these, per second */
    const machine = (
        entity: string,
        recipe: string | undefined,
        made: [string, number][],
        used: [string, number][]
    ): void => {
        machineCount += 1
        const add = (list: IRateSource[], rate: number): void => {
            let s = list.find(s => s.entity === entity && s.recipe === recipe)
            if (!s) {
                s = { entity, recipe, count: 0, rate: 0 }
                list.push(s)
            }
            s.count += 1
            s.rate += rate
        }
        for (const [name, rate] of made) {
            if (!(rate > 0)) continue
            const f = flow(name)
            f.produced += rate
            add(f.producers, rate)
        }
        for (const [name, rate] of used) {
            if (!(rate > 0)) continue
            const f = flow(name)
            f.consumed += rate
            add(f.consumers, rate)
        }
    }
    const power = (map: Map<string, IPowerSource>, entity: string, watts: number): void => {
        if (watts <= 0) return
        let p = map.get(entity)
        if (!p) {
            p = { entity, count: 0, watts: 0 }
            map.set(entity, p)
        }
        p.count += 1
        p.watts += watts
    }

    const fuelValue = parseEnergy(FD.items[options.fuel]?.fuel_value) || 4e6
    /** Uses energy (W) from its energy source: electricity, or fuel for burners */
    const useEnergy = (e: Entity, watts: number, used: [string, number][], drain = 0): void => {
        const src = (e.entityData as any).energy_source as
            | { type: string; effectivity?: number; drain?: string; fuel_categories?: string[] }
            | undefined
        if (!src) return
        if (src.type === 'electric') {
            power(powerUsers, e.name, watts + drain)
        } else if (src.type === 'burner') {
            const categories = src.fuel_categories ?? ['chemical']
            if (categories.includes('chemical')) {
                uses.fuel = true
                used.push([options.fuel, watts / (src.effectivity ?? 1) / fuelValue])
            } else if (categories.includes('nuclear')) {
                const cell = FD.items['uranium-fuel-cell']
                used.push(['uranium-fuel-cell', watts / parseEnergy(cell?.fuel_value)])
            }
        }
    }

    // ---- Beacons: their effect on each machine near them ----

    const beacons = entities
        .filter(e => e.type === 'beacon')
        .map(b => {
            const data = b.entityData as any
            const fx = moduleEffects(b.modules)
            const eff = data.distribution_effectivity ?? 0.5
            return {
                entity: b,
                area: boxOf(b, data.supply_area_distance ?? 3),
                fx: {
                    speed: fx.speed * eff,
                    productivity: fx.productivity * eff,
                    consumption: fx.consumption * eff,
                },
                profile: (data.profile as number[] | undefined) ?? [1],
            }
        })
    for (const b of beacons) {
        const data = b.entity.entityData as any
        power(powerUsers, b.entity.name, parseEnergy(data.energy_usage))
    }

    const effectsOf = (e: Entity, recipe?: string): IEffects => {
        const data = e.entityData as any
        const receiver = data.effect_receiver ?? {}
        const fx: IEffects = { speed: 0, productivity: 0, consumption: 0 }
        const base = receiver.base_effect ?? {}
        fx.speed += base.speed ?? 0
        fx.productivity += base.productivity ?? 0
        fx.consumption += base.consumption ?? 0
        if (receiver.uses_module_effects !== false) {
            const own = moduleEffects(e.modules, recipe)
            fx.speed += own.speed
            fx.productivity += own.productivity
            fx.consumption += own.consumption
        }
        if (receiver.uses_beacon_effects !== false && beacons.length) {
            const box = boxOf(e)
            const near = beacons.filter(b => b.entity !== e && overlaps(b.area, box))
            if (near.length) {
                const p = near[0].profile
                const factor = p[Math.min(near.length, p.length) - 1]
                for (const b of near) {
                    fx.speed += b.fx.speed * factor
                    fx.productivity += b.fx.productivity * factor
                    fx.consumption += b.fx.consumption * factor
                }
            }
        }
        // Limits of the game
        fx.speed = Math.max(fx.speed, -0.8)
        fx.consumption = Math.max(fx.consumption, -0.8)
        fx.productivity = Math.max(fx.productivity, 0)
        return fx
    }

    // Steam is made at its target temperature from water at 15°C; generators use it the same way
    const steamHeatCapacity = parseEnergy(FD.fluids.steam?.heat_capacity) || 200
    const waterTemp = FD.fluids.water?.default_temperature ?? 15

    // Reactors next to each other get the neighbour bonus
    const reactors = entities.filter(e => e.type === 'reactor')

    for (const e of entities) {
        const data = e.entityData as any
        switch (e.type) {
            case 'assembling-machine':
            case 'furnace':
            case 'rocket-silo': {
                let recipe = e.recipe || data.fixed_recipe
                if (!recipe && e.type === 'furnace') {
                    const r = FD.recipes[options.furnaceRecipe]
                    if (r && (data.crafting_categories ?? []).includes(r.category ?? 'crafting')) {
                        recipe = options.furnaceRecipe
                        uses.furnaceRecipe = true
                    }
                }
                const r = recipe ? FD.recipes[recipe] : undefined
                if (!r) {
                    notes.add('Machines without a recipe are not counted (only their power).')
                    // An idle machine uses its drain only; count its power at full use like the mod
                    useEnergy(e, parseEnergy(data.energy_usage), [], 0)
                    continue
                }
                const fx = effectsOf(e, recipe)
                const crafts =
                    ((data.crafting_speed ?? 1) * (1 + fx.speed)) / (r.energy_required ?? 0.5)
                const prod = Math.min(fx.productivity, r.maximum_productivity ?? 3)
                const made: [string, number][] = (r.results ?? []).map(res => {
                    const avg =
                        res.amount ??
                        ((res.amount_min ?? 0) + (res.amount_max ?? res.amount_min ?? 0)) / 2
                    const prob = res.probability ?? 1
                    const ignored = Math.min(res.ignored_by_productivity ?? 0, avg)

                    const extra: number = (res as any).extra_count_fraction ?? 0
                    const perCraft =
                        prob * (avg + (r.allow_productivity ? (avg - ignored) * prod : 0)) + extra
                    return [res.name, perCraft * crafts]
                })
                const used: [string, number][] = (r.ingredients ?? []).map(ing => [
                    ing.name,
                    ing.amount * crafts,
                ])
                const watts = parseEnergy(data.energy_usage) * (1 + fx.consumption)
                const drain = data.energy_source?.drain
                    ? parseEnergy(data.energy_source.drain)
                    : parseEnergy(data.energy_usage) / 30
                useEnergy(e, watts, used, drain)
                machine(e.name, recipe, made, used)
                break
            }
            case 'mining-drill': {
                const fx = effectsOf(e)
                const categories: string[] = data.resource_categories ?? ['basic-solid']
                const speed = (data.mining_speed ?? 1) * (1 + fx.speed)
                const prod = 1 + fx.productivity + options.miningProductivity / 100
                const made: [string, number][] = []
                const used: [string, number][] = []
                let resource: string | undefined
                if (categories.includes('basic-fluid')) {
                    uses.oilYield = true
                    resource = 'crude-oil'
                    made.push(['crude-oil', speed * 10 * (options.oilYield / 100) * prod])
                } else {
                    uses.ore = true
                    const ore = ORES[options.ore] ?? ORES['iron-ore']
                    const hasFluidInput = !!data.input_fluid_box
                    if (ore.fluid && !hasFluidInput) {
                        notes.add(
                            `${FD.entities[e.name]?.localised_name ?? e.name} can't mine ${FD.items[options.ore]?.localised_name ?? options.ore}.`
                        )
                    } else {
                        resource = options.ore
                        const perSec = speed / ore.miningTime
                        made.push([options.ore, perSec * prod])
                        // Fluid is used per ore mined, productivity doesn't use more
                        if (ore.fluid) used.push([ore.fluid, perSec * (ore.fluidPerOre ?? 1)])
                    }
                }
                useEnergy(e, parseEnergy(data.energy_usage) * (1 + fx.consumption), used)
                machine(e.name, resource, made, used)
                break
            }
            case 'offshore-pump': {
                // pumping_speed is per tick
                machine(e.name, undefined, [['water', (data.pumping_speed ?? 20) * 60]], [])
                break
            }
            case 'boiler': {
                const watts = parseEnergy(data.energy_consumption)
                const target = data.target_temperature ?? 165
                const steam = watts / (steamHeatCapacity * (target - waterTemp))
                const used: [string, number][] = [['water', steam]]
                // Heat exchangers take heat from reactors instead of fuel
                if (data.energy_source?.type === 'burner') useEnergy(e, watts, used)
                machine(e.name, undefined, [['steam', steam]], used)
                break
            }
            case 'generator': {
                const steam = (data.fluid_usage_per_tick ?? 0.5) * 60
                const maxTemp = data.maximum_temperature ?? 165
                power(
                    powerMakers,
                    e.name,
                    steam * steamHeatCapacity * (maxTemp - waterTemp) * (data.effectivity ?? 1)
                )
                machine(e.name, undefined, [], [['steam', steam]])
                break
            }
            case 'solar-panel':
                power(powerMakers, e.name, parseEnergy(data.production))
                break
            case 'reactor': {
                const watts = parseEnergy(data.consumption)
                const { x, y } = e.position
                const neighbours = reactors.filter(
                    o =>
                        o !== e &&
                        ((Math.abs(o.position.x - x) === e.size.x && o.position.y === y) ||
                            (Math.abs(o.position.y - y) === e.size.y && o.position.x === x))
                ).length
                heatMade += watts * (1 + (data.neighbour_bonus ?? 1) * neighbours)
                const used: [string, number][] = []
                useEnergy(e, watts, used)
                const cellRate = used.find(u => u[0] === 'uranium-fuel-cell')?.[1] ?? 0
                machine(e.name, undefined, [['depleted-uranium-fuel-cell', cellRate]], used)
                break
            }
            case 'lab': {
                notes.add(
                    'Labs: science packs depend on the research, only their power is counted.'
                )
                const fx = effectsOf(e)
                useEnergy(e, parseEnergy(data.energy_usage) * (1 + fx.consumption), [])
                break
            }
            case 'beacon':
            case 'inserter':
                if (e.type === 'inserter') {
                    notes.add('Inserters: their power depends on how busy they are, not counted.')
                }
                break
            default: {
                // Other powered entities (pumps, radars, lamps, roboports...)
                if (data.energy_source?.type === 'electric' && data.energy_usage) {
                    useEnergy(e, parseEnergy(data.energy_usage), [])
                }
            }
        }
    }

    if (beacons.length) notes.add('Beacons outside the selection are not counted.')
    if (entities.some(e => hasModuleFunctionality(e.entityData)))
        notes.add('Quality and research bonuses (other than mining productivity) are not counted.')

    const sum = (m: Map<string, IPowerSource>): number =>
        [...m.values()].reduce((s, p) => s + p.watts, 0)

    return {
        flows: [...flows.values()],
        powerUse: sum(powerUsers),
        powerMade: sum(powerMakers),
        heatMade,
        powerUsers: [...powerUsers.values()].sort((a, b) => b.watts - a.watts),
        powerMakers: [...powerMakers.values()].sort((a, b) => b.watts - a.watts),
        machineCount,
        uses,
        notes: [...notes],
    }
}
