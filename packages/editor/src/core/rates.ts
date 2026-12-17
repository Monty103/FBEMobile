import FD, {
    IQuality,
    IResource,
    fuelCategories,
    getModule,
    getQuality,
    hasModuleFunctionality,
    qualityList,
    qualityMultiplier,
    recipeCategories,
} from './factorioData'
import { Entity } from './Entity'

/**
 * Production and consumption rates of a group of entities, like the Rate Calculator mod: what
 * the machines make and use per second when they all run at full speed, with their modules and
 * the beacons around them, plus their power.
 *
 * Quality (Factorio 2.1 with the Quality mod) is counted: the quality of machines, modules and
 * beacons, the recipe quality, and the chance of making better products with quality modules.
 * Items of each quality are separate flows.
 *
 * A blueprint doesn't know some things the game knows (what a furnace smelts, the ore under a
 * drill, research bonuses, the fuel in burners); those come from `IRateOptions`.
 */

export interface IRateOptions {
    /** Recipe of furnaces that have none (blueprints don't store what a furnace smelts) */
    furnaceRecipe: string
    /** Item that recyclers recycle */
    recycleItem: string
    /** Resource under mining drills for solid resources */
    ore: string
    /** Resource under pumpjacks (crude oil, lithium brine, fluorine vents...) */
    fluidResource: string
    /** Yield of the fluid fields under pumpjacks, in percent */
    oilYield: number
    /** Fuel burnt by burner entities that burn chemical fuel (boilers, stone furnaces...) */
    fuel: string
    /** Mining productivity research bonus, in percent */
    miningProductivity: number
    /** Plant that agricultural towers grow */
    plant: string
}

export const DEFAULT_RATE_OPTIONS: IRateOptions = {
    furnaceRecipe: 'iron-plate',
    recycleItem: 'scrap',
    ore: 'iron-ore',
    fluidResource: 'crude-oil',
    oilYield: 100,
    fuel: 'coal',
    miningProductivity: 0,
    plant: 'yumako-tree',
}

/** Solid resources of the base game, used when the game data has no resources */
export const ORES: Record<string, { miningTime: number; fluid?: string; fluidPerOre?: number }> = {
    'iron-ore': { miningTime: 1 },
    'copper-ore': { miningTime: 1 },
    coal: { miningTime: 1 },
    stone: { miningTime: 1 },
    'uranium-ore': { miningTime: 2, fluid: 'sulfuric-acid', fluidPerOre: 1 },
}

/** A resource's mining data, from the game data or the base game table above */
function resourceData(name: string): IResource | undefined {
    const r = FD.resources?.[name]
    if (r) return r
    if (name === 'crude-oil') {
        return {
            category: 'basic-fluid',
            mining_time: 1,
            results: [{ type: 'fluid', name: 'crude-oil', amount: 10 }],
            fluid_amount: 0,
            infinite: true,
        }
    }
    const o = ORES[name]
    if (!o) return undefined
    return {
        category: 'basic-solid',
        mining_time: o.miningTime,
        results: [{ type: 'item', name, amount: 1 }],
        required_fluid: o.fluid,
        fluid_amount: (o.fluidPerOre ?? 0) * 10,
        infinite: false,
    }
}

const isFluidResource = (r: IResource): boolean => r.results.some(x => x.type === 'fluid')

/** Resources that mining drills can mine (for the ore option) */
export function solidResources(): string[] {
    const names = Object.keys(FD.resources ?? {})
    if (!names.length) return Object.keys(ORES)
    return names.filter(n => !isFluidResource(FD.resources[n])).sort()
}

/** Resources under pumpjacks (for the fluid field option) */
export function fluidResources(): string[] {
    const names = Object.keys(FD.resources ?? {})
    if (!names.length) return ['crude-oil']
    return names.filter(n => isFluidResource(FD.resources[n])).sort()
}

/** Items that can be recycled (for the recycler option) */
export function recyclableItems(): string[] {
    return Object.values(FD.recipes)
        .filter(r => r.name.endsWith('-recycling') && recipeCategories(r).includes('recycling'))
        .map(r => r.name.slice(0, -'-recycling'.length))
        .filter(n => FD.items[n])
        .sort((a, b) => label(a).localeCompare(label(b)))
}

/** Plants that agricultural towers can grow */
export function plants(): string[] {
    return Object.keys(FD.plants ?? {}).filter(p => FD.plants[p].seed)
}

const label = (name: string): string => {
    const p = FD.items[name] || FD.fluids[name] || FD.entities[name] || FD.recipes[name]
    return (p?.localised_name as string) || name
}

/** One machine type (and recipe) that makes or uses something */
export interface IRateSource {
    /** Entity name */
    entity: string
    /** Quality of the entities (left out if normal) */
    quality?: string
    recipe?: string
    count: number
    /** Per second, all of them together */
    rate: number
}

export interface IRateFlow {
    name: string
    kind: 'item' | 'fluid'
    /** Quality of the item (left out if normal, and for fluids) */
    quality?: string
    /** Per second */
    produced: number
    consumed: number
    producers: IRateSource[]
    consumers: IRateSource[]
}

export interface IPowerSource {
    entity: string
    quality?: string
    count: number
    /** Watts, all of them together */
    watts: number
}

export interface IRateResult {
    flows: IRateFlow[]
    /** Electricity the machines use at full speed (W), drain included */
    powerUse: number
    /** Electricity produced (W): steam engines, turbines, solar panels at noon, fusion */
    powerMade: number
    /** Heat made by reactors (W) */
    heatMade: number
    powerUsers: IPowerSource[]
    powerMakers: IPowerSource[]
    /** Machines that make or use something */
    machineCount: number
    /** Which options were used (to show only the ones that matter) */
    uses: {
        furnaceRecipe: boolean
        recycleItem: boolean
        ore: boolean
        fluidResource: boolean
        oilYield: boolean
        fuel: boolean
        plant: boolean
    }
    /** Things that aren't counted, for the user */
    notes: string[]
}

const EFFECTS = ['speed', 'productivity', 'consumption', 'pollution', 'quality'] as const
type EffectName = (typeof EFFECTS)[number]
export type IEffects = Record<EffectName, number>
const noEffects = (): IEffects => ({
    speed: 0,
    productivity: 0,
    consumption: 0,
    pollution: 0,
    quality: 0,
})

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
        .filter(r => !r.hidden && recipeCategories(r).includes('smelting'))
        .map(r => r.name)
}

/** Items that can be burnt in chemical burners (for the fuel option) */
export function chemicalFuels(): string[] {
    return Object.values(FD.items)
        .filter(i => fuelCategories(i).includes('chemical') && parseEnergy(i.fuel_value) > 0)
        .sort((a, b) => parseEnergy(a.fuel_value) - parseEnergy(b.fuel_value))
        .map(i => i.name)
}

/** Fuel used for burners of other categories (nuclear, fusion, Gleba's nutrients and food) */
const CATEGORY_FUELS: Record<string, string> = {
    nuclear: 'uranium-fuel-cell',
    fusion: 'fusion-power-cell',
    nutrients: 'nutrients',
    food: 'bioflux',
}
function fuelOfCategory(category: string): string | undefined {
    if (FD.items[CATEGORY_FUELS[category]]) return CATEGORY_FUELS[category]
    return Object.values(FD.items)
        .filter(i => fuelCategories(i).includes(category) && parseEnergy(i.fuel_value) > 0)
        .sort((a, b) => parseEnergy(b.fuel_value) - parseEnergy(a.fuel_value))[0]?.name
}

/**
 * Chance that a product is given: 2.1 has an independent roll and a shared one (one roll for
 * all products, each product has a range of it); older data has `probability`
 */
function productProbability(res: {
    probability?: number
    independent_probability?: number
    shared_probability?: { min?: number; max?: number }
}): number {
    const shared = res.shared_probability
        ? Math.max(0, (res.shared_probability.max ?? 1) - (res.shared_probability.min ?? 0))
        : 1
    return (res.independent_probability ?? res.probability ?? 1) * shared
}

// ---- Quality ----

/** Rounds a module effect like the game: down to its resolution of 0.01% */
const roundEffect = (v: number): number =>
    (Math.sign(v) * Math.floor(Math.abs(v) * 1e4 + 1e-6)) / 1e4

/** What a module of a quality does: quality scales the beneficial effects */
export function moduleEffects(name: string, quality?: string): IEffects {
    const fx = noEffects()
    if (!FD.items[name]) return fx
    const m = getModule(name) as unknown as {
        effect: Partial<IEffects>
    } & Partial<Record<`${EffectName}_quality_multiplier`, number>>
    const q = getQuality(quality)
    for (const k of EFFECTS) {
        const base = m.effect[k] ?? 0
        if (!base) continue
        const beneficial = k === 'consumption' || k === 'pollution' ? base < 0 : base > 0
        const scaling = m[`${k}_quality_multiplier`] ?? (beneficial ? 1 : 0)
        const mult = 1 + (qualityMultiplier(q, `module_${k}_multiplier`) - 1) * scaling
        fx[k] = mult === 1 ? base : roundEffect(base * mult)
    }
    return fx
}

/** Qualities in order: index of each quality, and the next/previous one */
function qualityIndex(): Map<string, number> {
    return new Map(qualityList().map((q, i) => [q.name, i]))
}

/**
 * Chances of each quality of a product, for a recipe of quality `base` with a quality effect of
 * `chance` (0.1 = 10%): one step up with `chance × next_probability`, then each further step
 * with the reached quality's `chain_probability` (10% in the game).
 */
export function qualityChances(base: string, chance: number): [string, number][] {
    const q0 = getQuality(base)
    const c = Math.min(Math.max(chance, 0), 1)
    if (!q0.next || !FD.qualities[q0.next] || c <= 0) return [[q0.name, 1]]
    let p = Math.min(1, c * (q0.next_probability ?? 0))
    const out: [string, number][] = [[q0.name, 1 - p]]
    let cur: IQuality | undefined = FD.qualities[q0.next]
    const seen = new Set<string>([q0.name])
    while (cur && !seen.has(cur.name)) {
        seen.add(cur.name)
        const next = cur.next ? FD.qualities[cur.next] : undefined
        const chain = next
            ? (cur.chain_probability ?? Math.min(1, (cur.next_probability ?? 0) * 0.1))
            : 0
        out.push([cur.name, p * (1 - chain)])
        p *= chain
        cur = next
    }
    return out.filter(x => x[1] > 0)
}

/** Moves a quality `change` steps (and keeps it within min..max) */
function shiftQuality(name: string, change = 0, min?: string, max?: string): string {
    const order = qualityList()
    const idx = qualityIndex()
    let i = (idx.get(name) ?? 0) + change
    if (min !== undefined && idx.has(min)) i = Math.max(i, idx.get(min))
    if (max !== undefined && idx.has(max)) i = Math.min(i, idx.get(max))
    i = Math.min(Math.max(i, 0), order.length - 1)
    return order[i]?.name ?? name
}

// ---- Geometry ----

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

/** Entities of the list that touch `e` side by side (same size, aligned): reactor neighbours */
function neighbours(e: Entity, list: Entity[]): number {
    const { x, y } = e.position
    return list.filter(
        o =>
            o !== e &&
            ((Math.abs(o.position.x - x) === e.size.x && o.position.y === y) ||
                (Math.abs(o.position.y - y) === e.size.y && o.position.x === x))
    ).length
}

type Amounts = [name: string, rate: number, quality?: string][]

interface IBeacon {
    entity: Entity
    area: IBox
    modules: { name: string; fx: IEffects }[]
    /** Distribution effectivity, with quality */
    eff: number
    profile: number[]
}

/** The beacons among `entities`: their area and the effects of their modules */
function beaconsOf(entities: Entity[]): IBeacon[] {
    return entities
        .filter(e => e.type === 'beacon')
        .map(b => {
            const data = b.entityData as any
            const q = getQuality(b.quality)
            const qualities = b.moduleQualities
            const modules = b.modules
                .map((m, i) => (m ? { name: m, fx: moduleEffects(m, qualities[i]) } : undefined))
                .filter(Boolean)
            const eff =
                (data.distribution_effectivity ?? 0.5) +
                (data.distribution_effectivity_bonus_per_quality_level ?? 0) * q.level
            const supply =
                (data.supply_area_distance ?? 3) +
                (data.quality_affects_supply_area_distance ? q.level : 0)
            return {
                entity: b,
                area: boxOf(b, Math.min(supply, 64)),
                modules,
                eff,
                profile: (data.profile as number[] | undefined) ?? [1],
            }
        })
}

/** Effects on a machine: its own (base effect), modules and beacons, with the game's limits */
function effectsWith(e: Entity, beacons: IBeacon[], recipe?: string, research = 0): IEffects {
    const data = e.entityData as any
    const receiver = data.effect_receiver ?? {}
    const fx = noEffects()
    const r = recipe ? FD.recipes[recipe] : undefined
    const base = receiver.base_effect ?? {}
    for (const k of EFFECTS) fx[k] += base[k] ?? 0
    if (receiver.uses_module_effects !== false) {
        const qualities = e.moduleQualities
        e.modules.forEach((m, i) => {
            if (!m) return
            const mfx = moduleEffects(m, qualities[i])
            for (const k of EFFECTS) fx[k] += mfx[k]
        })
    }
    if (receiver.uses_beacon_effects !== false && beacons.length) {
        const box = boxOf(e)
        const near = beacons.filter(b => b.entity !== e && overlaps(b.area, box))
        if (near.length) {
            const p = near[0].profile
            const factor = p[Math.min(near.length, p.length) - 1]
            for (const b of near) {
                for (const m of b.modules) {
                    for (const k of EFFECTS) fx[k] += m.fx[k] * b.eff * factor
                }
            }
        }
    }
    // Effects the machine or the recipe doesn't allow don't apply
    const allowed: string[] | undefined = data.allowed_effects
        ? [].concat(data.allowed_effects)
        : undefined
    for (const k of EFFECTS) {
        if (allowed && !allowed.includes(k)) fx[k] = 0
        if (r) {
            const allow =
                k === 'productivity' ? !!r.allow_productivity : (r as any)[`allow_${k}`] !== false
            if (!allow) fx[k] = 0
        }
    }
    // Limits of the game
    const limit = (k: EffectName, low: number, high = 1000): void => {
        const l = receiver[`${k}_limits`] ?? {}
        fx[k] = Math.min(Math.max(fx[k], l.low ?? low), l.high ?? high)
    }
    limit('speed', -0.8)
    limit('consumption', -0.8)
    limit('pollution', -0.8)
    limit('productivity', -0.8)
    limit('quality', 0)
    // Research adds productivity after the limits; then it can't be negative
    fx.productivity = Math.max(fx.productivity + research, 0)
    if (r) fx.productivity = Math.min(fx.productivity, r.maximum_productivity ?? 3)
    return fx
}

/**
 * Crafting speed, effects and power of a crafting machine, with its quality, modules and the
 * beacons among `entities`, as Rates counts them
 */
export function craftingInfo(
    e: Entity,
    entities: Entity[]
): { speed: number; effects: IEffects; watts: number } {
    const data = e.entityData as any
    const q = getQuality(e.quality)
    const fx = effectsWith(e, beaconsOf(entities), e.recipe || data.fixed_recipe)
    const speedMult =
        data.crafting_speed_quality_multiplier?.[q.name] ??
        qualityMultiplier(q, 'crafting_machine_speed_multiplier')
    const energyMult = data.quality_affects_energy_usage
        ? (data.energy_usage_quality_multiplier?.[q.name] ??
          (q as { crafting_machine_energy_usage_multiplier?: number })
              .crafting_machine_energy_usage_multiplier ??
          1)
        : 1
    return {
        speed: (data.crafting_speed ?? 1) * speedMult * (1 + fx.speed),
        effects: fx,
        watts: parseEnergy(data.energy_usage) * energyMult * (1 + fx.consumption),
    }
}

export function calculateRates(
    entities: Entity[],
    options: IRateOptions = DEFAULT_RATE_OPTIONS
): IRateResult {
    options = { ...DEFAULT_RATE_OPTIONS, ...options }
    const flows = new Map<string, IRateFlow>()
    const powerUsers = new Map<string, IPowerSource>()
    const powerMakers = new Map<string, IPowerSource>()
    const uses: IRateResult['uses'] = {
        furnaceRecipe: false,
        recycleItem: false,
        ore: false,
        fluidResource: false,
        oilYield: false,
        fuel: false,
        plant: false,
    }
    const notes = new Set<string>()
    let heatMade = 0
    let machineCount = 0
    const normal = (q?: string): string | undefined => (q && q !== 'normal' ? q : undefined)

    const flow = (name: string, quality?: string): IRateFlow => {
        const kind = isFluid(name) ? 'fluid' : 'item'
        const q = kind === 'fluid' ? undefined : normal(quality)
        const key = q ? `${name}@${q}` : name
        let f = flows.get(key)
        if (!f) {
            f = { name, kind, produced: 0, consumed: 0, producers: [], consumers: [] }
            if (q) f.quality = q
            flows.set(key, f)
        }
        return f
    }
    /** One machine (`e`, running `recipe`) makes and uses these, per second */
    const machine = (e: Entity, recipe: string | undefined, made: Amounts, used: Amounts): void => {
        machineCount += 1
        const quality = normal(e.quality)
        const add = (list: IRateSource[], rate: number): void => {
            let s = list.find(
                s => s.entity === e.name && s.recipe === recipe && s.quality === quality
            )
            if (!s) {
                s = { entity: e.name, recipe, count: 0, rate: 0 }
                if (quality) s.quality = quality
                list.push(s)
            }
            s.count += 1
            s.rate += rate
        }
        // Each list counts a machine once per flow, even when it makes several qualities
        const seen = new Set<IRateSource[]>()
        const addOnce = (list: IRateSource[], rate: number): void => {
            if (seen.has(list)) {
                const s = list.find(
                    s => s.entity === e.name && s.recipe === recipe && s.quality === quality
                )
                s.rate += rate
            } else {
                seen.add(list)
                add(list, rate)
            }
        }
        for (const [name, rate, q] of made) {
            if (!(rate > 0)) continue
            const f = flow(name, q)
            f.produced += rate
            addOnce(f.producers, rate)
        }
        for (const [name, rate, q] of used) {
            if (!(rate > 0)) continue
            const f = flow(name, q)
            f.consumed += rate
            addOnce(f.consumers, rate)
        }
    }
    const power = (
        map: Map<string, IPowerSource>,
        e: Entity | string,
        watts: number,
        quality?: string
    ): void => {
        if (watts <= 0) return
        const entity = typeof e === 'string' ? e : e.name
        const q = normal(typeof e === 'string' ? quality : e.quality)
        const key = q ? `${entity}@${q}` : entity
        let p = map.get(key)
        if (!p) {
            p = { entity, count: 0, watts: 0 }
            if (q) p.quality = q
            map.set(key, p)
        }
        p.count += 1
        p.watts += watts
    }

    const fuelValue = parseEnergy(FD.items[options.fuel]?.fuel_value) || 4e6
    /** Uses energy (W) from an energy source: electricity, or fuel for burners */
    const useEnergy = (
        e: Entity,
        watts: number,
        used: Amounts,
        made: Amounts,
        drain = 0,
        src = (e.entityData as any).energy_source as
            | { type: string; effectivity?: number; drain?: string; fuel_categories?: string[] }
            | undefined
    ): void => {
        if (!src) return
        if (src.type === 'electric') {
            power(powerUsers, e, watts + drain)
        } else if (src.type === 'burner') {
            const categories =
                src.fuel_categories ??
                ((src as { fuel_category?: string }).fuel_category
                    ? [(src as { fuel_category?: string }).fuel_category]
                    : ['chemical'])
            let fuel: string | undefined
            let value: number
            if (categories.includes('chemical')) {
                uses.fuel = true
                fuel = options.fuel
                value = fuelValue
            } else {
                fuel = categories.map(fuelOfCategory).find(Boolean)
                value = parseEnergy(FD.items[fuel]?.fuel_value)
            }
            if (!fuel || !value) return
            const rate = watts / (src.effectivity ?? 1) / value
            used.push([fuel, rate])
            const burnt = (FD.items[fuel] as { burnt_result?: string } | undefined)?.burnt_result
            if (burnt) made.push([burnt, rate])
        }
    }

    // ---- Beacons: their effect on each machine near them ----

    const beacons = beaconsOf(entities)
    for (const b of beacons) {
        const data = b.entity.entityData as any
        const q = getQuality(b.entity.quality)
        power(
            powerUsers,
            b.entity,
            parseEnergy(data.energy_usage) * (q.beacon_power_usage_multiplier ?? 1)
        )
    }

    const effectsOf = (e: Entity, recipe?: string, research = 0): IEffects =>
        effectsWith(e, beacons, recipe, research)

    /** Products of one craft, with productivity, split by quality */
    const products = (
        results: readonly any[],
        perSecond: number,
        prod: number,
        quality: string,
        qualityEffect: number,
        allowProductivity: boolean
    ): Amounts => {
        const made: Amounts = []
        const chances = qualityChances(quality, qualityEffect)
        for (const res of results ?? []) {
            const avg =
                res.amount ?? ((res.amount_min ?? 0) + (res.amount_max ?? res.amount_min ?? 0)) / 2
            const prob = productProbability(res)
            const ignored = Math.min(res.ignored_by_productivity ?? 0, avg)
            const extra: number = res.extra_count_fraction ?? 0
            const p = allowProductivity ? prod : 0
            const perCraft = prob * (avg + Math.max(avg - ignored, 0) * p) + extra * (1 + p)
            const rate = perCraft * perSecond
            if (res.type === 'fluid' || isFluid(res.name)) {
                made.push([res.name, rate])
            } else if (res.affected_by_quality === false) {
                made.push([
                    res.name,
                    rate,
                    shiftQuality(quality, res.quality_change, res.quality_min, res.quality_max),
                ])
            } else {
                for (const [q, chance] of chances) {
                    made.push([
                        res.name,
                        rate * chance,
                        shiftQuality(q, res.quality_change, res.quality_min, res.quality_max),
                    ])
                }
            }
        }
        return made
    }

    const steamHeatCapacity = parseEnergy(FD.fluids.steam?.heat_capacity) || 200
    const waterTemp = FD.fluids.water?.default_temperature ?? 15
    const reactors = entities.filter(e => e.type === 'reactor')
    const fusionReactors = entities.filter(e => e.type === 'fusion-reactor')
    // Plasma temperature: rises with the fusion reactors' neighbour bonus (generators use it)
    const plasma = FD.fluids['fusion-plasma']
    const plasmaHeat = parseEnergy(plasma?.heat_capacity) || 25
    let plasmaMade = 0
    let plasmaEnergy = 0

    // Fusion reactors first: generators burn the plasma they make
    const ordered = [...fusionReactors, ...entities.filter(e => e.type !== 'fusion-reactor')]

    for (const e of ordered) {
        const data = e.entityData as any
        const q = getQuality(e.quality)
        const qm = qualityMultiplier(q)
        switch (e.type) {
            case 'assembling-machine':
            case 'furnace':
            case 'rocket-silo': {
                const categories: string[] = data.crafting_categories ?? []
                let recipe = e.recipe || data.fixed_recipe
                if (!recipe && e.type === 'furnace') {
                    if (categories.includes('recycling')) {
                        const r = FD.recipes[`${options.recycleItem}-recycling`]
                        if (r) {
                            recipe = r.name
                            uses.recycleItem = true
                        }
                    }
                    const r = FD.recipes[options.furnaceRecipe]
                    if (!recipe && r && recipeCategories(r).some(c => categories.includes(c))) {
                        recipe = options.furnaceRecipe
                        uses.furnaceRecipe = true
                    }
                }
                const r = recipe ? FD.recipes[recipe] : undefined
                if (!r) {
                    notes.add('Machines without a recipe are not counted (only their power).')
                    useEnergy(e, parseEnergy(data.energy_usage), [], [], 0)
                    continue
                }
                const fx = effectsOf(e, recipe)
                const speedMult =
                    data.crafting_speed_quality_multiplier?.[q.name] ??
                    qualityMultiplier(q, 'crafting_machine_speed_multiplier')
                const crafts =
                    ((data.crafting_speed ?? 1) * speedMult * (1 + fx.speed)) /
                    (r.energy_required ?? 0.5)
                const canSetQuality = (r as { can_set_quality?: boolean }).can_set_quality !== false
                const recipeQuality = canSetQuality ? e.recipeQuality : 'normal'
                const made = products(
                    r.results,
                    crafts,
                    fx.productivity,
                    recipeQuality,
                    fx.quality,
                    !!r.allow_productivity
                )
                const used: Amounts = (r.ingredients ?? []).map((ing: any) => [
                    ing.name,
                    ing.amount * crafts,
                    ing.type === 'fluid' ? undefined : recipeQuality,
                ])
                const energyMult = data.quality_affects_energy_usage
                    ? (data.energy_usage_quality_multiplier?.[q.name] ??
                      (q as { crafting_machine_energy_usage_multiplier?: number })
                          .crafting_machine_energy_usage_multiplier ??
                      1)
                    : 1
                const usage = parseEnergy(data.energy_usage) * energyMult
                const watts = usage * (1 + fx.consumption)
                const drain = data.energy_source?.drain
                    ? parseEnergy(data.energy_source.drain)
                    : usage / 30
                useEnergy(e, watts, used, made, drain)
                machine(e, recipe, made, used)
                break
            }
            case 'mining-drill': {
                const categories: string[] = data.resource_categories ?? ['basic-solid']
                const fluidRes = resourceData(options.fluidResource) ?? resourceData('crude-oil')
                const solidRes = resourceData(options.ore) ?? resourceData('iron-ore')
                const fluidField = categories.includes('basic-fluid')
                const resName = fluidField ? options.fluidResource : options.ore
                const res = fluidField ? fluidRes : solidRes
                const fx = effectsOf(e, undefined, options.miningProductivity / 100)
                const made: Amounts = []
                const used: Amounts = []
                if (fluidField) {
                    uses.fluidResource = true
                    uses.oilYield = true
                } else {
                    uses.ore = true
                }
                const canMine =
                    res &&
                    categories.includes(res.category) &&
                    (!res.required_fluid || !!data.input_fluid_box)
                if (!canMine) {
                    notes.add(`${label(e.name)} can't mine ${label(resName)}.`)
                } else {
                    // Mining cycles per second; quality of drills doesn't change their speed
                    const cycles =
                        ((data.mining_speed ?? 1) * (1 + fx.speed)) / (res.mining_time || 1)
                    const yieldMult = fluidField ? options.oilYield / 100 : 1
                    const prod = 1 + fx.productivity
                    const chances = qualityChances('normal', fx.quality)
                    for (const out of res.results) {
                        const rate =
                            (out.amount ?? 1) * productProbability(out) * cycles * yieldMult * prod
                        if (out.type === 'fluid') made.push([out.name, rate])
                        else for (const [qn, c] of chances) made.push([out.name, rate * c, qn])
                    }
                    // Fluid is used per mining cycle (fluid_amount is per 10 cycles); not by
                    // productivity
                    if (res.required_fluid) {
                        used.push([res.required_fluid, (cycles * res.fluid_amount) / 10])
                    }
                }
                useEnergy(e, parseEnergy(data.energy_usage) * (1 + fx.consumption), used, made)
                machine(e, canMine ? resName : undefined, made, used)
                break
            }
            case 'offshore-pump': {
                // pumping_speed is per tick
                machine(e, undefined, [['water', (data.pumping_speed ?? 20) * 60]], [])
                if (data.energy_source?.type === 'electric' && data.energy_usage) {
                    power(powerUsers, e, parseEnergy(data.energy_usage))
                }
                break
            }
            case 'boiler': {
                // Quality: +30% output per level, and the same more consumption
                const watts = parseEnergy(data.energy_consumption) * qm
                const target = data.target_temperature ?? 165
                const steam = watts / (steamHeatCapacity * (target - waterTemp))
                const used: Amounts = [['water', steam]]
                const made: Amounts = [['steam', steam]]
                // Heat exchangers take heat from reactors instead of fuel
                if (data.energy_source?.type === 'burner') useEnergy(e, watts, used, made)
                machine(e, undefined, made, used)
                break
            }
            case 'generator': {
                const steam = (data.fluid_usage_per_tick ?? 0.5) * 60 * qm
                const maxTemp = data.maximum_temperature ?? 165
                power(
                    powerMakers,
                    e,
                    steam * steamHeatCapacity * (maxTemp - waterTemp) * (data.effectivity ?? 1)
                )
                machine(e, undefined, [], [['steam', steam]])
                break
            }
            case 'solar-panel':
                power(powerMakers, e, parseEnergy(data.production) * qm)
                break
            case 'reactor': {
                // Nuclear reactors and heating towers
                const watts = parseEnergy(data.consumption) * qm
                const n = neighbours(
                    e,
                    reactors.filter(o => o.name === e.name)
                )
                heatMade += watts * (1 + (data.neighbour_bonus ?? 1) * n)
                const used: Amounts = []
                const made: Amounts = []
                useEnergy(e, watts, used, made)
                machine(e, undefined, made, used)
                break
            }
            case 'fusion-reactor': {
                // Makes plasma from cold fluoroketone, fusion power cells and electricity. The
                // neighbour bonus makes hotter plasma (more energy), not more of it.
                const fluid = (data.max_fluid_usage ?? 4 / 60) * 60 * qm
                const n = neighbours(e, fusionReactors)
                const temp =
                    (plasma?.default_temperature ?? 1e6) * (1 + (data.neighbour_bonus ?? 1) * n)
                const watts = fluid * plasmaHeat * (plasma?.default_temperature ?? 1e6)
                plasmaMade += fluid
                plasmaEnergy += fluid * plasmaHeat * temp
                const input = data.input_fluid_box?.filter ?? 'fluoroketone-cold'
                const output = data.output_fluid_box?.filter ?? 'fusion-plasma'
                const used: Amounts = [[input, fluid]]
                const made: Amounts = [[output, fluid]]
                if (data.burner) useEnergy(e, watts, used, made, 0, data.burner)
                power(powerUsers, e, parseEnergy(data.power_input))
                machine(e, undefined, made, used)
                break
            }
            case 'fusion-generator': {
                // Up to its power limit; hotter plasma (neighbour bonus) means less of it
                const max = parseEnergy(data.energy_source?.output_flow_limit) * qm
                const fluidMax = (data.max_fluid_usage ?? 2 / 60) * 60 * qm
                const perUnit = plasmaMade
                    ? plasmaEnergy / plasmaMade
                    : plasmaHeat * (plasma?.default_temperature ?? 1e6)
                const fluid = Math.min(fluidMax, max / perUnit)
                power(powerMakers, e, fluid * perUnit * (data.effectivity ?? 1))
                const input = data.input_fluid_box?.filter ?? 'fusion-plasma'
                const output = data.output_fluid_box?.filter ?? 'fluoroketone-hot'
                machine(e, undefined, [[output, fluid]], [[input, fluid]])
                break
            }
            case 'thruster': {
                // At full thrust (fluid usage is per tick); quality: +30% per level
                const perf = data.max_performance ?? { fluid_usage: 2 }
                const rate = (perf.fluid_usage ?? 2) * 60 * qm
                const fuel = data.fuel_fluid_box?.filter ?? 'thruster-fuel'
                const oxidizer = data.oxidizer_fluid_box?.filter ?? 'thruster-oxidizer'
                notes.add('Thrusters: at full thrust (their tanks full).')
                machine(
                    e,
                    undefined,
                    [],
                    [
                        [fuel, rate],
                        [oxidizer, rate],
                    ]
                )
                break
            }
            case 'agricultural-tower': {
                uses.plant = true
                const plant = FD.plants?.[options.plant] ?? FD.plants?.['yumako-tree']
                if (!plant?.seed) break
                // Every 3×3 spot around the tower planted; they grow at the same speed
                const r = data.radius ?? 3
                const spots = (2 * r + 1) ** 2 - 1
                const perSecond = spots / (plant.growth_ticks / 60)
                notes.add(
                    `Agricultural towers: all ${spots} spots planted and harvested as soon as they are grown.`
                )
                const made: Amounts = plant.results.map(x => [x.name, (x.amount ?? 1) * perSecond])
                const used: Amounts = [[plant.seed, perSecond]]
                useEnergy(e, parseEnergy(data.energy_usage), used, made)
                machine(e, options.plant, made, used)
                break
            }
            case 'lab': {
                notes.add(
                    'Labs: science packs depend on the research, only their power is counted.'
                )
                const fx = effectsOf(e)
                useEnergy(e, parseEnergy(data.energy_usage) * (1 + fx.consumption), [], [])
                break
            }
            case 'asteroid-collector':
                notes.add(
                    'Asteroid collectors: what they collect depends on the asteroids, not counted.'
                )
                if (data.energy_usage) power(powerUsers, e, parseEnergy(data.energy_usage))
                break
            case 'lightning-attractor':
                notes.add(
                    'Lightning rods and collectors: their power depends on the storms, not counted.'
                )
                break
            case 'beacon':
                break
            case 'inserter':
                notes.add('Inserters: their power depends on how busy they are, not counted.')
                break
            default: {
                // Other powered entities (pumps, radars, lamps, roboports...)
                if (data.energy_source?.type === 'electric' && data.energy_usage) {
                    useEnergy(e, parseEnergy(data.energy_usage), [], [])
                }
            }
        }
    }

    if (beacons.length) notes.add('Beacons outside the selection are not counted.')
    if (entities.some(e => hasModuleFunctionality(e.entityData)))
        notes.add('Research bonuses (other than mining productivity) are not counted.')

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
