import { get as idbGet, set as idbSet } from 'idb-keyval'
import { useSettings } from './store'

export interface SongRow {
  id: string; title: string; artist: string; duration: number; key: string; bpm: number; tags: string[]
  state: string; progress: number; stage: string; error: string; favorite: boolean; created: number; source_type: string
}
export interface Seg { start: number; end: number; label: string; confidence?: number; candidates?: { label: string; p: number }[]; voicing?: { frets: (number | null)[]; base_fret: number; match: number; position: number } }
export interface Section { start: number; end: number; label: string; name: string; group: string; bars: number }
export interface Analysis {
  id: string; song: SongRow; status: Record<string, { status: string; info?: string }>
  audio: { duration: number; tuning: number; peaks: number[] } | null
  beats: { beats: number[]; positions: number[]; downbeats: number[]; bpm: number; time_signature: string; beats_per_bar: number; tempo_curve: { t: number; bpm: number }[] } | null
  chords: Seg[]; chords_original: Seg[]; edit_version: number | null; edit_versions: number
  key: { name: string; root: number; mode: string; confidence: number; regions: { start: number; end: number; name: string }[]; alternatives: { name: string; score: number }[] } | null
  sections: Section[] | null
  harmony: { segments: { start: number; end: number; label: string; numeral: string; function: string | null; note: string | null; scale: string | null; key: string }[]; loops: { progression: string; count: number }[] } | null
  stems: string[]; lyrics: { language: string; lines: { start: number; end: number; text: string; words: { start: number; end: number; word: string; chords: string[] }[] }[] } | null
  has_notes: boolean; flats: boolean; simplified?: Record<string, Seg[]>
  stems_advanced: string[]; stem_labels: Record<string, string>; video: boolean; youtube_id: string | null
}
export interface Shape { frets: (number | null)[] | null; notes: (number | null)[]; difficulty: number; fingers: number; barre: { fret: number; from: number; to: number } | null; base_fret: number | null; rank: number; level: string }

function token() { return useSettings.getState().token }
/** Server base URL: empty on the web build (same origin); set in Settings for the Android app. */
export function base() { return (useSettings.getState().server || '').replace(/\/+$/, '') }
export const isNative = () => !!(window as any).Capacitor?.isNativePlatform?.()

export async function api<T = any>(path: string, opts: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = { ...(opts.headers as any) }
  if (token()) headers.Authorization = `Bearer ${token()}`
  if (opts.body && !(opts.body instanceof FormData)) headers['Content-Type'] = 'application/json'
  if (isNative() && !base()) throw new Error('Set your ChordLab server address in Settings')
  const r = await fetch(base() + path, { ...opts, headers })
  if (!r.ok) {
    let msg = r.statusText
    try { msg = (await r.json()).detail || msg } catch { /* not json */ }
    throw new Error(typeof msg === 'string' ? msg : JSON.stringify(msg))
  }
  const ct = r.headers.get('content-type') || ''
  return (ct.includes('json') ? r.json() : r.text()) as Promise<T>
}

export function url(path: string, params: Record<string, string | number | boolean> = {}) {
  const q = new URLSearchParams(Object.entries(params).map(([k, v]) => [k, String(v)]))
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
