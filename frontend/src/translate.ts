// Translate lyric lines on the device; results are cached per song so it runs once.
import { get, set } from 'idb-keyval'

let worker: Worker | null = null
let seq = 0

export type TransProgress = (p: { download?: number; done?: number }) => void

export async function translateLines(songId: string, texts: string[], from: 'ar' | 'en', to: 'ar' | 'en', onProgress?: TransProgress): Promise<string[]> {
  const key = `tr:${songId}:${from}-${to}:${texts.length}`
  const hit = await get<string[]>(key).catch(() => undefined)
  if (hit && hit.length === texts.length) return hit
  worker ||= new Worker(new URL('./engine/translateWorker.ts', import.meta.url), { type: 'module' })
  const id = ++seq
  const res = await new Promise<string[]>((resolve, reject) => {
    const h = (e: MessageEvent) => {
      const m = e.data
      if (m.id !== id) return
      if (m.progress !== undefined) onProgress?.({ download: m.progress })
      if (m.done !== undefined) onProgress?.({ done: m.done })
      if (m.result) { worker!.removeEventListener('message', h); resolve(m.result) }
      if (m.error) { worker!.removeEventListener('message', h); reject(new Error(m.error)) }
    }
    worker!.addEventListener('message', h)
    worker!.postMessage({ id, texts, from, to })
  })
  set(key, res).catch(() => {})
  return res
}

export async function cachedTranslation(songId: string, n: number, from: 'ar' | 'en', to: 'ar' | 'en'): Promise<string[] | null> {
  const v = await get<string[]>(`tr:${songId}:${from}-${to}:${n}`).catch(() => undefined)
  return v && v.length === n ? v : null
}

/** Save an edited translation (the user can fix lines in the lyrics editor). */
export async function saveTranslation(songId: string, lines: string[], from: 'ar' | 'en', to: 'ar' | 'en') {
  await set(`tr:${songId}:${from}-${to}:${lines.length}`, lines)
}
