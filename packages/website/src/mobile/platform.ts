/**
 * Small abstraction over the things that differ between the website and the native
 * (Capacitor) Android/iOS app: clipboard, sharing files, HTTP without CORS, back button.
 */
import { Capacitor, CapacitorHttp } from '@capacitor/core'
import { App } from '@capacitor/app'
import { Clipboard } from '@capacitor/clipboard'
import { Share } from '@capacitor/share'
import { Filesystem, Directory } from '@capacitor/filesystem'
import FileSaver from 'file-saver'

export const isNative = Capacitor.isNativePlatform()

/**
 * Fetches a third-party URL (pastebin, gist...) when a blueprint is imported from a link.
 * Native apps aren't subject to CORS; the website needs a proxy (see /functions/corsproxy.js).
 */
export async function fetchExternal(url: string): Promise<Response> {
    if (isNative) {
        const res = await CapacitorHttp.get({ url, responseType: 'text' })
        const body = typeof res.data === 'string' ? res.data : JSON.stringify(res.data)
        return new Response(body, { status: res.status })
    }
    const proxy = import.meta.env.VITE_CORS_PROXY || '/corsproxy'
    return fetch(`${proxy}?url=${encodeURIComponent(url)}`)
}

export async function writeClipboard(text: string): Promise<void> {
    if (isNative) {
        await Clipboard.write({ string: text })
    } else {
        await navigator.clipboard.writeText(text)
    }
}

export async function readClipboard(): Promise<string> {
    if (isNative) {
        const { value } = await Clipboard.read()
        return value
    }
    return navigator.clipboard.readText()
}

export const canShare = isNative || typeof navigator.share === 'function'

/** Opens the system share sheet with text (e.g. a blueprint string) */
export async function shareText(text: string, title: string): Promise<void> {
    if (isNative) {
        await Share.share({ title, text })
    } else {
        await navigator.share({ title, text })
    }
}

function blobToBase64(blob: Blob): Promise<string> {
    return new Promise((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(String(reader.result).split(',')[1])
        reader.onerror = () => reject(reader.error)
        reader.readAsDataURL(blob)
    })
}

/** Saves an image: share sheet on phones (save to gallery, send...), download elsewhere */
export async function saveImage(blob: Blob, filename: string): Promise<void> {
    if (isNative) {
        const data = await blobToBase64(blob)
        const { uri } = await Filesystem.writeFile({
            path: filename,
            data,
            directory: Directory.Cache,
        })
        await Share.share({ title: filename, files: [uri] })
        return
    }

    const file = new File([blob], filename, { type: 'image/png' })
    if (navigator.canShare?.({ files: [file] })) {
        try {
            await navigator.share({ files: [file], title: filename })
            return
        } catch (e) {
            if (e instanceof DOMException && e.name === 'AbortError') return
            // fall back to a download
        }
    }
    FileSaver.saveAs(blob, filename)
}

/**
 * Android back button. `handler` returns false when there was nothing to go back from,
 * in which case the app is moved to the background (it keeps its state).
 */
export function onBackButton(handler: () => boolean): void {
    if (!isNative) return
    App.addListener('backButton', () => {
        if (!handler()) {
            App.minimizeApp()
        }
    })
}

/** Called when the app goes to the background (phones may kill it afterwards) */
export function onPause(handler: () => void): void {
    window.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden') handler()
    })
    window.addEventListener('pagehide', handler)
    if (isNative) {
        App.addListener('pause', handler)
    }
}
