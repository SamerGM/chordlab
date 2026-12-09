import { ConfirmLyricsPage } from './pages/ConfirmLyrics'
import { t } from './i18n'
import { useEffect, useState } from 'react'
import { api, isNative } from './api'
import Library from './pages/Library'
import Setlists from './pages/Setlists'
import SongPage from './pages/Song'
import { bootEngine, engineStatus, onDevice } from './engine/client'
import { LivePage, TrainerPage, TunerPage } from './pages/Tools'
import { PlayPage } from './pages/Play'
import { SingPage } from './pages/Sing'
import { SheetsPage, SheetView } from './pages/Sheets'
import { LEVELS, useSettings } from './store'
import { Onboarding, Splash } from './pages/Onboarding'
import { HomePage, LibraryPage } from './pages/Home2'
import { FindPage, GettingPage } from './pages/Find'
import Song2 from './pages/Song2'
import ExportPage from './pages/Export'
import { ListenPage, TunerPage2 } from './pages/Live2'
import { SharedLyrics } from './pages/LyricsCheck'
import { listenShares, SharedItem } from './lyricsSources'
import { MetronomePage } from './pages/Metronome'
import { ChordFinderPage, TransposePage } from './pages/ChordTools'
import { I, Inst, INST_NAME, InstIcon } from './ui/icons'

function useHash() {
  const [h, setH] = useState(location.hash || '#/')
  useEffect(() => { const f = () => setH(location.hash || '#/'); addEventListener('hashchange', f); return () => removeEventListener('hashchange', f) }, [])
  return h
}

const go = (h: string) => { location.hash = h }
let splashShown = false

function Legacy({ title, back, children }: { title: string; back: string; children: React.ReactNode }) {
  return <div className="n-page n-legacy"><div className="n-top"><a className="n-iconbtn btn" href={back} aria-label={t('Back')}><I.back /></a><h1>{t(title)}</h1></div><div className="app">{children}</div></div>
}

export default function App() {
  const lang = useSettings((x) => x.lang)
  useEffect(() => {
    document.documentElement.lang = lang
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr'
  }, [lang])
  return <AppInner key={lang} />
}

const NAV: [string, string, keyof typeof I][] = [['#/', 'Home', 'home'], ['#/live', 'Listen', 'live'], ['#/library', 'Library', 'library'], ['#/play', 'Play', 'play'], ['#/tools', 'Tools', 'tools']]

function AppInner() {
  const hash = useHash()
  const [health, setHealth] = useState<any>(null)
  const [authErr, setAuthErr] = useState(false)
  const [splash, setSplash] = useState(!splashShown)
  const s = useSettings()
  useEffect(() => {
    api('/api/health').then(setHealth).catch(() => setHealth(null))
    api('/api/tunings').then(() => setAuthErr(false)).catch((e) => setAuthErr(/token/.test(e.message)))
  }, [s.token, s.server])
  const [sharedText, setSharedText] = useState('')
  const [shareMsg, setShareMsg] = useState('')
  useEffect(() => {
    listenShares(async (it: SharedItem) => {
      if (it.kind === 'text' && it.text) {
        const link = (it.text.match(/https?:\/\/\S+/) || [])[0]
        const words = it.text.replace(/https?:\/\/\S+/g, '').trim()
        if (link && /youtu|soundcloud|bandcamp|drive\.google|dropbox/.test(link) && words.split('\n').length < 3) { location.hash = `#/find?link=${encodeURIComponent(link)}`; return }
        setSharedText(it.text)
      } else if (it.kind === 'file' && it.path) {
        try {
          setShareMsg(t('Opening the shared file…'))
          const { Capacitor } = await import('@capacitor/core')
          const bytes = await (await fetch(Capacitor.convertFileSrc(it.path))).arrayBuffer()
          const fd = new FormData()
          fd.append('file', new File([bytes], it.name || 'shared', { type: it.mime || 'audio/mpeg' }))
          const r = await api<{ id: string }>('/api/songs/upload', { method: 'POST', body: fd })
          location.hash = `#/getting/${r.id}`
        } catch (e: any) { alert(e.message) } finally { setShareMsg('') }
      }
    })
  }, [])
  const [exitHint, setExitHint] = useState(false)
  useEffect(() => {
    // Android back button / edge swipe: close an open pop-up, otherwise go to Home; on Home, press twice to close the app
    if (!isNative()) return
    let last = 0, handle: { remove: () => void } | undefined, gone = false
    import('@capacitor/app').then(({ App }) => App.addListener('backButton', () => {
      const ev = new CustomEvent('chordlab:back', { cancelable: true })
      if (!window.dispatchEvent(ev)) return
      const scrims = document.querySelectorAll<HTMLElement>('.n-scrim')
      if (scrims.length) { scrims[scrims.length - 1].click(); return }
      const ovs = document.querySelectorAll<HTMLElement>('.ly-ov .ly-head > button:first-child')
      if (ovs.length) { ovs[ovs.length - 1].click(); return }
      const page = location.hash.replace(/^#\/?/, '').split(/[/?]/)[0]
      if (page) { location.hash = '#/'; return }
      const now = Date.now()
      if (now - last < 2000) { App.exitApp(); return }
      last = now; setExitHint(true); setTimeout(() => setExitHint(false), 2000)
    })).then((h) => { if (gone) h.remove(); else handle = h })
    return () => { gone = true; handle?.remove() }
  }, [])
  if (splash) return <Splash onDone={() => { splashShown = true; setSplash(false) }} />
  if (!s.onboarded) return <Onboarding />
  if (!s.setup2) return <Onboarding only="view" />
  const route = hash.replace(/^#/, '')
  const [, pageRaw, argRaw] = route.split('/')
  const page = (pageRaw || '').split('?')[0]
  const arg = argRaw?.split('?')[0]
  const query = new URLSearchParams(route.split('?')[1] || '')
  const SECTION: Record<string, string> = { '': '', find: '', getting: '', live: 'live', sing: 'live', library: 'library', song: 'library', lyrics: 'library', classic: 'library', export: 'library', sheets: 'library', sheet: 'library', setlists: 'library', oldlibrary: 'library', play: 'play' }
  const section = page in SECTION ? SECTION[page] : page === 'settings' ? '' : 'tools'
  const navOn = (h: string) => section === h.slice(2)
  const arg2 = route.split('?')[0].split('/')[3]
  const needServer = isNative() && !onDevice() && !s.server && ['', 'find', 'library', 'getting'].includes(page)
  return (
    <div className="n-app">
      {sharedText && <SharedLyrics text={sharedText} onDone={() => setSharedText('')} />}
      {shareMsg && <div className="ly-banner" style={{ position: 'fixed', top: 8, left: 8, right: 8, zIndex: 80 }}>{shareMsg}</div>}
      {needServer && <div className="banner">{t("Set your ChordLab server address in")} <a href="#/settings">{t("Settings")}</a> {t("to analyse songs. Chord sheets, tuner, trainer and live chords work offline.")}</div>}
      {authErr && page !== 'settings' && <div className="banner">{t("This server needs an access token —")} <a href="#/settings">{t("enter it in Settings")}</a>.</div>}
      {exitHint && <div className="n-exithint">{t("Press back again to close")}</div>}
      <main className="n-main">
        {page === '' && <HomePage />}
        {page === 'find' && <FindPage link={query.get('link') || undefined} />}
        {page === 'getting' && arg && <GettingPage key={arg} id={arg} />}
        {page === 'library' && <LibraryPage tab={query.get('tab') || undefined} />}
        {page === 'song' && arg && <Song2 key={arg} id={arg} autoplay={query.get('autoplay') === '1'} check={query.get('check') === '1'} />}
        {page === 'classic' && arg && <div className="app"><SongPage key={arg} id={arg} /></div>}
        {page === 'export' && arg && <ExportPage key={route} songId={arg !== 'setlist' ? arg : undefined} setlistId={arg === 'setlist' ? arg2 : undefined} query={query} />}
        {page === 'lyrics' && arg && <ConfirmLyricsPage key={arg} id={arg} />}
        {page === 'tools' && <ToolsHub />}
        {page === 'sheets' && <div className="n-legacy"><SheetsPage go={go} /></div>}
        {page === 'play' && <PlayPage key={route} inst={arg} sound={arg2} />}
        {page === 'sing' && <ListenPage key={route} mode="voice" />}
        {page === 'sheet' && arg && <div className="n-legacy"><SheetView key={arg} id={arg} go={go} /></div>}
        {page === 'live' && <ListenPage key={route} mode={query.get('mode') || undefined} />}
        {page === 'tuner' && <TunerPage2 />}
        {page === 'metronome' && <MetronomePage />}
        {page === 'finder' && <ChordFinderPage />}
        {page === 'transpose' && <TransposePage />}
        {page === 'trainer' && <Legacy title="Chord trainer" back="#/tools"><TrainerPage /></Legacy>}
        {page === 'setlists' && <Legacy title="Setlists" back="#/library?tab=setlists"><Setlists go={go} /></Legacy>}
        {page === 'oldlibrary' && <div className="app"><Library go={go} /></div>}
        {page === 'settings' && <SettingsPage health={health} />}
      </main>
      {<nav className="n-nav">{NAV.map(([h, n, ic]) => { const Ic = I[ic] as any; return <a key={h} href={h} className={navOn(h) ? 'on' : ''}><Ic />{t(n)}</a> })}</nav>}
    </div>
  )
}

function ToolsHub() {
  const items: [string, string, string, keyof typeof I, string][] = [
    ['#/trainer', 'Chord trainer', 'Practise changes; the mic checks you', 'grid', '#E9A8F2'],
    ['#/finder', 'Chord finder', 'Tap keys or frets, get the chord name', 'search', '#7DD3FC'],
    ['#/transpose', 'Transpose and capo', 'Any chords to any key, best capo', 'key', '#FDBA74'],
    ['#/setlists', 'Setlists', 'Order songs for Sunday or a gig', 'library', '#C4B5FD'],
    ['#/oldlibrary', 'Upload and manage songs', 'Classic library with tags and bulk actions', 'file', '#8A94AD'],
    ['#/settings', 'Settings', 'Instrument, chords, lyrics, engine', 'settings', '#8A94AD'],
  ]
  return <div className="n-page"><div className="n-top"><h1>{t('Tools')}</h1></div>
    <div className="n-row" style={{ gap: 8, marginBottom: 12, alignItems: 'stretch' }}>
      {([['#/tuner', 'Tuner', 'Guitar, bass or any note', 'tempo'], ['#/metronome', 'Metronome', 'With tap tempo', 'metronome']] as const).map(([h, n, d, ic]) => { const Ic = I[ic] as any; return (
        <a key={h} href={h} className="n-bigtool btn"><span className="i"><Ic /></span><b>{t(n)}</b><span>{t(d)}</span></a>) })}
    </div>
    {items.map(([h, n, d, ic, col]) => { const Ic = I[ic] as any; return <a key={h} href={h} className="n-songrow"><span className="n-thumb" style={{ color: col, width: 44, height: 44 }}><Ic style={{ width: 22 }} /></span><span className="n-grow"><span className="t" style={{ display: 'block' }}>{t(n)}</span><span className="n-small n-muted">{t(d)}</span></span><span className="n-muted">›</span></a> })}
  </div>
}

function EngineSettings() {
  const s = useSettings()
  const [st, setSt] = useState(engineStatus.text)
  useEffect(() => { const f = () => setSt(`${engineStatus.text} ${engineStatus.frac < 1 ? Math.round(engineStatus.frac * 100) + '%' : ''}`); engineStatus.listeners.add(f); return () => { engineStatus.listeners.delete(f) } }, [])
  return (
    <div className="engine-box">
      <label>{t('Where songs are analysed')} <select value={s.engine} onChange={(e) => s.set({ engine: e.target.value as any })}>
        <option value="auto">{t('Automatic')}</option>
        <option value="device">{t('On this device (offline)')}</option>
        <option value="server">{t('ChordLab Desktop / server on my network')}</option>
      </select></label>
      {onDevice() ? <>
        <p className="muted small">{t('Chords, beats, key, sections, notes, sheet music and lyrics are worked out on this device — no internet or server needed. Stem separation needs ChordLab Desktop: choose it above and enter the address it shows.')}</p>
        <label className="chk"><input type="checkbox" checked={s.deviceLyrics} onChange={(e) => s.set({ deviceLyrics: e.target.checked })} /> {t('Transcribe lyrics automatically (Whisper, takes a few minutes per song)')}</label>
        <label>{t('Lyrics language')} <select value={s.lyricsLanguage} onChange={(e) => s.set({ lyricsLanguage: e.target.value as any })}><option value="auto">{t('Detect')}</option><option value="ar">العربية</option><option value="en">English</option></select></label>
        <div className="row"><button onClick={() => bootEngine().catch((e) => setSt(String(e.message || e)))}>{t('Prepare engine now')}</button><span className="muted small">{st}</span></div>
      </> : <p className="muted small">{t('Open ChordLab Desktop on your laptop: it shows an address like http://192.168.1.20:8000 — type it below (same Wi-Fi).')}</p>}
    </div>
  )
}

function SettingsPage({ health }: { health: any }) {
  const s = useSettings()
  const [tunings, setTunings] = useState<Record<string, Record<string, string>>>({})
  const [yt, setYt] = useState('')
  useEffect(() => { api('/api/tunings').then(setTunings).catch(() => {}) }, [s.token])
  const fav = (['guitar', 'piano', 'bass'].includes(s.instrument) ? s.instrument : 'guitar') as Inst
  return (
    <div className="n-page settings">
      <div className="n-top"><button className="n-iconbtn" onClick={() => history.back()} aria-label={t('Back')}><I.back /></button><h1>{t("Settings")}</h1></div>
      <div className="n-h2">{t('My instrument')}</div>
      <div className="n-row" style={{ gap: 8 }}>{(['guitar', 'piano', 'bass'] as Inst[]).map((i) => (
        <button key={i} className={'n-choice' + (fav === i ? ' on' : '')} style={{ flexDirection: 'column', gap: 6, padding: 12, marginBottom: 0 }} onClick={() => s.set({ instrument: i, tuning: 'standard', role: 'musician' })}>
          <InstIcon inst={i} size={44} /><b style={{ fontSize: 14, margin: 0 }}>{t(INST_NAME[i])}</b></button>))}</div>
      <div className="n-h2">{t('Chords')}</div>
      <div className="n-set">
        <label>{t('Chord complexity')} <select value={s.level} onChange={(e) => s.set({ level: e.target.value as any })}>{LEVELS.map((l) => <option key={l.id} value={l.id}>{t(l.name)} {'★'.repeat(l.stars)}</option>)}</select></label>
        <label>{t('I am a')} <select value={s.role} onChange={(e) => s.set({ role: e.target.value as any })}><option value="musician">{t('Musician')}</option><option value="singer">{t('Singer')}</option></select></label>
        <label>{t('Default song view')} <select value={s.songView} onChange={(e) => s.set({ songView: e.target.value as any, rememberView: !!e.target.value })}>
          <option value="">{t('Ask for each song')}</option><option value="bars">{t('Bars')}</option><option value="beatgrid">{t('Beat grid')}</option><option value="sheet">{t('Chord sheet')}</option><option value="focus">{t('Focus line')}</option><option value="diagrams">{t('Diagrams')}</option></select></label>
        {s.instrument !== 'piano' && <label>{t("Tuning")} <select value={s.tuning} onChange={(e) => s.set({ tuning: e.target.value })}>
          {Object.entries(tunings[s.instrument] || { standard: '' }).map(([k, v]) => <option key={k} value={k}>{k.replace(/_/g, ' ')}{v ? ' — ' + v : ''}</option>)}</select></label>}
        <label>{t('Chord names')} <select value={s.notation} onChange={(e) => s.set({ notation: e.target.value as any })}>
          <option value="letters">C D E F G A B</option><option value="solfege">Do Re Mi Fa Sol La Si</option><option value="solfege_ar">دو ري مي فا صول لا سي</option></select></label>
        <label>{t("Note names")} <select value={s.flatsOverride} onChange={(e) => s.set({ flatsOverride: e.target.value as any })}><option value="auto">{t("Auto (from key)")}</option><option value="sharps">{t("Sharps")}</option><option value="flats">{t("Flats")}</option></select></label>
        <label>{t('Color per chord')} <input type="checkbox" checked={s.chordColors} onChange={(e) => s.set({ chordColors: e.target.checked })} /></label>
        <label>{t('Pinned chord diagrams on songs')} <input type="checkbox" checked={s.diagramStrip} onChange={(e) => s.set({ diagramStrip: e.target.checked })} /></label>
        <label>{t("Left-handed diagrams")} <input type="checkbox" checked={s.leftHanded} onChange={(e) => s.set({ leftHanded: e.target.checked })} /></label>
        <label>{t("Reference pitch A4")} <input type="number" min={415} max={466} value={s.a4} onChange={(e) => s.set({ a4: +e.target.value })} /></label>
      </div>
      <div className="n-h2">{t('Lyrics')}</div>
      <div className="n-set">
        <label>{t('Arabic songs')} <select value={s.arLyrics} onChange={(e) => s.set({ arLyrics: e.target.value as any })}><option value="ar">{t('Arabic')}</option><option value="ar+franco">{t('Arabic')} + Franco</option><option value="ar+en">{t('Arabic')} + {t('English')}</option></select></label>
        <label>{t('English songs')} <select value={s.enLyrics} onChange={(e) => s.set({ enLyrics: e.target.value as any })}><option value="en">{t('English only')}</option><option value="en+arletters">{t('English')} + {t('Arabic letters')}</option><option value="en+ar">{t('English')} + {t('Arabic')}</option></select></label>
        <label>{t('Show lyrics on songs')} <input type="checkbox" checked={s.lyricsOn} onChange={(e) => s.set({ lyricsOn: e.target.checked })} /></label>
        <div style={{ display: 'block' }}><span>{t('Franco letters')}</span><div className="n-small n-muted">ع 3 · خ 5 · ح 7 · ء 2 · ق q · ط 6 · غ 3'</div></div>
      </div>
      <div className="n-h2">{t('Song screen')}</div>
      <div className="n-set">
        <label>{t('Countdown to next chord')} <select value={s.countdown} onChange={(e) => s.set({ countdown: e.target.value as any })}><option value="beats">{t('Beats')}</option><option value="seconds">{t('Seconds')}</option></select></label>
      </div>
      <div className="n-h2">{t('App')}</div>
      <div className="n-set">
        <label>{t('Interface language')} <select value={s.lang} onChange={(e) => s.set({ lang: e.target.value as 'en' | 'ar' })}><option value="en">English</option><option value="ar">العربية</option></select></label>
        <label>{t('Keep videos from YouTube')} <input type="checkbox" checked={s.keepVideo} onChange={(e) => s.set({ keepVideo: e.target.checked })} /></label>
        <label>{t('Get lyrics for new songs')} <input type="checkbox" checked={s.getLyrics} onChange={(e) => s.set({ getLyrics: e.target.checked, deviceLyrics: e.target.checked })} /></label>
        <button onClick={() => s.set({ onboarded: false })}>{t('Run the first-start setup again')}</button>
      </div>
      <div className="n-h2">{t('Where songs are analysed')}</div>
      <div className="card form">
        <EngineSettings />
        {!onDevice() && <label>{t("Server address")} <input value={s.server} onChange={(e) => s.set({ server: e.target.value.trim() })} placeholder={isNative() ? 'http://192.168.1.20:8000' : 'leave empty (same server)'} /></label>}
        <label>{t("Access token")} <input type="password" value={s.token} onChange={(e) => s.set({ token: e.target.value })} placeholder={t("CHORDLAB_TOKEN from your server .env")} /></label>
      </div>
      <div className="n-h2">{t("Server")}</div>
      {health ? (
        <table className="tbl small">
          <tbody>
            {Object.entries(health.models).map(([k, v]) => <tr key={k}><td>{k}</td><td>{typeof v === 'boolean' ? (v ? '✓ ' + t('available') : '✗ ' + t('not installed')) : String(v)}</td></tr>)}
            <tr><td>{t("max song length")}</td><td>{Math.round(health.limits.max_duration_s / 60)} min</td></tr>
          </tbody>
        </table>
      ) : <div className="n-muted">{t("Server unreachable (offline mode: cached songs only).")}</div>}
      {!onDevice() && <p><button onClick={() => api('/api/admin/update-ytdlp', { method: 'POST' }).then((r) => setYt(r.result)).catch((e) => setYt(e.message))}>{t("Update YouTube downloader (yt-dlp)")}</button> <span className="muted small">{yt}</span></p>}
    </div>
  )
}
