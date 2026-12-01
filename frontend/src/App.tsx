import { t } from './i18n'
import { useEffect, useState } from 'react'
import { api, isNative } from './api'
import Library from './pages/Library'
import Setlists from './pages/Setlists'
import SongPage from './pages/Song'
import { bootEngine, engineStatus, onDevice } from './engine/client'
import { LivePage, TrainerPage, TunerPage } from './pages/Tools'
import { InstrumentsPage } from './pages/Instruments'
import { SingPage } from './pages/Sing'
import { SheetsPage, SheetView } from './pages/Sheets'
import { useSettings } from './store'

function useHash() {
  const [h, setH] = useState(location.hash || '#/')
  useEffect(() => { const f = () => setH(location.hash || '#/'); addEventListener('hashchange', f); return () => removeEventListener('hashchange', f) }, [])
  return h
}

const go = (h: string) => { location.hash = h }

export default function App() {
  const lang = useSettings((x) => x.lang)
  useEffect(() => {
    document.documentElement.lang = lang
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr'
  }, [lang])
  return <AppInner key={lang} />
}

function AppInner() {
  const hash = useHash()
  const [health, setHealth] = useState<any>(null)
  const [authErr, setAuthErr] = useState(false)
  const s = useSettings()
  useEffect(() => {
    api('/api/health').then(setHealth).catch(() => setHealth(null))
    api('/api/tunings').then(() => setAuthErr(false)).catch((e) => setAuthErr(/token/.test(e.message)))
  }, [s.token, s.server])
  const route = hash.replace(/^#/, '')
  const [, pageRaw, argRaw] = route.split('/')
  const page = pageRaw?.split('?')[0]
  const arg = argRaw?.split('?')[0]
  const NAV: [string, string][] = [['#/', 'Library'], ['#/sheets', 'Sheets'], ['#/live', 'Live'], ['#/play', 'Instruments'], ['#/sing', 'Sing'], ['#/tuner', 'Tuner'], ['#/trainer', 'Trainer'], ['#/setlists', 'Setlists'], ['#/settings', 'Settings']]
  return (
    <div className="app">
      <nav className="top">
        <a className="brand" href="#/"><img src="/icon.svg" alt="" />{t("ChordLab")}</a>
        {NAV.map(([h, n]) => <a key={h} href={h} className={(h === '#/' ? route === '/' || route === '' : route.split('?')[0].startsWith(h.slice(1))) ? 'on' : ''}>{t(n)}</a>)}
        <span className="spacer" />
        <button className="langbtn" onClick={() => s.set({ lang: s.lang === 'ar' ? 'en' : 'ar' })} title="English / العربية">{s.lang === 'ar' ? 'EN' : 'ع'}</button>
        <select className="inst" value={s.instrument} onChange={(e) => s.set({ instrument: e.target.value, tuning: e.target.value === 'banjo' ? 'open_g' : 'standard' })}>
          {['guitar', 'ukulele', 'bass', 'mandolin', 'banjo', 'piano'].map((i) => <option key={i}>{i}</option>)}
        </select>
      </nav>
      {isNative() && !onDevice() && !s.server && page !== 'settings' && page !== 'sheets' && page !== 'sheet' && page !== 'tuner' && page !== 'trainer' && page !== 'live' && page !== 'play' && page !== 'sing' &&
        <div className="banner">{t("Set your ChordLab server address in")} <a href="#/settings">{t("Settings")}</a> {t("to analyse songs. Chord sheets, tuner, trainer and live chords work offline.")}</div>}
      {authErr && page !== 'settings' && <div className="banner">{t("This server needs an access token —")} <a href="#/settings">{t("enter it in Settings")}</a>.</div>}
      <main>
        {(!page || page === '') && <Library go={go} />}
        {page === 'song' && arg && <SongPage key={arg} id={arg} />}
        {page === 'sheets' && <SheetsPage go={go} />}
        {page === 'play' && <InstrumentsPage />}
        {page === 'sing' && <SingPage />}
        {page === 'sheet' && arg && <SheetView key={arg} id={arg} go={go} />}
        {page === 'live' && <LivePage />}
        {page === 'tuner' && <TunerPage />}
        {page === 'trainer' && <TrainerPage />}
        {page === 'setlists' && <Setlists go={go} />}
        {page === 'settings' && <SettingsPage health={health} />}
      </main>
    </div>
  )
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
  return (
    <div className="pad settings">
      <h2>{t("Settings")}</h2>
      <div className="form">
        <label>{t('Interface language')} <select value={s.lang} onChange={(e) => s.set({ lang: e.target.value as 'en' | 'ar' })}>
          <option value="en">English</option><option value="ar">العربية</option></select></label>
        <label>{t('Chord names')} <select value={s.notation} onChange={(e) => s.set({ notation: e.target.value as any })}>
          <option value="letters">C D E F G A B</option><option value="solfege">Do Re Mi Fa Sol La Si</option><option value="solfege_ar">دو ري مي فا صول لا سي</option></select></label>
        <EngineSettings />
        {!onDevice() && <label>{t("Server address")} <input value={s.server} onChange={(e) => s.set({ server: e.target.value.trim() })} placeholder={isNative() ? 'http://192.168.1.20:8000' : 'leave empty (same server)'} /></label>}
        <label>{t("Access token")} <input type="password" value={s.token} onChange={(e) => s.set({ token: e.target.value })} placeholder={t("CHORDLAB_TOKEN from your server .env")} /></label>
        <label>{t("Instrument")} <select value={s.instrument} onChange={(e) => s.set({ instrument: e.target.value, tuning: Object.keys(tunings[e.target.value] || { standard: '' })[0] })}>
          {['guitar', 'ukulele', 'bass', 'mandolin', 'banjo', 'piano'].map((i) => <option key={i}>{i}</option>)}</select></label>
        {s.instrument !== 'piano' && <label>{t("Tuning")} <select value={s.tuning} onChange={(e) => s.set({ tuning: e.target.value })}>
          {Object.entries(tunings[s.instrument] || {}).map(([k, v]) => <option key={k} value={k}>{k.replace(/_/g, ' ')} — {v}</option>)}</select></label>}
        <label>{t("Custom tuning (low → high)")} <input placeholder="e.g. C2 G2 D3 G3 B3 D4" onBlur={(e) => e.target.value.trim() && s.set({ tuning: e.target.value.trim() })} /></label>
        <label>{t("Default level")} <select value={s.level} onChange={(e) => s.set({ level: e.target.value as any })}><option value="advanced">{t("Advanced")}</option><option value="intermediate">{t("Intermediate")}</option><option value="beginner">{t("Beginner")}</option></select></label>
        <label>{t("Note names")} <select value={s.flatsOverride} onChange={(e) => s.set({ flatsOverride: e.target.value as any })}><option value="auto">{t("Auto (from key)")}</option><option value="sharps">{t("Sharps")}</option><option value="flats">{t("Flats")}</option></select></label>
        <label className="chk"><input type="checkbox" checked={s.chordColors} onChange={(e) => s.set({ chordColors: e.target.checked })} /> {t('Color per chord')}</label>
        <label className="chk"><input type="checkbox" checked={s.autoScroll} onChange={(e) => s.set({ autoScroll: e.target.checked })} /> {t('Auto-scroll while playing')}</label>
        <label className="chk"><input type="checkbox" checked={s.leftHanded} onChange={(e) => s.set({ leftHanded: e.target.checked })} /> {t("Left-handed diagrams")}</label>
        <label>{t("Reference pitch A4")} <input type="number" min={415} max={466} value={s.a4} onChange={(e) => s.set({ a4: +e.target.value })} /></label>
      </div>
      <h3>{t("Server")}</h3>
      {health ? (
        <table className="tbl small">
          <tbody>
            {Object.entries(health.models).map(([k, v]) => <tr key={k}><td>{k}</td><td>{typeof v === 'boolean' ? (v ? '✓ ' + t('available') : '✗ ' + t('not installed')) : String(v)}</td></tr>)}
            <tr><td>{t("max song length")}</td><td>{Math.round(health.limits.max_duration_s / 60)} min</td></tr>
          </tbody>
        </table>
      ) : <div className="muted">{t("Server unreachable (offline mode: cached songs only).")}</div>}
      <button onClick={() => api('/api/admin/update-ytdlp', { method: 'POST' }).then((r) => setYt(r.result)).catch((e) => setYt(e.message))}>{t("Update YouTube downloader (yt-dlp)")}</button> <span className="muted small">{yt}</span>
    </div>
  )
}
