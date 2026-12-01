import { keyText, t } from '../i18n'
const tx = t
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Analysis, api, getAnalysis, Seg, url } from '../api'
import { Player } from '../audio/engine'
import { midi } from '../audio/midi'
import { display, fmtTime, label, pitchClasses, safeParse, transpose as tr } from '../chords'
import { ChordGrid, segIndexAt } from '../components/ChordGrid'
import { ExportView, HarmonyView, LyricsView, PlayAlong, ShapesView, TabView } from '../components/Panels'
import { Timeline } from '../components/Timeline'
import { VideoPanel } from '../components/VideoPanel'
import { ChordBubble } from '../components/LiveChords'
import { SheetMusic } from '../components/SheetMusic'
import { Level, useFlats, useSettings } from '../store'
import { sheetFromSong } from './Sheets'

const TABS = ['Play', 'Chords', 'Lyrics', 'Sheet music', 'Harmony', 'Shapes', 'Tab', 'Export'] as const
type Tab = (typeof TABS)[number]

export default function SongPage({ id }: { id: string }) {
  const [a, setA] = useState<Analysis | null>(null)
  const [err, setErr] = useState('')
  const [tab, setTab] = useState<Tab>('Play')
  const [time, setTime] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [loading, setLoading] = useState(0)
  const [speed, setSpeed] = useState(1)
  const [transpose, setTranspose] = useState(0)
  const [shiftAudio, setShiftAudio] = useState(true)
  const [capo, setCapo] = useState(0)
  const [loop, setLoop] = useState<{ start: number; end: number } | null>(null)
  const [metro, setMetro] = useState(false)
  const [countIn, setCountIn] = useState(0)
  const [gains, setGains] = useState<Record<string, number>>({})
  const [mutes, setMutes] = useState<Record<string, boolean>>({})
  const [solos, setSolos] = useState<Record<string, boolean>>({})
  const [edit, setEdit] = useState<Seg[] | null>(null)
  const [undo, setUndo] = useState<Seg[][]>([])
  const [saving, setSaving] = useState(false)
  const [useStems, setUseStems] = useState(true)
  const [stemSet, setStemSet] = useState<'basic' | 'advanced'>('basic')
  const [showVideo, setShowVideo] = useState(true)
  const { level, set: setSettings } = useSettings()
  const player = useRef<Player | null>(null)
  const flats = useFlats(a?.flats ?? false)

  const refresh = useCallback(() => getAnalysis(id).then(setA).catch((e) => setErr(e.message)), [id])
  useEffect(() => { refresh() }, [refresh])
  // poll while background stages (stems, lyrics) are still running
  useEffect(() => {
    if (!a) return
    const busy = Object.values(a.status || {}).some((s) => s.status === 'running') || a.song.state === 'analyzing' || (a.song.progress < 1 && a.song.state !== 'error')
    if (!busy) return
    const t = setTimeout(refresh, 4000)
    return () => clearTimeout(t)
  }, [a, refresh])

  // audio
  const activeStems = a ? (stemSet === 'advanced' && a.stems_advanced?.length ? a.stems_advanced : a.stems) : []
  const stemKey = a ? (useStems && activeStems.length ? activeStems.join(',') : 'mix') : ''
  useEffect(() => {
    if (!a || !a.audio) return
    const p = player.current || (player.current = new Player())
    const srcs = useStems && activeStems.length
      ? activeStems.map((s) => ({ name: s, url: url(`/api/songs/${a.id}/stems/${s}`), mono: true }))
      : [{ name: 'mix', url: url(`/api/songs/${a.id}/audio`) }]
    setLoading(0.01)
    p.load(srcs, setLoading).then(() => {
      setLoading(0)
      setGains(Object.fromEntries(srcs.map((s) => [s.name, 1])))
    }).catch((e) => { setLoading(0); setErr(e.message) })
    p.onEnd = () => setPlaying(false)
  }, [a?.id, stemKey])
  useEffect(() => () => { player.current?.dispose(); player.current = null }, [])
  useEffect(() => { if (player.current && a?.beats) { player.current.beats = a.beats.beats; player.current.positions = a.beats.positions } }, [a?.beats])
  useEffect(() => { if (player.current) player.current.speed = speed }, [speed])
  useEffect(() => { if (player.current) player.current.semitones = shiftAudio ? transpose : 0 }, [transpose, shiftAudio])
  useEffect(() => { if (player.current) { player.current.metronome = metro; player.current.countInBars = countIn } }, [metro, countIn])
  useEffect(() => { if (player.current) player.current.loop = loop }, [loop])
  useEffect(() => {
    const p = player.current
    if (!p) return
    p.tracks.forEach((t) => { t.gain = gains[t.name] ?? 1; t.mute = !!mutes[t.name]; t.solo = !!solos[t.name] })
  }, [gains, mutes, solos, loading])
  useEffect(() => {
    let raf = 0
    const tick = () => { if (player.current) setTime(player.current.position); raf = requestAnimationFrame(tick) }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [])
  // keyboard shortcuts
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).tagName === 'INPUT') return
      if (e.code === 'Space') { e.preventDefault(); toggle() }
      if (e.code === 'ArrowLeft') player.current?.seek(player.current.position - 5)
      if (e.code === 'ArrowRight') player.current?.seek(player.current.position + 5)
      if (e.key === 'l' && loop) setLoop(null)
      if ((e.ctrlKey || e.metaKey) && e.key === 'z' && edit) { e.preventDefault(); doUndo() }
    }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  })

  const toggle = async () => { const p = player.current; if (!p) return; if (p.playing) p.pause(); else await p.play(); setPlaying(p.playing) }
  const seek = (t: number) => player.current?.seek(t)

  // chords shown: edited (if editing) -> skill level -> transpose/capo
  const baseSegs: Seg[] = useMemo(() => {
    if (!a) return []
    if (edit) return edit
    if (level !== 'advanced' && a.simplified?.[level]) return a.simplified[level]
    return a.chords
  }, [a, edit, level])
  const shift = transpose - capo
  const view = useCallback((l: string) => { const c = safeParse(l); return c ? label(tr(c, shift)) : l }, [shift])

  // MIDI out: play the current chord on a connected device
  const ci = segIndexAt(baseSegs, time)
  const lastChord = useRef(-2)
  useEffect(() => {
    if (!playing || ci === lastChord.current) return
    lastChord.current = ci
    const c = ci >= 0 ? safeParse(view(baseSegs[ci].label)) : null
    if (!c || c.root === null) { midi.stop(); return }
    const notes = pitchClasses(c).map((pc) => 60 + ((pc - c.root! + 12) % 12) + c.root!).map((n) => (n > 76 ? n - 12 : n))
    midi.playChord([36 + (c.bass ?? c.root), ...notes])
  }, [ci, playing, view])

  const changeEdit = (s: Seg[]) => { setUndo((u) => [...u.slice(-50), edit || a!.chords]); setEdit(s) }
  const doUndo = () => setUndo((u) => { if (!u.length) return u; setEdit(u[u.length - 1]); return u.slice(0, -1) })
  const save = async () => {
    if (!edit) return
    setSaving(true)
    try {
      await api(`/api/songs/${id}/chords`, { method: 'PUT', body: JSON.stringify({ chords: edit.map(({ start, end, label }) => ({ start, end, label })), note: 'manual edit' }) })
      setEdit(null); setUndo([]); await refresh()
    } catch (e: any) { alert(e.message) } finally { setSaving(false) }
  }
  const setVersion = async (v: number | null) => { await api(`/api/songs/${id}/chords/version`, { method: 'POST', body: JSON.stringify({ version: v }) }); refresh() }

  if (err && !a) return <div className="pad err">{err}</div>
  if (!a) return <div className="pad muted">{t("Loading…")}</div>
  if (a.song.state !== 'ready' && !a.chords.length) {
    return (
      <div className="pad">
        <h2>{a.song.title}</h2>
        <div className="muted">{a.song.state === 'error' ? `Error: ${a.song.error}` : `${t('Analyzing…')} ${a.song.stage} (${Math.round(a.song.progress * 100)}%)`}</div>
        <div className="progress"><div style={{ width: `${a.song.progress * 100}%` }} /></div>
      </div>
    )
  }
  const keyRoot = a.key?.root ?? 0
  const playKey = a.key ? display(label({ root: ((keyRoot + transpose) % 12 + 12) % 12, quality: a.key.mode === 'major' ? 'maj' : 'min', bass: null }), flats) : ''
  const extrasRunning = ['stems', 'refine_stems', 'lyrics'].some((s) => a.status?.[s]?.status === 'running')

  return (
    <div className="song">
      <header className="song-head">
        <div>
          <h2>{a.song.title}</h2>
          <div className="muted">{a.song.artist ? a.song.artist + ' · ' : ''}{t('Key')} <b><bdi>{keyText(a.key?.name)}</bdi></b>{transpose ? <> → <b><bdi>{playKey}</bdi></b></> : null} · <bdi>{a.beats?.bpm} {t('BPM')}</bdi> · <bdi>{a.beats?.time_signature}</bdi>
            {a.audio && Math.abs(a.audio.tuning) > 0.1 && <> · {t('tuning')} <bdi>{a.audio.tuning > 0 ? '+' : ''}{Math.round(a.audio.tuning * 100)}¢</bdi></>}
            {extrasRunning && <span className="pill">{t("stems/lyrics processing…")}</span>}
            {(a as any)._offline && <span className="pill">{t("offline copy")}</span>}</div>
        </div>
        <div className="versions">
          <button onClick={async () => { try { location.hash = `#/sheet/${await sheetFromSong(id)}` } catch (e: any) { alert(e.message) } }} title={t("Lyrics with chords over the words — editable, exportable")}>{t("📄 Chord sheet")}</button>
          <button onClick={() => { location.hash = `#/sheets?song=${id}` }} title={t("Paste or import your own lyrics; the detected chords are placed on your words")}>{t("📝 My lyrics + chords")}</button>
          {a.edit_versions > 0 && (
            <select value={a.edit_version ?? -1} onChange={(e) => setVersion(+e.target.value < 0 ? null : +e.target.value)}>
              <option value={-1}>{t("Original analysis")}</option>
              {Array.from({ length: a.edit_versions }).map((_, i) => <option key={i} value={i}>{t('Edit v')}{i + 1}</option>)}
            </select>
          )}
        </div>
      </header>

      <Timeline a={a} time={time} loop={loop} onSeek={seek} onLoop={setLoop} />

      <div className="transport">
        <button className="play" onClick={toggle} disabled={loading > 0}>{loading > 0 ? `${Math.round(loading * 100)}%` : playing ? '❚❚' : '▶'}</button>
        <span className="time">{fmtTime(time)} / {fmtTime(a.audio?.duration || 0)}</span>
        <label>{t("Speed")} <input type="range" min={0.25} max={2} step={0.05} value={speed} onChange={(e) => setSpeed(+e.target.value)} /> <b>{Math.round(speed * 100)}%</b></label>
        <label>{t("Transpose")} <button disabled={!!edit} onClick={() => setTranspose(Math.max(-12, transpose - 1))}>−</button><b>{transpose > 0 ? '+' : ''}{transpose}</b><button disabled={!!edit} onClick={() => setTranspose(Math.min(12, transpose + 1))}>+</button></label>
        <label className="chk" title={t("Shift the audio pitch together with the chords")}><input type="checkbox" checked={shiftAudio} onChange={(e) => setShiftAudio(e.target.checked)} /> {t("audio")}</label>
        <label>{t("Capo")} <select value={capo} onChange={(e) => setCapo(+e.target.value)}>{Array.from({ length: 10 }).map((_, i) => <option key={i} value={i}>{i || t('none')}</option>)}</select></label>
        <label>{t("Level")} <select value={level} onChange={(e) => setSettings({ level: e.target.value as Level })}><option value="advanced">{t("Advanced")}</option><option value="intermediate">{t("Intermediate")}</option><option value="beginner">{t("Beginner")}</option></select></label>
        <label className="chk"><input type="checkbox" checked={metro} onChange={(e) => setMetro(e.target.checked)} /> {t("Click")}</label>
        <label>{t("Count-in")} <select value={countIn} onChange={(e) => setCountIn(+e.target.value)}><option value={0}>{t("off")}</option><option value={1}>{t("1 bar")}</option><option value={2}>{t("2 bars")}</option></select></label>
        {(a.video || a.youtube_id) && <label className="chk"><input type="checkbox" checked={showVideo} onChange={(e) => setShowVideo(e.target.checked)} /> {t("🎬 Video")}</label>}
        {loop && <span className="pill">Loop {fmtTime(loop.start)}–{fmtTime(loop.end)} <button className="x" onClick={() => setLoop(null)}>✕</button></span>}
      </div>

      <div className="mixer">
        {player.current?.tracks.map((t) => (
          <div key={t.name} className="strip-ch">
            <div className="chname">{tx(a.stem_labels?.[t.name] || t.name)}</div>
            <input type="range" min={0} max={1.5} step={0.01} value={gains[t.name] ?? 1} onChange={(e) => setGains({ ...gains, [t.name]: +e.target.value })} />
            <button className={mutes[t.name] ? 'on' : ''} onClick={() => setMutes({ ...mutes, [t.name]: !mutes[t.name] })}>M</button>
            <button className={solos[t.name] ? 'on' : ''} onClick={() => setSolos({ ...solos, [t.name]: !solos[t.name] })}>S</button>
          </div>
        ))}
        {a.stems.length > 0 && a.stems_advanced?.length > 0 && useStems && (
          <select value={stemSet} onChange={(e) => setStemSet(e.target.value as 'basic' | 'advanced')} title={t("Stem set")}>
            <option value="basic">{t('Basic stems')} ({a.stems.length})</option>
            <option value="advanced">{t('Advanced stems')} ({a.stems_advanced.length})</option>
          </select>
        )}
        {a.stems.length > 0 && !a.stems_advanced?.length && (a.status?.advanced_stems?.status === 'running'
          ? <span className="muted small">{t("Advanced stems running…")}</span>
          : <button title={t("Lead vs backing vocals, lead vs rhythm guitar, piano (takes a few minutes)")} onClick={() => api(`/api/songs/${id}/rerun`, { method: 'POST', body: JSON.stringify({ stages: ['advanced_stems'] }) }).then(refresh)}>
              {a.status?.advanced_stems?.status === 'unavailable' ? t('Retry advanced stems') : t('+ Advanced stems')}</button>)}
        {a.status?.advanced_stems?.status === 'unavailable' && <span className="err small">{a.status.advanced_stems.info}</span>}
        {a.stems.length > 0
          ? <label className="chk"><input type="checkbox" checked={useStems} onChange={(e) => setUseStems(e.target.checked)} /> {t("Use stems")}</label>
          : <span className="muted small">{a.status?.stems?.status === 'running' ? t('Separating stems…') : a.status?.stems ? `${t('Stems')}: ${a.status.stems.status}${a.status.stems.info ? ' — ' + a.status.stems.info : ''}` : t('No stems yet')}</span>}
        {a.stems.length === 0 && a.status?.stems?.status !== 'running' && <button onClick={() => api(`/api/songs/${id}/rerun`, { method: 'POST', body: JSON.stringify({ stages: ['stems', 'refine_stems', 'lyrics'] }) }).then(refresh)}>{t("Separate stems")}</button>}
      </div>

      {showVideo && (a.video || a.youtube_id) && <VideoPanel a={a} player={player.current} segs={baseSegs} view={view} time={time} flats={flats} speed={speed} />}

      {playing && tab !== 'Play' && <ChordBubble segs={baseSegs} view={view} time={time} flats={flats} capo={capo} />}

      <nav className="tabs">{TABS.map((tb) => <button key={tb} className={tb === tab ? 'on' : ''} onClick={() => setTab(tb)}>{t(tb)}</button>)}</nav>
      <div className="tabbody">
        {tab === 'Play' && <PlayAlong a={a} segs={baseSegs} view={view} time={time} flats={flats} capo={capo} playing={playing} />}
        {tab === 'Chords' && (
          <div>
            <div className="toolbar">
              {!edit
                ? <button onClick={() => { setEdit(a.chords); setUndo([]); setTranspose(0); setCapo(0); if (level !== 'advanced') setSettings({ level: 'advanced' }) }}>{t("✎ Edit chords")}</button>
                : <>
                  <button className="primary" onClick={save} disabled={saving}>{saving ? t('Saving…') : t('Save as new version')}</button>
                  <button onClick={doUndo} disabled={!undo.length}>{t('Undo')} ({undo.length})</button>
                  <button onClick={() => { setEdit(null); setUndo([]) }}>{t("Discard")}</button>
                  <span className="muted small">{t("Click a beat to edit · edits are versioned, the original is kept")}</span>
                </>}
            </div>
            <ChordGrid a={a} segs={baseSegs} view={view} time={time} flats={flats} onSeek={seek} editable={!!edit}
              onChange={changeEdit} />
          </div>
        )}
        {tab === 'Lyrics' && <LyricsView a={a} view={view} time={time} flats={flats} onSeek={seek} playing={playing} />}
        {tab === 'Sheet music' && <SheetMusic a={a} segs={baseSegs} view={view} flats={flats} transpose={transpose} />}
        {tab === 'Harmony' && <HarmonyView a={a} flats={flats} onSeek={seek} transpose={transpose} />}
        {tab === 'Shapes' && <ShapesView a={a} segs={baseSegs} view={view} flats={flats} capo={capo} transpose={transpose} />}
        {tab === 'Tab' && <TabView a={a} loop={loop} />}
        {tab === 'Export' && <ExportView a={a} transpose={transpose} capo={capo} speed={speed} gains={Object.fromEntries(Object.entries(gains).map(([k, v]) => [k, mutes[k] ? 0 : v]))} />}
      </div>
    </div>
  )
}
