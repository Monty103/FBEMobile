import { Entity } from './Entity'

/** The game keeps the 20 most recent copies of each player */
const MAX_ENTRIES = 20

/**
 * Copy/cut history, newest first. "Paste" takes the selected entry (the newest after a copy),
 * and while pasting the older/newer entries can be cycled through, as in the game.
 *
 * Entries are the centered entities of a copied selection; each belongs to its own small
 * Blueprint (see PaintBlueprintContainer), so they stay valid when the originals are removed.
 */
class Clipboard {
    private entries: Entity[][] = []
    private _index = 0

    public get count(): number {
        return this.entries.length
    }

    /** Position of the selected entry: 0 is the newest */
    public get index(): number {
        return this._index
    }

    public push(entities: Entity[]): void {
        if (entities.length === 0) return
        this.entries.unshift(entities)
        if (this.entries.length > MAX_ENTRIES) this.entries.length = MAX_ENTRIES
        this._index = 0
    }

    public current(): Entity[] | undefined {
        return this.entries[this._index]
    }

    /** Selects an older (+1) or newer (-1) entry and returns it */
    public cycle(step: 1 | -1): Entity[] | undefined {
        if (this.entries.length === 0) return undefined
        this._index = (this._index + step + this.entries.length) % this.entries.length
        return this.current()
    }
}

export const clipboard = new Clipboard()
