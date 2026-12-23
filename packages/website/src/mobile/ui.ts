import { isMobile } from 'pixi.js'
import type { Editor, IEditorState } from '@fbe/editor'
import { icons, IconName } from './icons'
import { ILibraryApp, ILibraryUI, initLibraryUI } from './libraryUI'
import { initRatesUI } from './ratesUI'
import {
    canShare,
    isNative,
    onBackButton,
    readClipboard,
    shareText,
    writeClipboard,
} from './platform'

type Toast = (options: {
    text: string
    type?: 'success' | 'info' | 'warning' | 'error'
    timeout?: number
}) => void

/** What the touch UI needs from the app (implemented in index.ts) */
export interface IAppCommands extends ILibraryApp {
    /** Loads a blueprint string or link. Resolves to true on success. */
    importSource(source: string, append: boolean): Promise<boolean>
    /** Encodes the current blueprint/book. Resolves to undefined if it is empty. */
    exportString(): Promise<string | undefined>
    newBlueprint(): void
    generateOilOutpost(): void
    saveImage(): Promise<void>
    getBook(): { index: number; count: number } | undefined
    selectBookIndex(index: number): Promise<void>
}

export interface ISettingsPanel {
    element: HTMLElement
    open(): void
}

/**
 * Use the touch UI on phones/tablets, in the native app, or when forced with `?touch=1`.
 * `?touch=0` forces the desktop UI.
 */
export function shouldUseTouchUI(): boolean {
    const forced = new URLSearchParams(window.location.search).get('touch')
    if (forced === '1') return true
    if (forced === '0') return false
    return isNative || isMobile.any || window.matchMedia('(pointer: coarse)').matches
}

interface IAction {
    id: string
    icon: IconName
    label: string
    run: () => void
    danger?: boolean
    primary?: boolean
    disabled?: boolean
}

const HOLD_HINT = 'drag: move · tap: place · 2nd finger: build'

const escapeHtml = (s: string): string => s.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`)

function button(
    attrs: string,
    icon: IconName,
    label: string,
    { showLabel = true, extraClass = '' } = {}
): string {
    return (
        `<button type="button" class="m-btn ${extraClass}" ${attrs} aria-label="${label}" title="${label}">` +
        `${icons[icon]}${showLabel ? `<span>${label}</span>` : ''}</button>`
    )
}

/** Blueprints (the library) and Select, in the bottom bar (portrait) or the top bar */
function navButtons(): string {
    return (
        button('data-act="library"', 'blueprint', 'Blueprints') +
        button('data-act="select"', 'select', 'Select', { extraClass: 'm-select-btn' })
    )
}

const TEMPLATE = `
<header class="m-top" id="m-top">
    ${button('data-act="menu"', 'menu', 'Menu', { showLabel: false })}
    ${button('data-act="undo"', 'undo', 'Undo', { showLabel: false })}
    ${button('data-act="redo"', 'redo', 'Redo', { showLabel: false })}
    <div class="m-top-tools">${navButtons()}</div>
    <div class="m-spacer"></div>
    ${button('data-act="paste"', 'paste', 'Paste (last copy)', { showLabel: false })}
    ${button('data-act="overlay"', 'layers', 'Alt mode (show recipes and filters)', { showLabel: false })}
    ${button('data-act="fit"', 'fit', 'Fit blueprint on screen', { showLabel: false })}
    ${button('data-act="inventory"', 'inventory', 'Build', { extraClass: 'm-primary m-top-inventory' })}
</header>
<footer class="m-bottom" id="m-bottom">
    <div class="m-context" id="m-context">
        <div class="m-context-label" id="m-context-label"></div>
        <div class="m-context-actions" id="m-context-actions"></div>
    </div>
    <nav class="m-tools">
        ${navButtons()}
        ${button('data-act="inventory"', 'inventory', 'Build', { extraClass: 'm-primary' })}
    </nav>
</footer>

<div class="m-backdrop" id="m-backdrop" hidden></div>

<aside class="m-menu" id="m-menu" hidden aria-label="Menu">
    <div class="m-menu-head">
        <img src="/logo-small.svg" alt="Factorio Blueprint Editor" />
        ${button('data-act="close-sheet"', 'close', 'Close', { showLabel: false })}
    </div>
    <div class="m-menu-items">
        ${button('data-act="library"', 'blueprint', 'Blueprints (library)', { extraClass: 'm-item' })}
        ${button('data-act="import"', 'importIcon', 'Import blueprint', { extraClass: 'm-item' })}
        ${button('data-act="export"', 'exportIcon', 'Export blueprint string', { extraClass: 'm-item' })}
        ${button('data-act="image"', 'image', 'Save as image', { extraClass: 'm-item' })}
        ${button('data-act="rates"', 'rate', 'Rates (whole blueprint)', { extraClass: 'm-item' })}
        <div class="m-book" id="m-book" hidden>
            ${button('data-act="book-prev"', 'left', 'Previous blueprint in book', { showLabel: false })}
            <span id="m-book-label"></span>
            ${button('data-act="book-next"', 'right', 'Next blueprint in book', { showLabel: false })}
        </div>
        ${button('data-act="oil"', 'oil', 'Generate oil outpost', { extraClass: 'm-item' })}
        ${button('data-act="new"', 'file', 'New blueprint', { extraClass: 'm-item' })}
        <hr />
        ${button('data-act="settings"', 'settings', 'Settings', { extraClass: 'm-item' })}
        ${button('data-act="help"', 'help', 'How to use', { extraClass: 'm-item' })}
        <a class="m-btn m-item" href="https://github.com/Teoxoy/factorio-blueprint-editor" target="_blank" rel="noopener">
            ${icons.github}<span>Original project on GitHub</span>
        </a>
    </div>
</aside>

<section class="m-sheet" id="m-import" hidden role="dialog" aria-labelledby="m-import-title">
    <h2 id="m-import-title">Import blueprint</h2>
    <textarea id="m-import-text" rows="5" spellcheck="false" autocomplete="off"
        placeholder="Paste a blueprint string, or a link (pastebin, gist, factorio.school, factorioprints...)"></textarea>
    <label class="m-check"><input type="checkbox" id="m-import-append" /> Add to the current blueprint</label>
    <div class="m-sheet-actions">
        ${button('data-act="import-paste"', 'paste', 'Paste')}
        <div class="m-spacer"></div>
        <button type="button" class="m-text-btn" data-act="close-sheet">Cancel</button>
        <button type="button" class="m-text-btn m-primary" data-act="import-load">Import</button>
    </div>
</section>

<section class="m-sheet" id="m-export" hidden role="dialog" aria-labelledby="m-export-title">
    <h2 id="m-export-title">Blueprint string</h2>
    <textarea id="m-export-text" rows="5" readonly spellcheck="false"></textarea>
    <div class="m-sheet-actions">
        ${button('data-act="export-copy"', 'copy', 'Copy')}
        ${canShare ? button('data-act="export-share"', 'share', 'Share') : ''}
        <div class="m-spacer"></div>
        <button type="button" class="m-text-btn" data-act="close-sheet">Close</button>
    </div>
</section>

<section class="m-sheet m-quality-sheet" id="m-quality" hidden role="dialog" aria-labelledby="m-quality-title">
    <div class="m-sheet-head">
        <h2 id="m-quality-title">Quality</h2>
        ${button('data-act="close-sheet"', 'close', 'Close', { showLabel: false })}
    </div>
    <div id="m-quality-body"></div>
</section>

<section class="m-sheet" id="m-settings" hidden role="dialog" aria-label="Settings">
    <div class="m-sheet-head">
        <h2>Settings</h2>
        ${button('data-act="close-sheet"', 'close', 'Close', { showLabel: false })}
    </div>
    <div id="m-settings-body"></div>
</section>

<section class="m-sheet m-help" id="m-help" hidden role="dialog" aria-labelledby="m-help-title">
    <div class="m-sheet-head">
        <h2 id="m-help-title">How to use</h2>
        ${button('data-act="close-sheet"', 'close', 'Close', { showLabel: false })}
    </div>
    <ul>
        <li><b>Move around:</b> drag with one finger. <b>Zoom:</b> pinch with two fingers.</li>
        <li><b>Build:</b> tap ${icons.inventory} Build (or tap with three fingers) and pick an item.
            Drag anywhere to move its ghost: it moves with your finger, but your finger doesn't
            have to be on it. Tap anywhere to build it where the ghost is (or tap ${icons.place} Place).
            Use two fingers to move the view while holding an item.</li>
        <li><b>Build with two fingers:</b> keep one finger on the screen to move the ghost, and tap
            with a second finger to build at the ghost, again and again. Keep the second finger down
            and move the first one to build a row. Like in the game, belts turn to face the way you
            drag and go under obstacles with underground belts, underground belts and pipes keep
            their maximum distance, and poles are placed at maximum wire reach. Drag back to take
            belts away again. Lift the second finger to stop. To turn a belt, put the second finger
            down again at the end of the belt and move the first one the new way.</li>
        <li><b>Two-finger tap</b> (Q in the game): puts away what you hold. With nothing in hand, it
            copies the selected entity into your hand; the entity stays where it is.</li>
        <li><b>Three-finger tap</b> (E in the game): opens or closes the inventory.</li>
        <li><b>Quickbar:</b> while holding an item, tap an empty quickbar slot to save it there.
            Tap a slot to take the item. Hold a slot to empty it.</li>
        <li><b>Select an entity:</b> tap it. The bar at the bottom lets you rotate, move, copy or
            remove it. Tap it again (or long-press it) to open its settings.</li>
        <li><b>Select an area:</b> double tap, keep the finger down on the second tap and drag
            over the entities (or tap ${icons.select} Select, then drag). The bar at the bottom then
            lets you <b>copy</b> or <b>cut</b> them into your hand, <b>delete</b> them, or save them
            as a blueprint in the library. Tap the map to deselect.</li>
        <li><b>Rates:</b> select an area and tap ${icons.rate} Rate (like the Rate Calculator mod):
            what the machines make and use per second, minute, hour or in belts, which items are
            short and how many more machines would cover it, and the electricity. Tap a row to see
            the machines. The whole blueprint's rates are in the menu.</li>
        <li><b>Copy, cut &amp; paste:</b> a copy is in your hand: place it like an item (hold a
            second finger down and drag to place it several times). ${icons.paste} Paste takes the
            last copy again; the last 20 copies are kept. Rotate or flip a copy before placing it.</li>
        <li><b>Blueprints:</b> ${icons.blueprint} Blueprints is your blueprint library, like in
            the game: blueprints and blueprint books (books can hold books). Tap a blueprint to take
            it in hand and build it, tap a book to open it, and ${icons.more} for more (edit, rename,
            move into a book, copy its string, delete). It is kept on this device.</li>
        <li><b>To and from the game:</b> blueprint strings work both ways. In the game's
            blueprint library use <i>Import string</i> to paste a string copied here, and
            <i>Export string</i> to copy one to add here with Add string. Export all puts the whole
            library in one book string.</li>
        <li><b>Quality:</b> select an entity or an area and tap ${icons.quality} Quality to set the
            quality of the buildings, of their modules and of their recipes. Rates count it.</li>
        <li><b>Space Age:</b> its buildings are drawn as labelled boxes, since their graphics
            aren't public.</li>
        <li><b>Import / export:</b> open the menu ${icons.menu}.</li>
    </ul>
    <p class="m-note">Based on the open-source Factorio Blueprint Editor by Teoxoy (MIT license).
        All art assets, spritesheets and other Factorio game data belong to Wube Software Ltd
        and are not for redistribution. The graphics are loaded from the internet and not included
        in this app; the 2.1, Quality and Space Age game values come from the prototype definitions
        Wube publishes for calculators and references.</p>
</section>
`

export function initMobileUI(
    editor: Editor,
    app: IAppCommands,
    toast: Toast,
    settings: ISettingsPanel
): void {
    document.body.classList.add('touch-ui')
    editor.enableTouchMode()

    const root = document.createElement('div')
    root.id = 'm-ui'
    root.innerHTML = TEMPLATE
    document.body.appendChild(root)

    const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T

    const top = $('m-top')
    const bottom = $('m-bottom')
    const contextLabel = $('m-context-label')
    const contextActions = $('m-context-actions')
    const context = $('m-context')
    const backdrop = $('m-backdrop')
    const importText = $<HTMLTextAreaElement>('m-import-text')
    const importAppend = $<HTMLInputElement>('m-import-append')
    const exportText = $<HTMLTextAreaElement>('m-export-text')

    $('m-settings-body').appendChild(settings.element)

    // ---- Sheets (menu, import, export, settings, help) ----

    let openSheet: HTMLElement | undefined
    const showSheet = (el: HTMLElement): void => {
        if (openSheet) openSheet.hidden = true
        openSheet = el
        el.hidden = false
        backdrop.hidden = false
    }
    const closeSheet = (): boolean => {
        if (!openSheet) return false
        // Don't leave the on-screen keyboard open
        if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
        openSheet.hidden = true
        openSheet = undefined
        backdrop.hidden = true
        return true
    }
    backdrop.addEventListener('click', closeSheet)

    const showString = (text: string, title: string): void => {
        $('m-export-title').textContent = title
        exportText.value = text
        showSheet($('m-export'))
    }

    const library: ILibraryUI = initLibraryUI(root, {
        editor,
        app,
        toast,
        showSheet,
        closeSheet,
        showString,
    })

    const rates = initRatesUI(root, editor, showSheet)

    // ---- Quality of the selection ----

    const qualityBody = $('m-quality-body')
    const hasQuality = (): boolean => editor.qualities().length > 1
    const renderQuality = (): void => {
        const qualities = editor.qualities()
        const current = editor.selectionQuality()
        const row = (part: 'entity' | 'modules' | 'recipe', title: string): string => {
            const value = current[part]
            if (value === undefined) return ''
            return (
                `<h3>${title}${value === '' ? ' <small>(mixed)</small>' : ''}</h3>` +
                `<div class="m-quality-row" role="radiogroup" aria-label="${title}">` +
                qualities
                    .map(q => {
                        const [r, g, b] = q.color.map(v => Math.round(v * 255))
                        const on = q.name === value
                        return (
                            `<button type="button" role="radio" aria-checked="${on}" class="m-chip${on ? ' m-active' : ''}" ` +
                            `data-quality-part="${part}" data-quality="${escapeHtml(q.name)}" style="--q: rgb(${r},${g},${b})">` +
                            `<img class="m-quality-icon" data-icon="${escapeHtml(q.name)}" alt="" width="20" height="20" />` +
                            `${escapeHtml(q.label)}</button>`
                        )
                    })
                    .join('') +
                `</div>`
            )
        }
        qualityBody.innerHTML =
            row('entity', 'Buildings') +
            row('modules', 'Modules') +
            row('recipe', 'Recipes') +
            `<p class="m-note">Recipe quality is the quality of the ingredients. Rates count the quality of machines, modules and beacons, and what quality modules make.</p>`
        // The quality icons (a coloured diamond if there is no image)
        for (const img of qualityBody.querySelectorAll<HTMLImageElement>('img[data-icon]')) {
            editor.iconURL(img.dataset.icon).then(url => {
                if (url) img.src = url
                else
                    img.replaceWith(
                        Object.assign(document.createElement('i'), { className: 'm-quality-dot' })
                    )
            })
        }
    }
    qualityBody.addEventListener('click', e => {
        const b = (e.target as HTMLElement).closest<HTMLElement>('[data-quality]')
        if (!b) return
        editor.setSelectionQuality(
            b.dataset.qualityPart as 'entity' | 'modules' | 'recipe',
            b.dataset.quality
        )
        renderQuality()
    })
    const openQuality = (): void => {
        renderQuality()
        showSheet($('m-quality'))
    }

    const updateBook = (): void => {
        const book = app.getBook()
        $('m-book').hidden = !book
        if (book) {
            $('m-book-label').textContent = `Blueprint ${book.index + 1} of ${book.count}`
        }
    }

    // ---- Actions ----

    const run = async (act: string): Promise<void> => {
        switch (act) {
            case 'menu':
                updateBook()
                showSheet($('m-menu'))
                break
            case 'close-sheet':
                closeSheet()
                break
            case 'undo':
                editor.undo()
                break
            case 'redo':
                editor.redo()
                break
            case 'overlay':
                editor.toggleEntityInfoOverlay()
                top.querySelector('[data-act="overlay"]').classList.toggle('m-active')
                break
            case 'fit':
                editor.centerView()
                break
            case 'paste':
                if (!editor.paste()) {
                    toast({
                        text: 'Nothing copied yet. Select an area (double tap, hold and drag), then tap Copy.',
                        type: 'info',
                    })
                }
                break
            case 'inventory':
                closeSheet()
                editor.toggleInventory()
                break
            case 'library':
                library.open()
                break
            case 'rates':
                rates.open()
                break
            case 'select':
                closeSheet()
                editor.armAreaSelect()
                break
            case 'import':
                importText.value = ''
                importAppend.checked = false
                showSheet($('m-import'))
                break
            case 'import-paste':
                try {
                    importText.value = await readClipboard()
                } catch {
                    toast({
                        text: 'Clipboard access was denied. Long-press the box to paste.',
                        type: 'warning',
                    })
                    importText.focus()
                }
                break
            case 'import-load': {
                const source = importText.value.trim()
                if (!source) {
                    importText.focus()
                    return
                }
                closeSheet()
                await app.importSource(source, importAppend.checked)
                break
            }
            case 'export': {
                closeSheet()
                const s = await app.exportString()
                if (s === undefined) {
                    toast({ text: 'The blueprint is empty', type: 'warning' })
                    return
                }
                showString(s, 'Blueprint string')
                break
            }
            case 'export-copy':
                try {
                    await writeClipboard(exportText.value)
                    toast({ text: 'Blueprint string copied to clipboard', type: 'success' })
                } catch {
                    exportText.focus()
                    exportText.select()
                    toast({ text: 'Copy the selected text manually', type: 'warning' })
                }
                break
            case 'export-share':
                try {
                    await shareText(exportText.value, 'Factorio blueprint')
                } catch {
                    // dismissed
                }
                break
            case 'image':
                closeSheet()
                await app.saveImage()
                break
            case 'book-prev':
            case 'book-next': {
                const book = app.getBook()
                if (!book) return
                const next = book.index + (act === 'book-next' ? 1 : -1)
                if (next < 0 || next >= book.count) return
                await app.selectBookIndex(next)
                updateBook()
                break
            }
            case 'oil':
                closeSheet()
                app.generateOilOutpost()
                break
            case 'new':
                if (window.confirm('Start a new, empty blueprint? The current one will be lost.')) {
                    closeSheet()
                    app.newBlueprint()
                }
                break
            case 'settings':
                settings.open()
                showSheet($('m-settings'))
                break
            case 'help':
                showSheet($('m-help'))
                break
        }
    }

    root.addEventListener('click', e => {
        const target = (e.target as HTMLElement).closest<HTMLElement>('[data-act]')
        if (!target || !root.contains(target)) return
        run(target.dataset.act).catch(err => console.error(err))
    })

    // Context bar buttons are re-rendered; route their clicks through one listener
    let contextHandlers = new Map<string, () => void>()
    contextActions.addEventListener('click', e => {
        const target = (e.target as HTMLElement).closest<HTMLElement>('[data-ctx]')
        if (!target) return
        contextHandlers.get(target.dataset.ctx)?.()
        scheduleRender()
    })

    // ---- Context bar (actions for the item in hand / the selection) ----

    const contextFor = (s: IEditorState): { label: string; actions: IAction[] } | undefined => {
        if (s.mode === 'holding') {
            const actions: IAction[] = []
            if (!s.holdingWire) {
                actions.push({
                    id: 'place',
                    icon: 'place',
                    label: 'Place',
                    primary: true,
                    run: () => editor.placeHeld(),
                })
            }
            actions.push(
                { id: 'rcw', icon: 'rotateCw', label: 'Rotate', run: () => editor.rotate(false) },
                {
                    id: 'rccw',
                    icon: 'rotateCcw',
                    label: 'Rotate left',
                    run: () => editor.rotate(true),
                }
            )
            if (s.holdingCanFlip) {
                actions.push(
                    { id: 'fh', icon: 'flipH', label: 'Flip', run: () => editor.flip(false) },
                    { id: 'fv', icon: 'flipV', label: 'Flip vert.', run: () => editor.flip(true) }
                )
            }
            if (s.holdingTile) {
                actions.push(
                    {
                        id: 'tsm',
                        icon: 'minus',
                        label: 'Smaller',
                        run: () => editor.changeTileBrushSize(false),
                    },
                    {
                        id: 'tlg',
                        icon: 'plus',
                        label: 'Bigger',
                        run: () => editor.changeTileBrushSize(true),
                    }
                )
            }
            if (s.holdingPaste && s.clipboardCount > 1) {
                actions.push(
                    {
                        id: 'older',
                        icon: 'left',
                        label: 'Older copy',
                        run: () => editor.cyclePaste(1),
                    },
                    {
                        id: 'newer',
                        icon: 'right',
                        label: 'Newer copy',
                        run: () => editor.cyclePaste(-1),
                    }
                )
            }
            actions.push({ id: 'drop', icon: 'close', label: 'Put away', run: () => editor.back() })
            const hint = s.holdingWire ? 'tap two entities to connect them' : HOLD_HINT
            const name =
                s.holdingPaste && s.clipboardCount > 0
                    ? `Copy ${s.clipboardIndex + 1} of ${s.clipboardCount}`
                    : s.holdingLabel
            return { label: `<b>${escapeHtml(name)}</b> · ${hint}`, actions }
        }

        if (s.areaSelectionCount > 0) {
            const n = s.areaSelectionCount
            return {
                label: `<b>${n === 1 ? '1 entity' : `${n} entities`} selected</b> · tap the map to deselect`,
                actions: [
                    {
                        id: 'acopy',
                        icon: 'copy',
                        label: 'Copy',
                        primary: true,
                        run: () => editor.copyAreaSelection(false),
                    },
                    {
                        id: 'acut',
                        icon: 'cut',
                        label: 'Cut',
                        run: () => editor.copyAreaSelection(true),
                    },
                    {
                        id: 'adel',
                        icon: 'trash',
                        label: 'Delete',
                        danger: true,
                        run: () => editor.deleteAreaSelection(),
                    },
                    {
                        id: 'arate',
                        icon: 'rate',
                        label: 'Rate',
                        run: () => rates.open(),
                    },
                    ...(hasQuality()
                        ? [
                              {
                                  id: 'aqual',
                                  icon: 'quality' as const,
                                  label: 'Quality',
                                  run: openQuality,
                              },
                          ]
                        : []),
                    {
                        id: 'asave',
                        icon: 'blueprint',
                        label: 'To library',
                        run: () => library.saveAreaSelection(),
                    },
                    {
                        id: 'adesel',
                        icon: 'close',
                        label: 'Deselect',
                        run: () => editor.clearAreaSelection(),
                    },
                ],
            }
        }

        if (s.mode === 'selected') {
            const actions: IAction[] = [
                { id: 'rot', icon: 'rotateCw', label: 'Rotate', run: () => editor.rotate(false) },
                {
                    id: 'set',
                    icon: 'settings',
                    label: 'Settings',
                    run: () => editor.openSelectedEntitySettings(),
                },
                { id: 'pick', icon: 'pipette', label: 'Copy to hand', run: () => editor.pipette() },
                { id: 'ml', icon: 'left', label: 'Left', run: () => editor.moveSelected(-1, 0) },
                { id: 'mu', icon: 'up', label: 'Up', run: () => editor.moveSelected(0, -1) },
                { id: 'md', icon: 'down', label: 'Down', run: () => editor.moveSelected(0, 1) },
                { id: 'mr', icon: 'right', label: 'Right', run: () => editor.moveSelected(1, 0) },
                {
                    id: 'cps',
                    icon: 'copy',
                    label: 'Copy settings',
                    run: () => {
                        if (editor.copySelectedSettings()) {
                            toast({ text: 'Settings copied. Select another entity to paste them.' })
                        }
                    },
                },
            ]
            if (hasQuality()) {
                actions.push({ id: 'qual', icon: 'quality', label: 'Quality', run: openQuality })
            }
            if (editor.hasCopiedSettings) {
                actions.push({
                    id: 'pss',
                    icon: 'paste',
                    label: 'Paste settings',
                    run: () => editor.pasteSettingsToSelected(),
                })
            }
            actions.push(
                {
                    id: 'del',
                    icon: 'trash',
                    label: 'Remove',
                    danger: true,
                    run: () => editor.deleteSelected(),
                },
                {
                    id: 'desel',
                    icon: 'close',
                    label: 'Deselect',
                    run: () => editor.clearSelection(),
                }
            )
            return {
                label: `<b>${escapeHtml(s.selectedLabel)}</b> · 2-finger tap: copy to hand`,
                actions,
            }
        }

        if (s.selectArmed) {
            return {
                label: '<b>Select</b> · drag over the entities to select them',
                actions: [
                    {
                        id: 'scancel',
                        icon: 'close',
                        label: 'Cancel',
                        run: () => editor.armAreaSelect(false),
                    },
                ],
            }
        }
        return undefined
    }

    let lastKey = ''
    const render = (): void => {
        const s = editor.getState()

        for (const el of root.querySelectorAll<HTMLElement>('[data-act="select"]')) {
            el.classList.toggle('m-active', s.selectArmed || s.areaSelectionCount > 0)
        }
        root.querySelectorAll<HTMLButtonElement>('[data-act="undo"]').forEach(
            b => (b.disabled = !s.canUndo)
        )
        root.querySelectorAll<HTMLButtonElement>('[data-act="redo"]').forEach(
            b => (b.disabled = !s.canRedo)
        )
        root.querySelectorAll<HTMLButtonElement>('[data-act="paste"]').forEach(
            b => (b.disabled = s.clipboardCount === 0)
        )
        // Canvas dialogs may use the space of the context bar
        document.body.classList.toggle('m-dialog-open', s.dialogOpen)

        const ctx = contextFor(s)
        const key = ctx ? `${ctx.label}|${ctx.actions.map(a => a.id).join(',')}` : ''
        if (key === lastKey) return
        lastKey = key

        context.classList.toggle('m-visible', !!ctx)
        if (!ctx) {
            contextLabel.innerHTML = ''
            contextActions.innerHTML = ''
            contextHandlers = new Map()
            return
        }
        contextLabel.innerHTML = ctx.label
        contextHandlers = new Map(ctx.actions.map(a => [a.id, a.run]))
        contextActions.innerHTML = ctx.actions
            .map(a =>
                button(`data-ctx="${a.id}"`, a.icon, a.label, {
                    extraClass: a.danger ? 'm-danger' : a.primary ? 'm-primary' : '',
                })
            )
            .join('')
    }

    let renderQueued = false
    const scheduleRender = (): void => {
        if (renderQueued) return
        renderQueued = true
        requestAnimationFrame(() => {
            renderQueued = false
            render()
        })
    }
    editor.events.on('change', scheduleRender)
    // Some changes (e.g. edits in entity settings windows) don't emit events
    window.addEventListener('pointerup', scheduleRender)
    render()

    // ---- Tell the editor which parts of the screen our bars cover ----

    const safeProbe = document.createElement('div')
    safeProbe.className = 'm-safe-probe'
    root.appendChild(safeProbe)

    let lastInsets = ''
    const updateInsets = (): void => {
        const probe = getComputedStyle(safeProbe)
        const insets = {
            top: Math.round(top.getBoundingClientRect().bottom),
            bottom: Math.round(window.innerHeight - bottom.getBoundingClientRect().top),
            // the context bar hides while a canvas dialog is open
            dialogBottom: Math.round(window.innerHeight - context.getBoundingClientRect().bottom),
            left: parseFloat(probe.paddingLeft) || 0,
            right: parseFloat(probe.paddingRight) || 0,
        }
        const key = JSON.stringify(insets)
        if (key === lastInsets) return
        lastInsets = key
        editor.setUIInsets(insets)
    }
    const ro = new ResizeObserver(() => requestAnimationFrame(updateInsets))
    ro.observe(top)
    ro.observe(bottom)
    window.addEventListener('resize', () => requestAnimationFrame(updateInsets))
    updateInsets()

    // ---- Android back button ----

    onBackButton(() => {
        if (closeSheet()) return true
        return editor.back()
    })
    window.addEventListener('keydown', e => {
        if (e.key === 'Escape') closeSheet()
    })
}
