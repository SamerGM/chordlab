import { useEffect, useRef, useState } from 'react'
import { api, listSongs, SongRow } from '../api'
import { fmtTime } from '../chords'
import { t } from '../i18n'
import { levelName, levelStars, useSettings } from '../store'
import { Stars } from '../ui/bits'
import { I, Inst, INST_NAME, InstIcon } from '../ui/icons'
import { SharedLyrics } from './LyricsCheck'
import { TrimFile } from '../components/TrimFile'
import { IMPORT_ACCEPT } from '../worshipImport'
import { linkInfo, ScLogo, YtLogo } from './Find'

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
      <span className="n-grow" dir={/[\u0600-\u06FF]/.test(r.title) ? 'rtl' : 'ltr'} style={{ textAlign: 'start' }}>
        <span className="t n-ell" style={{ display: 'block' }}>{r.title}</span>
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
  const [picked, setPicked] = useState<File | null>(null)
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
  const [ask, setAsk] = useState<{ site: 'youtube' | 'soundcloud'; url: string; title?: string; thumb?: string | null } | null>(null)
  // YouTube / SoundCloud: a link you just copied is offered first, otherwise the site opens straight away
  const openSite = async (site: 'youtube' | 'soundcloud') => {
    let clip = ''
    try { clip = ((await navigator.clipboard?.readText?.()) || '').trim() } catch { /* no clipboard access */ }
    const ok = site === 'youtube' ? /(youtu\.be\/|youtube\.com\/(watch|shorts|live))/i.test(clip) : /soundcloud\.com\/[^/]+\/[^/?]+/i.test(clip)
    if (!ok) { location.hash = `#/find?site=${site}`; return }
    const y = ytId(clip)
    setAsk({ site, url: clip, thumb: y ? `https://i.ytimg.com/vi/${y}/mqdefault.jpg` : null })
    linkInfo(clip).then((x) => setAsk((a) => a && a.url === clip ? { ...a, title: x.title || a.title, thumb: x.thumbnail ?? a.thumb } : a)).catch(() => {})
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
      <div className="n-ways hm-grid">
        <button className="n-way" onClick={() => openSite('youtube')}><span className="wi"><YtLogo className="hm-logo" /></span><b>YouTube</b><span>{t('Search or paste a video link')}</span></button>
        <button className="n-way" onClick={() => openSite('soundcloud')}><span className="wi"><ScLogo className="hm-logo" /></span><b>SoundCloud</b><span>{t('Search or paste a track link')}</span></button>
        <button className="n-way" onClick={() => file.current?.click()}><span className="wi" style={{ color: '#FDBA74' }}><I.file /></span><b>{t('My files')}</b><span>{t('Songs and videos on this phone')}</span></button>
        <a className="n-way btn" href="#/live"><span className="wi" style={{ color: '#7DD3FC' }}><I.live /></span><b>{t('Listen')}</b><span>{t('Chords from your instrument or voice')}</span></a>
      </div>
      <input ref={file} type="file" accept="audio/*,video/*" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) setPicked(f); e.target.value = '' }} />
      {picked && <TrimFile file={picked} onCancel={() => setPicked(null)} onUse={(f) => { setPicked(null); upload(f) }} />}
      {err && <div className="n-err">{err}</div>}
      {ask && <div className="n-scrim" onClick={() => setAsk(null)}><div className="n-sheetbox" onClick={(e) => e.stopPropagation()}>
        <div className="grab" />
        <h3>{t('Use the copied link?')}</h3>
        <div className="hm-clip">
          <span className="th" style={ask.thumb ? { backgroundImage: `url(${ask.thumb})` } : undefined}>{!ask.thumb && (ask.site === 'youtube' ? <YtLogo className="hm-logo" /> : <ScLogo className="hm-logo" />)}</span>
          <span className="n-grow" style={{ minWidth: 0 }}><b dir="auto" className="n-ell" style={{ display: 'block' }}>{ask.title || t('Copied link')}</b>
            <span className="src">{ask.site === 'youtube' ? <YtLogo className="fd-mini" /> : <ScLogo className="fd-mini" />}{ask.site === 'youtube' ? 'YouTube' : 'SoundCloud'}</span>
            <span className="n-small n-muted n-ell" style={{ display: 'block' }}>{ask.url}</span></span>
        </div>
        <button className="primary n-btn block" style={{ marginTop: 14, height: 52, fontSize: 16 }} onClick={() => { const u = ask.url; setAsk(null); location.hash = `#/find?link=${encodeURIComponent(u)}` }}>{t('Use this link')}</button>
        <button className="n-btn block" style={{ marginTop: 8, height: 48 }} onClick={() => { const st = ask.site; setAsk(null); location.hash = `#/find?site=${st}` }}>{ask.site === 'youtube' ? t('Open YouTube instead') : t('Open SoundCloud instead')}</button>
      </div></div>}
      <div className="n-h2">{t('Quick tools')}</div>
      <div className="hm-tools">
        <a className="hm-tool btn" href="#/tuner"><span className="hm-tic"><I.tuner /></span><b>{t('Tuner')}</b></a>
        <a className="hm-tool btn" href="#/metronome"><span className="hm-tic"><I.metronome /></span><b>{t('Metronome')}</b></a>
      </div>
      <div className="n-h2">{t('Recent songs')}{rows && rows.length > 5 && <a href="#/library">{t('See all')}</a>}</div>
      {rows === null ? <div className="n-muted">{t('Loading…')}</div>
        : rows.length ? recent(rows, s.opened, s.pinned).slice(0, 5).map((r) => <SongItem key={r.id} r={r} pinned={s.pinned.includes(r.id)} />)
          : <div className="n-empty">{t('Your songs will appear here. Start with YouTube, SoundCloud or a file.')}</div>}
    </div>
  )
}

const SRC_LABEL: Record<string, string> = { easyworship: 'EasyWorship', propresenter: 'ProPresenter', zionworx: 'ZionWorx', openlyrics: 'OpenLyrics', chordpro: 'ChordPro', ccli: 'CCLI', word: 'Word', file: 'File', paste: 'Pasted', share: 'Shared' }

export function LibraryPage({ tab: tab0 }: { tab?: string } = {}) {
  const [tab, setTab] = useState<'songs' | 'setlists' | 'lyrics'>((['songs', 'setlists', 'lyrics'].includes(tab0 || '') ? tab0 : 'songs') as any)
  return (
    <div className="n-page">
      <div className="n-top"><h1>{t('Library')}</h1></div>
      <div className="n-seg" style={{ margin: '6px 0 12px' }}>
        <button className={tab === 'songs' ? 'on acc' : ''} onClick={() => setTab('songs')}>{t('Songs')}</button>
        <button className={tab === 'setlists' ? 'on acc' : ''} onClick={() => setTab('setlists')}>{t('Setlists')}</button>
        <button className={tab === 'lyrics' ? 'on acc' : ''} onClick={() => setTab('lyrics')}>{t('My lyrics')}</button>
      </div>
      {tab === 'songs' ? <SongsTab /> : tab === 'setlists' ? <SetlistsTab /> : <MyLyricsTab />}
    </div>
  )
}

function SongsTab() {
  const [rows, setRows] = useState<(SongRow & { time?: string; match?: string })[] | null>(null)
  const [q, setQ] = useState('')
  const [drag, setDrag] = useState(false)
  const [msg, setMsg] = useState('')
  useEffect(() => { const h = setTimeout(() => listSongs(q).then(setRows as any).catch(() => setRows([])), 200); return () => clearTimeout(h) }, [q])
  const drop = async (files: FileList) => {
    for (const f of Array.from(files)) {
      if (!/^(audio|video)\//.test(f.type) && !/\.(mp3|m4a|wav|flac|ogg|opus|aac|mp4|mov|webm|mkv)$/i.test(f.name)) continue
      setMsg(`${t('Adding')} ${f.name}…`)
      const fd = new FormData(); fd.append('file', f)
      try { const r = await api<{ id: string }>('/api/songs/upload', { method: 'POST', body: fd }); if (files.length === 1) location.hash = `#/getting/${r.id}` } catch (e: any) { setMsg(e.message) }
    }
    setMsg(''); listSongs(q).then(setRows as any)
  }
  return <div onDragOver={(e) => { e.preventDefault(); setDrag(true) }} onDragLeave={() => setDrag(false)} onDrop={(e) => { e.preventDefault(); setDrag(false); drop(e.dataTransfer.files) }} className={drag ? 'n-dropping' : ''}>
    <div className="n-search" style={{ margin: '0 0 12px' }}><I.search /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('Search titles, artists and lyrics')} dir="auto" /></div>
    {msg && <p className="n-small n-muted">{msg}</p>}
    {drag && <div className="n-dropzone">{t('Drop audio or video files to add them')}</div>}
    {rows === null ? <div className="n-muted">{t('Loading…')}</div> : rows.length ? rows.map((r) => <div key={r.id} className="n-librow">
      <SongItem r={r} />
      {r.state === 'ready' && <div className="n-libmeta">{r.key && <span><i>{t('Key')}</i>{r.key}</span>}{r.bpm ? <span><i>{t('Tempo')}</i>{Math.round(r.bpm)}</span> : null}{r.time && <span><i>{t('Time')}</i>{r.time}</span>}{r.match === 'lyrics' && <span className="hit">{t('found in the lyrics')}</span>}</div>}
    </div>) : <div className="n-empty">{q ? t('No songs match.') : t('Nothing here yet.')}</div>}
  </div>
}

function SetlistsTab() {
  const [lists, setLists] = useState<{ id: string; name: string; song_ids: string[] }[] | null>(null)
  useEffect(() => { api<any[]>('/api/setlists').then(setLists).catch(() => setLists([])) }, [])
  return <div>
    <a className="n-btn block" href="#/setlists" style={{ marginBottom: 10 }}>{t('New or edit setlists')}</a>
    {lists === null ? <div className="n-muted">{t('Loading…')}</div> : !lists.length ? <div className="n-empty">{t('No setlists yet. Make one for Sunday or a gig.')}</div>
      : lists.map((l) => <div key={l.id} className="n-songrow" style={{ cursor: 'default' }}>
        <span className="n-thumb"><I.library style={{ width: 22 }} /></span>
        <span className="n-grow"><span className="t" dir="auto" style={{ display: 'block' }}>{l.name}</span><span className="n-small n-muted">{l.song_ids.length} {t('songs')}</span></span>
        <a className="n-chipbtn" href="#/setlists">{t('Edit')}</a>
        <a className="n-chipbtn" href={`#/export/setlist/${l.id}`}><I.share style={{ width: 14 }} /> {t('Export')}</a>
      </div>)}
  </div>
}

function MyLyricsTab() {
  const [items, setItems] = useState<{ id: string; title: string; artist: string; text: string; source: string }[] | null>(null)
  const [q, setQ] = useState('')
  const [guide, setGuide] = useState(false)
  const [busy, setBusy] = useState('')
  const [open, setOpen] = useState<{ id: string; title: string; text: string } | null>(null)
  const [useFor, setUseFor] = useState('')
  const [drag, setDrag] = useState(false)
  const file = useRef<HTMLInputElement>(null)
  const load = () => api<any[]>(`/api/lyrics_library?q=${encodeURIComponent(q)}`).then(setItems).catch(() => setItems([]))
  useEffect(() => { const h = setTimeout(load, 200); return () => clearTimeout(h) }, [q])
  const doImport = async (files: File[]) => {
    if (!files.length) return
    setBusy(t('Reading the files…'))
    try {
      const { importWorshipFiles } = await import('../worshipImport')
      const r = await importWorshipFiles(files)
      if (r.items.length) {
        const res = await api<{ added: number; total: number }>('/api/lyrics_library', { method: 'POST', body: JSON.stringify(r.items) })
        setBusy(`${t('Added')} ${res.added} ${t('songs')}${res.added < r.items.length ? ` (${r.items.length - res.added} ${t('already in the library')})` : ''}. ${r.notes.join(' · ')}`)
      } else setBusy(r.notes.join(' · ') || t('No lyrics found in these files.'))
      load()
    } catch (e: any) { setBusy(e.message) }
  }
  if (useFor) return <SharedLyrics text={useFor} onDone={() => setUseFor('')} />
  return <div onDragOver={(e) => { e.preventDefault(); setDrag(true) }} onDragLeave={() => setDrag(false)} onDrop={(e) => { e.preventDefault(); setDrag(false); doImport(Array.from(e.dataTransfer.files)) }}>
    <p className="n-small n-muted" style={{ marginTop: 0 }}>{t('Lyrics you keep here are checked first for every new song.')}</p>
    <div className="n-row" style={{ gap: 8, marginBottom: 10 }}>
      <button className="primary n-btn n-grow" onClick={() => file.current?.click()}><I.file style={{ width: 16 }} /> {t('Import lyrics')}</button>
      <button className="n-btn" onClick={() => setGuide(!guide)}>{t('Where are my files?')}</button>
      <input ref={file} type="file" multiple hidden accept={IMPORT_ACCEPT} onChange={(e) => { doImport(Array.from(e.target.files || [])); e.target.value = '' }} />
    </div>
    {guide && <div className="ly-tip" style={{ gap: 6 }}>
      <b>EasyWorship 6 / 7</b><span>{t('Pick both')} <code>Songs.db</code> + <code>SongWords.db</code> — C:\Users\Public\Documents\Softouch\EasyWorship\Default\v6.1\Databases\Data</span>
      <b>EasyWorship 2007 / 2009</b><span>{t('Pick both')} <code>Songs.DB</code> + <code>Songs.MB</code> — C:\Users\Public\Documents\Softouch\EasyWorship\Default\Databases\Data</span>
      <b>ProPresenter 6 / 7</b><span><code>.pro6</code> / <code>.pro</code> — Documents\ProPresenter6 · Documents\ProPresenter\Libraries\Default</span>
      <b>ZionWorx</b><span>{t('Its song database must be exported to CSV first (OpenLP\'s manual explains the free converter), then pick the .csv here.')}</span>
      <b>{t('Also')}</b><span>OpenLyrics (.xml), ChordPro (.cho), CCLI SongSelect (.usr / .txt), {t('text')} (.txt), Word (.docx)</span>
    </div>}
    {busy && <p className="n-small" style={{ color: '#FFB547' }}>{busy}</p>}
    {drag && <div className="n-dropzone">{t('Drop worship files here')}</div>}
    <div className="n-search" style={{ margin: '0 0 12px' }}><I.search /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('Search title or words')} dir="auto" /></div>
    {items === null ? <div className="n-muted">{t('Loading…')}</div> : !items.length ? <div className="n-empty">{t('No lyrics yet. Import from EasyWorship, ProPresenter, ZionWorx or files.')}</div>
      : items.map((it) => <button key={it.id} className="n-songrow" style={{ width: '100%', textAlign: 'start' }} onClick={() => setOpen(it)}>
        <span className="n-thumb"><I.sheet style={{ width: 22 }} /></span>
        <span className="n-grow" style={{ minWidth: 0 }}><span className="t n-ell" dir="auto" style={{ display: 'block' }}>{it.title}</span>
          <span className="n-small n-muted n-ell" dir="auto" style={{ display: 'block' }}>{it.text.split('\n').find((l) => l.trim() && !/^\[/.test(l)) || ''}</span></span>
        <span className="n-badge">{SRC_LABEL[it.source] || it.source}</span>
      </button>)}
    {open && <div className="n-scrim" onClick={() => setOpen(null)}><div className="n-sheetbox" onClick={(e) => e.stopPropagation()}>
      <div className="grab" /><h3 dir="auto">{open.title}</h3>
      <div className="ly-prev" dir="auto" style={{ maxHeight: '50vh', overflow: 'auto', whiteSpace: 'pre-wrap' }}>{open.text}</div>
      <div className="n-row" style={{ gap: 8, marginTop: 10 }}>
        <button className="n-btn" onClick={async () => { if (confirm(t('Delete these lyrics?'))) { await api(`/api/lyrics_library/${open.id}`, { method: 'DELETE' }); setOpen(null); load() } }}>{t('Delete')}</button>
        <span className="n-grow" />
        <button className="primary n-btn" onClick={() => { setUseFor(open.text); setOpen(null) }}>{t('Use for a song')}</button>
      </div>
    </div></div>}
  </div>
}
