// Main-thread side of the on-device engine: decoding (Web Audio only exists here), messaging, and
// a fetch-like API that the rest of the app uses transparently.
import { useSettings } from '../store'

let worker: Worker | null = null
let seq = 0
const pending = new Map<number, { res: (v: any) => void; rej: (e: Error) => void }>()
export const engineStatus = { text: '', frac: 0, listeners: new Set<() => void>() }

function w(): Worker {
  if (worker) return worker
  worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
  worker.onmessage = (e) => {
    const m = e.data
    if (m.op === 'status') { engineStatus.text = m.text; engineStatus.frac = m.frac ?? 0; engineStatus.listeners.forEach((f) => f()); return }
    const p = pending.get(m.id)
    if (!p) return
    pending.delete(m.id)
    m.ok ? p.res(m.result) : p.rej(new Error(m.error))
  }
  return worker
}
function call<T = any>(op: string, payload: any = {}, transfer: Transferable[] = []): Promise<T> {
  const id = ++seq
  return new Promise((res, rej) => { pending.set(id, { res, rej }); w().postMessage({ id, op, ...payload }, transfer) })
}

export const isNativeApp = () => !!(window as any).Capacitor?.isNativePlatform?.()
/** Songs are processed on this device (phone app, or chosen in Settings) instead of by a server. */
export function onDevice(): boolean {
  const s = useSettings.getState()
  if (s.engine === 'device') return true
  if (s.engine === 'server') return false
  return isNativeApp() && !s.server
}
export const bootEngine = () => call('boot')

export const DEVICE_SCHEME = 'chordlab-device:'

export async function deviceFetch(path: string, init: { method?: string; headers?: Record<string, string>; body?: any } = {}) {
  const [p, q = ''] = path.split('?')
  let body: ArrayBuffer | undefined
  if (init.body != null) body = typeof init.body === 'string' ? new TextEncoder().encode(init.body).buffer as ArrayBuffer : init.body
  const r = await call<{ status: number; headers: Record<string, string>; body: ArrayBuffer }>('request',
    { method: init.method || 'GET', path: p, query: q, headers: init.headers || {}, body }, body ? [body] : [])
  return new Response(r.body, { status: r.status, headers: r.headers })
}

/** fetch() that understands chordlab-device: URLs (used by the audio player and downloads). */
export function anyFetch(url: string, init?: RequestInit) {
  return url.startsWith(DEVICE_SCHEME) ? deviceFetch(url.slice(DEVICE_SCHEME.length), init as any) : fetch(url, init)
}

export async function decodePcm(bytes: ArrayBuffer, sr = 22050): Promise<Float32Array> {
  const AC = window.AudioContext || (window as any).webkitAudioContext
  const ctx = new AC()
  try {
    const buf = await ctx.decodeAudioData(bytes.slice(0))
    const off = new OfflineAudioContext(1, Math.ceil(buf.duration * sr), sr)
    const src = off.createBufferSource()
    src.buffer = buf
    src.connect(off.destination)
    src.start()
    return (await off.startRendering()).getChannelData(0)
  } finally { ctx.close() }
}

export async function deviceImport(bytes: ArrayBuffer, name: string, extra: { title?: string; artist?: string; sourceType?: string; sourceRef?: string; lyrics?: boolean } = {}) {
  const pcm = await decodePcm(bytes)
  const s = useSettings.getState()
  return call<{ id: string }>('importSong', { bytes, name, pcm, language: s.lyricsLanguage, ...extra, lyrics: extra.lyrics ?? s.deviceLyrics }, [bytes, pcm.buffer])
}

export async function deviceVoice(bytes: ArrayBuffer, p: { title: string; bpm: number; beatsPerBar: number; offset: number; chordsPerBar: number }) {
  const pcm = await decodePcm(bytes)
  return call<{ id: string }>('voice', { bytes, pcm, ...p }, [bytes, pcm.buffer])
}

export const deviceRerun = (songId: string, stages: string[]) => call('rerun', { songId, stages, language: useSettings.getState().lyricsLanguage })

/** Download audio from a YouTube/SoundCloud/... link on the phone itself (native plugin), then import it. */
export interface SearchHit { url: string; title: string; channel: string; duration: number | null; views: number | null; thumbnail: string | null; source: string; song_id?: string | null }

/** YouTube / SoundCloud search on the phone itself (native NewPipe plugin). */
export async function deviceSearch(query: string, source: string): Promise<SearchHit[]> {
  const { registerPlugin, Capacitor } = await import('@capacitor/core')
  if (!Capacitor.isNativePlatform()) throw new Error('Search on this device needs the Android app or ChordLab Desktop. You can still paste a link.')
  const LinkImport = registerPlugin<{ search(o: { query: string; source: string }): Promise<{ results: SearchHit[] }> }>('LinkImport')
  return (await LinkImport.search({ query, source })).results
}

export async function deviceImportLink(link: string, lyrics?: boolean) {
  const { registerPlugin, Capacitor } = await import('@capacitor/core')
  if (!Capacitor.isNativePlatform()) throw new Error('Link import on this device needs the Android app (or a ChordLab server).')
  const LinkImport = registerPlugin<{ download(o: { url: string }): Promise<{ path: string; title: string; artist: string; ext: string }> }>('LinkImport')
  const id = (/(?:youtu\.be\/|[?&]v=|\/shorts\/|\/embed\/|\/live\/)([A-Za-z0-9_-]{11})/.exec(link) || [])[1]
  if (id) link = `https://www.youtube.com/watch?v=${id}`
  const r = await LinkImport.download({ url: link })
  const bytes = await (await fetch(Capacitor.convertFileSrc(r.path))).arrayBuffer()
  return deviceImport(bytes, 'source' + (r.ext || '.m4a'), { title: r.title, artist: r.artist, sourceType: 'url', sourceRef: link, lyrics })
}
