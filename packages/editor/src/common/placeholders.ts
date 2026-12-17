import { Texture } from 'pixi.js'
import FD, { getEntitySize, getPossibleRotations } from '../core/factorioData'

/**
 * Wube doesn't publish the graphics of Space Age (and of icons that the base game data doesn't
 * have), so the editor draws stand-ins: buildings are boxes of their size with their name and
 * direction, icons are tiles with the initials of the name.
 *
 * Their file names are made up and start with `__fbe__/`:
 * - `__fbe__/placeholder/<name>.png`: an icon (set by scripts/gamedata/convert.py)
 * - `__fbe__/entity/<name>/<direction>.png`: a building (see spriteDataBuilder)
 */

export const PLACEHOLDER_PREFIX = '__fbe__/'
/** Pixels per tile of building placeholders (drawn at scale 0.5, like the game's HR sprites) */
export const PLACEHOLDER_TILE_PX = 64

export function isPlaceholderFile(path: string): boolean {
    return path.startsWith(PLACEHOLDER_PREFIX)
}

export function entityPlaceholderFile(name: string, direction: number): string {
    return `${PLACEHOLDER_PREFIX}entity/${name}/${direction}.png`
}

function labelOf(name: string): string {
    const p =
        FD.items[name] ||
        FD.fluids[name] ||
        FD.recipes[name] ||
        FD.signals[name] ||
        FD.entities[name] ||
        FD.qualities[name] ||
        FD.inventoryLayout?.find(g => g.name === name)
    const label = (p as { localised_name?: unknown } | undefined)?.localised_name
    return typeof label === 'string' && label ? label : name.replace(/-/g, ' ')
}

/** "Turbo transport belt" -> "TTB", "Foundry" -> "Fo", "Quality module 3" -> "QM3" */
function initials(label: string): string {
    const words = label.split(/[\s-]+/).filter(Boolean)
    if (words.length === 1) return words[0].slice(0, 2)
    return words
        .map(w => (/^\d+$/.test(w) ? w : w[0].toUpperCase()))
        .join('')
        .slice(0, 4)
}

/** A colour that stays the same for a name (the hue comes from the name) */
function hue(name: string): number {
    let h = 0
    for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0
    return h % 360
}

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
    const c = document.createElement('canvas')
    c.width = w
    c.height = h
    return [c, c.getContext('2d')]
}

function roundRect(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    r: number
): void {
    ctx.beginPath()
    ctx.moveTo(x + r, y)
    ctx.arcTo(x + w, y, x + w, y + h, r)
    ctx.arcTo(x + w, y + h, x, y + h, r)
    ctx.arcTo(x, y + h, x, y, r)
    ctx.arcTo(x, y, x + w, y, r)
    ctx.closePath()
}

/** Splits text into lines that fit `width` with the context's font */
function wrap(ctx: CanvasRenderingContext2D, text: string, width: number): string[] {
    const lines: string[] = []
    let line = ''
    for (const word of text.split(' ')) {
        const next = line ? `${line} ${word}` : word
        if (line && ctx.measureText(next).width > width) {
            lines.push(line)
            line = word
        } else {
            line = next
        }
    }
    if (line) lines.push(line)
    return lines
}

function drawIcon(name: string): HTMLCanvasElement {
    const S = 64
    const [c, ctx] = canvas(S, S)
    const q = FD.qualities[name]
    if (q) {
        // Qualities: a diamond in their colour
        const [r, g, b] = q.color.map(v => Math.round(v * 255))
        ctx.fillStyle = `rgb(${r},${g},${b})`
        ctx.beginPath()
        ctx.moveTo(S / 2, 4)
        ctx.lineTo(S - 4, S / 2)
        ctx.lineTo(S / 2, S - 4)
        ctx.lineTo(4, S / 2)
        ctx.closePath()
        ctx.fill()
        ctx.lineWidth = 3
        ctx.strokeStyle = 'rgba(0,0,0,0.6)'
        ctx.stroke()
        return c
    }
    const h = hue(name)
    roundRect(ctx, 3, 3, S - 6, S - 6, 10)
    ctx.fillStyle = `hsl(${h}, 35%, 28%)`
    ctx.fill()
    ctx.lineWidth = 4
    ctx.strokeStyle = `hsl(${h}, 70%, 62%)`
    ctx.stroke()
    const text = initials(labelOf(name))
    ctx.fillStyle = '#fff'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    const size = text.length <= 2 ? 30 : text.length === 3 ? 23 : 18
    ctx.font = `bold ${size}px sans-serif`
    ctx.fillText(text, S / 2, S / 2 + 2)
    return c
}

function drawEntity(name: string, direction: number): HTMLCanvasElement {
    const e = FD.entities[name]
    const rotations = getPossibleRotations(e)
    const size = getEntitySize(e, rotations.includes(direction) ? direction : 0)
    const T = PLACEHOLDER_TILE_PX
    const W = size.x * T
    const H = size.y * T
    const [c, ctx] = canvas(W, H)
    const h = hue(name)
    const pad = 4

    roundRect(ctx, pad, pad, W - pad * 2, H - pad * 2, Math.min(16, W / 6))
    ctx.fillStyle = `hsla(${h}, 30%, 22%, 0.92)`
    ctx.fill()
    // Hatching, so it reads as "not the real graphics"
    ctx.save()
    ctx.clip()
    ctx.strokeStyle = `hsla(${h}, 50%, 50%, 0.18)`
    ctx.lineWidth = 6
    for (let x = -H; x < W; x += 24) {
        ctx.beginPath()
        ctx.moveTo(x, H)
        ctx.lineTo(x + H, 0)
        ctx.stroke()
    }
    ctx.restore()
    roundRect(ctx, pad, pad, W - pad * 2, H - pad * 2, Math.min(16, W / 6))
    ctx.lineWidth = 5
    ctx.strokeStyle = `hsl(${h}, 75%, 60%)`
    ctx.stroke()

    // Direction: an arrow on the side it faces
    if (rotations.length > 1) {
        ctx.save()
        ctx.translate(W / 2, H / 2)
        ctx.rotate((direction / 16) * Math.PI * 2)
        const a = Math.min(W, H) / 2 - pad - 4
        const s = Math.max(8, Math.min(18, a / 3))
        ctx.fillStyle = `hsl(${h}, 80%, 70%)`
        ctx.beginPath()
        ctx.moveTo(0, -a)
        ctx.lineTo(s, -a + s * 1.2)
        ctx.lineTo(-s, -a + s * 1.2)
        ctx.closePath()
        ctx.fill()
        ctx.restore()
    }

    // Name: the whole name if it fits, else the initials
    const label = labelOf(name)
    ctx.fillStyle = '#fff'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.shadowColor = 'rgba(0,0,0,0.8)'
    ctx.shadowBlur = 4
    const maxW = W - 28
    if (size.x >= 2 && size.y >= 2) {
        let font = Math.min(28, Math.round(Math.min(W, H) / 5))
        let lines: string[]
        for (;;) {
            ctx.font = `bold ${font}px sans-serif`
            lines = wrap(ctx, label, maxW)
            const fits =
                lines.length * font * 1.15 <= H - 36 &&
                lines.every(l => ctx.measureText(l).width <= maxW)
            if (fits || font <= 12) break
            font -= 2
        }
        const lh = font * 1.15
        const y0 = H / 2 - ((lines.length - 1) * lh) / 2
        lines.forEach((l, i) => ctx.fillText(l, W / 2, y0 + i * lh))
    } else {
        const text = initials(label)
        ctx.font = `bold ${text.length <= 2 ? 24 : 18}px sans-serif`
        ctx.fillText(text, W / 2, H / 2 + 2)
    }
    return c
}

const cache = new Map<string, Texture>()

/** The texture of a placeholder file name (see the top of this file) */
export function placeholderTexture(path: string): Texture {
    let t = cache.get(path)
    if (t) return t
    const rest = path.slice(PLACEHOLDER_PREFIX.length).replace(/\.png$/, '')
    let c: HTMLCanvasElement
    if (rest.startsWith('entity/')) {
        const [, name, dir] = rest.split('/')
        c = FD.entities[name] ? drawEntity(name, Number(dir) || 0) : drawIcon(name)
    } else {
        c = drawIcon(rest.slice(rest.indexOf('/') + 1))
    }
    t = Texture.from(c)
    cache.set(path, t)
    return t
}
