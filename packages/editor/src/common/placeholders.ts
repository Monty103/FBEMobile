import { Texture } from 'pixi.js'
import FD, { getEntitySize, getPossibleRotations } from '../core/factorioData'

/**
 * Wube doesn't publish the graphics of Space Age (and of icons that the base game data doesn't
 * have), so the editor draws stand-ins: buildings are boxes of their size with their name and
 * direction, icons are tiles with the initials of the name.
 *
 * Their file names are made up and start with `__fbe__/`:
 * - `__fbe__/icon/<file>.png`: a game icon file that fbe.teoxoy.com doesn't have (set by
 *   scripts/gamedata/convert.py). If `src/data/icons/<file>.png` exists, it is used.
 *   (Icons fbe.teoxoy.com does have are used from `src/data/icons/__<mod>__/...` if they are
 *   there: those are the newest version of the game's.)
 * - `__fbe__/entity/<name>/<direction>.png`: a building (see spriteDataBuilder). It shows the
 *   building's icon if there is an image of it.
 *   Also used for base game entities that spriteDataBuilder has no draw function for (trains...).
 */

/** Images of icons in src/data/icons, by path in it (see scripts/gamedata/import_graphics.py) */
const ICON_IMAGES = new Map(
    Object.entries(
        import.meta.glob<string>(['../data/icons/*.png', '../data/icons/__*__/**/*.png'], {
            eager: true,
            query: '?url',
            import: 'default',
        })
    ).map(([path, url]) => [path.slice('../data/icons/'.length), url])
)
const ICON_PREFIX = '__fbe__/icon/'

/** The URL of the image of an icon file, if there is one in src/data/icons */
function iconImageURL(path: string): string | undefined {
    return ICON_IMAGES.get(path.startsWith(ICON_PREFIX) ? path.slice(ICON_PREFIX.length) : path)
}

/** Whether an icon file can be shown as it is (a game file, or one with an image) */
function hasImage(path: string | undefined): boolean {
    return !path || !path.startsWith(ICON_PREFIX) || ICON_IMAGES.has(path.slice(ICON_PREFIX.length))
}

interface IIconFields {
    icon?: string
    icon_size?: number
    icons?: readonly { icon: string }[]
    fbe_icon_fallback?: IIconFields
}

/**
 * The icon fields to draw: a prototype's own, or its simpler `fbe_icon_fallback` (see
 * convert.py) while an image of one of its files is missing
 */
export function iconFields<T extends IIconFields>(p: T): T {
    const own = [p.icon, ...(p.icons ?? []).map(i => i.icon)]
    if (p.fbe_icon_fallback && !own.every(hasImage)) {
        const fb = p.fbe_icon_fallback
        return { ...p, icon: fb.icon, icons: fb.icons, icon_size: fb.icon_size }
    }
    return p
}

const imageCache = new Map<string, Promise<HTMLImageElement>>()
function loadImage(url: string): Promise<HTMLImageElement> {
    let p = imageCache.get(url)
    if (!p) {
        p = new Promise((resolve, reject) => {
            const img = new Image()
            img.onload = () => resolve(img)
            img.onerror = reject
            img.src = url
        })
        imageCache.set(url, p)
    }
    return p
}

/** Draws an icon image into a square: game icon files have smaller copies on the right */
function drawImage(
    ctx: CanvasRenderingContext2D,
    img: HTMLImageElement,
    x: number,
    y: number,
    size: number
): void {
    const side = Math.min(img.width, img.height)
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(img, 0, 0, side, side, x, y, size, size)
}

export const PLACEHOLDER_PREFIX = '__fbe__/'
/** Pixels per tile of building placeholders (drawn at scale 0.5, like the game's HR sprites) */
export const PLACEHOLDER_TILE_PX = 64

export function isPlaceholderFile(path: string): boolean {
    return path.startsWith(PLACEHOLDER_PREFIX)
}

/** Whether the file is drawn here instead of loaded from the game data URL */
export function isDrawnHere(path: string): boolean {
    return isPlaceholderFile(path) || ICON_IMAGES.has(path)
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
    const q = FD.qualities[name] ?? FD.qualities[name.replace(/^quality-/, '')]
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

function drawEntity(
    name: string,
    direction: number,
    icon?: HTMLImageElement,
    c?: HTMLCanvasElement
): HTMLCanvasElement {
    const e = FD.entities[name]
    const rotations = getPossibleRotations(e)
    const size = getEntitySize(e, rotations.includes(direction) ? direction : 0)
    const T = PLACEHOLDER_TILE_PX
    const W = size.x * T
    const H = size.y * T
    if (!c) c = canvas(W, H)[0]
    const ctx = c.getContext('2d')
    ctx.clearRect(0, 0, W, H)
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

    // The building's icon, with the name under it if there is room
    const label = labelOf(name)
    if (icon) {
        const small = Math.min(W, H)
        const roomForName = H >= 3 * T && W >= 3 * T
        const s = Math.round(small * (roomForName ? 0.5 : 0.62))
        const y = roomForName ? H / 2 - s * 0.62 : (H - s) / 2
        drawImage(ctx, icon, (W - s) / 2, y, s)
        if (roomForName) {
            ctx.fillStyle = '#fff'
            ctx.textAlign = 'center'
            ctx.textBaseline = 'middle'
            ctx.shadowColor = 'rgba(0,0,0,0.8)'
            ctx.shadowBlur = 4
            let font = Math.min(26, Math.round(small / 7))
            ctx.font = `bold ${font}px sans-serif`
            while (ctx.measureText(label).width > W - 28 && font > 12) {
                font -= 2
                ctx.font = `bold ${font}px sans-serif`
            }
            ctx.fillText(label, W / 2, y + s + font * 0.9, W - 28)
        }
        return c
    }

    // Name: the whole name if it fits, else the initials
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

/** The image of a building's icon (its item's), if there is one in src/data/icons */
function entityIconURL(name: string): string | undefined {
    const item =
        FD.items[name] ??
        Object.values(FD.items).find(i => (i as { place_result?: string }).place_result === name)
    if (!item) return undefined
    const f = iconFields(item as IIconFields)
    const file = f.icon ?? (f.icons?.length === 1 ? f.icons[0].icon : undefined)
    return file && iconImageURL(file)
}

/** Shows `draw`'s picture once the image at `url` has loaded */
function later(t: Texture, url: string, draw: (img: HTMLImageElement) => void): void {
    t.dynamic = true
    loadImage(url).then(
        img => {
            draw(img)
            t.source.update()
            t.dynamic = false
        },
        err => {
            console.error(err)
            t.dynamic = false
        }
    )
}

/** The texture of a placeholder file name or of an icon with an image (see the top of this file), `size` px wide */
export function placeholderTexture(path: string, size = 64): Texture {
    const rest = (isPlaceholderFile(path) ? path.slice(PLACEHOLDER_PREFIX.length) : path).replace(
        /\.png$/,
        ''
    )
    const isEntity = rest.startsWith('entity/')
    const key = isEntity ? path : `${path}@${size}`
    let t = cache.get(key)
    if (t) return t
    if (isEntity) {
        const [, name, dir] = rest.split('/')
        if (!FD.entities[name]) {
            t = Texture.from(drawIcon(name))
        } else {
            const c = drawEntity(name, Number(dir) || 0)
            t = Texture.from(c)
            const url = entityIconURL(name)
            if (url) later(t, url, img => drawEntity(name, Number(dir) || 0, img, c))
        }
    } else {
        const url = iconImageURL(path)
        if (url) {
            const [c, ctx] = canvas(size, size)
            t = Texture.from(c)
            later(t, url, img => drawImage(ctx, img, 0, 0, size))
        } else {
            t = Texture.from(drawIcon(rest.slice(rest.indexOf('/') + 1)))
        }
    }
    cache.set(key, t)
    return t
}
