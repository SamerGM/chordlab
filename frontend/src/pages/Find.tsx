import { useEffect, useRef, useState } from 'react'
import { StartBtn } from './Onboarding'
import { getAnalysis, importLink, isNative, searchSongs, SearchHit, api, canonicalLink } from '../api'
import { onDevice } from '../engine/client'
import { fmtTime } from '../chords'
import { ccClass, ccStyle } from '../chordColor'
import { display } from '../chords'
import { t } from '../i18n'
import { useSettings } from '../store'
import { I } from '../ui/icons'
import { Confirm, ConfirmVideo } from '../ui/bits'
import { ytId } from './Home2'
import { httpGet } from '../lyricsSources'

type Src = 'youtube' | 'soundcloud'
const isLink = (s: string) => /^(https?:\/\/|www\.|youtu\.be|m\.youtube|soundcloud\.com)/i.test(s.trim())
const fmtViews = (n?: number | null) => (!n ? '' : n >= 1e6 ? `${(n / 1e6).toFixed(n >= 1e7 ? 0 : 1)}M` : n >= 1e3 ? `${Math.round(n / 1e3)}K` : String(n))
const srcOf = (u: string): string => /soundcloud/.test(u) ? 'SoundCloud' : /youtu/.test(u) ? 'YouTube' : /bandcamp/.test(u) ? 'Bandcamp' : /drive\.google/.test(u) ? 'Google Drive' : (() => { try { return new URL(u.startsWith('http') ? u : 'https://' + u).hostname.replace(/^www\./, '') } catch { return t('Link') } })()

/** Pending link import, started on the "Getting the chords" screen. */
/** The on-phone vocals/music splitter (item 10). The toggle shows once it is in. */
export const SPLIT_READY = false

let pending: { url: string; title: string; thumb: string | null; video: boolean; showVideo?: boolean; splitAudio?: boolean; lyrics: boolean; split?: 'off' | 'quick' | 'full' } | null = null

export const YtLogo = ({ className = 'fd-logo' }: { className?: string }) => <svg viewBox="0 0 28 20" className={className} aria-hidden="true"><rect width="28" height="20" rx="5.5" fill="#FF0033" /><path d="M11.2 5.8 18.6 10l-7.4 4.2z" fill="#fff" /></svg>
export const ScLogo = ({ className = 'fd-logo' }: { className?: string }) => <svg viewBox="0 0 32 16" className={className} aria-hidden="true"><g fill="#FF5500"><rect x="0" y="9" width="1.6" height="6" rx=".8" /><rect x="3" y="7" width="1.6" height="8" rx=".8" /><rect x="6" y="5" width="1.6" height="10" rx=".8" /><rect x="9" y="3.5" width="1.6" height="11.5" rx=".8" /><path d="M12 2.6A7 7 0 0 1 24.4 6.4 4.4 4.4 0 1 1 27.6 15H12z" /></g></svg>
const fullUrl = (v: string) => v.startsWith('http') ? v : 'https://' + v
const hitSrc = (h: SearchHit): Src | 'other' => /soundcloud/i.test(h.source || h.url) ? 'soundcloud' : /youtu/i.test(h.source || h.url) ? 'youtube' : 'other'

/** Title, channel and picture of a pasted link (YouTube / SoundCloud oEmbed). */
export async function linkInfo(u: string): Promise<Partial<SearchHit>> {
  const sc = /soundcloud/i.test(u)
  if (!sc && !ytId(u)) return {}
  const api = sc ? `https://soundcloud.com/oembed?format=json&url=${encodeURIComponent(u)}` : `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(canonicalLink(u))}`
  const r = await httpGet(api)
  if (r.status !== 200) return {}
  const j = JSON.parse(r.body)
  let title: string = j.title || ''
  if (sc && j.author_name && title.endsWith(' by ' + j.author_name)) title = title.slice(0, -(' by ' + j.author_name).length)
  return { title, channel: j.author_name || '', thumbnail: sc ? (j.thumbnail_url || null) : undefined }
}

export function FindPage({ link, site: fromHome }: { link?: string; site?: string } = {}) {
  const s = useSettings()
  const [q, setQ] = useState('')
  const [hits, setHits] = useState<SearchHit[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [clip, setClip] = useState('')
  const [show, setShow] = useState<'all' | Src>('all')
  const [filter, setFilter] = useState<'songs' | 'all' | 'short'>('songs')
  const [pick, setPick] = useState<SearchHit | null>(null)
  const [linkHit, setLinkHit] = useState<SearchHit | null>(null)
  const inp = useRef<HTMLInputElement>(null)

  const asHit = (v: string): SearchHit => { const u = fullUrl(v.trim()); const sc = /soundcloud/i.test(u); return { url: sc ? u : (ytId(u) ? canonicalLink(u) : u), title: '', channel: '', duration: null, views: null, thumbnail: ytId(u) ? `https://i.ytimg.com/vi/${ytId(u)}/hqdefault.jpg` : null, source: sc ? 'soundcloud' : ytId(u) ? 'youtube' : srcOf(u) } }
  useEffect(() => { if (link) run(link) }, [link])
  // Home cards open the site straight away on the phone
  useEffect(() => { if (fromHome === 'youtube' || fromHome === 'soundcloud') browse(fromHome) }, [fromHome])
  useEffect(() => {
    navigator.clipboard?.readText?.().then((x) => { if (isLink(x || '')) setClip(x.trim()) }).catch(() => {})
  }, [])
  // a pasted/typed link shows straight away as a card with its picture, title and source
  useEffect(() => {
    const v = q.trim()
    if (!isLink(v)) { setLinkHit(null); return }
    const h = asHit(v); setLinkHit(h); setHits(null)
    let alive = true
    linkInfo(h.url).then((x) => { if (alive) setLinkHit({ ...h, ...Object.fromEntries(Object.entries(x).filter(([, val]) => val !== undefined)) }) }).catch(() => {})
    return () => { alive = false }
  }, [q])
  const run = async (query = q) => {
    const v = query.trim()
    if (!v) return
    if (isLink(v)) { setPick(linkHit && linkHit.url === asHit(v).url ? linkHit : asHit(v)); return }
    s.set({ recentSearches: [v, ...s.recentSearches.filter((x) => x !== v)].slice(0, 8) })
    setBusy(true); setErr(''); setHits(null)
    const [yt, sc] = await Promise.allSettled([searchSongs(v, 'youtube'), searchSongs(v, 'soundcloud')])
    const tag = (r: PromiseSettledResult<SearchHit[]>, src: Src) => r.status === 'fulfilled' ? r.value.map((h) => ({ ...h, source: h.source || src })) : []
    const all = [...tag(yt, 'youtube'), ...tag(sc, 'soundcloud')]
    if (!all.length && yt.status === 'rejected') setErr((yt.reason as any)?.message || t('No results.'))
    setHits(all); setBusy(false)
  }

  const browse = async (site: Src) => {
    if (!isNative()) { setShow(site); if (q.trim() && !isLink(q)) run(q); else inp.current?.focus(); return }
    const { registerPlugin } = await import('@capacitor/core')
    const P = registerPlugin<any>('LinkImport')
    const r = await P.browse({ query: isLink(q) ? '' : q.trim(), site })
    if (r?.url) setPick({ ...asHit(r.url), title: r.title || '', channel: site === 'youtube' ? 'YouTube' : 'SoundCloud' })
    else if (fromHome) location.replace('#/') // opened from Home and closed without a pick → back to Home
  }
  if (pick) return <Preview hit={pick} onBack={() => { if (link || (fromHome && isNative())) location.hash = '#/'; else setPick(null) }} />

  const okLen = (h: SearchHit) => hitSrc(h) !== 'youtube' || (filter === 'all' ? true : filter === 'short' ? (h.duration || 0) < 600 : !h.duration || (h.duration >= 60 && h.duration < 900))
  const shown = (hits || []).filter((h) => (show === 'all' || hitSrc(h) === show) && okLen(h))
  const count = (x: Src) => (hits || []).filter((h) => hitSrc(h) === x).length
  const card = (h: SearchHit, k: number | string) => {
    const sc = hitSrc(h) === 'soundcloud'
    const locked = sc && h.duration === 30
    return (
      <button key={k} className={'n-result fd-res' + (locked ? ' dim' : '')} onClick={() => !locked && (h.song_id ? (location.hash = `#/song/${h.song_id}`) : setPick(h))}>
        <span className={'fd-thumb' + (sc ? ' sq' : '')} style={h.thumbnail ? { backgroundImage: `url(${h.thumbnail})` } : undefined}>
          {!h.thumbnail && (sc ? <ScLogo className="fd-ph" /> : <YtLogo className="fd-ph" />)}
          {h.duration ? <span className="dur">{fmtTime(h.duration)}</span> : null}
        </span>
        <span className="n-grow" style={{ minWidth: 0 }}>
          <span className="t" dir="auto">{h.title || h.url}</span>
          <span className="fd-src-line">{sc ? <ScLogo className="fd-mini" /> : hitSrc(h) === 'youtube' ? <YtLogo className="fd-mini" /> : null}<b>{sc ? 'SoundCloud' : hitSrc(h) === 'youtube' ? 'YouTube' : srcOf(h.url)}</b>
            <span dir="auto" className="n-ell">{[h.channel, fmtViews(h.views) && `${fmtViews(h.views)} ${t('views')}`].filter(Boolean).join(' · ')}</span></span>
          {h.song_id && <span className="n-badge ok" style={{ marginTop: 5 }}>✓ {t('In your library')}</span>}
          {locked && <span className="n-small n-muted" style={{ display: 'block' }}>{t('30-second preview only')}</span>}
        </span>
      </button>
    )
  }
  return (
    <div className="n-page">
      <div className="n-top"><a className="n-iconbtn btn" href="#/" aria-label={t('Back')}><I.back /></a><h1>{t('Find a song')}</h1></div>
      <div className={'fd-sites' + (hits || busy || linkHit ? ' small' : '')}>
        <button className="fd-site yt" onClick={() => browse('youtube')}><YtLogo /><b>YouTube</b><span>{t('Search and pick the video')}</span></button>
        <button className="fd-site sc" onClick={() => browse('soundcloud')}><ScLogo /><b>SoundCloud</b><span>{t('Search and pick the track')}</span></button>
      </div>
      <form className="n-search fd-box" onSubmit={(e) => { e.preventDefault(); inp.current?.blur(); run() }}>
        <I.search />
        <input ref={inp} value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('Paste a link or search a song')} enterKeyHint="search" dir="auto" />
        {q ? <button type="button" onClick={() => { setQ(''); setHits(null) }} aria-label={t('Clear')}><I.close /></button>
          : <button type="button" className="fd-paste" onClick={async () => { try { const x = (await navigator.clipboard.readText()).trim(); if (x) setQ(x); else inp.current?.focus() } catch { inp.current?.focus() } }}><I.clip />{t('Paste')}</button>}
      </form>
      {linkHit && <><div className="n-h2">{t('Your link')}</div>{card(linkHit, 'link')}
        <p className="n-small n-muted" style={{ margin: '6px 2px 0' }}>{t('Tap it to get the chords')}</p></>}
      {err && <div className="n-err">{err}</div>}
      {busy && <div className="n-muted" style={{ padding: 16 }}>{t('Searching YouTube and SoundCloud…')}</div>}
      {!hits && !busy && !linkHit && <>
        {s.recentSearches.length > 0 && <><div className="n-h2">{t('Recent searches')}</div>
          <div className="fd-chips">{s.recentSearches.map((r) => <button key={r} className="fd-chip" dir="auto" onClick={() => { setQ(r); run(r) }}><I.clock />{r}</button>)}</div></>}
        <p className="n-small n-muted fd-note">{t('Links from Bandcamp, Google Drive, Dropbox or any audio file work too. Spotify, Anghami and Apple Music are protected, so find the song on YouTube instead.')}</p>
      </>}
      {hits && !linkHit && <>
        <div className="fd-srcs">
          <button className={'fd-src' + (show === 'all' ? ' on all' : '')} onClick={() => setShow('all')}>{t('All')} · {hits.length}</button>
          <button className={'fd-src yt' + (show === 'youtube' ? ' on' : '')} onClick={() => setShow('youtube')}><YtLogo className="fd-mini" />YouTube · {count('youtube')}</button>
          <button className={'fd-src sc' + (show === 'soundcloud' ? ' on' : '')} onClick={() => setShow('soundcloud')}><ScLogo className="fd-mini" />SoundCloud · {count('soundcloud')}</button>
        </div>
        {show !== 'soundcloud' && <div className="n-row" style={{ gap: 6, marginBottom: 8 }}>
          {(['songs', 'all', 'short'] as const).map((f) => <button key={f} className={'n-chipbtn' + (filter === f ? ' on' : '')} onClick={() => setFilter(f)}>{t(f === 'songs' ? 'Songs' : f === 'all' ? 'All videos' : 'Under 10 min')}</button>)}
        </div>}
        {!shown.length && <div className="n-empty">{t('No results.')}</div>}
        {shown.map((h, k) => card(h, k))}
      </>}
    </div>
  )
}

function Preview({ hit, onBack }: { hit: SearchHit; onBack: () => void }) {
  const s = useSettings()
  const [lyrics, setLyrics] = useState(true)
  const [showVid, setShowVid] = useState(false)
  const [askVid, setAskVid] = useState(false)
  const [askLy, setAskLy] = useState(false)
  const [splitAudio, setSplitAudio] = useState(false)
  const [askSplit, setAskSplit] = useState(false)
  const [split, setSplit] = useState<'off' | 'quick' | 'full'>(s.split || 'off')
  const [desk, setDesk] = useState<{ stems: boolean; full: boolean } | null>(null)
  useEffect(() => { if (onDevice()) { setDesk({ stems: false, full: false }); return } api<any>('/api/health').then((h) => setDesk({ stems: !!h.models?.stems, full: !!h.models?.advanced_stems })).catch(() => setDesk({ stems: false, full: false })) }, [])
  const y = ytId(hit.url)
  const go = () => {
    s.set({ getLyrics: lyrics, split })
    pending = { url: hit.url, title: hit.title, thumb: hit.thumbnail, video: false, showVideo: !!y && showVid, splitAudio, lyrics, split: desk?.stems ? split : 'off' }
    location.hash = '#/getting/new'
  }
  return (
    <div className="n-page">
      <div className="n-top"><button className="n-iconbtn" onClick={onBack} aria-label={t('Back')}><I.back /></button><h1 className="n-ell">{t('Check the song')}</h1></div>
      <div className="n-video" style={hit.thumbnail ? { backgroundImage: `url(${hit.thumbnail})` } : undefined}>
        {y && <iframe src={`https://www.youtube-nocookie.com/embed/${y}?playsinline=1`} allow="encrypted-media; picture-in-picture" allowFullScreen title={hit.title} />}
      </div>
      <h2 style={{ fontSize: 19, margin: '14px 2px 4px' }} dir="auto">{hit.title || hit.url}</h2>
      <div className="n-small n-muted fd-src-line" style={{ margin: '0 2px 10px' }}>{hitSrc(hit) === 'soundcloud' ? <ScLogo className="fd-mini" /> : hitSrc(hit) === 'youtube' ? <YtLogo className="fd-mini" /> : null}<b>{srcOf(hit.url)}</b><span dir="auto">{[hit.channel, hit.duration ? fmtTime(hit.duration) : ''].filter(Boolean).join(' · ')}</span></div>
      <div className="card" style={{ padding: '2px 14px' }}>
        <div className="n-toggle"><span className="n-grow">{t('Lyrics')}<div className="n-small n-muted">{t('Show chords on the words (takes a few extra minutes)')}</div></span><button className={'n-switch' + (lyrics ? ' on' : '')} onClick={() => lyrics ? setAskLy(true) : setLyrics(true)} /></div>
        {y && <div className="n-toggle"><span className="n-grow">{t('Show the video')}<div className="n-small n-muted">{t('Plays the YouTube video in sync with the chords (needs internet)')}</div></span><button className={'n-switch' + (showVid ? ' on' : '')} onClick={() => showVid ? setShowVid(false) : setAskVid(true)} /></div>}
        {SPLIT_READY && <div className="n-toggle"><span className="n-grow">{t('Separate vocals and music')}<div className="n-small n-muted">{t('Music only and Vocals only tracks for practice · up to ~3 min extra')}</div></span><button className={'n-switch' + (splitAudio ? ' on' : '')} onClick={() => splitAudio ? setSplitAudio(false) : setAskSplit(true)} /></div>}
        {desk?.stems &&         <div className="n-toggle" style={{ flexWrap: 'wrap' }}><span className="n-grow">{t('Split instruments')}<div className="n-small n-muted">{!desk ? '…' : !desk.stems ? t('Needs Chord Lab on your laptop — connect it in Settings') : split === 'full' ? t('Lead vocal, backing vocals, drums, bass, guitar, piano, other') : split === 'quick' ? t('Vocals, drums, bass, other — best while charging') : t('Practise with parts muted or solo')}</div></span>
          <div className="n-seg" style={{ width: '100%', marginTop: 6 }}>
            <button className={split === 'off' ? 'on acc' : ''} onClick={() => setSplit('off')}>{t('Off')}</button>
            <button disabled={!desk?.stems} className={split === 'quick' ? 'on acc' : ''} onClick={() => setSplit('quick')}>{t('Quick · 4 parts')}</button>
            {desk?.full && <button className={split === 'full' ? 'on acc' : ''} onClick={() => setSplit('full')}>{t('Full · 7 parts')}</button>}
          </div></div>}
      </div>
      {askLy && <Confirm icon={<svg viewBox="0 0 48 48" width="46" height="46" aria-hidden="true"><path d="M10 12h28a4 4 0 0 1 4 4v14a4 4 0 0 1-4 4H22l-8 7v-7h-4a4 4 0 0 1-4-4V16a4 4 0 0 1 4-4z" fill="none" stroke="#FFB547" strokeWidth="3" strokeLinejoin="round" /><path d="M14 20h20M14 26h12" stroke="#FFB547" strokeWidth="3" strokeLinecap="round" /><path d="M8 40 40 8" stroke="#1E1A12" strokeWidth="7" strokeLinecap="round" /><path d="M8 40 40 8" stroke="#FF6B6B" strokeWidth="3" strokeLinecap="round" /></svg>} tone="ly" title={t('Turn off lyrics?')} text={t('The chords and the lyrics will not be linked together, so you will see the chords only. You can still add lyrics later.')} onYes={() => { setLyrics(false); setAskLy(false) }} onNo={() => setAskLy(false)} />}
      {askSplit && <Confirm icon={<I.mix style={{ width: 28 }} />} tone="sp" title={t('Separate the vocals and the music?')} text={t('You will get two tracks, Music only and Vocals only, each with its own volume control. Enabling this option will take a little longer, maybe up to about 3 more minutes.')} onYes={() => { setSplitAudio(true); setAskSplit(false) }} onNo={() => setAskSplit(false)} />}
      {askVid && <ConfirmVideo onYes={() => { setShowVid(true); setAskVid(false) }} onNo={() => setAskVid(false)} />}
      <StartBtn style={{ marginTop: 18 }} onClick={go} label={<>{t('Get chords')} <span style={{ opacity: .65, fontWeight: 500, fontSize: 15 }}>· ~{splitAudio ? '2–4' : '1'} {t('min')}</span></>} />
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
    importLink(p.url, { video: p.video, lyrics: p.lyrics, split: p.split }).then((nid) => { const s0 = useSettings.getState(); s0.set({ videoOn: { ...(s0.videoOn || {}), [nid]: !!p.showVideo } }); setId(nid); history.replaceState(null, '', `#/getting/${nid}`) }).catch((e) => setErr(e.message))
  }, [id0])
  useEffect(() => {
    if (!id) return
    let h: any, alive = true
    const poll = () => getAnalysis(id).then((x) => {
      if (!alive) return
      setA(x); if (x.song?.title) setTitle(x.song.title)
      if (x.song.state === 'ready') {
        const ly = x.status?.lyrics?.status
        if (ly === 'running' || ly === 'queued' || ly === 'pending') { h = setTimeout(poll, 1500); return }
        location.replace(ly === 'done' && !x.lyrics_meta?.confirmed ? `#/lyrics/${id}` : `#/song/${id}?autoplay=1`); return
      }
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
  const lyRun = !!stt.lyrics && stt.lyrics.status !== 'done' && stt.lyrics.status !== 'error'
  const prog = !id ? 0.04 : a?.song?.state === 'ready' && lyRun ? 0.92 : Math.max(0.06, a?.song?.progress || 0)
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
      <div className="n-top"><a className="n-iconbtn btn" href="#/" aria-label={t('Back')}><I.back /></a><h1>{t('Getting the chords')}</h1></div>
      <div className="n-row" style={{ margin: '8px 0 16px' }}>
        <span className="n-thumb wide" style={thumb ? { backgroundImage: `url(${thumb})` } : undefined} />
        <span className="n-grow"><b style={{ display: 'block' }} dir="auto" className="n-ell">{title || t('Your song')}</b><span className="n-small n-muted">{t('Starts playing when ready')}</span></span>
      </div>
      {err ? <><div className="n-err">{err}</div><a className="btn n-btn block" href="#/find">{t('Try another song')}</a></> : <>
        <div className="n-bigpct">{Math.round(prog * 100)}%</div>
        <div className="n-progress" style={{ height: 6 }}><div style={{ width: `${prog * 100}%` }} /></div>
        <ul className="n-steps">{steps.map(([n, d, r]) => <li key={n} className={d ? 'done' : r ? 'run' : ''}><span className="dot">{d ? '✓' : ''}</span>{n}</li>)}
          {stt.lyrics && <li className={done('lyrics') ? 'done' : stt.lyrics.status === 'running' ? 'run' : ''}><span className="dot">{done('lyrics') ? '✓' : ''}</span>{t('Lyrics')}</li>}</ul>
        {found.length > 0 && <><div className="n-h2">{t('Found so far')}</div>
          <div className="n-chordrow">{found.slice(0, 12).map((c) => <span key={c} className={ccClass(c, 'n-chord')} style={ccStyle(c)}><bdi>{display(c)}</bdi></span>)}</div></>}
        <p className="n-small n-muted" style={{ marginTop: 20 }}>{t('You can leave this screen — the song will be in Recent songs.')}</p>
      </>}
    </div>
  )
}
