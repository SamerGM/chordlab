import { get as idbGet, set as idbSet } from 'idb-keyval'
import { useSettings } from './store'

export interface SongRow {
  id: string; title: string; artist: string; duration: number; key: string; bpm: number; tags: string[]
  state: string; progress: number; stage: string; error: string; favorite: boolean; created: number; source_type: string; source_ref?: string
}
export interface Seg { start: number; end: number; label: string; confidence?: number; candidates?: { label: string; p: number }[]; voicing?: { frets: (number | null)[]; base_fret: number; match: number; position: number } }
export interface LyWord { start: number; end: number; word: string; chords: string[]; est?: boolean; p?: number }
export interface LyLine { start: number; end: number; text: string; words: LyWord[]; section?: string }
export interface Lyrics { language: string; lines: LyLine[]; source?: string; matched?: number }
export interface Section { start: number; end: number; label: string; name: string; group: string; bars: number }
export interface Analysis {
  id: string; song: SongRow; status: Record<string, { status: string; info?: string }>
  audio: { duration: number; tuning: number; peaks: number[] } | null
  beats: { beats: number[]; positions: number[]; downbeats: number[]; bpm: number; time_signature: string; beats_per_bar: number; tempo_curve: { t: number; bpm: number }[] } | null
  chords: Seg[]; chords_original: Seg[]; edit_version: number | null; edit_versions: number
  key: { name: string; root: number; mode: string; confidence: number; regions: { start: number; end: number; name: string }[]; alternatives: { name: string; score: number }[] } | null
  sections: Section[] | null
  harmony: { segments: { start: number; end: number; label: string; numeral: string; function: string | null; note: string | null; scale: string | null; key: string }[]; loops: { progression: string; count: number }[] } | null
  stems: string[]; lyrics: Lyrics | null
  lyrics_meta?: { source: string; url?: string; matched?: number; confirmed: boolean; edited?: boolean } | null
  locks?: { chords: boolean; words: boolean }
  has_notes: boolean; flats: boolean; simplified?: Record<string, Seg[]>
  stems_advanced: string[]; stem_labels: Record<string, string>; video: boolean; youtube_id: string | null
}
export interface Shape { frets: (number | null)[] | null; notes: (number | null)[]; difficulty: number; fingers: number; barre: { fret: number; from: number; to: number } | null; base_fret: number | null; rank: number; level: string }

function token() { return useSettings.getState().token }
/** Server base URL: empty on the web build (same origin); set in Settings for the Android app. */
import { DEVICE_SCHEME, deviceFetch, deviceImport, deviceImportLink, deviceRerun, deviceSearch, deviceVoice, onDevice, SearchHit } from './engine/client'
export type { SearchHit } from './engine/client'

export function base() { return (useSettings.getState().server || '').replace(/\/+$/, '') }
export const isNative = () => !!(window as any).Capacitor?.isNativePlatform?.()

export async function api<T = any>(path: string, opts: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = { ...(opts.headers as any) }
  if (token()) headers.Authorization = `Bearer ${token()}`
  if (opts.body && !(opts.body instanceof FormData)) headers['Content-Type'] = 'application/json'
  if (onDevice()) {
    const special = await deviceSpecial(path, opts)
    if (special !== undefined) return special as T
  }
  const r = onDevice() ? await deviceFetch(path, { method: opts.method, headers, body: opts.body as any }) : await fetch(base() + path, { ...opts, headers })
  if (!r.ok) {
    let msg = r.statusText
    try { msg = (await r.json()).detail || msg } catch { /* not json */ }
    throw new Error(typeof msg === 'string' ? msg : JSON.stringify(msg))
  }
  const ct = r.headers.get('content-type') || ''
  return (ct.includes('json') ? r.json() : r.text()) as Promise<T>
}

/** Requests the on-device engine handles with its own pipeline (decoding, link download, AI models). */
async function deviceSpecial(path: string, opts: RequestInit): Promise<any> {
  const method = (opts.method || 'GET').toUpperCase()
  if (method !== 'POST') return undefined
  if (path === '/api/songs/upload' && opts.body instanceof FormData) {
    const f = opts.body.get('file') as File
    const r = await deviceImport(await f.arrayBuffer(), f.name, { title: String(opts.body.get('title') || '') || undefined, artist: String(opts.body.get('artist') || '') || undefined })
    return { id: r.id }
  }
  if (path === '/api/songs/import') { const b = JSON.parse(String(opts.body)); return deviceImportLink(b.url, b.lyrics) }
  if (path === '/api/voice' && opts.body instanceof FormData) {
    const b = opts.body
    const f = b.get('file') as File
    return deviceVoice(await f.arrayBuffer(), { title: String(b.get('title') || ''), bpm: +b.get('bpm')!, beatsPerBar: +b.get('beats_per_bar')!, offset: +b.get('offset')!, chordsPerBar: +b.get('chords_per_bar')! })
  }
  const m = /^\/api\/songs\/([^/]+)\/rerun$/.exec(path)
  if (m) return deviceRerun(m[1], JSON.parse(String(opts.body)).stages)
  return undefined
}

export function url(path: string, params: Record<string, string | number | boolean> = {}) {
  const q = new URLSearchParams(Object.entries(params).map(([k, v]) => [k, String(v)]))
  if (onDevice()) { const qs = q.toString(); return DEVICE_SCHEME + path + (qs ? (path.includes('?') ? '&' : '?') + qs : '') }
  if (token()) q.set('token', token())
  const qs = q.toString()
  return base() + path + (qs ? (path.includes('?') ? '&' : '?') + qs : '')
}

// Offline cache: analyses are kept in IndexedDB so the library works without a connection
export async function getAnalysis(id: string): Promise<Analysis> {
  try {
    const a = await api<Analysis>(`/api/songs/${id}/analysis`)
    try { await idbSet(`analysis:${id}`, a) } catch { /* storage full or unavailable */ }
    return a
  } catch (e) {
    const cached = await idbGet(`analysis:${id}`).catch(() => undefined)
    if (cached) return { ...(cached as Analysis), _offline: true } as Analysis
    throw e
  }
}

export async function listSongs(q = ''): Promise<SongRow[]> {
  try {
    const rows = await api<SongRow[]>(`/api/songs?q=${encodeURIComponent(q)}`)
    if (!q) idbSet('songs', rows).catch(() => {})
    return rows
  } catch (e) {
    const cached = (await idbGet('songs').catch(() => undefined)) as SongRow[] | undefined
    if (cached) return cached.filter((r) => !q || r.title.toLowerCase().includes(q.toLowerCase()))
    throw e
  }
}

const shapeCache = new Map<string, Promise<{ shapes: Shape[]; display: string }>>()
export function getShapes(chord: string, instrument: string, tuning: string, capo = 0) {
  const k = [chord, instrument, tuning, capo].join('|')
  if (!shapeCache.has(k)) {
    const p = api(`/api/shapes?chord=${encodeURIComponent(chord)}&instrument=${instrument}&tuning=${tuning}&capo=${capo}`)
      .then(async (r) => { idbSet('shape:' + k, r).catch(() => {}); return r })
      .catch(async (e) => { const c = await idbGet('shape:' + k).catch(() => undefined); if (c) return c; shapeCache.delete(k); throw e })
    shapeCache.set(k, p)
  }
  return shapeCache.get(k)!
}

/** Search YouTube or SoundCloud: on the phone itself in device mode, otherwise via ChordLab Desktop / server. */
export async function searchSongs(q: string, source: 'youtube' | 'soundcloud'): Promise<SearchHit[]> {
  if (onDevice()) {
    const hits = await deviceSearch(q, source)
    const rows = await listSongs().catch(() => [] as SongRow[])
    const have = new Map(rows.map((r: any) => [r.source_ref, r.id]))
    return hits.map((h) => ({ ...h, song_id: have.get(h.url) ?? null }))
  }
  return api<SearchHit[]>(`/api/search?q=${encodeURIComponent(q)}&source=${source}`)
}

/** Start getting the chords of a link; returns the new song id. */
/** m.youtube.com, shorts, youtu.be, music.youtube and links with extra parameters → the plain watch link. */
export function canonicalLink(u: string): string {
  const id = (/(?:youtu\.be\/|[?&]v=|\/shorts\/|\/embed\/|\/live\/)([A-Za-z0-9_-]{11})/.exec(u) || [])[1]
  return id ? `https://www.youtube.com/watch?v=${id}` : u.trim()
}

export async function importLink(link: string, opts: { video?: boolean; lyrics?: boolean; split?: 'off' | 'quick' | 'full' } = {}): Promise<string> {
  const r = await api<{ id: string }>('/api/songs/import', { method: 'POST', body: JSON.stringify({ url: canonicalLink(link), ...opts }) })
  return r.id
}
