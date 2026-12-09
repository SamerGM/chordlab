import { useEffect, useRef, useState } from 'react'
import { getAnalysis, importLink, isNative, searchSongs, SearchHit, api, canonicalLink } from '../api'
import { onDevice } from '../engine/client'
import { fmtTime } from '../chords'
import { ccClass, ccStyle } from '../chordColor'
import { display } from '../chords'
import { t } from '../i18n'
import { useSettings } from '../store'
import { I } from '../ui/icons'
import { ytId } from './Home2'

type Src = 'youtube' | 'soundcloud'
const isLink = (s: string) => /^(https?:\/\/|www\.|youtu\.be|m\.youtube|soundcloud\.com)/i.test(s.trim())
const fmtViews = (n?: number | null) => (!n ? '' : n >= 1e6 ? `${(n / 1e6).toFixed(n >= 1e7 ? 0 : 1)}M` : n >= 1e3 ? `${Math.round(n / 1e3)}K` : String(n))
const srcOf = (u: string): string => /soundcloud/.test(u) ? 'SoundCloud' : /youtu/.test(u) ? 'YouTube' : /bandcamp/.test(u) ? 'Bandcamp' : /drive\.google/.test(u) ? 'Google Drive' : (() => { try { return new URL(u.startsWith('http') ? u : 'https://' + u).hostname.replace(/^www\./, '') } catch { return t('Link') } })()

/** Pending link import, started on the "Getting the chords" screen. */
let pending: { url: string; title: string; thumb: string | null; video: boolean; lyrics: boolean; split?: 'off' | 'quick' | 'full' } | null = null

export function FindPage({ link }: { link?: string } = {}) {
  const s = useSettings()
  const [src, setSrc] = useState<Src>('youtube')
  const [q, setQ] = useState('')
  const [hits, setHits] = useState<SearchHit[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [clip, setClip] = useState('')
  const [filter, setFilter] = useState<'songs' | 'all' | 'short'>('songs')
  const [pick, setPick] = useState<SearchHit | null>(null)
  const inp = useRef<HTMLInputElement>(null)

  useEffect(() => { if (link) run(link) }, [link])
  useEffect(() => {
    navigator.clipboard?.readText?.().then((x) => { if (isLink(x || '')) setClip(x.trim()) }).catch(() => {})
  }, [])
  const run = async (query = q, source = src) => {
    const v = query.trim()
    if (!v) return
    if (isLink(v)) { setPick({ url: v.startsWith('http') ? v : 'https://' + v, title: '', channel: srcOf(v), duration: null, views: null, thumbnail: ytId(v) ? `https://i.ytimg.com/vi/${ytId(v)}/hqdefault.jpg` : null, source: srcOf(v) }); return }
    s.set({ recentSearches: [v, ...s.recentSearches.filter((x) => x !== v)].slice(0, 8) })
    setBusy(true); setErr(''); setHits(null)
    try { setHits(await searchSongs(v, source)) } catch (e: any) { setErr(e.message) } finally { setBusy(false) }
  }
  useEffect(() => { if (hits) run(q, src) }, [src])

  const browse = async (site: Src) => {
    if (!isNative()) { setSrc(site); if (q.trim()) run(q, site); else inp.current?.focus(); return }
    const { registerPlugin } = await import('@capacitor/core')
    const P = registerPlugin<any>('LinkImport')
    const r = await P.browse({ query: q.trim(), site })
    if (r?.url) setPick({ url: site === 'youtube' ? canonicalLink(r.url) : r.url, title: r.title || '', channel: site === 'youtube' ? 'YouTube' : 'SoundCloud', duration: null, views: null, thumbnail: ytId(r.url) ? `https://i.ytimg.com/vi/${ytId(r.url)}/hqdefault.jpg` : null, source: site })
  }
  if (pick) return <Preview hit={pick} onBack={() => setPick(null)} />

  const shown = (hits || []).filter((h) => filter === 'all' ? true : filter === 'short' ? (h.duration || 0) < 600 : !h.duration || (h.duration >= 60 && h.duration < 900))
  return (
    <div className="n-page">
      <div className="n-top"><a className="n-iconbtn btn" href="#/" aria-label={t('Back')}><I.back /></a><h1>{t('Find a song')}</h1></div>
      <div className={'fd-sites' + (hits || busy ? ' small' : '')}>
        <button className="fd-site yt" onClick={() => browse('youtube')}>
          <svg viewBox="0 0 28 20" className="fd-logo" aria-hidden="true"><rect width="28" height="20" rx="5.5" fill="#FF0033" /><path d="M11.2 5.8 18.6 10l-7.4 4.2z" fill="#fff" /></svg>
          <b>YouTube</b><span>{t('Search and pick the video')}</span>
        </button>
        <button className="fd-site sc" onClick={() => browse('soundcloud')}>
          <svg viewBox="0 0 32 16" className="fd-logo" aria-hidden="true"><g fill="#FF5500"><rect x="0" y="9" width="1.6" height="6" rx=".8" /><rect x="3" y="7" width="1.6" height="8" rx=".8" /><rect x="6" y="5" width="1.6" height="10" rx=".8" /><rect x="9" y="3.5" width="1.6" height="11.5" rx=".8" /><path d="M12 2.6A7 7 0 0 1 24.4 6.4 4.4 4.4 0 1 1 27.6 15H12z" /></g></svg>
          <b>SoundCloud</b><span>{t('Search and pick the track')}</span>
        </button>
      </div>
      <form className="n-search fd-box" onSubmit={(e) => { e.preventDefault(); inp.current?.blur(); run() }}>
        <I.search />
        <input ref={inp} value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('Paste a link or search a song')} enterKeyHint="search" dir="auto" />
        {q ? <button type="button" onClick={() => { setQ(''); setHits(null) }} aria-label={t('Clear')}><I.close /></button>
          : <button type="button" className="fd-paste" onClick={async () => { try { const x = (await navigator.clipboard.readText()).trim(); if (x) { setQ(x); if (isLink(x)) run(x) } else inp.current?.focus() } catch { inp.current?.focus() } }}><I.clip />{t('Paste')}</button>}
      </form>
      {err && <div className="n-err">{err}</div>}
      {busy && <div className="n-muted" style={{ padding: 16 }}>{t('Searching…')}</div>}
      {!hits && !busy && <>
        {s.recentSearches.length > 0 && <><div className="n-h2">{t('Recent searches')}</div>
          <div className="fd-chips">{s.recentSearches.map((r) => <button key={r} className="fd-chip" dir="auto" onClick={() => { setQ(r); run(r) }}><I.clock />{r}</button>)}</div></>}
        <p className="n-small n-muted fd-note">{t('Links from Bandcamp, Google Drive, Dropbox or any audio file work too. Spotify, Anghami and Apple Music are protected, so find the song on YouTube instead.')}</p>
      </>}
      {hits && <>
        <div className="fd-srcs"><button className={'fd-src yt' + (src === 'youtube' ? ' on' : '')} onClick={() => setSrc('youtube')}>YouTube</button><button className={'fd-src sc' + (src === 'soundcloud' ? ' on' : '')} onClick={() => setSrc('soundcloud')}>SoundCloud</button></div>
        {src === 'youtube' && <div className="n-row" style={{ gap: 6, marginBottom: 8 }}>
          {(['songs', 'all', 'short'] as const).map((f) => <button key={f} className={'n-chipbtn' + (filter === f ? ' on' : '')} onClick={() => setFilter(f)}>{t(f === 'songs' ? 'Songs' : f === 'all' ? 'All videos' : 'Under 10 min')}</button>)}
        </div>}
        {!shown.length && <div className="n-empty">{t('No results.')}</div>}
        {shown.map((h, k) => {
          const locked = h.source === 'soundcloud' && h.duration === 30
          return (
            <button key={k} className={'n-result' + (locked ? ' dim' : '')} onClick={() => !locked && (h.song_id ? (location.hash = `#/song/${h.song_id}`) : setPick(h))}>
              <span className={'n-thumb' + (src === 'youtube' ? ' wide' : '')} style={h.thumbnail ? { backgroundImage: `url(${h.thumbnail})`, width: src === 'youtube' ? 120 : 68, height: 68 } : { width: 68, height: 68 }}>
                {h.duration ? <span className="dur" style={{ position: 'absolute' }}>{fmtTime(h.duration)}</span> : null}</span>
              <span className="n-grow">
                <span className="t" dir="auto">{h.title}</span>
                <span className="n-small n-muted" style={{ display: 'block', marginTop: 3 }} dir="auto">{[h.channel, fmtViews(h.views) && `${fmtViews(h.views)} ${t('views')}`].filter(Boolean).join(' · ')}</span>
                {h.song_id && <span className="n-badge ok" style={{ marginTop: 5 }}>✓ {t('In your library')}</span>}
                {locked && <span className="n-small n-muted" style={{ display: 'block' }}>{t('30-second preview only')}</span>}
              </span>
            </button>
          )
        })}
      </>}
    </div>
  )
}

function Preview({ hit, onBack }: { hit: SearchHit; onBack: () => void }) {
  const s = useSettings()
  const [video, setVideo] = useState(s.keepVideo)
  const [lyrics, setLyrics] = useState(s.getLyrics)
  const [split, setSplit] = useState<'off' | 'quick' | 'full'>(s.split || 'off')
  const [desk, setDesk] = useState<{ stems: boolean; full: boolean } | null>(null)
  useEffect(() => { if (onDevice()) { setDesk({ stems: false, full: false }); return } api<any>('/api/health').then((h) => setDesk({ stems: !!h.models?.stems, full: !!h.models?.advanced_stems })).catch(() => setDesk({ stems: false, full: false })) }, [])
  const y = ytId(hit.url)
  const go = () => {
    s.set({ keepVideo: video, getLyrics: lyrics, split })
    pending = { url: hit.url, title: hit.title, thumb: hit.thumbnail, video, lyrics, split: desk?.stems ? split : 'off' }
    location.hash = '#/getting/new'
  }
  return (
    <div className="n-page">
      <div className="n-top"><button className="n-iconbtn" onClick={onBack} aria-label={t('Back')}><I.back /></button><h1 className="n-ell">{srcOf(hit.url)}</h1></div>
      <div className="n-video" style={hit.thumbnail ? { backgroundImage: `url(${hit.thumbnail})` } : undefined}>
        {y && <iframe src={`https://www.youtube-nocookie.com/embed/${y}?playsinline=1`} allow="encrypted-media; picture-in-picture" allowFullScreen title={hit.title} />}
      </div>
      <h2 style={{ fontSize: 19, margin: '14px 2px 4px' }} dir="auto">{hit.title || hit.url}</h2>
      <div className="n-small n-muted" style={{ margin: '0 2px 10px' }} dir="auto">{[hit.channel, hit.duration ? fmtTime(hit.duration) : ''].filter(Boolean).join(' · ')}</div>
      <div className="card" style={{ padding: '2px 14px' }}>
        {y && <div className="n-toggle"><span className="n-grow">{t('Keep the video')}<div className="n-small n-muted">{t('Watch it in sync with the chords (uses more space)')}</div></span><button className={'n-switch' + (video ? ' on' : '')} onClick={() => setVideo(!video)} /></div>}
        <div className="n-toggle"><span className="n-grow">{t('Lyrics')}<div className="n-small n-muted">{t('Show chords on the words (takes a few extra minutes)')}</div></span><button className={'n-switch' + (lyrics ? ' on' : '')} onClick={() => setLyrics(!lyrics)} /></div>
        <div className="n-toggle" style={{ flexWrap: 'wrap' }}><span className="n-grow">{t('Split instruments')}<div className="n-small n-muted">{!desk ? '…' : !desk.stems ? t('Needs Chord Lab on your laptop — connect it in Settings') : split === 'full' ? t('Lead vocal, backing vocals, drums, bass, guitar, piano, other') : split === 'quick' ? t('Vocals, drums, bass, other — best while charging') : t('Practise with parts muted or solo')}</div></span>
          <div className="n-seg" style={{ width: '100%', marginTop: 6 }}>
            <button className={split === 'off' ? 'on acc' : ''} onClick={() => setSplit('off')}>{t('Off')}</button>
            <button disabled={!desk?.stems} className={split === 'quick' ? 'on acc' : ''} onClick={() => setSplit('quick')}>{t('Quick · 4 parts')}</button>
            <button disabled={!desk?.full} className={split === 'full' ? 'on acc' : ''} onClick={() => setSplit('full')}>{t('Full · 7 parts')}</button>
          </div></div>
      </div>
      <button className="primary n-btn block" style={{ marginTop: 16 }} onClick={go}>{t('Get chords')} <span style={{ opacity: .7, fontWeight: 500 }}>· ~1 {t('min')}</span></button>
    </div>
  )
}

/** "Getting the chords": progress, steps and chords found so far; opens and starts playing when ready. */
export function GettingPage({ id: id0 }: { id: string }) {
  const [id, setId] = useState(id0 === 'new' ? '' : id0)
  const [title, setTitle] = useState(pending?.title || '')
  const [thumb] = useState(pending?.thumb || null)
  const [err, setErr] = useState('')
  const [a, setA] = useState<any>(null)
  const started = useRef(false)
  useEffect(() => {
    if (id0 !== 'new' || started.current) return
    started.current = true
    const p = pending
    pending = null
    if (!p) { location.replace('#/find'); return }
    importLink(p.url, { video: p.video, lyrics: p.lyrics, split: p.split }).then((nid) => { setId(nid); history.replaceState(null, '', `#/getting/${nid}`) }).catch((e) => setErr(e.message))
  }, [id0])
  useEffect(() => {
    if (!id) return
    let h: any, alive = true
    const poll = () => getAnalysis(id).then((x) => {
      if (!alive) return
      setA(x); if (x.song?.title) setTitle(x.song.title)
      if (x.song.state === 'ready') { location.replace(`#/song/${id}?autoplay=1`); return }
      if (x.song.state === 'error') { setErr(x.song.error || t('Could not get the chords')); return }
      h = setTimeout(poll, 1500)
    }).catch(() => { h = setTimeout(poll, 2500) })
    poll()
    return () => { alive = false; clearTimeout(h) }
  }, [id])
  // notify when the user left the screen and the chords are ready
  useEffect(() => {
    if (!id) return
    const onHide = () => { if (document.hidden && 'Notification' in window && Notification.permission === 'default') Notification.requestPermission().catch(() => {}) }
    document.addEventListener('visibilitychange', onHide)
    return () => document.removeEventListener('visibilitychange', onHide)
  }, [id])
  useEffect(() => { if (a?.song?.state === 'ready' && document.hidden && 'Notification' in window && Notification.permission === 'granted') new Notification(t('Chords are ready'), { body: title }) }, [a?.song?.state])

  const stt = a?.status || {}
  const done = (k: string) => stt[k]?.status === 'done'
  const prog = !id ? 0.04 : Math.max(0.06, a?.song?.progress || 0)
  const downloaded = !!id && (a?.song?.stage !== 'download' && a?.song?.state !== 'importing')
  const steps: [string, boolean, boolean][] = [
    [t('Downloaded'), downloaded, !downloaded],
    [t('Key and tempo'), done('beats') && done('key'), downloaded && !(done('beats') && done('key'))],
    [t('Chords'), done('chords'), done('beats') && !done('chords')],
    [t('Sections'), done('sections'), done('chords') && !done('sections')],
  ]
  const found: string[] = []
  ;(a?.chords || []).forEach((c: any) => { if (c.label !== 'N' && !found.includes(c.label)) found.push(c.label) })
  return (
    <div className="n-page">
      <div className="n-top"><a className="n-iconbtn btn" href="#/" aria-label={t('Home')}><I.back /></a><h1>{t('Getting the chords')}</h1></div>
      <div className="n-row" style={{ margin: '8px 0 16px' }}>
        <span className="n-thumb wide" style={thumb ? { backgroundImage: `url(${thumb})` } : undefined} />
        <span className="n-grow"><b style={{ display: 'block' }} dir="auto" className="n-ell">{title || t('Your song')}</b><span className="n-small n-muted">{t('Starts playing when ready')}</span></span>
      </div>
      {err ? <><div className="n-err">{err}</div><a className="btn n-btn block" href="#/find">{t('Try another song')}</a></> : <>
        <div className="n-bigpct">{Math.round(prog * 100)}%</div>
        <div className="n-progress" style={{ height: 6 }}><div style={{ width: `${prog * 100}%` }} /></div>
        <ul className="n-steps">{steps.map(([n, d, r]) => <li key={n} className={d ? 'done' : r ? 'run' : ''}><span className="dot">{d ? '✓' : ''}</span>{n}</li>)}
          {stt.lyrics && <li className={done('lyrics') ? 'done' : 'run'}><span className="dot">{done('lyrics') ? '✓' : ''}</span>{t('Lyrics')} <span className="n-small n-muted">({t('continues after the song opens')})</span></li>}</ul>
        {found.length > 0 && <><div className="n-h2">{t('Found so far')}</div>
          <div className="n-chordrow">{found.slice(0, 12).map((c) => <span key={c} className={ccClass(c, 'n-chord')} style={ccStyle(c)}><bdi>{display(c)}</bdi></span>)}</div></>}
        <p className="n-small n-muted" style={{ marginTop: 20 }}>{t('You can leave this screen — the song will be in Recent songs.')}</p>
      </>}
    </div>
  )
}
