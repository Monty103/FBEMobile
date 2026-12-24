/**
 * Images of the buildings that the base game data doesn't have (Space Age, Quality...), cut out
 * of the game's graphics by scripts/gamedata/import_sprites.py. Their file names are made up:
 * `__fbe__/sprite/<name>.webp` is `src/data/sprites/<name>.webp`. How to draw each building is
 * in `src/data/sprites/sprites.json`.
 */
const SPRITE_PREFIX = '__fbe__/sprite/'

const SPRITE_IMAGES = new Map(
    Object.entries(
        import.meta.glob<string>('../data/sprites/*.webp', {
            eager: true,
            query: '?url',
            import: 'default',
        })
    ).map(([path, url]) => [SPRITE_PREFIX + path.slice('../data/sprites/'.length), url])
)

/** The URL of the image of a building sprite, if the file is one */
export function spriteURL(path: string): string | undefined {
    return SPRITE_IMAGES.get(path)
}
