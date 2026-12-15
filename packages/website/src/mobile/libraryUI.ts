import type { Editor } from '@fbe/editor'
import { icons, IconName } from './icons'
import {
    IRecord,
    IRecordPath,
    Library,
    fromString,
    isInside,
    kindOf,
    labelOf,
    newBook,
    samePath,
    setLabel,
    sizeOf,
    toString,
} from './library'
import { canShare, readClipboard, shareText, writeClipboard } from './platform'

type Toast = (options: { text: string; type?: 'success' | 'info' | 'warning' | 'error' }) => void

/** What the library needs from the app (implemented in index.ts) */
export interface ILibraryApp {
    /** The blueprint or book in the editor, as a library record. Undefined if it is empty. */
    currentRecord(): IRecord | undefined
    /** Opens a blueprint or book in the editor. Resolves to true on success. */
    openRecord(record: IRecord): Promise<boolean>
    /** Takes a blueprint in hand. Resolves to true on success. */
    pickRecord(record: IRecord): Promise<boolean>
    /** Increases every time another blueprint is loaded into the editor */
    readonly documentVersion: number
}

export interface ILibraryUIDeps {
    editor: Editor
    app: ILibraryApp
    toast: Toast
    showSheet(el: HTMLElement): void
    closeSheet(): boolean
    /** Shows a blueprint string with copy and share buttons */
    showString(text: string, title: string): void
}

const escapeHtml = (s: string): string => s.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`)

const btn = (attrs: string, icon: IconName, label: string, extraClass = ''): string =>
    `<button type="button" class="m-btn ${extraClass}" ${attrs} aria-label="${label}" title="${label}">` +
    `${icons[icon]}<span>${label}</span></button>`

const KIND_ICONS: Record<string, IconName> = {
    blueprint: 'blueprint',
    blueprint_book: 'book',
    deconstruction_planner: 'deleteArea',
    upgrade_planner: 'up',
}

const TEMPLATE = `
<section class="m-sheet m-library" id="m-library" hidden role="dialog" aria-labelledby="m-library-title">
    <div class="m-sheet-head">
        <h2 id="m-library-title">Blueprints</h2>
        <button type="button" class="m-btn" data-act="close-sheet" aria-label="Close" title="Close">${icons.close}</button>
    </div>
    <nav class="m-lib-path" id="m-lib-path"></nav>
    <div class="m-lib-actions" id="m-lib-actions"></div>
    <div class="m-lib-list" id="m-lib-list"></div>
</section>

<section class="m-sheet" id="m-lib-import" hidden role="dialog" aria-labelledby="m-lib-import-title">
    <h2 id="m-lib-import-title">Add a blueprint string</h2>
    <textarea id="m-lib-import-text" rows="5" spellcheck="false" autocomplete="off"
        placeholder="Paste a blueprint or blueprint book string (in the game: Export string)"></textarea>
    <div class="m-sheet-actions">
        ${btn('data-lib="import-paste"', 'paste', 'Paste')}
        <div class="m-spacer"></div>
        <button type="button" class="m-text-btn" data-lib="back-to-library">Cancel</button>
        <button type="button" class="m-text-btn m-primary" data-lib="import-add">Add</button>
    </div>
</section>
`

export interface ILibraryUI {
    open(): void
    /** Saves the selected area as a new blueprint in the library */
    saveAreaSelection(): void
}

export function initLibraryUI(root: HTMLElement, deps: ILibraryUIDeps): ILibraryUI {
    const { editor, app, toast } = deps
    const library = new Library()

    const container = document.createElement('div')
    container.innerHTML = TEMPLATE
    root.append(...container.children)

    const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T
    const sheet = $('m-library')
    const pathEl = $('m-lib-path')
    const actionsEl = $('m-lib-actions')
    const listEl = $('m-lib-list')
    const importSheet = $('m-lib-import')
    const importText = $<HTMLTextAreaElement>('m-lib-import-text')

    /** The book being browsed (undefined: the top level, "My blueprints") */
    let folder: IRecordPath | undefined
    /** The record whose actions are shown, and what is shown for it */
    let expanded: { path: IRecordPath; view: 'actions' | 'move' } | undefined
    /** The library record that is open in the editor: edits are saved into it */
    let link: { path: IRecordPath; version: number; saved: string } | undefined

    const isLinked = (path: IRecordPath): boolean =>
        !!link && link.version === app.documentVersion && samePath(link.path, path)

    // ---- Keeping the record open in the editor in sync ----

    /** After the library changed shape, finds the linked record again (or forgets it) */
    const trackLink = (mutate: () => void): void => {
        const linked = link ? library.get(link.path) : undefined
        mutate()
        if (!link) return
        const found = library.pathOf(linked)
        if (found) link.path = found
        else link = undefined
    }

    let saveTimer: ReturnType<typeof setTimeout> | undefined
    const saveLinked = (): void => {
        clearTimeout(saveTimer)
        saveTimer = undefined
        if (!link) return
        if (link.version !== app.documentVersion) {
            // Another blueprint was loaded into the editor
            link = undefined
            return
        }
        const current = library.get(link.path)
        const record = app.currentRecord()
        if (!current || !record) return
        // The name is set in the library
        setLabel(record, labelOf(current))
        const json = JSON.stringify(record)
        if (json === link.saved) return
        link.saved = json
        library.replace(link.path, record)
    }
    const scheduleSave = (): void => {
        if (!link) return
        clearTimeout(saveTimer)
        saveTimer = setTimeout(saveLinked, 1500)
    }
    editor.events.on('change', scheduleSave)
    window.addEventListener('pointerup', scheduleSave)
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden') saveLinked()
    })

    const linkTo = (path: IRecordPath): void => {
        const record = app.currentRecord()
        link = {
            path,
            version: app.documentVersion,
            saved: record ? JSON.stringify(record) : '',
        }
    }

    // ---- Rendering ----

    const describe = (r: IRecord): string => {
        const n = sizeOf(r)
        switch (kindOf(r)) {
            case 'blueprint':
                return n === 1 ? '1 entity' : `${n} entities`
            case 'blueprint_book':
                return n === 1 ? '1 blueprint' : `${n} blueprints`
            case 'deconstruction_planner':
                return 'Deconstruction planner'
            case 'upgrade_planner':
                return 'Upgrade planner'
        }
        return ''
    }

    const actionsFor = (path: IRecordPath, r: IRecord): string => {
        const kind = kindOf(r)
        const parts: string[] = []
        if (kind === 'blueprint') parts.push(btn('data-lib="pick"', 'place', 'Take in hand'))
        if (kind === 'blueprint_book') parts.push(btn('data-lib="browse"', 'book', 'Open'))
        if (kind === 'blueprint' || kind === 'blueprint_book') {
            parts.push(btn('data-lib="edit"', 'file', isLinked(path) ? 'In editor' : 'Edit'))
        }
        parts.push(
            btn('data-lib="rename"', 'settings', 'Rename'),
            btn('data-lib="move"', 'right', 'Move'),
            btn('data-lib="copy"', 'copy', 'Copy string')
        )
        if (canShare) parts.push(btn('data-lib="share"', 'share', 'Share'))
        parts.push(btn('data-lib="delete"', 'trash', 'Delete', 'm-danger'))
        return parts.join('')
    }

    const moveTargets = (path: IRecordPath): string => {
        const parentOf = (p: IRecordPath): IRecordPath | undefined =>
            p.pages.length ? { id: p.id, pages: p.pages.slice(0, -1) } : undefined
        const parent = parentOf(path)
        const targets: string[] = []
        if (parent) {
            targets.push(btn('data-lib="move-to" data-target=""', 'blueprint', 'My blueprints'))
        }
        for (const b of library.books()) {
            if (isInside(b.path, path)) continue
            if (parent && samePath(parent, b.path)) continue
            targets.push(
                btn(
                    `data-lib="move-to" data-target="${escapeHtml(JSON.stringify(b.path))}"`,
                    'book',
                    `${'· '.repeat(b.depth)}${escapeHtml(b.label)}`
                )
            )
        }
        if (targets.length === 0) {
            return '<span class="m-lib-hint">Make a book first (New book), then move blueprints into it.</span>'
        }
        return `<span class="m-lib-hint">Move to:</span>${targets.join('')}`
    }

    const render = (): void => {
        // The browsed book may be gone (deleted, moved)
        if (folder && !library.get(folder)?.blueprint_book) folder = undefined

        const crumbs = [
            '<button type="button" class="m-lib-crumb" data-lib="crumb" data-depth="-1">My blueprints</button>',
        ]
        if (folder) {
            for (let d = 0; d <= folder.pages.length; d++) {
                const p = { id: folder.id, pages: folder.pages.slice(0, d) }
                crumbs.push(
                    `<button type="button" class="m-lib-crumb" data-lib="crumb" data-depth="${d}">${escapeHtml(labelOf(library.get(p)))}</button>`
                )
            }
        }
        pathEl.innerHTML = crumbs.join('<span>›</span>')

        actionsEl.innerHTML = [
            btn('data-lib="import"', 'importIcon', 'Add string'),
            btn('data-lib="new-book"', 'plus', 'New book'),
            btn('data-lib="save-editor"', 'save', "Save editor's blueprint"),
            folder ? '' : btn('data-lib="export-all"', 'exportIcon', 'Export all for the game'),
        ].join('')

        const items = library.list(folder)
        if (items.length === 0) {
            listEl.innerHTML = folder
                ? '<p class="m-lib-empty">This book is empty. Add a string, or move blueprints here with Move.</p>'
                : '<p class="m-lib-empty">No blueprints yet.<br>Select an area on the map (double tap, hold and drag) and tap <b>To library</b>, ' +
                  "add a blueprint string from the game, or save the editor's blueprint.</p>"
            return
        }

        listEl.innerHTML = items
            .map(({ path, record }, i) => {
                const kind = kindOf(record)
                const open = expanded && samePath(expanded.path, path)
                const linked = isLinked(path) ? ' · <b>open in the editor</b>' : ''
                const more = open
                    ? `<div class="m-lib-more">${expanded.view === 'move' ? moveTargets(path) : actionsFor(path, record)}</div>`
                    : ''
                return (
                    `<div class="m-lib-item${open ? ' m-open' : ''}" data-i="${i}">` +
                    `<div class="m-lib-row">` +
                    `<button type="button" class="m-lib-main" data-lib="main">` +
                    `<span class="m-lib-icon m-lib-${kind}">${icons[KIND_ICONS[kind]]}</span>` +
                    `<span class="m-lib-text"><span class="m-lib-name">${escapeHtml(labelOf(record))}</span>` +
                    `<span class="m-lib-sub">${describe(record)}${linked}</span></span></button>` +
                    `<button type="button" class="m-btn" data-lib="more" aria-label="More" title="More">${icons.more}</button>` +
                    `</div>${more}</div>`
                )
            })
            .join('')
    }
    library.onChange(() => {
        if (!sheet.hidden) render()
    })

    // ---- Actions ----

    const itemAt = (el: HTMLElement): { path: IRecordPath; record: IRecord } | undefined => {
        const item = el.closest<HTMLElement>('[data-i]')
        if (!item) return undefined
        return library.list(folder)[Number(item.dataset.i)]
    }

    const pick = async (record: IRecord): Promise<void> => {
        deps.closeSheet()
        if (!(await app.pickRecord(record))) return
        toast({ text: `${labelOf(record)} is in your hand. Tap to place it.`, type: 'info' })
    }

    const edit = async (path: IRecordPath, record: IRecord): Promise<void> => {
        if (isLinked(path)) {
            deps.closeSheet()
            return
        }
        // Keep what was open in the editor before
        saveLinked()
        deps.closeSheet()
        if (!(await app.openRecord(record))) return
        linkTo(path)
        toast({
            text: `Editing ${escapeHtml(labelOf(record))}. Changes are saved to the library.`,
            type: 'info',
        })
    }

    const askName = (question: string, value: string): string | undefined => {
        const name = window.prompt(question, value)
        return name === null ? undefined : name.trim() || value
    }

    const run = async (act: string, el: HTMLElement): Promise<void> => {
        const item = itemAt(el)
        switch (act) {
            case 'crumb': {
                const depth = Number(el.dataset.depth)
                folder =
                    depth < 0 || !folder
                        ? undefined
                        : { id: folder.id, pages: folder.pages.slice(0, depth) }
                expanded = undefined
                break
            }
            case 'main':
                if (!item) return
                if (item.record.blueprint_book) {
                    folder = item.path
                    expanded = undefined
                } else if (item.record.blueprint) {
                    await pick(item.record)
                    return
                } else {
                    expanded = { path: item.path, view: 'actions' }
                }
                break
            case 'more':
                if (!item) return
                expanded =
                    expanded && samePath(expanded.path, item.path)
                        ? undefined
                        : { path: item.path, view: 'actions' }
                break
            case 'pick':
                if (item) await pick(item.record)
                return
            case 'browse':
                if (!item) return
                folder = item.path
                expanded = undefined
                break
            case 'edit':
                if (item) await edit(item.path, item.record)
                return
            case 'rename': {
                if (!item) return
                const name = askName('Name', labelOf(item.record))
                if (name === undefined) return
                library.rename(item.path, name)
                break
            }
            case 'move':
                if (!item) return
                expanded = { path: item.path, view: 'move' }
                break
            case 'move-to': {
                if (!item) return
                const target = el.dataset.target
                    ? (JSON.parse(el.dataset.target) as IRecordPath)
                    : undefined
                const targetBook = target ? library.get(target) : undefined
                if (target && !targetBook) return
                trackLink(() => library.move(item.path, target))
                expanded = undefined
                toast({
                    text: `Moved to ${escapeHtml(targetBook ? labelOf(targetBook) : 'My blueprints')}`,
                    type: 'success',
                })
                break
            }
            case 'copy':
                if (!item) return
                try {
                    await writeClipboard(toString(item.record))
                    toast({
                        text: 'Copied. In the game: blueprint library → Import string.',
                        type: 'success',
                    })
                } catch {
                    deps.showString(toString(item.record), labelOf(item.record))
                }
                return
            case 'share':
                if (!item) return
                try {
                    await shareText(toString(item.record), labelOf(item.record))
                } catch {
                    // dismissed
                }
                return
            case 'delete':
                if (!item) return
                if (!window.confirm(`Delete ${labelOf(item.record)}?`)) return
                trackLink(() => library.remove(item.path))
                expanded = undefined
                break
            case 'new-book': {
                const name = askName('Name of the new book', 'Blueprint book')
                if (name === undefined) return
                trackLink(() => library.add(newBook(name), folder))
                break
            }
            case 'save-editor': {
                const record = app.currentRecord()
                if (!record) {
                    toast({ text: 'The editor is empty', type: 'warning' })
                    return
                }
                const name = askName('Name', labelOf(record))
                if (name === undefined) return
                setLabel(record, name)
                let path: IRecordPath
                trackLink(() => (path = library.add(record, folder)))
                linkTo(path)
                toast({
                    text: 'Saved. Changes in the editor are now saved to it automatically.',
                    type: 'success',
                })
                break
            }
            case 'export-all': {
                const s = library.exportAll()
                if (!s) {
                    toast({ text: 'The library is empty', type: 'warning' })
                    return
                }
                deps.showString(s, 'Whole library, as one blueprint book')
                return
            }
            case 'import':
                importText.value = ''
                deps.showSheet(importSheet)
                return
            case 'import-paste':
                try {
                    importText.value = await readClipboard()
                } catch {
                    toast({ text: 'Long-press the box to paste', type: 'warning' })
                    importText.focus()
                }
                return
            case 'import-add': {
                const text = importText.value.trim()
                if (!text) {
                    importText.focus()
                    return
                }
                let record: IRecord
                try {
                    record = fromString(text)
                } catch {
                    toast({
                        text: 'That is not a blueprint string. In the game, use Export string and paste it here.',
                        type: 'warning',
                    })
                    return
                }
                trackLink(() => library.add(record, folder))
                toast({ text: `Added ${escapeHtml(labelOf(record))}`, type: 'success' })
                deps.showSheet(sheet)
                break
            }
            case 'back-to-library':
                deps.showSheet(sheet)
                break
        }
        render()
    }

    for (const el of [sheet, importSheet]) {
        el.addEventListener('click', e => {
            const target = (e.target as HTMLElement).closest<HTMLElement>('[data-lib]')
            if (!target) return
            run(target.dataset.lib, target).catch(err => {
                console.error(err)
                toast({ text: 'Something went wrong', type: 'error' })
            })
        })
    }

    const ready = library
        .load()
        .catch(err => console.error('Loading the blueprint library failed', err))

    return {
        open() {
            expanded = undefined
            ready.then(() => {
                render()
                deps.showSheet(sheet)
            })
        },
        saveAreaSelection() {
            const bp = editor.areaSelectionBlueprint()
            if (!bp) return
            const name = askName('Name of the new blueprint', 'Blueprint')
            if (name === undefined) return
            bp.name = name
            const record: IRecord = {
                blueprint: bp.serialize() as unknown as Record<string, unknown>,
            }
            ready.then(() => {
                trackLink(() => library.add(record))
                editor.clearAreaSelection()
                toast({ text: `${escapeHtml(name)} saved to Blueprints`, type: 'success' })
            })
        },
    }
}
