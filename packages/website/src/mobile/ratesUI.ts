import {
    DEFAULT_RATE_OPTIONS,
    IRateFlow,
    IRateOptions,
    IRateResult,
    IRateSource,
    FD,
    chemicalFuels,
    fluidResources,
    furnaceRecipes,
    plants,
    recyclableItems,
    solidResources,
} from '@fbe/editor'
import type { Editor } from '@fbe/editor'
import { icons } from './icons'

/**
 * The Rates screen: what the selected machines make and use, like the Rate Calculator mod.
 */

const OPTIONS_KEY = 'rateOptions'
const UNIT_KEY = 'rateUnit'

interface IUnit {
    id: string
    label: string
    /** Multiplies a per-second rate */
    factor: number
    suffix: string
    /** Belt units apply to items only; fluids stay per second */
    belt?: boolean
}
const UNITS: IUnit[] = [
    { id: 's', label: '/s', factor: 1, suffix: '/s' },
    { id: 'min', label: '/min', factor: 60, suffix: '/min' },
    { id: 'h', label: '/h', factor: 3600, suffix: '/h' },
    { id: 'yellow', label: 'Yellow belts', factor: 1 / 15, suffix: ' belts', belt: true },
    { id: 'red', label: 'Red belts', factor: 1 / 30, suffix: ' belts', belt: true },
    { id: 'blue', label: 'Blue belts', factor: 1 / 45, suffix: ' belts', belt: true },
    { id: 'turbo', label: 'Turbo belts', factor: 1 / 60, suffix: ' belts', belt: true },
]
/** Turbo belts are Space Age */
const unitsNow = (): IUnit[] =>
    UNITS.filter(u => u.id !== 'turbo' || !!FD.entities['turbo-transport-belt'])

const TEMPLATE = `
<section class="m-sheet m-rates" id="m-rates" hidden role="dialog" aria-labelledby="m-rates-title">
    <div class="m-sheet-head">
        <h2 id="m-rates-title">Rates</h2>
        <button type="button" class="m-btn" data-act="close-sheet" aria-label="Close" title="Close">${icons.close}</button>
    </div>
    <div class="m-rates-sub" id="m-rates-sub"></div>
    <div class="m-rates-units" id="m-rates-units" role="radiogroup" aria-label="Unit"></div>
    <div class="m-rates-body" id="m-rates-body"></div>
</section>
`

const escapeHtml = (s: string): string => s.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`)

/** A rate with a sensible number of digits */
function num(v: number): string {
    const a = Math.abs(v)
    if (a === 0) return '0'
    if (a < 0.01) return v.toPrecision(2)
    if (a < 10) return v.toFixed(2).replace(/\.?0+$/, '')
    if (a < 100) return v.toFixed(1).replace(/\.0$/, '')
    return Math.round(v).toLocaleString('en-US')
}

function watts(w: number): string {
    const units = ['W', 'kW', 'MW', 'GW', 'TW']
    let i = 0
    while (Math.abs(w) >= 1000 && i < units.length - 1) {
        w /= 1000
        i++
    }
    return `${num(w)} ${units[i]}`
}

export interface IRatesUI {
    open(): void
}

export function initRatesUI(
    root: HTMLElement,
    editor: Editor,
    showSheet: (el: HTMLElement) => void
): IRatesUI {
    const container = document.createElement('div')
    container.innerHTML = TEMPLATE
    root.append(...container.children)

    const sheet = document.getElementById('m-rates')
    const sub = document.getElementById('m-rates-sub')
    const unitsEl = document.getElementById('m-rates-units')
    const body = document.getElementById('m-rates-body')

    const loadOptions = (): IRateOptions => {
        try {
            return { ...DEFAULT_RATE_OPTIONS, ...JSON.parse(localStorage.getItem(OPTIONS_KEY)) }
        } catch {
            return { ...DEFAULT_RATE_OPTIONS }
        }
    }
    let options = loadOptions()
    let unit = UNITS.find(u => u.id === localStorage.getItem(UNIT_KEY)) ?? UNITS[1]
    let result: IRateResult | undefined
    /** Rows whose machines are shown */
    const open = new Set<string>()

    const L = (name: string): string => escapeHtml(editor.label(name))
    const icon = (name: string): string =>
        `<img class="m-rates-icon" data-icon="${escapeHtml(name)}" alt="" width="28" height="28" />`

    const rate = (f: { kind: string }, perSecond: number): string => {
        const u = f.kind === 'fluid' && unit.belt ? UNITS[0] : unit
        return `${num(perSecond * u.factor)}${u.suffix}`
    }

    /** A small tag with the quality's colour (nothing for normal) */
    const quality = (name?: string): string => {
        if (!name || name === 'normal') return ''
        const q = FD.qualities[name]
        const [r, g, b] = (q?.color ?? [0.7, 0.7, 0.7]).map(v => Math.round(v * 255))
        return ` <span class="m-quality" style="--q: rgb(${r},${g},${b})">${escapeHtml(q?.localised_name ?? name)}</span>`
    }

    const machines = (list: IRateSource[]): string =>
        list
            .map(
                s =>
                    `${s.count} × ${L(s.entity)}${s.quality ? ` (${escapeHtml(FD.qualities[s.quality]?.localised_name ?? s.quality)})` : ''}`
            )
            .slice(0, 2)
            .join(', ') + (list.length > 2 ? ', …' : '')

    const sourceRows = (f: IRateFlow, list: IRateSource[], sign: string): string =>
        list
            .sort((a, b) => b.rate - a.rate)
            .map(
                s =>
                    `<div class="m-rates-source">${icon(s.entity)}<span>${s.count} × ${L(s.entity)}${quality(s.quality)}` +
                    `${s.recipe && s.recipe !== f.name ? ` <small>(${L(s.recipe)})</small>` : ''}</span>` +
                    `<b>${sign}${rate(f, s.rate)}</b></div>`
            )
            .join('')

    const flowRow = (f: IRateFlow, section: 'out' | 'in' | 'mid'): string => {
        const net = f.produced - f.consumed
        let value: string
        let detail: string
        let cls = ''
        if (section === 'out') {
            value = `+${rate(f, f.produced)}`
            detail = machines(f.producers)
        } else if (section === 'in') {
            value = `−${rate(f, f.consumed)}`
            detail = `used by ${machines(f.consumers)}`
        } else {
            const balanced = Math.abs(net) <= Math.max(f.produced, f.consumed) * 1e-6
            value = balanced ? '±0' : `${net > 0 ? '+' : '−'}${rate(f, Math.abs(net))}`
            cls = balanced ? '' : net > 0 ? ' m-surplus' : ' m-deficit'
            detail = `made ${rate(f, f.produced)} · used ${rate(f, f.consumed)}`
            if (!balanced && net < 0) {
                // How many more of the main producer would cover it
                const main = [...f.producers].sort((a, b) => b.rate - a.rate)[0]
                const per = main.rate / main.count
                if (per > 0) detail += ` · <b>${num(-net / per)} more ${L(main.entity)}</b>`
            }
        }
        const key = `${section}:${f.name}@${f.quality ?? 'normal'}`
        const expanded = open.has(key)
        return (
            `<div class="m-rates-row${expanded ? ' m-open' : ''}" data-row="${escapeHtml(key)}">` +
            `<button type="button" class="m-rates-main">${icon(f.name)}` +
            `<span class="m-rates-name"><span>${L(f.name)}${quality(f.quality)}</span><small>${detail}</small></span>` +
            `<span class="m-rates-value${cls}">${value}</span></button>` +
            (expanded
                ? `<div class="m-rates-sources">` +
                  (f.producers.length ? `<h4>Made by</h4>${sourceRows(f, f.producers, '+')}` : '') +
                  (f.consumers.length ? `<h4>Used by</h4>${sourceRows(f, f.consumers, '−')}` : '') +
                  `</div>`
                : '') +
            `</div>`
        )
    }

    const section = (title: string, flows: IRateFlow[], kind: 'out' | 'in' | 'mid'): string =>
        flows.length ? `<h3>${title}</h3>` + flows.map(f => flowRow(f, kind)).join('') : ''

    const select = (id: keyof IRateOptions, label: string, values: string[]): string =>
        `<label class="m-rates-opt"><span>${label}</span><select data-opt="${id}">` +
        values
            .map(
                v =>
                    `<option value="${escapeHtml(v)}"${options[id] === v ? ' selected' : ''}>${L(v)}</option>`
            )
            .join('') +
        `</select></label>`
    const number = (id: keyof IRateOptions, label: string, suffix: string): string =>
        `<label class="m-rates-opt"><span>${label}</span><span><input type="number" inputmode="decimal" min="0" step="10" data-opt="${id}" value="${options[id]}" /> ${suffix}</span></label>`

    const render = (): void => {
        result = editor.rates(options)
        const r = result
        const scope = editor.getState().areaSelectionCount > 0 ? 'Selection' : 'Whole blueprint'

        if (!unitsNow().includes(unit)) unit = UNITS[1]
        unitsEl.innerHTML = unitsNow()
            .map(
                u =>
                    `<button type="button" role="radio" aria-checked="${u === unit}" class="m-chip${u === unit ? ' m-active' : ''}" data-unit="${u.id}">${u.label}</button>`
            )
            .join('')

        const byRate = (a: IRateFlow, b: IRateFlow): number =>
            Math.max(b.produced, b.consumed) - Math.max(a.produced, a.consumed)
        const outs = r.flows.filter(f => f.produced > 0 && f.consumed === 0).sort(byRate)
        const ins = r.flows.filter(f => f.consumed > 0 && f.produced === 0).sort(byRate)
        const mids = r.flows.filter(f => f.produced > 0 && f.consumed > 0).sort(byRate)

        const powerParts = [`uses ${watts(r.powerUse)}`]
        if (r.powerMade) powerParts.push(`makes ${watts(r.powerMade)}`)
        if (r.heatMade) powerParts.push(`heat ${watts(r.heatMade)}`)
        sub.innerHTML = `${scope} · ${r.machineCount} machine${r.machineCount === 1 ? '' : 's'} · ${powerParts.join(' · ')}`

        const opts: string[] = []
        if (r.uses.furnaceRecipe)
            opts.push(select('furnaceRecipe', 'Furnaces make', furnaceRecipes()))
        if (r.uses.recycleItem)
            opts.push(select('recycleItem', 'Recyclers recycle', recyclableItems()))
        if (r.uses.ore) opts.push(select('ore', 'Drills mine', solidResources()))
        if (r.uses.fluidResource && fluidResources().length > 1)
            opts.push(select('fluidResource', 'Pumpjacks pump', fluidResources()))
        if (r.uses.oilYield) opts.push(number('oilYield', 'Field yield', '%'))
        if (r.uses.plant && plants().length) opts.push(select('plant', 'Towers grow', plants()))
        if (r.uses.ore || r.uses.oilYield)
            opts.push(number('miningProductivity', 'Mining productivity research', '%'))
        if (r.uses.fuel) opts.push(select('fuel', 'Burner fuel', chemicalFuels()))

        const power = (
            title: string,
            list: { entity: string; quality?: string; count: number; watts: number }[]
        ): string =>
            list
                .map(
                    p =>
                        `<div class="m-rates-source">${icon(p.entity)}<span>${p.count} × ${L(p.entity)}${quality(p.quality)}</span><b>${watts(p.watts)}</b></div>`
                )
                .join('')
                .replace(/^/, list.length ? `<h4>${title}</h4>` : '')

        const empty = !r.flows.length && !r.powerUse && !r.powerMade
        body.innerHTML = empty
            ? '<p class="m-lib-empty">Nothing here makes or uses anything. Select machines, drills, boilers or power plants.</p>'
            : section('Products', outs, 'out') +
              section('Intermediates', mids, 'mid') +
              section('Ingredients', ins, 'in') +
              (r.powerUse || r.powerMade
                  ? `<h3>Electricity</h3><div class="m-rates-power">` +
                    power('Used', r.powerUsers) +
                    power('Made', r.powerMakers) +
                    `</div>`
                  : '') +
              (opts.length
                  ? `<h3>Not in the blueprint</h3><div class="m-rates-opts">${opts.join('')}</div>`
                  : '') +
              `<ul class="m-rates-notes"><li>Rates are for all machines running at full speed.</li>` +
              r.notes.map(n => `<li>${escapeHtml(n)}</li>`).join('') +
              `</ul>`

        for (const img of body.querySelectorAll<HTMLImageElement>('img[data-icon]')) {
            editor.iconURL(img.dataset.icon).then(url => {
                if (url) img.src = url
                else img.style.visibility = 'hidden'
            })
        }
    }

    sheet.addEventListener('click', e => {
        const target = e.target as HTMLElement
        const u = target.closest<HTMLElement>('[data-unit]')
        if (u) {
            unit = unitsNow().find(x => x.id === u.dataset.unit) ?? unit
            localStorage.setItem(UNIT_KEY, unit.id)
            render()
            return
        }
        const row = target.closest<HTMLElement>('.m-rates-main')?.parentElement
        if (row?.dataset.row) {
            const key = row.dataset.row
            if (open.has(key)) open.delete(key)
            else open.add(key)
            render()
        }
    })
    sheet.addEventListener('change', e => {
        const el = e.target as HTMLInputElement | HTMLSelectElement
        const id = el.dataset.opt as keyof IRateOptions
        if (!id) return
        const value = el instanceof HTMLInputElement ? Math.max(0, Number(el.value) || 0) : el.value
        options = { ...options, [id]: value }
        localStorage.setItem(OPTIONS_KEY, JSON.stringify(options))
        render()
    })

    return {
        open() {
            open.clear()
            render()
            showSheet(sheet)
            sheet.scrollTop = 0
        },
    }
}
