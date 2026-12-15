import { decodeData, encodeData } from '@fbe/editor'

/**
 * The blueprint library, like the game's "My blueprints": blueprints, blueprint books (which
 * can hold blueprints and other books), deconstruction and upgrade planners.
 *
 * Records are kept as the game's own JSON (what a blueprint string contains), so any record can
 * be exported as a blueprint string and imported in the game, and the other way around.
 * The library is stored on the device (IndexedDB).
 */

export type RecordKind =
    | 'blueprint'
    | 'blueprint_book'
    | 'deconstruction_planner'
    | 'upgrade_planner'

const KINDS: RecordKind[] = [
    'blueprint',
    'blueprint_book',
    'deconstruction_planner',
    'upgrade_planner',
]

type Json = Record<string, unknown>

/** A record as in a blueprint string: exactly one of the kind keys holds its data */
export type IRecord = { [K in RecordKind]?: Json } & { index?: number }

export interface ILibraryEntry {
    /** Stable id of a top-level record */
    id: string
    record: IRecord
}

/** Where a record is: the id of the top-level record, then indexes into nested books */
export interface IRecordPath {
    id: string
    pages: number[]
}

export const kindOf = (r: IRecord): RecordKind | undefined => KINDS.find(k => r[k] !== undefined)

const dataOf = (r: IRecord): Json => r[kindOf(r)] ?? {}

export const isRecord = (data: unknown): data is IRecord =>
    !!data && typeof data === 'object' && kindOf(data as IRecord) !== undefined

const DEFAULT_LABELS: Record<RecordKind, string> = {
    blueprint: 'Blueprint',
    blueprint_book: 'Blueprint book',
    deconstruction_planner: 'Deconstruction planner',
    upgrade_planner: 'Upgrade planner',
}

export function labelOf(r: IRecord): string {
    const label = dataOf(r).label
    return typeof label === 'string' && label.trim() ? label : DEFAULT_LABELS[kindOf(r)]
}

export function setLabel(r: IRecord, label: string): void {
    const data = dataOf(r)
    if (label.trim()) data.label = label.trim()
    else delete data.label
}

/** The records in a book, in order */
export function pagesOf(r: IRecord): IRecord[] {
    const pages = r.blueprint_book?.blueprints
    return Array.isArray(pages) ? (pages as IRecord[]).filter(isRecord) : []
}

function setPages(r: IRecord, pages: IRecord[]): void {
    const book = r.blueprint_book
    if (!book) return
    // The game keeps a slot index per record; keep them in order. The page objects stay the
    // same (`Library.move` finds a target book again by identity).
    pages.forEach((p, index) => (p.index = index))
    book.blueprints = pages
    const active = typeof book.active_index === 'number' ? book.active_index : 0
    book.active_index = Math.min(active, Math.max(0, pages.length - 1))
}

/** Number of entities of a blueprint, or of blueprints in a book (nested books included) */
export function sizeOf(r: IRecord): number {
    if (r.blueprint) {
        const entities = r.blueprint.entities
        return Array.isArray(entities) ? entities.length : 0
    }
    if (r.blueprint_book) {
        return pagesOf(r).reduce((n, p) => n + (p.blueprint_book ? sizeOf(p) : 1), 0)
    }
    return 0
}

/** Removes the slot index a record had in its book or library */
function bare(r: IRecord): IRecord {
    const copy = { ...r }
    delete copy.index
    return copy
}

export function toString(r: IRecord): string {
    return encodeData(bare(r))
}

/** Reads a blueprint string; throws if it isn't one */
export function fromString(s: string): IRecord {
    const data = decodeData(s)
    if (!isRecord(data)) throw new Error('This is not a blueprint string')
    return bare(data)
}

export function newBook(label: string, pages: IRecord[] = []): IRecord {
    const r: IRecord = {
        blueprint_book: { item: 'blueprint-book', label, blueprints: [], active_index: 0 },
    }
    setPages(r, pages)
    return r
}

const newId = (): string => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`

// ---- Storage (IndexedDB, with localStorage as a fallback) ----

const DB_NAME = 'fbe-mobile'
const STORE = 'kv'
const KEY = 'library'

function openDb(): Promise<IDBDatabase> {
    return new Promise((resolve, reject) => {
        const req = indexedDB.open(DB_NAME, 1)
        req.onupgradeneeded = () => req.result.createObjectStore(STORE)
        req.onsuccess = () => resolve(req.result)
        req.onerror = () => reject(req.error)
    })
}

async function readStored(): Promise<ILibraryEntry[]> {
    try {
        const db = await openDb()
        return await new Promise((resolve, reject) => {
            const req = db.transaction(STORE).objectStore(STORE).get(KEY)
            req.onsuccess = () => resolve((req.result as ILibraryEntry[]) ?? [])
            req.onerror = () => reject(req.error)
        })
    } catch {
        const s = localStorage.getItem(KEY)
        return s ? (JSON.parse(s) as ILibraryEntry[]) : []
    }
}

async function writeStored(entries: ILibraryEntry[]): Promise<void> {
    try {
        const db = await openDb()
        await new Promise<void>((resolve, reject) => {
            const tx = db.transaction(STORE, 'readwrite')
            tx.objectStore(STORE).put(entries, KEY)
            tx.oncomplete = () => resolve()
            tx.onerror = () => reject(tx.error)
        })
    } catch {
        localStorage.setItem(KEY, JSON.stringify(entries))
    }
}

// ---- The library ----

export class Library {
    private entries: ILibraryEntry[] = []
    private saving = Promise.resolve()
    private readonly listeners = new Set<() => void>()

    public async load(): Promise<void> {
        const stored = await readStored()
        this.entries = stored.filter(e => e && typeof e.id === 'string' && isRecord(e.record))
    }

    public onChange(fn: () => void): void {
        this.listeners.add(fn)
    }

    private changed(): void {
        const snapshot = this.entries.map(e => ({ id: e.id, record: e.record }))
        this.saving = this.saving
            .then(() => writeStored(snapshot))
            .catch(err => console.error('Saving the blueprint library failed', err))
        for (const fn of this.listeners) fn()
    }

    public get topLevel(): readonly ILibraryEntry[] {
        return this.entries
    }

    public get(path: IRecordPath): IRecord | undefined {
        let r = this.entries.find(e => e.id === path.id)?.record
        for (const i of path.pages) {
            if (!r) return undefined
            r = pagesOf(r)[i]
        }
        return r
    }

    /** The records in a folder: the top level (no path) or a book */
    public list(folder?: IRecordPath): { path: IRecordPath; record: IRecord }[] {
        if (!folder)
            return this.entries.map(e => ({ path: { id: e.id, pages: [] }, record: e.record }))
        const book = this.get(folder)
        if (!book) return []
        return pagesOf(book).map((record, i) => ({
            path: { id: folder.id, pages: [...folder.pages, i] },
            record,
        }))
    }

    /** Adds a record at the end of a folder (the top level, or a book). Returns its path. */
    public add(record: IRecord, folder?: IRecordPath): IRecordPath {
        const r = bare(record)
        if (folder) {
            const book = this.get(folder)
            if (book?.blueprint_book) {
                const pages = pagesOf(book)
                setPages(book, [...pages, r])
                this.changed()
                return { id: folder.id, pages: [...folder.pages, pages.length] }
            }
        }
        const id = newId()
        this.entries.push({ id, record: r })
        this.changed()
        return { id, pages: [] }
    }

    /** Replaces a record (e.g. a blueprint after it was edited) */
    public replace(path: IRecordPath, record: IRecord): boolean {
        const r = bare(record)
        if (path.pages.length === 0) {
            const entry = this.entries.find(e => e.id === path.id)
            if (!entry) return false
            entry.record = r
        } else {
            const book = this.get({ id: path.id, pages: path.pages.slice(0, -1) })
            if (!book?.blueprint_book) return false
            const pages = pagesOf(book)
            const i = path.pages[path.pages.length - 1]
            if (i >= pages.length) return false
            pages[i] = r
            setPages(book, pages)
        }
        this.changed()
        return true
    }

    public rename(path: IRecordPath, label: string): void {
        const r = this.get(path)
        if (!r) return
        setLabel(r, label)
        this.changed()
    }

    /** Takes a record out of the library and returns it */
    public remove(path: IRecordPath): IRecord | undefined {
        if (path.pages.length === 0) {
            const i = this.entries.findIndex(e => e.id === path.id)
            if (i === -1) return undefined
            const [entry] = this.entries.splice(i, 1)
            this.changed()
            return entry.record
        }
        const book = this.get({ id: path.id, pages: path.pages.slice(0, -1) })
        if (!book) return undefined
        const pages = pagesOf(book)
        const [removed] = pages.splice(path.pages[path.pages.length - 1], 1)
        setPages(book, pages)
        this.changed()
        return removed
    }

    /** Moves a record into a book, or to the top level (no target) */
    public move(path: IRecordPath, target?: IRecordPath): IRecordPath | undefined {
        if (target && isInside(target, path)) return undefined
        const record = this.get(path)
        if (!record) return undefined
        // Removing the record can shift the indexes of the target: find the target book first
        const targetBook = target ? this.get(target) : undefined
        this.remove(path)
        if (!target) return this.add(record)
        const newTarget = this.pathOf(targetBook)
        return newTarget ? this.add(record, newTarget) : this.add(record)
    }

    /** The path of a record object in the library */
    public pathOf(record: IRecord | undefined): IRecordPath | undefined {
        if (!record) return undefined
        const search = (r: IRecord, path: IRecordPath): IRecordPath | undefined => {
            if (r === record) return path
            const pages = pagesOf(r)
            for (let i = 0; i < pages.length; i++) {
                const found = search(pages[i], { id: path.id, pages: [...path.pages, i] })
                if (found) return found
            }
            return undefined
        }
        for (const e of this.entries) {
            const found = search(e.record, { id: e.id, pages: [] })
            if (found) return found
        }
        return undefined
    }

    /** All books (nested ones too), e.g. as targets to move a record into */
    public books(): { path: IRecordPath; label: string; depth: number }[] {
        const out: { path: IRecordPath; label: string; depth: number }[] = []
        const walk = (r: IRecord, path: IRecordPath, depth: number): void => {
            if (!r.blueprint_book) return
            out.push({ path, label: labelOf(r), depth })
            pagesOf(r).forEach((p, i) =>
                walk(p, { id: path.id, pages: [...path.pages, i] }, depth + 1)
            )
        }
        for (const e of this.entries) walk(e.record, { id: e.id, pages: [] }, 0)
        return out
    }

    /**
     * The whole library as one blueprint book, to bring it into the game in one go (the game
     * imports a book string into the cursor; drop it into the library there).
     */
    public exportAll(label = 'FBE Mobile library'): string | undefined {
        if (this.entries.length === 0) return undefined
        return toString(
            newBook(
                label,
                this.entries.map(e => e.record)
            )
        )
    }
}

/** True if `path` is `parent` or inside it */
export function isInside(path: IRecordPath, parent: IRecordPath): boolean {
    return (
        path.id === parent.id &&
        path.pages.length >= parent.pages.length &&
        parent.pages.every((p, i) => path.pages[i] === p)
    )
}

export const samePath = (a: IRecordPath, b: IRecordPath): boolean =>
    a.id === b.id && a.pages.length === b.pages.length && a.pages.every((p, i) => b.pages[i] === p)
