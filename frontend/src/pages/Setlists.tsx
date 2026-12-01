import { t } from '../i18n'
import { useEffect, useState } from 'react'
import { api, listSongs, SongRow } from '../api'

interface Setlist { id: string; name: string; notes: string; song_ids: string[]; settings: Record<string, { transpose?: number; capo?: number }> }

export default function Setlists({ go }: { go: (h: string) => void }) {
  const [lists, setLists] = useState<Setlist[]>([])
  const [songs, setSongs] = useState<SongRow[]>([])
  const [sel, setSel] = useState<Setlist | null>(null)
  const [name, setName] = useState('')
  const load = () => api<Setlist[]>('/api/setlists').then((l) => { setLists(l); if (sel) setSel(l.find((x) => x.id === sel.id) || null) })
  useEffect(() => { load(); listSongs().then(setSongs).catch(() => {}) }, [])
  const save = async (s: Setlist) => { await api(`/api/setlists/${s.id}`, { method: 'PUT', body: JSON.stringify(s) }); setSel(s); load() }
  const create = async () => { if (!name.trim()) return; const s = await api<Setlist>('/api/setlists', { method: 'POST', body: JSON.stringify({ name }) }); setName(''); setSel(s); load() }
  const byId = Object.fromEntries(songs.map((s) => [s.id, s]))
  const move = (i: number, d: number) => {
    if (!sel) return
    const ids = [...sel.song_ids]
    const j = i + d
    if (j < 0 || j >= ids.length) return
    ;[ids[i], ids[j]] = [ids[j], ids[i]]
    save({ ...sel, song_ids: ids })
  }
  const total = sel ? sel.song_ids.reduce((t, id) => t + (byId[id]?.duration || 0), 0) : 0
  return (
    <div className="pad setlists">
      <div className="sl-side">
        <h3>{t("Setlists")}</h3>
        <div className="toolbar"><input value={name} onChange={(e) => setName(e.target.value)} placeholder={t("New setlist name")} onKeyDown={(e) => e.key === 'Enter' && create()} /><button onClick={create}>{t("Add")}</button></div>
        {lists.map((l) => <div key={l.id} className={`sl-item${sel?.id === l.id ? ' on' : ''}`} onClick={() => setSel(l)}>{l.name} <span className="muted">({l.song_ids.length})</span></div>)}
      </div>
      {sel && (
        <div className="sl-main">
          <div className="toolbar">
            <input value={sel.name} onChange={(e) => setSel({ ...sel, name: e.target.value })} onBlur={() => save(sel)} className="title-input" />
            <span className="muted">{sel.song_ids.length} songs · {Math.round(total / 60)} min</span>
            <button onClick={async () => { if (confirm('Delete setlist?')) { await api(`/api/setlists/${sel.id}`, { method: 'DELETE' }); setSel(null); load() } }}>{t("Delete")}</button>
          </div>
          <textarea value={sel.notes} placeholder={t("Notes (venue, band, reminders…)")} onChange={(e) => setSel({ ...sel, notes: e.target.value })} onBlur={() => save(sel)} />
          <ol className="sl-songs">
            {sel.song_ids.map((id, i) => (
              <li key={id + i}>
                <span className="link" onClick={() => go(`#/song/${id}`)}>{byId[id]?.title || id}</span>
                <span className="muted small">{byId[id]?.key} {byId[id]?.bpm ? '· ' + Math.round(byId[id].bpm) + ' BPM' : ''}</span>
                <label className="small">{t("transpose")} <input type="number" min={-12} max={12} value={sel.settings[id]?.transpose ?? 0}
                  onChange={(e) => save({ ...sel, settings: { ...sel.settings, [id]: { ...sel.settings[id], transpose: +e.target.value } } })} /></label>
                <label className="small">{t("capo")} <input type="number" min={0} max={9} value={sel.settings[id]?.capo ?? 0}
                  onChange={(e) => save({ ...sel, settings: { ...sel.settings, [id]: { ...sel.settings[id], capo: +e.target.value } } })} /></label>
                <button onClick={() => move(i, -1)}>↑</button><button onClick={() => move(i, 1)}>↓</button>
                <button onClick={() => save({ ...sel, song_ids: sel.song_ids.filter((_, k) => k !== i) })}>✕</button>
              </li>
            ))}
          </ol>
          <select value="" onChange={(e) => e.target.value && save({ ...sel, song_ids: [...sel.song_ids, e.target.value] })}>
            <option value="">{t("+ Add song…")}</option>
            {songs.filter((s) => !sel.song_ids.includes(s.id)).map((s) => <option key={s.id} value={s.id}>{s.title}</option>)}
          </select>
        </div>
      )}
    </div>
  )
}
