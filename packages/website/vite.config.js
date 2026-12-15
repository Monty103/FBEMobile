import { defineConfig } from 'vite'

const fullReloadAlways = {
    name: 'full-reload',
    handleHotUpdate({ server }) {
        server.ws.send({ type: 'full-reload' })
        return []
    },
}

// The Factorio game data is not bundled: it is loaded at runtime from VITE_FBE_DATA_URL
// (default https://fbe.teoxoy.com/data). See README.md.
export default defineConfig(({ command, mode }) => ({
    // `--mode app` is used for the native (Capacitor) build: no source maps in the APK/IPA
    build: { sourcemap: mode !== 'app' },
    preview: { port: 8080, host: true },
    server: {
        port: 8080,
        host: true,
        proxy: {
            // lets "import from link" work during development
            '/corsproxy': {
                target: 'https://fbe.teoxoy.com',
                changeOrigin: true,
            },
        },
    },
    plugins: command === 'build' ? [] : [fullReloadAlways],
}))
