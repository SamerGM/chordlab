import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Analysis, api, getAnalysis, Seg, url } from '../api'
import { Player } from '../audio/engine'
import { getSynth, pluck } from '../audio/synth'
import { display, fmtTime, label as toLabel, parse, pitchClasses, safeParse, SHARPS, FLATS, transpose as tr } from '../chords'
import { ccClass, ccStyle } from '../chordColor'
import { buildBars, segIndexAt } from '../components/ChordGrid'
import { ChordShape } from '../components/Diagram'
import { SheetMusic } from '../components/SheetMusic'
import { VideoPanel } from '../components/VideoPanel'
import { anyFetch, onDevice } from '../engine/client'
import { deliver } from '../export'
import { keyText, sectionName, t } from '../i18n'
import { Level, LEVELS, SongView, useFlats, useSettings } from '../store'
import { I, Inst, INST_NAME } from '../ui/icons'
import { BarsView, BeatGrid, CountRing, Dia, DiagramQueue, NowBadge, chordColor, useTimeline } from '../components/Views2'
import { ConfirmVideo, franco, isArabic, Stars } from '../ui/bits'
import { buildLines, changes, Line } from '../songModel'
import { CheckSong, LyricsFull } from './LyricsCheck'
import { ShapesChart, ShapeInst, ShapeView } from '../components/Shapes'

const VIEWS: { id: SongView; name: string; desc: string; icon: keyof typeof I; lyrics: boolean }[] = [
  { id: 'bars', name: 'Bars', desc: '2 big bars per row, the bar playing now is framed', icon: 'bars', lyrics: false },
  { id: 'beatgrid', name: 'Beat grid', desc: '4 beats per measure, chords on the exact beat', icon: 'grid', lyrics: false },
  { id: 'diagrams', name: 'Diagrams', desc: 'NOW and NEXT shapes for your instrument', icon: 'view', lyrics: false },
  { id: 'sheet', name: 'Chord sheet', desc: 'Chords on the exact words', icon: 'sheet', lyrics: true },
  { id: 'focus', name: 'Focus line', desc: 'One big line at a time, for the stage', icon: 'focus', lyrics: true },
]
const TYPES = ['', 'm', '7', 'm7', 'maj7', '6', 'sus4', 'sus2', 'add9', 'dim', 'aug', 'm9']

const SOLFEGE = ['Do', 'Do#', 'Re', 'Mib', 'Mi', 'Fa', 'Fa#', 'Sol', 'Lab', 'La', 'Sib', 'Si']
type Tab = 'chords' | 'sheet' | 'stems'

export default function Song2({ id, autoplay, check = false }: { id: string; autoplay: boolean; check?: boolean }) {
  const st = useSettings()
  const [a, setA] = useState<Analysis | null>(null)
  const [err, setErr] = useState('')
  const [tab, setTab] = useState<Tab>('chords')
  // splitting needs Chord Lab running on a laptop; on the phone alone it is hidden
  const [canSplit, setCanSplit] = useState<{ stems: boolean; full: boolean }>({ stems: false, full: false })
  useEffect(() => { if (onDevice()) return; api<any>('/api/health').then((h) => setCanSplit({ stems: !!h.models?.stems, full: !!h.models?.advanced_stems })).catch(() => {}) }, [])
  const [time, setTime] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [loading, setLoading] = useState(0)
  const [speed, setSpeed] = useState(1)
  const [transpose, setTranspose] = useState(0)
  const [capo, setCapo] = useState(0)
  const [loop, setLoop] = useState<{ start: number; end: number; name: string } | null>(null)
  const [gains, setGains] = useState<Record<string, number>>({})
  const [mutes, setMutes] = useState<Record<string, boolean>>({})
  const [solos, setSolos] = useState<Record<string, boolean>>({})
  const [useStems, setUseStems] = useState(false)
  const [inst, setInst] = useState<Inst>((['guitar', 'piano', 'bass'].includes(st.instrument) ? st.instrument : 'guitar') as Inst)
  const [level, setLevel] = useState<Level>(st.level)
  const [sheet, setSheet] = useState<'' | 'keytempo' | 'export' | 'menu' | 'chord'>('')
  const [popChord, setPopChord] = useState('')
  const [edit, setEdit] = useState<Seg[] | null>(null)
  const [undo, setUndo] = useState<Seg[][]>([])
  const [editing, setEditing] = useState<{ i: number; at?: number } | null>(null)
  const [saving, setSaving] = useState(false)
  const [askVid, setAskVid] = useState(false)
  const [showVideo, setShowVideo0] = useState(() => !!useSettings.getState().videoOn?.[id])
  const setShowVideo = (v: boolean) => { setShowVideo0(v); const s0 = useSettings.getState(); s0.set({ videoOn: { ...(s0.videoOn || {}), [id]: v } }) }
  const [picker, setPicker] = useState(false)
  const [lyOv, setLyOv] = useState<'' | 'check' | 'full'>(check ? 'check' : '')
  const [sheetKind, setSheetKind] = useState<'shapes' | 'keychart' | 'notes'>('shapes')
  const [gradual, setGradual] = useState<{ on: boolean; target: number; step: number }>({ on: false, target: 1, step: 0.05 })
  const prevT = useRef(0)
  const [skipCheck, setSkipCheck] = useState(() => localStorage.getItem('chordlab.skipCheck.' + id) === '1')
  const player = useRef<Player | null>(null)
  const flats = useFlats(a?.flats ?? false)
  const songView: SongView | '' = st.songViews[id] || st.songView || ''

  useEffect(() => { document.body.classList.toggle('n-hidenav', playing); return () => document.body.classList.remove('n-hidenav') }, [playing])
  const refresh = useCallback(() => getAnalysis(id).then(setA).catch((e) => setErr(e.message)), [id])
  useEffect(() => { refresh() }, [refresh])
  useEffect(() => {
    if (!a) return
    const busy = Object.values(a.status || {}).some((s) => s.status === 'running') || (a.song.state !== 'ready' && a.song.state !== 'error')
    if (!busy) return
    const h = setTimeout(refresh, 4000)
    return () => clearTimeout(h)
  }, [a, refresh])
  // a new song asks which view to use; when it opens for the chords check, it asks right after the check

  // ----- audio -----
  const [fullParts, setFullParts] = useState(false)
  const partNames = (fullParts && a?.stems_advanced?.length ? a.stems_advanced : a?.stems) || []
  const stemsOn = useStems && !!partNames.length
  useEffect(() => {
    if (!a || !a.audio) return
    const p = player.current || (player.current = new Player())
    const srcs = stemsOn ? partNames.map((s) => ({ name: s, url: url(`/api/songs/${a.id}/stems/${s}`), mono: true })) : [{ name: 'mix', url: url(`/api/songs/${a.id}/audio`) }]
    setLoading(0.01)
    const wasAt = p.position, wasPlaying = p.playing
    p.load(srcs, setLoading).then(async () => {
      setLoading(0)
      setGains(Object.fromEntries(srcs.map((s) => [s.name, 1])))
      if (wasAt) p.seek(wasAt)
      if (wasPlaying || (autoplay && !wasAt)) { try { await p.play(); setPlaying(p.playing) } catch { /* needs a tap */ } }
    }).catch((e) => { setLoading(0); setErr(e.message) })
    p.onEnd = () => setPlaying(false)
  }, [a?.id, !!a?.audio, stemsOn, fullParts])
  useEffect(() => () => { player.current?.dispose(); player.current = null }, [])
  useEffect(() => { if (player.current && a?.beats) { player.current.beats = a.beats.beats; player.current.positions = a.beats.positions } }, [a?.beats, loading])
  useEffect(() => { if (player.current) player.current.speed = speed }, [speed, loading])
  useEffect(() => { if (player.current) player.current.semitones = transpose }, [transpose, loading])
  useEffect(() => { if (player.current) player.current.loop = loop ? { start: loop.start, end: loop.end } : null }, [loop, loading])
  useEffect(() => { player.current?.tracks.forEach((x) => { x.gain = gains[x.name] ?? 1; x.mute = !!mutes[x.name]; x.solo = !!solos[x.name] }) }, [gains, mutes, solos, loading])
  useEffect(() => {
    let raf = 0
    const tick = () => { if (player.current) setTime(player.current.position); raf = requestAnimationFrame(tick) }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [])
  const toggle = async () => { const p = player.current; if (!p) return; if (p.playing) p.pause(); else await p.play(); setPlaying(p.playing) }
  const seek = (s: number) => player.current?.seek(Math.max(0, s))
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).tagName === 'INPUT') return
      if (e.code === 'Space') { e.preventDefault(); toggle() }
      if (e.code === 'ArrowLeft') seek(time - 5)
      if (e.code === 'ArrowRight') seek(time + 5)
    }
    addEventListener('keydown', h)
    return () => removeEventListener('keydown', h)
  })

  // ----- chords shown: edits → complexity level → transpose/capo -----
  const segs: Seg[] = useMemo(() => {
    if (!a) return []
    if (edit) return edit
    if (level !== 'advanced' && a.simplified?.[level]) return a.simplified[level]
    return a.chords
  }, [a, edit, level])
  const shift = transpose - capo
  const shown = useCallback((l: string) => { const c = safeParse(l); return c && c.root !== null ? toLabel(tr(c, shift)) : l }, [shift])
  const nm = useCallback((l: string) => (l === 'N' ? '–' : display(shown(l), flats)), [shown, flats])
  const ci = segIndexAt(segs, time)
  const nowLabel = ci >= 0 ? segs[ci].label : 'N'
  const nextLabel = useMemo(() => { for (let i = Math.max(ci, 0) + 1; i < segs.length; i++) if (segs[i].label !== 'N' && segs[i].label !== nowLabel) return segs[i].label; return '' }, [segs, ci, nowLabel])
  const unique = useMemo(() => { const u: string[] = []; segs.forEach((s) => { if (s.label !== 'N' && !u.includes(s.label)) u.push(s.label) }); return u }, [segs])
  const bars = useMemo(() => (a ? buildBars(a) : []), [a])
  const curBar = useMemo(() => { let b = -1; bars.forEach((x, i) => { if (x.start <= time + 0.02) b = i }); return b }, [bars, time])

  const lines: Line[] = useMemo(() => (a ? buildLines(a, segs) : []), [a, segs])
  const curLine = useMemo(() => { let k = -1; lines.forEach((l, i) => { if (l.start <= time + 0.05) k = i }); return k }, [lines, time])
  const tl = useTimeline(a, segs, time)
  // speed up gradually: each time the loop (or the song) starts again, +step until the target tempo
  useEffect(() => {
    if (gradual.on && time < prevT.current - 1 && speed < gradual.target - 0.001) setSpeed((x) => Math.min(gradual.target, +(x + gradual.step).toFixed(2)))
    prevT.current = time
  }, [time])
  const words = useMemo(() => (a?.lyrics?.lines || []).flatMap((l) => l.words.map((w) => ({ start: w.start, word: w.word }))), [a?.lyrics])
  const arabicSong = useMemo(() => isArabic((a?.lyrics?.lines || []).slice(0, 4).map((l) => l.text).join(' ')), [a?.lyrics])
  const [click, setClick] = useState(false)
  const [soundOn, setSoundOn] = useState(true)
  const [vidOpen, setVidOpen] = useState(true)
  useEffect(() => { if (player.current) player.current.volume = soundOn ? 1 : 0 }, [soundOn, loading])
  useEffect(() => { if (player.current) { player.current.metronome = click; player.current.countInBars = click ? 1 : 0 } }, [click, loading])
  useEffect(() => { if (a?.id) st.set({ opened: { ...useSettings.getState().opened, [a.id]: Date.now() } }) }, [a?.id])
  const helper = (text: string) => {
    if (!text) return ''
    if (isArabic(text)) return st.arLyrics === 'ar+franco' ? franco(text) : ''
    return ''
  }

  // ----- edits -----
  const [chordsUnlocked, setChordsUnlocked] = useState(false)
  const [mix, setMix] = useState<'original' | 'karaoke' | 'practice' | 'vocals'>('original')
  const applyMix = (k: typeof mix) => {
    setMix(k); setUseStems(true)
    const names = partNames
    const isVoc = (n: string) => /vocal|voice|lead|back/i.test(n)
    const mine = (n: string) => (inst === 'bass' ? /bass/i : inst === 'piano' ? /piano|keys/i : /guitar|other/i).test(n)
    const m: Record<string, boolean> = {}
    names.forEach((n) => { m[n] = k === 'karaoke' ? /vocal|lead/i.test(n) && !/back/i.test(n) : k === 'practice' ? mine(n) : k === 'vocals' ? !isVoc(n) : false })
    setMutes(m); setSolos({})
  }
  const startEdit = () => {
    if (a?.locks?.chords) { alert(t('Chords are locked. Unlock them in the lyrics screen to change them.')); return }
    setEdit(segs.map((s) => ({ ...s }))); setUndo([]); setTab('chords')
  }
  const commit = (next: Seg[]) => { setUndo((u) => [...u.slice(-50), edit || segs]); setEdit(next) }
  const unshift = (l: string) => { const c = safeParse(l); return c && c.root !== null ? toLabel(tr(c, -shift)) : l }
  const applyChord = (shownLabel: string, all: boolean) => {
    if (!edit || !editing) return
    const lab = shownLabel === 'N' ? 'N' : unshift(shownLabel)
    const next = edit.map((s) => ({ ...s }))
    if (editing.at !== undefined) {
      const i = segIndexAt(next, editing.at)
      if (i >= 0 && next[i].start < editing.at - 0.05) {
        const tail = { ...next[i], start: editing.at, label: lab }
        next[i].end = editing.at
        next.splice(i + 1, 0, tail)
      } else if (i >= 0) next[i].label = lab
    } else {
      const old = next[editing.i].label
      next.forEach((s, k) => { if (k === editing.i || (all && s.label === old)) s.label = lab })
    }
    commit(next); setEditing(null)
  }
  /** Move a chord change to the previous/next beat (half beat with fine=true). */
  const nudge = (i: number, dir: -1 | 1, fine = false) => {
    if (!edit || i <= 0 || i >= edit.length) return
    const beats = a?.beats?.beats || []
    const cur = edit[i].start
    let target: number
    if (fine) { const k = tl.beatAt(cur); const step = ((beats[k + 1] ?? cur + 0.5) - (beats[k] ?? cur)) / 2; target = cur + dir * step }
    else { const k = tl.beatAt(cur + (dir > 0 ? 0.03 : -0.03)); target = dir > 0 ? (beats[k + 1] ?? cur) : (beats[Math.abs(beats[k] - cur) < 0.03 ? k - 1 : k] ?? cur) }
    if (target <= edit[i - 1].start + 0.05 || target >= edit[i].end - 0.05) return
    const next = edit.map((x) => ({ ...x }))
    next[i - 1].end = target; next[i].start = target
    commit(next)
  }
  const save = async () => {
    if (!edit) return
    setSaving(true)
    try {
      await api(`/api/songs/${id}/chords`, { method: 'PUT', body: JSON.stringify({ chords: edit.map(({ start, end, label }) => ({ start, end, label })), note: 'edited in app' }) })
      setEdit(null); setUndo([]); setLevel('advanced'); await refresh()
    } catch (e: any) { setErr(e.message) } finally { setSaving(false) }
  }
  const tapChord = (segIdx: number, at?: number) => {
    if (edit) { setEditing({ i: segIdx, at }); return }
    if (segIdx >= 0) seek(segs[segIdx].start)
  }
  const openShape = (l: string) => { if (l && l !== 'N') { setPopChord(l); setSheet('chord') } }

  // ----- render -----
  if (err && !a) return <div className="n-page"><div className="n-err">{err}</div><a href="#/">{t('Home')}</a></div>
  if (!a) return <div className="n-page n-muted">{t('Loading…')}</div>
  if (a.song.state !== 'ready' && !a.chords.length) { location.replace(`#/getting/${id}`); return null }
  if (picker) return <ViewPicker cur={songView || 'bars'} hasLyrics={!!a.lyrics?.lines.length} onPick={(v, remember) => {
    st.set(remember ? { songView: v, songViews: { ...st.songViews, [id]: v } } : { songViews: { ...st.songViews, [id]: v } })
    setPicker(false)
  }} />

  const view = songView || 'bars'
  const keyRoot = a.key?.root ?? 0
  const playKey = a.key ? display(toLabel({ root: (((keyRoot + transpose) % 12) + 12) % 12, quality: a.key.mode === 'major' ? 'maj' : 'min', bass: null }), flats) : '–'
  const keyLong = a.key ? `${playKey.replace(/m$/, '')} ${t(a.key.mode === 'major' ? 'major' : 'minor')}` : '–'
  const bpm = Math.round((a.beats?.bpm || 0) * speed)
  const dur = a.audio?.duration || a.song.duration || 0
  const sectionAt = (s: number) => (a.sections || []).find((x) => x.start <= s + 0.05 && x.end > s + 0.05)
  const lyricsState = a.status?.lyrics?.status
  const C = ({ l, cls = '', onClick }: { l: string; cls?: string; onClick?: () => void }) =>
    <span className={ccClass(shown(l), 'n-chord ' + cls)} style={ccStyle(shown(l))} onClick={onClick}><bdi>{nm(l)}</bdi></span>

  const noLyrics = (
    <div className="card" style={{ marginBottom: 12 }}>
      {lyricsState === 'running' ? <span className="n-muted">{t('Getting the lyrics… chords on words appear here when ready.')}</span>
        : <div className="n-row"><span className="n-grow n-muted">{t('No lyrics for this song yet.')}</span>
          <button onClick={() => setLyOv('check')}>{t('Find or paste lyrics')}</button>
          <button onClick={() => api(`/api/songs/${id}/rerun`, { method: 'POST', body: JSON.stringify({ stages: ['lyrics'] }) }).then(refresh).catch((e) => setErr(e.message))}>{t('Listen for lyrics')}</button></div>}
    </div>
  )

  const barsView = <BarsView a={a} segs={segs} time={time} tl={tl} nm={nm} shown={shown} onSeek={seek} editing={!!edit} onEdit={(i) => setEditing({ i })} words={st.lyricsOn ? words : []} />
  const beatgridView = <BeatGrid a={a} segs={segs} time={time} nm={nm} shown={shown} onSeek={seek} editing={!!edit} onEdit={(i, at) => setEditing(i >= 0 && segs[i] && Math.abs(segs[i].start - at) < 0.1 ? { i } : { i: -1, at })} words={st.lyricsOn ? words : []} rtl={arabicSong} perRow={typeof window !== 'undefined' && window.innerWidth >= 640 ? 4 : 2} />

  const lineEl = (ln: Line, k: number, big = false) => ln.inst
    ? <div key={k} className="n-inst">{ln.inst.map((x, j) => <C key={j} l={x.label} cls={'sm' + (ci === x.segIdx ? ' now' : '')} onClick={() => tapChord(x.segIdx)} />)}<span className="n-muted n-small">{t('instrumental')}</span></div>
    : <div key={k} className={'n-line' + (!big && k === curLine ? ' now' : '')} dir="auto">
      {ln.words.map((w, j) => {
        const lab = w.chord ? shown(w.chord) : ''
        let pressT: any
        return <span key={j} className={'n-w' + (time >= w.start && k === curLine ? ' sung' : '')}
          onPointerDown={() => { if (edit) pressT = setTimeout(() => { pressT = null; setEditing({ i: -1, at: w.start }) }, 550) }}
          onPointerUp={() => { if (pressT) clearTimeout(pressT) }}
          onClick={() => { if (w.chord && edit) setEditing({ i: w.segIdx }); else if (!edit) seek(w.start) }}>
          <span className={'c ' + (lab ? ccClass(lab, 'n-ctext') : '') + (edit && w.chord ? ' edit' : '')} style={lab ? ccStyle(lab) : undefined}>
            {w.bar && <span className="bl">│</span>}{w.chord ? <bdi>{nm(w.chord)}</bdi> : ' '}</span>
          <span>{w.word}</span>
        </span>
      })}
    </div>
  const lineWithHelp = (ln: Line, k: number, big = false) => {
    const h = ln.inst ? '' : helper(ln.words.map((w) => w.word).join(' '))
    return <div key={k}>{lineEl(ln, k, big)}{h && <div className="n-lyhelp" style={big ? { textAlign: 'center' } : arabicSong ? { textAlign: 'right' } : undefined}>{h}</div>}</div>
  }

  const sheetView = !lines.length || !st.lyricsOn ? <>{!lines.length && noLyrics}{barsView}</> : <div className="n-sheet"><button className="n-chipbtn ly-expand" onClick={() => setLyOv('full')}>⤢ {t('Lyrics full screen')}</button>{lines.map((ln, k) => {
    const sec = !ln.inst ? sectionAt(ln.start) : undefined
    const prevSec = k > 0 ? sectionAt(lines[k - 1].start) : undefined
    return <div key={k}>{sec && sec !== prevSec && <div className="n-section-label" data-sec={sec.start}>{sectionName(sec.name)}</div>}{lineWithHelp(ln, k)}</div>
  })}</div>

  const beatsInBar = a.beats?.beats_per_bar || 4
  const beatPos = (() => { const b = a.beats; if (!b) return 0; const k = b.beats.findIndex((x, i) => x <= time && (b.beats[i + 1] ?? 1e9) > time); return k >= 0 ? b.positions[k] : 0 })()
  const focusView = (
    <div className="n-focus">
      {lines.length && st.lyricsOn ? <>
        <div className="prev" onClick={() => setLyOv('full')}>{curLine > 0 && lines[curLine - 1].words.map((w) => w.word).join(' ')}</div>
        <div className="cur">{curLine >= 0 ? lineWithHelp(lines[curLine], curLine, true) : <span className="n-muted">{t('Press play')}</span>}</div>
        <div className="nextl" onClick={() => setLyOv('full')}>{lines[curLine + 1]?.words.map((w) => w.word).join(' ') || (lines[curLine + 1]?.inst ? t('instrumental') : '')}</div>
      </> : !lines.length ? noLyrics : null}
      <div className="n-beats">{Array.from({ length: beatsInBar }).map((_, k) => <i key={k} className={playing && beatPos >= k + 1 ? 'on' : ''} />)}</div>
      <div className="n-bignow" style={{ alignItems: 'center' }}>
        <div onClick={() => openShape(nowLabel)}><NowBadge chord={shown(nowLabel)} inst={inst} capo={capo} flats={flats} size={128} /></div>
        <div className="n-pop"><CountRing tl={tl} size={56} /><span className="n-small n-muted">{st.countdown === 'seconds' ? t('seconds left') : t('beats left')}</span>
          {tl.nextLabel && <><span className="n-small n-muted" style={{ marginTop: 6 }}>{t('NEXT')}</span><C l={tl.nextLabel} cls="lg next" onClick={() => openShape(tl.nextLabel)} /></>}</div>
      </div>
    </div>
  )

  const diagramsView = (
    <div>
      {lines.length > 0 && st.lyricsOn && curLine >= 0 && <div style={{ marginBottom: 8 }}>{lineWithHelp(lines[curLine], curLine)}</div>}
      <DiagramQueue segs={segs} ci={ci} inst={inst} capo={capo} flats={flats} shown={shown} tl={tl} />
    </div>
  )

  const showParts = !!a.stems.length || a.status?.stems?.status === 'running' || canSplit.stems
  const stemsView = (
    <div>
      {a.stems.length ? <>
        {!!a.stems_advanced?.length && <div className="n-seg" style={{ marginBottom: 10 }}>
          <button className={!fullParts ? 'on acc' : ''} onClick={() => setFullParts(false)}>{t('4 parts')}</button>
          <button className={fullParts ? 'on acc' : ''} onClick={() => { setFullParts(true); setUseStems(true) }}>{a.stems_advanced.length} {t('parts')}</button></div>}
        <div className="n-h2" style={{ marginTop: 0 }}>{t('Quick mixes')}</div>
        <div className="n-row" style={{ gap: 6, flexWrap: 'wrap', marginBottom: 10 }}>
          {([['original', 'Original'], ['karaoke', 'Karaoke'], ['practice', 'Practice my instrument'], ['vocals', 'Vocals only']] as const).map(([k, n]) => (
            <button key={k} className={'n-chipbtn' + (mix === k ? ' on' : '')} onClick={() => applyMix(k)}>{t(n)}</button>))}
        </div>
        {!useStems && <p className="n-small n-muted">{t('Pick a quick mix, or turn parts up and down below.')} <button className="n-chipbtn" onClick={() => setUseStems(true)}>{t('Show parts')}</button></p>}
        {useStems && player.current?.tracks.map((x) => (
          <div key={x.name} className="n-stem">
            <span className="nm">{t(a.stem_labels?.[x.name] || x.name)}</span>
            <input type="range" min={0} max={1.5} step={0.01} value={gains[x.name] ?? 1} onChange={(e) => setGains({ ...gains, [x.name]: +e.target.value })} />
            <button className={mutes[x.name] ? 'on' : ''} onClick={() => setMutes({ ...mutes, [x.name]: !mutes[x.name] })}>M</button>
            <button className={solos[x.name] ? 'on' : ''} onClick={() => setSolos({ ...solos, [x.name]: !solos[x.name] })}>S</button>
          </div>))}
      </> : <div className="card">
        {a.status?.stems?.status === 'running' ? <span className="n-muted">{t('Separating vocals, drums, bass and other… this takes a few minutes.')}</span>
          : <><p style={{ marginTop: 0 }}>{t('Split the song into vocals, drums, bass and other to practise along.')}</p>
            {a.status?.stems?.info && <p className="n-small n-muted">{a.status.stems.info}</p>}
            <div className="n-row" style={{ gap: 8, flexWrap: 'wrap' }}>
              <button className="primary" onClick={() => api(`/api/songs/${id}/rerun`, { method: 'POST', body: JSON.stringify({ stages: ['stems', 'refine_stems'] }) }).then(refresh).catch((e) => setErr(e.message))}>{t('Quick · 4 parts')}</button>
              {canSplit.full && <button onClick={() => api(`/api/songs/${id}/rerun`, { method: 'POST', body: JSON.stringify({ stages: ['stems', 'refine_stems', 'advanced_stems'] }) }).then(refresh).catch((e) => setErr(e.message))}>{t('Full · 7 parts')}</button>}
            </div></>}
      </div>}
    </div>
  )

    return (
    <div className="n-song">
      <header className="n-songhead">
        <button className="n-iconbtn" onClick={() => (history.length > 1 ? history.back() : (location.hash = '#/'))} aria-label={t('Back')}><I.back /></button>
        <div className="ti"><b className="n-ell">{a.song.title}</b><span className="n-small n-muted n-ell" style={{ display: 'block' }}>{a.song.artist}</span></div>
        <button className="n-iconbtn" onClick={() => setSheet('menu')} aria-label={t('View')}><I.view /></button>
        <button className="n-iconbtn" onClick={() => { player.current?.pause(); setPlaying(false); location.hash = `#/export/${id}?t=${transpose}&c=${capo}&level=${level}&inst=${inst}&s=${speed}` }} aria-label={t('Share')}><I.share /></button>
      </header>

      <div className="n-ktt">
        <button onClick={() => setSheet('keytempo')}><small>{t('KEY')}</small><b><bdi>{keyLong}</bdi>{transpose !== 0 && <em>{transpose > 0 ? '+' : ''}{transpose}</em>}</b></button>
        <button onClick={() => setSheet('keytempo')}><small>{t('TEMPO')}</small><b>{bpm || '–'} <span className="n-small n-muted">BPM</span>{speed !== 1 && <em>{Math.round(speed * 100)}%</em>}</b></button>
        <button onClick={() => setSheet('keytempo')}><small>{t('TIME')}</small><b>{a.beats?.time_signature || '4/4'}</b></button>
      </div>

      {edit ? <div className="n-editbar"><I.edit style={{ width: 18 }} /><span className="n-grow">{t('Editing chords')}</span>
        <button className={chordsUnlocked ? 'on' : ''} onClick={() => setChordsUnlocked(!chordsUnlocked)} title={t('Unlock to move chords')}>{chordsUnlocked ? '🔓' : '🔒'} {t('Chords')}</button>
        <button onClick={() => setUndo((u) => { if (!u.length) return u; setEdit(u[u.length - 1]); return u.slice(0, -1) })} disabled={!undo.length}><I.undo style={{ width: 16 }} /> {t('Undo')}</button>
        <button onClick={() => { setEdit(null); setUndo([]) }}>{t('Cancel')}</button>
        <button className="primary" onClick={save} disabled={saving || !undo.length}>{saving ? t('Saving…') : t('Done')}</button></div>
        : <div className="n-switches">
          <div className="n-seg">{(['guitar', 'piano', 'bass'] as Inst[]).map((i) => <button key={i} className={inst === i ? 'on acc' : ''} onClick={() => setInst(i)}>{t(INST_NAME[i])}</button>)}</div>
          {capo > 0 && <span className="n-badge acc">{t('Capo')} {capo}</span>}
        </div>}
      {edit && <p className="n-small n-muted" style={{ margin: '-4px 2px 10px' }}>{t('Tap a chord to change it. In the chord sheet, long-press a word to add a chord.')}</p>}

      {err && <div className="n-err" onClick={() => setErr('')}>{err}</div>}

      {!edit && !skipCheck && !!a.lyrics?.lines.length && a.lyrics_meta && !a.lyrics_meta.confirmed && <div className="ly-banner">
        <I.sheet style={{ width: 18 }} /><span className="n-grow"><b>{t('Lyrics ready')}</b> · {t('check the words and chords')}</span>
        <button className="primary n-btn" onClick={() => setLyOv('check')}>{t('Check')}</button>
        <button className="n-iconbtn" style={{ width: 32, height: 32 }} onClick={() => { localStorage.setItem('chordlab.skipCheck.' + id, '1'); setSkipCheck(true) }} aria-label={t('Close')}><I.close /></button>
      </div>}
      <nav className="n-song-tabs">
        {(['chords', 'sheet', ...(showParts ? ['stems'] : [])] as Tab[]).map((x) => <button key={x} className={tab === x ? 'on' : ''} onClick={() => setTab(x)}>{t(x === 'chords' ? 'Chords' : x === 'sheet' ? 'Sheet' : 'Parts')}</button>)}
      </nav>

      {tab === 'chords' && <div onClick={(e) => { const el = (e.target as HTMLElement).closest('[data-sec]') as HTMLElement | null; if (!el || edit) return; const sec = (a.sections || []).find((x) => Math.abs(x.start - +el.dataset.sec!) < 0.01); if (sec) { setLoop({ start: sec.start, end: sec.end, name: sectionName(sec.name) }); seek(sec.start) } }}>{(view === 'bars' ? barsView : view === 'beatgrid' ? beatgridView : view === 'sheet' ? sheetView : view === 'focus' ? focusView : diagramsView)}</div>}
      {tab === 'sheet' && <>
        <div className="n-seg" style={{ marginBottom: 10 }}>
          <button className={sheetKind === 'shapes' ? 'on acc' : ''} onClick={() => setSheetKind('shapes')}>{t('Chord shapes')}</button>
          <button className={sheetKind === 'keychart' ? 'on acc' : ''} onClick={() => setSheetKind('keychart')}>{t('Key chart')}</button>
          <button className={sheetKind === 'notes' ? 'on acc' : ''} onClick={() => setSheetKind('notes')}>{t('Notes & tab')}</button>
        </div>
        {sheetKind === 'shapes' && <>
          <div className="n-row" style={{ gap: 8, marginBottom: 8, alignItems: 'center' }}>
            <div className="n-seg n-grow">{(['guitar', 'piano', 'bass'] as Inst[]).map((i) => <button key={i} className={inst === i ? 'on acc' : ''} onClick={() => setInst(i)}>{t(INST_NAME[i])}</button>)}</div>
          </div>
          <p className="n-small n-muted" style={{ margin: '0 2px 10px' }}>{inst === 'piano' ? t('Every chord with root position and its inversions. Tap one to use it everywhere in the app.') : inst === 'bass' ? t('Where the root is on each string. Tap one to use it everywhere.') : t('Every way to play each chord — open, barre and up the neck — with finger numbers. Tap one to use it everywhere in the app.')}{capo ? ` ${t('Shapes are for capo')} ${capo}.` : ''}</p>
          <ShapesChart chords={unique.map(shown)} inst={(inst === 'piano' || inst === 'bass' ? inst : 'guitar') as ShapeInst} flats={flats} />
        </>}
        {sheetKind === 'keychart' && <KeyChart keyRoot={(((keyRoot + transpose - capo) % 12) + 12) % 12} minor={a.key?.mode === 'minor'} used={new Set(unique.map(shown))} inst={(inst === 'piano' || inst === 'bass' ? inst : 'guitar') as ShapeInst} flats={flats} />}
        {sheetKind === 'notes' && <SheetMusic a={a} segs={segs} view={shown} flats={flats} transpose={transpose} />}
      </>}
      {tab === 'stems' && stemsView}

      {/* pinned chord diagrams + player */}
      <div className="n-dock"><div className="inner">
        {tab === 'chords' && view === 'sheet' && st.diagramStrip && <div className="n-nnpanel">
          <div className="card now" onClick={() => openShape(nowLabel)}><div><span className="lbl">{t('NOW')} · <bdi style={{ color: chordColor(shown(nowLabel)) }}>{nm(nowLabel)}</bdi></span><div className="n-row" style={{ gap: 6 }}><Dia chord={shown(nowLabel)} inst={inst} capo={capo} flats={flats} size={inst === 'piano' ? 88 : 72} /><CountRing tl={tl} size={26} /></div></div></div>
          <div className="card nx" onClick={() => tl.nextLabel && openShape(tl.nextLabel)}><div><span className="lbl">{t('NEXT')} · <bdi style={{ color: tl.nextLabel ? chordColor(shown(tl.nextLabel)) : undefined }}>{tl.nextLabel ? nm(tl.nextLabel) : '–'}</bdi></span>{tl.nextLabel && <Dia chord={shown(tl.nextLabel)} inst={inst} capo={capo} flats={flats} size={inst === 'piano' ? 72 : 58} />}</div></div>
        </div>}
        {st.diagramStrip && view !== 'diagrams' && !(tab === 'chords' && view === 'sheet') && unique.length > 0 && <div className="n-strip">
          {unique.map((l) => <div key={l} className={'n-stripd' + (l === nowLabel ? ' now' : l === nextLabel ? ' next' : '')} onClick={() => openShape(l)}>
            <span className="n-small" style={{ fontWeight: 800, color: chordColor(shown(l)) }}><bdi>{nm(l)}</bdi></span><Dia chord={shown(l)} inst={inst} capo={capo} flats={flats} size={inst === 'piano' ? 52 : 44} /></div>)}
          <button className="hide" onClick={() => st.set({ diagramStrip: false })}>{t('Hide')} ▾</button>
        </div>}
        {loop && <div className="n-loopbar"><I.loop /><span className="n-grow">{t('Looping')}: <b>{loop.name}</b></span><button onClick={() => setLoop(null)} aria-label={t('Stop looping')}><I.close /></button></div>}
        {showVideo && (a.video || a.youtube_id) && <div className={'n-vidbox' + (vidOpen ? '' : ' shut')}>
          <button className="n-vidbar" onClick={() => setVidOpen(!vidOpen)}><I.youtube /><span className="n-grow">{t('Video')}</span><span className="n-small n-muted">{vidOpen ? t('Collapse') + ' ▾' : t('Expand') + ' ▴'}</span></button>
          {vidOpen && <VideoPanel a={a} player={player.current} segs={segs} view={shown} time={time} flats={flats} speed={speed} />}
        </div>}
        <div className="n-player">
          <button className="skip" onClick={() => seek(Math.max(0, time - 5))} aria-label={t('Back 5 seconds')}>−5</button>
          <button className="playbtn" onClick={toggle} disabled={loading > 0 || !a.audio}>{loading > 0 ? `${Math.round(loading * 100)}%` : playing ? <I.pausef /> : <I.playf />}</button>
          <button className="skip" onClick={() => seek(Math.min(dur, time + 5))} aria-label={t('Forward 5 seconds')}>+5</button>
          <div className="n-seek"><input type="range" min={0} max={dur || 1} step={0.1} value={time} onChange={(e) => seek(+e.target.value)} />
            <div className="tm"><span>{fmtTime(time)}</span><span>{tl.nextLabel ? `→ ${nm(tl.nextLabel)} ${t('in')} ${st.countdown === 'seconds' ? tl.secsLeft.toFixed(1) + 's' : tl.left}` : ''}</span><span>{fmtTime(dur)}</span></div></div>
        </div>
        <div className="n-ctrls">
          {(a.video || a.youtube_id) && <button className={showVideo ? 'on' : ''} onClick={() => { if (showVideo) setShowVideo(false); else setAskVid(true) }}><I.youtube />{t('Video')}</button>}
          <button className={loop ? 'on' : ''} onClick={() => {
            if (loop) return setLoop(null)
            const sec = sectionAt(time)
            if (sec) return setLoop({ start: sec.start, end: sec.end, name: sectionName(sec.name) })
            const b0 = Math.max(curBar, 0); const b1 = bars[b0 + 4]
            setLoop({ start: bars[b0]?.start ?? 0, end: b1?.start ?? dur, name: t('4 bars') })
          }}><I.loop />{t('Loop')}</button>
          <button className={click ? 'on' : ''} onClick={() => setClick(!click)}><I.metronome />{t('Click')}</button>
          <button className={!soundOn ? 'on' : ''} onClick={() => setSoundOn(!soundOn)}><I.hear />{soundOn ? t('Sound') : t('Muted')}</button>
          {showParts && <button className={tab === 'stems' ? 'on' : ''} onClick={() => setTab(tab === 'stems' ? 'chords' : 'stems')}><I.mix />{t('Mix')}</button>}
          {!st.diagramStrip && view !== 'diagrams' && <button onClick={() => st.set({ diagramStrip: true })}><I.grid />{t('Diagrams')}</button>}
        </div>
      </div></div>

      {askVid && <ConfirmVideo onYes={() => { setShowVideo(true); setAskVid(false) }} onNo={() => setAskVid(false)} />}
      {lyOv === 'check' && <CheckSong a={a} segs={segs} shown={shown} nm={nm} time={time} playing={playing} seek={seek} toggle={toggle} onClose={() => setLyOv('')} onChanged={refresh} onEditChords={startEdit} />}
      {lyOv === 'full' && <LyricsFull a={a} time={time} seek={seek} playing={playing} toggle={toggle} onClose={() => setLyOv('')} onChanged={refresh} />}
      {sheet === 'menu' && <div className="n-scrim" style={{ background: 'transparent' }} onClick={() => setSheet('')}>
        <div className="n-menu" onClick={(e) => e.stopPropagation()}>
          <div className="cap">{t('View — this song')}</div>
          {VIEWS.map((v) => { const Ic = I[v.icon] as any; return <button key={v.id} className={view === v.id ? 'on' : ''} onClick={() => { st.set({ songViews: { ...st.songViews, [id]: v.id } }); setTab('chords'); setSheet('') }}><Ic />{t(v.name)}</button> })}
          <hr />
          <button onClick={() => { st.set({ lyricsOn: !st.lyricsOn }); setSheet('') }}><I.sheet />{st.lyricsOn ? t('Lyrics: on') : t('Lyrics: off')}</button>
          <button onClick={() => { setSheet(''); setLyOv('check') }}><I.check />{t('Check the song')}</button>
          {!!a.lyrics?.lines.length && <button onClick={() => { setSheet(''); setLyOv('full') }}><I.sheet />{t('Lyrics full screen')}</button>}
          <button onClick={() => { setSheet(''); startEdit() }}><I.edit />{t('Edit chords')}</button>
          {(a.video || a.youtube_id) && <button onClick={() => { setSheet(''); if (showVideo) setShowVideo(false); else setAskVid(true) }}><I.youtube />{showVideo ? t('Hide video') : t('Show video')}</button>}
          <button onClick={() => { setSheet(''); setPicker(true) }}><I.view />{t('Choose default view…')}</button>
        </div>
      </div>}

      {sheet === 'keytempo' && <Sheet title={t('Key & tempo')} onClose={() => setSheet('')}>
        <div className="n-small n-muted" style={{ marginBottom: 6 }}>{t('KEY')}</div>
        <div className="n-stepper">
          <button onClick={() => setTranspose(Math.max(-11, transpose - 1))}>−</button>
          <div className="v"><b><bdi>{keyLong}</bdi></b><span>{transpose === 0 ? t('Original key') : `${transpose > 0 ? '+' : ''}${transpose} ${t('semitones')} · ${t('from')} ${keyText(a.key?.name)}`}</span></div>
          <button onClick={() => setTranspose(Math.min(11, transpose + 1))}>+</button>
        </div>
        <div className="n-chordrow" style={{ margin: '10px 0' }}>{unique.slice(0, 8).map((l) => <C key={l} l={l} cls="sm" />)}</div>
        {inst === 'guitar' && transpose > 0 && transpose <= 7 && capo !== transpose && <button className="n-btn block" onClick={() => setCapo(transpose)}>{t('Use capo {n} instead (same shapes)', { n: transpose })}</button>}
        {capo > 0 && <button className="n-btn block ghost" onClick={() => setCapo(0)}>{t('Remove capo')} {capo}</button>}
        <div className="n-small n-muted" style={{ margin: '18px 0 6px' }}>{t('CHORD LEVEL')}</div>
        <div className="n-levels">{LEVELS.map((l) => <button key={l.id} className={level === l.id ? 'on' : ''} onClick={() => setLevel(l.id)}><Stars n={l.stars} size={10} on={level === l.id ? '#FFB547' : '#8A94AD'} /><b>{t(l.name)}</b></button>)}</div>
        <div className="n-small n-muted" style={{ margin: '18px 0 6px' }}>{t('TEMPO')}</div>
        <div className="n-stepper">
          <button onClick={() => setSpeed(Math.max(0.25, +(speed - 0.05).toFixed(2)))}>−</button>
          <div className="v"><b>{bpm} BPM</b><span>{Math.round(speed * 100)}% · {t('same key')}</span></div>
          <button onClick={() => setSpeed(Math.min(2, +(speed + 0.05).toFixed(2)))}>+</button>
        </div>
        <input type="range" min={0.25} max={2} step={0.05} value={speed} onChange={(e) => setSpeed(+e.target.value)} style={{ width: '100%', marginTop: 10 }} />
        <div className="n-presets">{[0.5, 0.75, 0.8, 1, 1.25].map((p) => <button key={p} className={speed === p ? 'on' : ''} onClick={() => setSpeed(p)}>{p * 100}%</button>)}</div>
        <label className="n-toggle"><span className="n-grow">{t('Speed up gradually')}<div className="n-small n-muted">{t('+{s}% every time the loop repeats, up to {t}%', { s: Math.round(gradual.step * 100), t: Math.round(gradual.target * 100) })}</div></span>
          <button className={'n-switch' + (gradual.on ? ' on' : '')} onClick={() => { const on = !gradual.on; setGradual({ ...gradual, on }); if (on && speed >= gradual.target) setSpeed(0.7); if (on && !loop) { const sec = sectionAt(time); if (sec) setLoop({ start: sec.start, end: sec.end, name: sectionName(sec.name) }) } }} /></label>
        {gradual.on && <div className="n-row" style={{ gap: 8 }}>
          <span className="n-small n-muted">{t('Up to')}</span>{[0.9, 1, 1.1].map((v) => <button key={v} className={'n-chipbtn' + (gradual.target === v ? ' on' : '')} onClick={() => setGradual({ ...gradual, target: v })}>{v * 100}%</button>)}
          <span className="n-small n-muted">{t('Step')}</span>{[0.02, 0.05, 0.1].map((v) => <button key={v} className={'n-chipbtn' + (gradual.step === v ? ' on' : '')} onClick={() => setGradual({ ...gradual, step: v })}>+{Math.round(v * 100)}%</button>)}
        </div>}
        <div className="n-row" style={{ marginTop: 8 }}>
          <button className="n-btn ghost" onClick={() => { setTranspose(0); setSpeed(1); setCapo(0) }}>{t('Reset to original')}</button>
          <span className="n-grow" /><button className="primary n-btn" onClick={() => setSheet('')}>{t('Done')}</button>
        </div>
      </Sheet>}

      {sheet === 'chord' && popChord && <Sheet title={nm(popChord)} onClose={() => setSheet('')}>
        <div className="n-pop">
          <ShapesChart chords={[shown(popChord)]} inst={(inst === 'piano' || inst === 'bass' ? inst : 'guitar') as ShapeInst} flats={flats} />
          <span className="n-small n-muted">{t('Tap a shape to use it everywhere. Tap a diagram on the song screen to switch shapes while playing.')}</span>
          <div className="n-row">
            <button onClick={() => hear(shown(popChord))}><I.hear style={{ width: 18 }} /> {t('Hear')}</button>
            <div className="n-seg">{(['guitar', 'piano', 'bass'] as Inst[]).map((i) => <button key={i} className={inst === i ? 'on acc' : ''} onClick={() => setInst(i)}>{t(INST_NAME[i])}</button>)}</div>
          </div>
        </div>
      </Sheet>}

      {editing && edit && <EditChord
        was={editing.at !== undefined ? '' : nm(edit[editing.i]?.label || 'N')}
        where={(() => { const s0 = editing.at ?? edit[editing.i]?.start ?? 0; const sec = sectionAt(s0); let b = 0; bars.forEach((x, i) => { if (x.start <= s0 + 0.02) b = i }); return `${t('bar')} ${b + 1}${sec ? ' · ' + sectionName(sec.name) : ''}` })()}
        initial={display(editing.at !== undefined ? shown(nowLabel === 'N' ? 'C' : nowLabel) : shown(edit[editing.i]?.label === 'N' ? 'C' : edit[editing.i]?.label || 'C'), flats)}
        candidates={editing.at === undefined ? (edit[editing.i]?.candidates || []).map((c) => ({ label: shown(c.label), p: c.p })) : []}
        count={editing.at === undefined ? edit.filter((s) => s.label === edit[editing.i]?.label).length : 1}
        flats={flats} onHear={hear} onClose={() => setEditing(null)} onApply={applyChord}
        canMove={chordsUnlocked && editing.at === undefined && editing.i > 0} onMove={(d, fine) => nudge(editing.i, d, fine)} />}

    </div>
  )
}

function BarWrap({ label, children }: { label: string; children: React.ReactNode }) {
  return <>{label && <div className="n-section-label" style={{ gridColumn: '1 / -1' }}>{label}</div>}{children}</>
}

export function Sheet({ title, onClose, children }: { title: React.ReactNode; onClose: () => void; children: React.ReactNode }) {
  return <div className="n-scrim" onClick={onClose}><div className="n-sheetbox" onClick={(e) => e.stopPropagation()}>
    <div className="grab" /><h3>{title}<button className="n-iconbtn" style={{ width: 36, height: 36 }} onClick={onClose}><I.close /></button></h3>{children}
  </div></div>
}

async function hear(l: string) {
  const c = safeParse(l)
  if (!c || c.root === null) return
  try {
    const { synth } = await getSynth()
    const base = 48 + c.root
    const notes = pitchClasses(c).map((pc) => base + ((pc - c.root! + 12) % 12))
    ;[36 + (c.bass ?? c.root), ...notes].forEach((n, i) => setTimeout(() => pluck(synth, 0, n, 92, 1600), i * 40))
  } catch { /* audio unavailable */ }
}

function EditChord({ was, where, initial, candidates, count, flats, onHear, onClose, onApply, canMove, onMove }: {
  was: string; where: string; initial: string; candidates: { label: string; p: number }[]; count: number; flats: boolean
  onHear: (l: string) => void; onClose: () => void; onApply: (l: string, all: boolean) => void
  canMove?: boolean; onMove?: (dir: -1 | 1, fine: boolean) => void
}) {
  const p0 = safeParse(initial) || parse('C')
  const [root, setRoot] = useState(p0.root ?? 0)
  const q0 = (() => { const m = /^[A-G][#b]?(.*?)(\/.*)?$/.exec(initial); return m ? m[1] : '' })()
  const [type, setType] = useState(TYPES.includes(q0) ? q0 : q0 || '')
  const [bass, setBass] = useState<number | null>(p0.bass !== null && p0.bass !== p0.root ? p0.bass : null)
  const [slash, setSlash] = useState(false)
  const names = flats ? FLATS : SHARPS
  const lab = names[root] + type + (bass !== null ? '/' + names[bass] : '')
  const valid = !!safeParse(lab)
  return <Sheet title={t('Change chord')} onClose={onClose}>
    <div className="n-editbig" style={ccStyle(lab)}><span className={ccClass(lab, 'n-ctext')}><bdi>{lab}</bdi></span></div>
    <div className="n-small n-muted" style={{ textAlign: 'center', marginBottom: 10 }}>{was ? `${t('was')} ${was} · ` : `${t('new chord')} · `}{where}
      <button style={{ marginInlineStart: 8, padding: '3px 10px' }} onClick={() => onHear(lab)}><I.hear style={{ width: 15 }} /> {t('Hear')}</button></div>
    {candidates.length > 1 && <><div className="n-h2" style={{ marginTop: 6 }}>{t('AI suggests')}</div>
      <div className="n-cands">{candidates.slice(0, 5).map((c) => <button key={c.label} onClick={() => { const p = safeParse(c.label); if (p && p.root !== null) { setRoot(p.root); setType((/^[A-G][#b]?(.*?)(\/.*)?$/.exec(c.label) || [])[1] || ''); setBass(p.bass !== null && p.bass !== p.root ? p.bass : null) } }}>
        <b>{display(c.label, flats)}</b><small>{Math.round(c.p * 100)}%</small></button>)}</div></>}
    <div className="n-row" style={{ gap: 6, margin: '8px 0 0' }}>
      <span className="n-small n-muted n-grow">{canMove ? t('Move this chord') : t('Unlock 🔒 Chords to move it')}</span>
      <button disabled={!canMove} onClick={() => onMove?.(-1, false)} onContextMenu={(e) => { e.preventDefault(); onMove?.(-1, true) }} aria-label={t('One beat earlier')}>◀ {t('beat')}</button>
      <button disabled={!canMove} onClick={() => onMove?.(1, false)} onContextMenu={(e) => { e.preventDefault(); onMove?.(1, true) }} aria-label={t('One beat later')}>{t('beat')} ▶</button>
    </div>
    <div className="n-h2">{slash ? t('Bass note') : t('Root')}</div>
    <div className="n-keys">{names.map((n, i) => <button key={n} className={(slash ? bass === i : root === i) ? 'on' : ''} onClick={() => (slash ? setBass(bass === i ? null : i) : setRoot(i))} style={{ flexDirection: 'column', gap: 0, lineHeight: 1.1 }}>{n}<small style={{ fontSize: 9, color: 'var(--muted)', fontWeight: 500 }}>{SOLFEGE[i]}</small></button>)}</div>
    <div className="n-h2">{t('Type')}</div>
    <div className="n-types">{TYPES.map((x) => <button key={x || 'maj'} className={type === x ? 'on' : ''} onClick={() => setType(x)}>{x || 'maj'}</button>)}
      <button className={slash ? 'on' : ''} onClick={() => setSlash(!slash)}>/ {t('bass')}</button></div>
    <div className="n-row" style={{ marginTop: 16, flexWrap: 'wrap' }}>
      <button className="n-btn ghost" onClick={() => onApply('N', false)}>{t('Remove')}</button>
      <span className="n-grow" />
      {count > 1 && <button className="n-btn" disabled={!valid} onClick={() => onApply(lab, true)}>{t('All {n} like it', { n: count })}</button>}
      <button className="primary n-btn" disabled={!valid} onClick={() => onApply(lab, false)}>{count > 1 ? t('Only this one') : t('Save')}</button>
    </div>
  </Sheet>
}

function ViewPicker({ cur, hasLyrics, onPick }: { cur: SongView; hasLyrics: boolean; onPick: (v: SongView, remember: boolean) => void }) {
  const [sel, setSel] = useState<SongView>(cur)
  const [remember, setRemember] = useState(false)
  const chip = (c: string, now = false) => <i className={ccClass(c)} style={{ ...ccStyle(c), background: 'hsl(var(--h) var(--s) 45% / .22)', color: 'hsl(var(--h) var(--s) 74%)', outline: now ? '1.5px solid #FFB547' : undefined }}>{c}</i>
  const mini: Record<SongView, React.ReactNode> = {
    bars: <div className="n-mini-bars" style={{ gridTemplateColumns: '1fr 1fr' }}>{chip('Bm')}{chip('G')}{chip('D', true)}{chip('A')}</div>,
    beatgrid: <div style={{ display: 'flex', direction: 'rtl', border: '1.5px solid #8A94AD', borderRadius: 4 }}>{[['D', '', '', ''], ['G', '', 'A7', '']].map((m, k) => <div key={k} style={{ display: 'flex', flex: 1, borderInlineEnd: k ? 'none' : '1.5px solid #8A94AD' }}>{m.map((c, j) => <span key={j} style={{ flex: 1, height: 18, display: 'grid', placeItems: 'center', fontWeight: 800, fontSize: 9, background: k === 0 && j === 1 ? '#FFB547' : undefined, borderInlineEnd: j < 3 ? '1px solid #2E3854' : 'none', color: '#7DD3FC' }}>{c}</span>)}</div>)}</div>,
    diagrams: <div style={{ display: 'flex', gap: 6, justifyContent: 'center' }}><div style={{ textAlign: 'center' }}><div style={{ color: '#FFB547', fontWeight: 700 }}>NOW</div>{chip('D', true)}</div><div style={{ textAlign: 'center', opacity: .6 }}><div style={{ fontWeight: 700 }}>NEXT</div>{chip('A')}</div></div>,
    sheet: <div style={{ lineHeight: 1.1 }}><div><b style={{ color: '#7DD3FC' }}>D</b>{' '.repeat(9)}<b style={{ color: '#FDBA74' }}>A</b></div><div>Here I am to worship</div><div style={{ marginTop: 4 }}><b style={{ color: '#E9A8F2' }}>Em7</b>{' '.repeat(7)}<b style={{ color: '#7DD3FC' }}>D/F#</b></div><div>Here I am to bow down</div></div>,
    focus: <div style={{ textAlign: 'center' }}><div style={{ opacity: .45 }}>Here I am to worship</div><div style={{ fontSize: 14, fontWeight: 700, margin: '3px 0' }}><b style={{ color: '#7DD3FC' }}>D</b> Here I am to bow</div><div style={{ display: 'flex', gap: 3, justifyContent: 'center' }}>{[1, 2, 3, 4].map((k) => <span key={k} style={{ width: 6, height: 6, borderRadius: 3, background: k === 2 ? '#FFB547' : '#26304A' }} />)}</div></div>,
  }
  const group = (title: string, ids: SongView[]) => <div className="n-group"><b>{t(title)}</b><div className="n-vpick">{ids.map((v) => { const o = VIEWS.find((x) => x.id === v)!; return (
    <button key={v} className={'n-vopt' + (sel === v ? ' on' : '')} onClick={() => setSel(v)}><div className="mini">{mini[v]}</div><b>{t(o.name)}</b><span>{t(o.desc)}</span></button>) })}</div></div>
  return <div className="n-onb n-vpage" style={{ maxWidth: 620 }}>
    <h1 style={{ marginTop: 4 }}>{t('How do you want to see this song?')}</h1>
    <p className="sub">{t('You can switch any time from the View button.')}{!hasLyrics && ' ' + t('Lyrics for this song are not ready yet.')}</p>
    {group('Chords only', ['bars', 'beatgrid'])}
    {group('Chords on lyrics', ['sheet', 'focus'])}
    {group('Chord diagrams', ['diagrams'])}
    <div className="foot"><label className="n-toggle"><span className="n-grow">{t('Remember for every song')}<div className="n-small n-muted">{t('Off: you choose for each new song')}</div></span><button className={'n-switch' + (remember ? ' on' : '')} onClick={() => setRemember(!remember)} /></label><button className="primary n-btn block" onClick={() => onPick(sel, remember)}>{t('Show the song')}</button></div>
  </div>
}


const SOLF = ['Do', 'Do#', 'Re', 'Re#', 'Mi', 'Fa', 'Fa#', 'Sol', 'Sol#', 'La', 'La#', 'Si']
/** Chords of the key, named by solfège degree, with their shapes; chords used in the song are marked. */
function KeyChart({ keyRoot, minor, used, inst, flats }: { keyRoot: number; minor: boolean; used: Set<string>; inst: ShapeInst; flats: boolean }) {
  const steps: [number, string][] = minor ? [[0, 'min'], [2, 'dim'], [3, 'maj'], [5, 'min'], [7, 'min'], [7, 'maj'], [8, 'maj'], [10, 'maj']] : [[0, 'maj'], [2, 'min'], [4, 'min'], [5, 'maj'], [7, 'maj'], [9, 'min'], [11, 'dim'], [7, '7']]
  const chords = steps.map(([iv, q]) => toLabel({ root: (keyRoot + iv) % 12, quality: q, bass: null }))
  const extra = [...used].filter((l) => !chords.includes(l))
  return <div>
    <p className="n-small n-muted" style={{ margin: '0 2px 10px' }}>{t('Chords that belong to')} <b>{display(toLabel({ root: keyRoot, quality: minor ? 'min' : 'maj', bass: null }), flats)}</b>. {t('Amber = used in this song.')}</p>
    <div className="kc-grid">{chords.map((l, i) => <div key={l + i} className={'kc-card' + (used.has(l) ? ' used' : '')}>
      <span className="deg">{SOLF[(keyRoot + steps[i][0]) % 12]}</span>
      <b><bdi>{display(l, flats)}</bdi></b>
      <ShapeView chord={l} inst={inst} size={inst === 'piano' ? 44 : 52} flats={flats} />
    </div>)}</div>
    {extra.length > 0 && <><div className="n-h2">{t('Also in this song (outside the key)')}</div>
      <div className="kc-grid">{extra.map((l) => <div key={l} className="kc-card used out"><span className="deg">{t('borrowed')}</span><b><bdi>{display(l, flats)}</bdi></b><ShapeView chord={l} inst={inst} size={inst === 'piano' ? 44 : 52} flats={flats} /></div>)}</div></>}
  </div>
}
