import { t } from '../i18n'
import { useEffect, useRef, useState } from 'react'
import { api, listSongs, SongRow } from '../api'
import { fmtTime } from '../chords'

export default function Library({ go }: { go: (h: string) => void }) {
  const [rows, setRows] = useState<SongRow[]>([])
  const [q, setQ] = useState('')
  const [tag, setTag] = useState('')
  const [link, setLink] = useState('')
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)
  const [drag, setDrag] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  const load = () => listSongs(q).then(setRows).catch((e) => setMsg(e.message))
  useEffect(() => { load() }, [q])
  useEffect(() => {
    if (!rows.some((r) => r.state !== 'ready' && r.state !== 'error' || r.progress < 1 && r.state === 'ready')) return
    const t = setTimeout(load, 3000)
    return () => clearTimeout(t)
  }, [rows])

  const upload = async (files: FileList | File[]) => {
    setBusy(true); setMsg('')
    try {
      for (const f of Array.from(files)) {
        const fd = new FormData()
        fd.append('file', f)
        fd.append('title', f.name.replace(/\.[^.]+$/, ''))
        await api('/api/songs/upload', { method: 'POST', body: fd })
      }
      load()
    } catch (e: any) { setMsg(e.message) } finally { setBusy(false) }
  }
  const importLink = async () => {
    if (!link.trim()) return
    setBusy(true); setMsg('')
    try { await api('/api/songs/import', { method: 'POST', body: JSON.stringify({ url: link.trim() }) }); setLink(''); load() }
    catch (e: any) { setMsg(e.message) } finally { setBusy(false) }
  }
  const del = async (r: SongRow) => { if (confirm(`Delete "${r.title}"?`)) { await api(`/api/songs/${r.id}`, { method: 'DELETE' }); load() } }
  const fav = async (r: SongRow) => { await api(`/api/songs/${r.id}`, { method: 'PATCH', body: JSON.stringify({ favorite: !r.favorite }) }); load() }
  const addTag = async (r: SongRow) => {
    const t = prompt('Tags (comma separated)', (r.tags || []).join(', '))
    if (t === null) return
    await api(`/api/songs/${r.id}`, { method: 'PATCH', body: JSON.stringify({ tags: t.split(',').map((x) => x.trim()).filter(Boolean) }) }); load()
  }
  const allTags = [...new Set(rows.flatMap((r) => r.tags || []))]
  const shown = rows.filter((r) => !tag || (r.tags || []).includes(tag)).sort((a, b) => Number(b.favorite) - Number(a.favorite))

  return (
    <div className="pad">
      <div className={`import${drag ? ' drag' : ''}`}
        onDragOver={(e) => { e.preventDefault(); setDrag(true) }} onDragLeave={() => setDrag(false)}
        onDrop={(e) => { e.preventDefault(); setDrag(false); upload(e.dataTransfer.files) }}>
        <div className="import-row">
          <input value={link} onChange={(e) => setLink(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && importLink()}
            placeholder={t("Paste a YouTube, SoundCloud, Google Drive or Dropbox link…")} />
          <button className="primary" onClick={importLink} disabled={busy}>{t("Import link")}</button>
          <span className="muted">{t("or")}</span>
          <button onClick={() => fileRef.current?.click()} disabled={busy}>{t("Upload files")}</button>
          <input ref={fileRef} type="file" multiple accept="audio/*,video/*,.flac,.m4a,.opus,.mkv" hidden onChange={(e) => e.target.files && upload(e.target.files)} />
        </div>
        <div className="muted small">{t("Drop audio/video files here. On a phone, \"Upload files\" also reaches iCloud Drive / Google Drive via the system picker.")}</div>
        {msg && <div className="err">{msg}</div>}
      </div>

      <div className="toolbar">
        <input className="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("Search title or artist")} />
        <select value={tag} onChange={(e) => setTag(e.target.value)}><option value="">{t("All tags")}</option>{allTags.map((t) => <option key={t}>{t}</option>)}</select>
        <span className="muted">{shown.length} {t('songs')}</span>
      </div>

      <div className="songlist">
        {shown.map((r) => (
          <div key={r.id} className="songrow">
            <button className="star" onClick={() => fav(r)}>{r.favorite ? '★' : '☆'}</button>
            <div className="meta" onClick={() => (r.state === 'ready' || r.state === 'analyzing') && go(`#/song/${r.id}`)}>
              <div className="title">{r.title}</div>
              <div className="muted small">{r.artist} {r.duration ? '· ' + fmtTime(r.duration) : ''} {r.key ? '· ' + r.key : ''} {r.bpm ? '· ' + Math.round(r.bpm) + ' BPM' : ''}
                {(r.tags || []).map((t) => <span key={t} className="tag">{t}</span>)}</div>
            </div>
            <div className="state">
              {r.state === 'error' ? <span className="err small" title={r.error}>error: {r.error.slice(0, 60)}</span>
                : r.progress < 1 ? <><div className="progress small"><div style={{ width: `${r.progress * 100}%` }} /></div><span className="muted small">{r.stage || r.state}</span></>
                  : <span className="ok small">{t("ready")}</span>}
            </div>
            <button onClick={() => addTag(r)} title={t("Tags")}>#</button>
            <button onClick={() => del(r)} title={t("Delete")}>🗑</button>
          </div>
        ))}
        {!shown.length && <div className="muted pad">{t("No songs yet — import a link or upload a file.")}</div>}
      </div>
    </div>
  )
}
