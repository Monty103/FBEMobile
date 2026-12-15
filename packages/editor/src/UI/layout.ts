import G from '../common/globals'

export interface IInsets {
    top: number
    right: number
    bottom: number
    left: number
    /**
     * Bottom inset while a dialog is open (host UI that hides itself while a dialog is open
     * doesn't need to be avoided). Defaults to `bottom`.
     */
    dialogBottom?: number
}

export interface IArea {
    x: number
    y: number
    width: number
    height: number
}

/** True when input comes from a touch screen (no hover) */
export function isTouchInput(): boolean {
    return !!G.BPC?.gridData.pinned
}

/** Width/height of the quickbar panel at scale 1 (2 rows) */
export const QUICKBAR_SIZE = { width: 442, height: 24 + 2 * 38 }

/**
 * Screen space reserved by the host page (e.g. HTML toolbars on mobile).
 * The canvas UI panels lay themselves out inside the remaining area.
 */
const insets: IInsets = { top: 0, right: 0, bottom: 0, left: 0 }

export function setInsets(value: Partial<IInsets>): void {
    Object.assign(insets, value)
}

export function getInsets(): IInsets {
    return { ...insets }
}

/** The part of the screen that isn't covered by host UI, in CSS pixels */
export function getArea(): IArea {
    const w = G.app.screen.width
    const h = G.app.screen.height
    return {
        x: insets.left,
        y: insets.top,
        width: Math.max(0, w - insets.left - insets.right),
        height: Math.max(0, h - insets.top - insets.bottom),
    }
}

/** Like getArea, for dialogs */
export function getDialogArea(): IArea {
    const area = getArea()
    const bottom = insets.dialogBottom ?? insets.bottom
    area.height = Math.max(0, G.app.screen.height - insets.top - bottom)
    return area
}

/** Largest scale (at most `max`) at which content of the given size fits in the given space */
export function fitScale(
    contentWidth: number,
    contentHeight: number,
    availWidth: number,
    availHeight: number,
    max = 1
): number {
    return Math.max(0.25, Math.min(max, availWidth / contentWidth, availHeight / contentHeight))
}

/** Scale used for the quickbar (and the panels docked next to it) */
export function getQuickbarScale(): number {
    const a = getArea()
    return fitScale(QUICKBAR_SIZE.width, QUICKBAR_SIZE.height, a.width - 8, a.height * 0.35)
}

/** Top edge of the quickbar, in screen pixels */
export function getQuickbarTop(): number {
    const a = getArea()
    return a.y + a.height - QUICKBAR_SIZE.height * getQuickbarScale()
}
