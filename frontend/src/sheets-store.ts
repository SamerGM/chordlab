// Local-first chord sheets: IndexedDB is the source of truth on the device, the server (if configured
// and reachable) is a sync target. Sheets therefore work fully offline in the Android app.
import { del, get, keys, set } from 'idb-keyval'
import { api } from './api'
import { Sheet } from './sheet'

const K = (id: string) => `sheet:${id}`

export async function localSheets(): Promise<Sheet[]> {
  const ks = (await keys()).filter((k) => String(k).startsWith('sheet:'))
  const all = await Promise.all(ks.map((k) => get(k)))
  return (all.filter(Boolean) as (Sheet & { deleted?: boolean })[]).filter((s) => !s.deleted).sort((a, b) => b.updated - a.updated)
}

export async function getSheet(id: string): Promise<Sheet | undefined> {
  const s = (await get(K(id))) as (Sheet & { deleted?: boolean }) | undefined
  if (s && !s.deleted) return s
  try { const r = await api<Sheet>(`/api/sheets/${id}`); await set(K(id), r); return r } catch { return undefined }
}

export async function saveSheet(s: Sheet): Promise<Sheet> {
  const row = { ...s, updated: Date.now() / 1000 }
  await set(K(s.id), row)
  api(`/api/sheets/${s.id}`, { method: 'PUT', body: JSON.stringify(row) }).catch(() => { /* offline: synced later */ })
  return row
}

export async function deleteSheet(id: string) {
  const s = await get(K(id))
  await set(K(id), { ...(s || { id }), deleted: true, updated: Date.now() / 1000 })
  api(`/api/sheets/${id}`, { method: 'DELETE' }).then(() => del(K(id))).catch(() => {})
}

/** Two-way sync by last-modified time. Silent no-op when offline or no server configured. */
export async function syncSheets(): Promise<void> {
  let remote: Sheet[]
  try { remote = await api<Sheet[]>('/api/sheets') } catch { return }
  const ks = (await keys()).filter((k) => String(k).startsWith('sheet:'))
  const local = new Map<string, Sheet & { deleted?: boolean }>()
  for (const k of ks) { const s = await get(k); if (s) local.set((s as Sheet).id, s as Sheet) }
  for (const r of remote) {
    const l = local.get(r.id)
    if (!l || r.updated > l.updated) { if (!l?.deleted) await set(K(r.id), r) }
  }
  const rmap = new Map(remote.map((r) => [r.id, r]))
  for (const [id, l] of local) {
    const r = rmap.get(id)
    if (l.deleted) { await api(`/api/sheets/${id}`, { method: 'DELETE' }).then(() => del(K(id))).catch(() => {}); continue }
    if (!r || l.updated > r.updated) await api(`/api/sheets/${id}`, { method: 'PUT', body: JSON.stringify(l) }).catch(() => {})
  }
}
