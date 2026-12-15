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
}

export const config: IEditorConfig = {
    dataUrl: '/data',
    fetchExternal: url => fetch(`/corsproxy?url=${encodeURIComponent(url)}`),
}

export function configure(options: Partial<IEditorConfig>): void {
    if (options.dataUrl !== undefined) {
        config.dataUrl = options.dataUrl.replace(/\/+$/, '')
    }
    if (options.fetchExternal !== undefined) {
        config.fetchExternal = options.fetchExternal
    }
}
