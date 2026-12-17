/**
 * Runtime configuration for where the editor loads its data from.
 *
 * The Factorio game data (data.json + .basis sprite sheets) belongs to Wube Software and is
 * not bundled with this app. By default it is loaded at runtime from the public FBE website,
 * which serves it with `Access-Control-Allow-Origin: *`.
 */
export interface IEditorConfig {
    /** Base URL of the exported game data, without a trailing slash. */
    dataUrl: string
    /**
     * Fetches a third-party URL (pastebin, gist, factorio.school, ...) when importing a
     * blueprint from a link. Browsers block these requests without a CORS proxy, so this is
     * pluggable: the native app uses a native HTTP request, the website uses a proxy.
     */
    fetchExternal: (url: string) => Promise<Response>
    /**
     * Adds the Factorio 2.1 game data with Quality and Space Age (made by scripts/gamedata from
     * Wube's published prototype definitions) over the base game data.
     */
    expansion: boolean
}

export const config: IEditorConfig = {
    dataUrl: '/data',
    fetchExternal: url => fetch(`/corsproxy?url=${encodeURIComponent(url)}`),
    expansion: true,
}

export function configure(options: Partial<IEditorConfig>): void {
    if (options.dataUrl !== undefined) {
        config.dataUrl = options.dataUrl.replace(/\/+$/, '')
    }
    if (options.expansion !== undefined) {
        config.expansion = options.expansion
    }
    if (options.fetchExternal !== undefined) {
        config.fetchExternal = options.fetchExternal
    }
}
