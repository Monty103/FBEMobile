import './index.styl'
import './mobile/mobile.css'

import EDITOR, {
    Editor,
    Blueprint,
    Book,
    TrainBlueprintError,
    ModdedBlueprintError,
    CorruptedBlueprintStringError,
    BookWithNoBlueprintsError,
    encode,
    getBlueprintOrBookFromSource,
} from '@fbe/editor'
import { initToasts } from './toasts'
import { initSettingsPane } from './settingsPane'
import { fetchExternal, onPause, readClipboard, saveImage, writeClipboard } from './mobile/platform'
import { IAppCommands, initMobileUI, shouldUseTouchUI } from './mobile/ui'
import { IRecord, toString as recordToString } from './mobile/library'

/**
 * Where the Factorio game data (data.json + sprites) is loaded from. It belongs to Wube Software
 * and isn't bundled; by default it comes from the public FBE website, which allows this (CORS).
 * Set VITE_FBE_DATA_URL=/data to serve your own copy (see README).
 */
const DATA_URL = import.meta.env.VITE_FBE_DATA_URL || 'https://fbe.teoxoy.com/data'
const AUTOSAVE_KEY = 'autosave'

document.addEventListener('contextmenu', e => e.preventDefault())

const editor = new Editor()
const touchUI = shouldUseTouchUI()

// Handle for debugging (e.g. Chrome remote debugging of the Android app)
Object.defineProperty(window, 'fbe', {
    value: {
        editor,
        get blueprint() {
            return bp
        },
    },
})

let t0 = performance.now()

const CANVAS = document.getElementById('editor') as HTMLCanvasElement

let bp: Blueprint
let book: Book
/** Increases every time another blueprint or book is loaded (the library links edits to it) */
let documentVersion = 0

const loadingScreen = {
    el: document.getElementById('loadingScreen'),
    show() {
        this.el.classList.add('active')
        t0 = performance.now()
    },
    hide() {
        this.el.classList.remove('active')
        const t1 = performance.now()
        if (editor.debug) {
            console.log('Load time:', t1 - t0)
        }
    },
}

console.log(
    '\n%cLooking for the source?\nhttps://github.com/Teoxoy/factorio-blueprint-editor\n',
    'color: #1f79aa; font-weight: bold'
)

const createToast = initToasts()

if (typeof WebAssembly !== 'object' || typeof WebAssembly.instantiate !== 'function') {
    createToast({
        text:
            "Current browser doesn't support WebAssembly.<br>" +
            'If you think this is a mistake, feel free to report this bug on github.',
        type: 'error',
        timeout: Infinity,
    })
    loadingScreen.el.classList.add('error')
    throw new Error('WEB_ASSEMBLY_NOT_SUPPORTED')
}

const params = window.location.search.slice(1).split('&')

let bpSource: string
let bpIndex = 0
for (const p of params) {
    if (p.startsWith('source=')) {
        bpSource = p.slice('source='.length)
        try {
            bpSource = decodeURIComponent(bpSource)
        } catch {
            // not URI-encoded
        }
    }
    if (p.startsWith('index=')) {
        bpIndex = Number(p.split('=')[1])
    }
}

// Reopen the last blueprint (phones close background apps)
let restoredFromAutosave = false
if (bpSource === undefined && localStorage.getItem(AUTOSAVE_KEY)) {
    bpSource = localStorage.getItem(AUTOSAVE_KEY)
    restoredFromAutosave = true
}

let changeBookForIndexSelector: (bpOrBook: Book | Blueprint) => void

editor
    .init(CANVAS, createToast, { dataUrl: DATA_URL, fetchExternal })
    .then(() => {
        if (localStorage.getItem('quickbarItemNames')) {
            const quickbarItems = JSON.parse(localStorage.getItem('quickbarItemNames'))
            editor.quickbarItems = quickbarItems
        }

        registerActions()

        const settingsPane = initSettingsPane(editor, changeBookIndex)
        changeBookForIndexSelector = settingsPane.changeBook

        if (touchUI) {
            initMobileUI(editor, appCommands, createToast, {
                element: settingsPane.gui.domElement,
                open: () => settingsPane.gui.open(),
            })
        }

        getBlueprintOrBookFromSource(bpSource)
            .catch(error => {
                if (restoredFromAutosave) {
                    localStorage.removeItem(AUTOSAVE_KEY)
                    return new Blueprint()
                }
                createBPImportError(error)
            })

            .then(bpOrBook => loadBp(bpOrBook || new Blueprint(), !restoredFromAutosave))

            .then(() => createWelcomeMessage())
            .catch(error => createBPImportError(error))

        initAutosave()
    })
    .catch(error => {
        createErrorMessage('Something went wrong.', error, Infinity)
        loadingScreen.el.classList.add('error')
        throw new Error('UNRECOVERABLE_ERROR')
    })

window.addEventListener('visibilitychange', () => {
    localStorage.setItem('quickbarItemNames', JSON.stringify(editor.quickbarItems))
})

async function changeBookIndex(index: number): Promise<void> {
    bp = book.selectBlueprint(index)
    await editor.loadBlueprint(bp)
}

async function loadBp(bpOrBook: Blueprint | Book, notify = true): Promise<void> {
    documentVersion += 1
    if (bpOrBook instanceof Book) {
        book = bpOrBook
        bp = book.selectBlueprint(bpIndex ? bpIndex : undefined)
    } else {
        book = undefined
        bp = bpOrBook
    }

    await editor.loadBlueprint(bp)
    changeBookForIndexSelector(bpOrBook)

    loadingScreen.hide()

    const bpIsEmpty = bpOrBook instanceof Blueprint && bpOrBook.isEmpty()
    if (!bpIsEmpty && notify) {
        createToast({ text: 'Blueprint string loaded successfully', type: 'success' })
    }
}

/** Commands shared by the keyboard shortcuts and the touch UI */
const appCommands: IAppCommands = {
    async importSource(source, append) {
        if (append) {
            try {
                const bpOrBook = await getBlueprintOrBookFromSource(source)
                await editor.appendBlueprint(
                    bpOrBook instanceof Book ? bpOrBook.selectBlueprint(0) : bpOrBook
                )
                return true
            } catch (error) {
                createBPImportError(error)
                return false
            }
        }

        loadingScreen.show()
        try {
            bpIndex = 0
            await loadBp(await getBlueprintOrBookFromSource(source))
            return true
        } catch (error) {
            loadingScreen.hide()
            createBPImportError(error)
            return false
        }
    },

    async exportString() {
        if (bp.isEmpty()) return undefined
        try {
            return await encode(book || bp)
        } catch (error) {
            createErrorMessage('Blueprint string could not be generated.', error)
            return undefined
        }
    },

    newBlueprint() {
        loadBp(new Blueprint())
    },

    generateOilOutpost() {
        const errorMessage = bp.generatePipes()
        if (errorMessage) {
            createToast({ text: errorMessage, type: 'warning' })
        }
    },

    async saveImage() {
        if (bp.isEmpty()) {
            createToast({ text: 'The blueprint is empty', type: 'warning' })
            return
        }
        try {
            const blob = await editor.getPicture()
            const name = (bp.name || 'blueprint').replace(/[\\/:*?"<>|]/g, '_')
            await saveImage(blob, `${name}.png`)
            createToast({ text: 'Blueprint image successfully generated', type: 'success' })
        } catch (error) {
            createErrorMessage('Blueprint image could not be generated.', error)
        }
    },

    getBook() {
        if (!book) return undefined
        return { index: book.activeIndex, count: book.lastBookIndex + 1 }
    },

    async selectBookIndex(index) {
        if (!book) return
        await changeBookIndex(index)
        changeBookForIndexSelector(book)
    },

    get documentVersion() {
        return documentVersion
    },

    currentRecord(): IRecord | undefined {
        if (!bp || (bp.isEmpty() && !book)) return undefined
        const record = book ? { blueprint_book: book.serialize() } : { blueprint: bp.serialize() }
        // Plain JSON, without undefined values
        return JSON.parse(JSON.stringify(record)) as IRecord
    },

    async openRecord(record) {
        loadingScreen.show()
        try {
            bpIndex = 0
            await loadBp(await getBlueprintOrBookFromSource(recordToString(record)), false)
            return true
        } catch (error) {
            loadingScreen.hide()
            createBPImportError(error)
            return false
        }
    },

    async pickRecord(record) {
        try {
            const bpOrBook = await getBlueprintOrBookFromSource(recordToString(record))
            const picked = bpOrBook instanceof Blueprint ? bpOrBook : bpOrBook.selectBlueprint()
            if (!editor.pickBlueprint(picked)) {
                createToast({ text: 'This blueprint is empty', type: 'warning' })
                return false
            }
            return true
        } catch (error) {
            createBPImportError(error)
            return false
        }
    },
}

function initAutosave(): void {
    let timer: ReturnType<typeof setTimeout> | undefined
    const save = (): void => {
        clearTimeout(timer)
        timer = undefined
        if (!bp) return
        if (bp.isEmpty() && !book) {
            localStorage.removeItem(AUTOSAVE_KEY)
            return
        }
        encode(book || bp)
            .then(s => localStorage.setItem(AUTOSAVE_KEY, s))
            .catch(error => console.warn('Autosave failed', error))
    }
    // Save a little while after changes, and whenever the app goes to the background
    editor.events.on('change', () => {
        clearTimeout(timer)
        timer = setTimeout(save, 3000)
    })
    window.addEventListener('pointerup', () => {
        clearTimeout(timer)
        timer = setTimeout(save, 3000)
    })
    onPause(save)
}

document.addEventListener('copy', (e: ClipboardEvent) => {
    if (document.activeElement !== CANVAS) return
    e.preventDefault()

    appCommands
        .exportString()
        .then(s => {
            if (s === undefined) return
            return writeClipboard(s).then(() =>
                createToast({ text: 'Blueprint string copied to clipboard', type: 'success' })
            )
        })
        .catch(error => createErrorMessage('Blueprint string could not be copied.', error))
})

document.addEventListener('paste', (e: ClipboardEvent) => {
    if (document.activeElement !== CANVAS) return
    e.preventDefault()

    readClipboard()
        .then(s => appCommands.importSource(s, false))
        .catch(error => createBPImportError(error))
})

function registerActions(): void {
    EDITOR.registerAction('clear', {
        trigger: { code: 'KeyN' },
        modifiers: { shift: true },
        callbacks: {
            onPress: () => {
                appCommands.newBlueprint()
                return true
            },
        },
    })

    EDITOR.registerAction('appendBlueprint', {
        trigger: { code: 'KeyV' },
        modifiers: { shift: true, control: true },
        callbacks: {
            onPress: () => {
                readClipboard()
                    .then(s => appCommands.importSource(s, true))
                    .catch(error => createBPImportError(error))
                return true
            },
        },
    })

    EDITOR.registerAction('generateOilOutpost', {
        trigger: { code: 'KeyG' },
        callbacks: {
            onPress: () => {
                appCommands.generateOilOutpost()
                return true
            },
        },
    })

    EDITOR.registerAction('takePicture', {
        trigger: { code: 'KeyS' },
        modifiers: { control: true },
        callbacks: {
            onPress: () => {
                if (bp.isEmpty()) return
                appCommands.saveImage()
                return true
            },
        },
    })

    window.addEventListener('keydown', e => {
        if (e.target instanceof HTMLInputElement) return
        if (e.target instanceof HTMLTextAreaElement) return
        const infoPanel = document.getElementById('info-panel')
        if (e.key === 'i') {
            if (infoPanel.classList.contains('active')) {
                infoPanel.classList.remove('active')
            } else {
                infoPanel.classList.add('active')
            }
        } else if (e.key === 'Escape') {
            infoPanel.classList.remove('active')
        }
    })

    EDITOR.importKeybinds(JSON.parse(localStorage.getItem('keybinds2')))

    window.addEventListener('visibilitychange', () => {
        const keybinds = EDITOR.exportKeybinds()
        if (Object.keys(keybinds).length) {
            localStorage.setItem('keybinds2', JSON.stringify(keybinds))
        } else {
            localStorage.removeItem('keybinds2')
        }
    })
}

function createWelcomeMessage(): void {
    const notFirstRun = localStorage.getItem('firstRun') === 'false'
    if (notFirstRun) return
    localStorage.setItem('firstRun', 'false')

    // Wait a bit just to capture the users attention
    // This way they will see the toast animation
    setTimeout(() => {
        createToast({
            text: touchUI
                ? '> Tap Build to pick an item, then tap the map to place it<br>' +
                  '> Drag to move around, pinch to zoom<br>' +
                  '> Double tap, hold and drag to select an area<br>' +
                  '> Blueprints is your blueprint library. Help is in the menu'
                : '> To access the inventory and start building press E<br>' +
                  '> To import/export a blueprint string use ctrl/cmd + C/V<br>' +
                  '> For more info press I<br>' +
                  '> Also check out the settings area',
            timeout: 30000,
        })
    }, 1000)
}
function createErrorMessage(text: string, error: unknown, timeout = 10000): void {
    console.error(error)
    createToast({
        text: touchUI
            ? text
            : `${text}<br>` +
              'Please check out the console (F12) for an error message and ' +
              'report this bug on github.',
        type: 'error',
        timeout,
    })
}
function createBPImportError(
    error:
        | Error
        | TrainBlueprintError
        | ModdedBlueprintError
        | CorruptedBlueprintStringError
        | BookWithNoBlueprintsError
): void {
    if (error instanceof TrainBlueprintError) {
        createErrorMessage(
            'Blueprint with train entities not supported yet. If you think this is a mistake:',
            error.errors
        )
        return
    }

    if (error instanceof ModdedBlueprintError) {
        createErrorMessage(
            'Blueprint with modded items not supported yet. If you think this is a mistake:',
            error.errors
        )
        return
    }

    if (error instanceof CorruptedBlueprintStringError) {
        createErrorMessage(
            'Blueprint string might be corrupted. If you think this is a mistake:',
            error.error
        )
        return
    }

    if (error instanceof BookWithNoBlueprintsError) {
        createErrorMessage(`${error.error} If you think this is a mistake:`, error.error)
        return
    }

    createErrorMessage('Blueprint string could not be loaded.', error)
}
