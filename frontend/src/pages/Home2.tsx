import { useEffect, useRef, useState } from 'react'
import { api, listSongs, SongRow } from '../api'
import { fmtTime } from '../chords'
import { t } from '../i18n'
import { levelName, levelStars, useSettings } from '../store'
import { Stars } from '../ui/bits'
import { I, Inst, INST_NAME, InstIcon } from '../ui/icons'

export const ytId = (u = '') => (/(?:youtu\.be\/|v=|\/shorts\/|\/embed\/)([A-Za-z0-9_-]{11})/.exec(u) || [])[1] || ''
export const thumbOf = (r: { source_ref?: string; source_type?: string }) => { const y = ytId(r.source_ref); return y ? `https://i.ytimg.com/vi/${y}/mqdefault.jpg` : '' }

/** Recent = pinned first, then by last opened (or added). */
export function recent(rows: SongRow[], opened: Record<string, number>, pinned: string[]) {
  const ts = (r: SongRow) => Math.max(opened[r.id] || 0, (r.created || 0) * 1000)
  return [...rows].sort((a, b) => (pinned.includes(b.id) ? 1 : 0) - (pinned.includes(a.id) ? 1 : 0) || ts(b) - ts(a))
}

export function SongItem({ r, pinned }: { r: SongRow & { source_ref?: string }; pinned?: boolean }) {
  const th = thumbOf(r)
  const busy = r.state !== 'ready' && r.state !== 'error'
  return (
    <a className="n-songrow" href={busy ? `#/getting/${r.id}` : `#/song/${r.id}`}>
      <span className="n-thumb" style={th ? { backgroundImage: `url(${th})` } : undefined}>{!th && (r.source_type === 'voice' ? <I.sing style={{ width: 24 }} /> : <I.file style={{ width: 24 }} />)}</span>
      <span className="n-grow">
        <span className="t n-ell" style={{ display: 'block' }} dir="auto">{r.title}</span>
        <span className="n-small n-muted n-ell" style={{ display: 'block' }}>{r.artist || (r.duration ? fmtTime(r.duration) : '')}</span>
        {busy && <span className="n-progress"><div style={{ width: `${Math.max(4, r.progress * 100)}%` }} /></span>}
        {r.state === 'error' && <span className="n-small" style={{ color: 'var(--err)' }}>{t('Could not get the chords')}</span>}
      </span>
      {pinned && <I.pin style={{ width: 14, color: 'var(--accent)' }} />}
      {r.key && r.state === 'ready' && <span className="n-badge acc"><bdi>{r.key}</bdi></span>}
    </a>
  )
}

export function HomePage() {
  const s = useSettings()
  const [rows, setRows] = useState<SongRow[] | null>(null)
  const [err, setErr] = useState('')
  const file = useRef<HTMLInputElement>(null)
  useEffect(() => {
    let h: any
    const load = () => listSongs().then((r) => { setRows(r); if (r.some((x) => x.state !== 'ready' && x.state !== 'error')) h = setTimeout(load, 4000) }).catch((e) => { setRows([]); setErr(e.message) })
    load()
    return () => clearTimeout(h)
  }, [])
  const upload = async (f: File) => {
    const fd = new FormData()
    fd.append('file', f)
    try {
      const r = await api<{ id: string }>('/api/songs/upload', { method: 'POST', body: fd })
      location.hash = `#/getting/${r.id}`
    } catch (e: any) { setErr(e.message) }
  }
  const inst = (['guitar', 'piano', 'bass'].includes(s.instrument) ? s.instrument : 'guitar') as Inst
  return (
    <div className="n-page">
      <div className="n-top">
        <div className="n-brand"><span className="logo"><I.logo /></span><span>Chord <span style={{ color: 'var(--accent)' }}>Lab</span></span></div>
        {s.role === 'musician' && <a className="n-instchip" href="#/settings" title={`${t(INST_NAME[inst])} · ${t(levelName(s.level))}`}><InstIcon inst={inst} size={22} /><Stars n={levelStars(s.level)} size={10} /></a>}
        <a className="n-iconbtn btn" href="#/settings" aria-label={t('Settings')}><I.settings /></a>
      </div>
      <div className="n-hero">{t('Get the chords of any song')}</div>
      <div className="n-ways">
        <a className="n-way main btn" href="#/find"><span className="wi"><I.youtube /></span><span><b style={{ display: 'block' }}>{t('YouTube and links')}</b><span>{t('Search YouTube or SoundCloud, or paste any link')}</span></span><span className="arrow">›</span></a>
        <a className="n-way btn" href="#/live"><span className="wi" style={{ color: '#7DD3FC' }}><I.live /></span><b>{t('Listen live')}</b><span>{t('Chords from the mic as music plays')}</span></a>
        <button className="n-way" onClick={() => file.current?.click()}><span className="wi" style={{ color: '#FDBA74' }}><I.file /></span><b>{t('My files')}</b><span>{t('Songs and videos on this phone')}</span></button>
        <a className="n-way btn" href="#/sing"><span className="wi" style={{ color: '#E9A8F2' }}><I.sing /></span><b>{t('Sing a melody')}</b><span>{t('Hum it, get chords that fit')}</span></a>
        <a className="n-way btn" href="#/sheets"><span className="wi" style={{ color: '#FFB547' }}><I.sheet /></span><b>{t('Chord sheets')}</b><span>{t('Write or paste lyrics with chords')}</span></a>
      </div>
      <input ref={file} type="file" accept="audio/*,video/*" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) upload(f); e.target.value = '' }} />
      {err && <div className="n-err">{err}</div>}
      <div className="n-h2">{t('Quick tools')}</div>
      <div className="n-row" style={{ gap: 8 }}>
        <a className="n-tool btn" href="#/tuner"><I.tempo style={{ width: 20, color: 'var(--accent)' }} /><b>{t('Tuner')}</b></a>
        <a className="n-tool btn" href="#/metronome"><I.metronome style={{ width: 20, color: 'var(--accent)' }} /><b>{t('Metronome')}</b></a>
      </div>
      <div className="n-h2">{t('Recent songs')}{rows && rows.length > 5 && <a href="#/library">{t('See all')}</a>}</div>
      {rows === null ? <div className="n-muted">{t('Loading…')}</div>
        : rows.length ? recent(rows, s.opened, s.pinned).slice(0, 5).map((r) => <SongItem key={r.id} r={r} pinned={s.pinned.includes(r.id)} />)
          : <div className="n-empty">{t('Your songs will appear here. Start with YouTube, a file or Listen live.')}</div>}
    </div>
  )
}

export function LibraryPage() {
  const [rows, setRows] = useState<SongRow[] | null>(null)
  const [q, setQ] = useState('')
  useEffect(() => { const h = setTimeout(() => listSongs(q).then(setRows).catch(() => setRows([])), 200); return () => clearTimeout(h) }, [q])
  return (
    <div className="n-page">
      <div className="n-top"><h1>{t('Library')}</h1><a className="btn n-chipbtn" href="#/setlists">{t('Setlists')}</a></div>
      <div className="n-search" style={{ margin: '8px 0 14px' }}><I.search /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('Search my songs')} /></div>
      {rows === null ? <div className="n-muted">{t('Loading…')}</div> : rows.length ? rows.map((r) => <SongItem key={r.id} r={r} />) : <div className="n-empty">{t('Nothing here yet.')}</div>}
    </div>
  )
}
