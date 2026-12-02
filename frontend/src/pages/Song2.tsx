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
import { anyFetch } from '../engine/client'
import { deliver } from '../export'
import { keyText, sectionName, t } from '../i18n'
import { Level, LEVELS, SongView, useFlats, useSettings } from '../store'
import { I, Inst, INST_NAME } from '../ui/icons'

const VIEWS: { id: SongView; name: string; desc: string; icon: keyof typeof I; lyrics: boolean }[] = [
  { id: 'bars', name: 'Bars', desc: '4 bars per row, the bar playing now is framed', icon: 'bars', lyrics: false },
  { id: 'sections', name: 'Sections', desc: 'One card per part: Verse, Chorus…', icon: 'sections', lyrics: false },
  { id: 'diagrams', name: 'Diagrams', desc: 'Big NOW and NEXT chord shapes', icon: 'grid', lyrics: false },
  { id: 'sheet', name: 'Chord sheet', desc: 'Chords on the exact words', icon: 'sheet', lyrics: true },
  { id: 'focus', name: 'Focus line', desc: 'One big line at a time, for the stage', icon: 'focus', lyrics: true },
]
const TYPES = ['', 'm', '7', 'm7', 'maj7', 'm9', 'sus4', 'sus2', 'add9', 'dim', '6', '9']

type Tab = 'chords' | 'sheet' | 'stems'
type Word = { start: number; end: number; word: string; chord: string | null; segIdx: number; bar: boolean }
type Line = { start: number; end: number; words: Word[]; inst?: { label: string; segIdx: number }[] }

/** Collapse a run of segments into the chord changes (no repeats). */
function changes(segs: Seg[], from: number, to: number) {
  const out: { label: string; i: number; start: number }[] = []
  segs.forEach((s, i) => {
    if (s.end <= from + 0.01 || s.start >= to - 0.01) return
    if (s.label === 'N' || (out.length && out[out.length - 1].label === s.label)) return
    out.push({ label: s.label, i, start: s.start })
  })
  return out
}

export default function Song2({ id, autoplay }: { id: string; autoplay: boolean }) {
  const st = useSettings()
  const [a, setA] = useState<Analysis | null>(null)
  const [err, setErr] = useState('')
  const [tab, setTab] = useState<Tab>('chords')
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
  const [showVideo, setShowVideo] = useState(true)
  const [picker, setPicker] = useState(false)
  const player = useRef<Player | null>(null)
  const flats = useFlats(a?.flats ?? false)
  const songView: SongView | '' = st.songViews[id] || (st.rememberView ? st.songView : '')

  const refresh = useCallback(() => getAnalysis(id).then(setA).catch((e) => setErr(e.message)), [id])
  useEffect(() => { refresh() }, [refresh])
  useEffect(() => {
    if (!a) return
    const busy = Object.values(a.status || {}).some((s) => s.status === 'running') || (a.song.state !== 'ready' && a.song.state !== 'error')
    if (!busy) return
    const h = setTimeout(refresh, 4000)
    return () => clearTimeout(h)
  }, [a, refresh])
  useEffect(() => { if (a && !songView) setPicker(true) }, [a?.id])

  // ----- audio -----
  const stemsOn = useStems && !!a?.stems.length
  useEffect(() => {
    if (!a || !a.audio) return
    const p = player.current || (player.current = new Player())
    const srcs = stemsOn ? a.stems.map((s) => ({ name: s, url: url(`/api/songs/${a.id}/stems/${s}`), mono: true })) : [{ name: 'mix', url: url(`/api/songs/${a.id}/audio`) }]
    setLoading(0.01)
    const wasAt = p.position, wasPlaying = p.playing
    p.load(srcs, setLoading).then(async () => {
      setLoading(0)
      setGains(Object.fromEntries(srcs.map((s) => [s.name, 1])))
      if (wasAt) p.seek(wasAt)
      if (wasPlaying || (autoplay && !wasAt)) { try { await p.play(); setPlaying(p.playing) } catch { /* needs a tap */ } }
    }).catch((e) => { setLoading(0); setErr(e.message) })
    p.onEnd = () => setPlaying(false)
  }, [a?.id, !!a?.audio, stemsOn])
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

  const lines: Line[] = useMemo(() => {
    const L = a?.lyrics?.lines || []
    if (!L.length) return []
    const downs = a?.beats?.downbeats || []
    const out: Line[] = []
    const first = L[0].start
    const pre = changes(segs, 0, first)
    if (pre.length) out.push({ start: 0, end: first, words: [], inst: pre.map((c) => ({ label: c.label, segIdx: c.i })) })
    L.forEach((ln, li) => {
      const nextStart = L[li + 1]?.start ?? (a?.audio?.duration || ln.end + 8)
      const ws: Word[] = ln.words.map((w, wi) => ({ start: w.start, end: w.end, word: w.word, chord: null, segIdx: -1,
        bar: downs.some((d) => d >= w.start - 0.05 && d < (ln.words[wi + 1]?.start ?? ln.end)) }))
      if (!ws.length) return
      const ch = changes(segs, ln.start, Math.min(nextStart, ln.end + 0.5))
      ch.forEach((c) => {
        let k = 0
        ws.forEach((w, wi) => { if (w.start <= c.start + 0.15) k = wi })
        if (!ws[k].chord) { ws[k].chord = c.label; ws[k].segIdx = c.i } else if (k + 1 < ws.length && !ws[k + 1].chord) { ws[k + 1].chord = c.label; ws[k + 1].segIdx = c.i }
      })
      out.push({ start: ln.start, end: ln.end, words: ws })
      const gap = changes(segs, ln.end + 0.5, nextStart)
      if (nextStart - ln.end > 6 && gap.length > 1) out.push({ start: ln.end, end: nextStart, words: [], inst: gap.map((c) => ({ label: c.label, segIdx: c.i })) })
    })
    return out
  }, [a, segs])
  const curLine = useMemo(() => { let k = -1; lines.forEach((l, i) => { if (l.start <= time + 0.05) k = i }); return k }, [lines, time])

  // ----- edits -----
  const startEdit = () => { setEdit(segs.map((s) => ({ ...s }))); setUndo([]); setTab('chords') }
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
    st.set(remember ? { songView: v, rememberView: true, songViews: { ...st.songViews, [id]: v } } : { rememberView: false, songViews: { ...st.songViews, [id]: v } })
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
          <button onClick={() => api(`/api/songs/${id}/rerun`, { method: 'POST', body: JSON.stringify({ stages: ['lyrics'] }) }).then(refresh).catch((e) => setErr(e.message))}>{t('Get lyrics')}</button></div>}
    </div>
  )

  const barsView = !bars.length ? sectionsView0() : (
    <div className="n-bars">
      {bars.map((b, bi) => {
        const sec = (a.sections || []).find((s) => Math.abs(s.start - b.start) < 0.6 * (60 / (a.beats?.bpm || 120)) * (a.beats?.beats_per_bar || 4))
        const cells: { label: string; segIdx: number; start: number }[] = []
        b.beats.forEach((bt) => { const k = segIndexAt(segs, bt + 0.02); const l = k >= 0 ? segs[k].label : 'N'; if (!cells.length || cells[cells.length - 1].label !== l) cells.push({ label: l, segIdx: k, start: bt }) })
        const cell = (c: typeof cells[0], k: number) => {
          const prev = bi > 0 && k === 0 ? (() => { const pb = bars[bi - 1]; const pk = segIndexAt(segs, pb.beats[pb.beats.length - 1] + 0.02); return pk >= 0 ? segs[pk].label : '' })() : (k > 0 ? cells[k - 1].label : '')
          const same = c.label === prev && !edit
          return <div key={k} className={(c.label === 'N' ? 'cell rest' : ccClass(shown(c.label), 'cell')) + (edit ? ' edit' : '')} style={c.label !== 'N' ? ccStyle(shown(c.label)) : undefined}
            onClick={(e) => { e.stopPropagation(); edit ? setEditing({ i: c.segIdx }) : seek(c.start) }}>{same ? <span style={{ opacity: .5 }}>%</span> : <bdi>{nm(c.label)}</bdi>}</div>
        }
        return <BarWrap key={bi} label={sec ? sectionName(sec.name) : ''}>
          <div className={'n-bar' + (bi === curBar ? ' now' : bi < curBar ? ' past' : '')} onClick={() => seek(b.start)}>{cells.map(cell)}</div>
        </BarWrap>
      })}
    </div>
  )

  function sectionsView0() {
    const secs = a!.sections?.length ? a!.sections : [{ start: 0, end: dur, name: 'Song', label: 'Song', group: 'A', bars: 0 }]
    const cards: { name: string; start: number; end: number; chords: { label: string; i: number; start: number }[]; times: number }[] = []
    secs.forEach((s) => {
      const ch = changes(segs, s.start, s.end)
      const last = cards[cards.length - 1]
      if (last && last.name === s.name && last.chords.map((c) => c.label).join() === ch.map((c) => c.label).join()) { last.times++; last.end = s.end } else cards.push({ name: s.name, start: s.start, end: s.end, chords: ch, times: 1 })
    })
    return <div>{cards.map((c, k) => (
      <div key={k} className={'n-seccard' + (time >= c.start && time < c.end ? ' now' : '')} onClick={() => seek(c.start)}>
        <div className="hd">{sectionName(c.name)}{c.times > 1 && <span className="x">×{c.times}</span>}<span className="n-muted n-small" style={{ marginInlineStart: 'auto', fontWeight: 400 }}>{fmtTime(c.start)}</span></div>
        <div className="n-chordrow">{c.chords.map((x, j) => <C key={j} l={x.label} cls={(ci === x.i ? 'now' : '') + (edit ? ' next' : '')} onClick={() => tapChord(x.i)} />)}</div>
      </div>
    ))}</div>
  }
  const sectionsView = sectionsView0()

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

  const sheetView = !lines.length ? <>{noLyrics}{barsView}</> : <div className="n-sheet">{lines.map((ln, k) => {
    const sec = !ln.inst ? sectionAt(ln.start) : undefined
    const prevSec = k > 0 ? sectionAt(lines[k - 1].start) : undefined
    return <div key={k}>{sec && sec !== prevSec && <div className="n-section-label">{sectionName(sec.name)}</div>}{lineEl(ln, k)}</div>
  })}</div>

  const beatsInBar = a.beats?.beats_per_bar || 4
  const beatPos = (() => { const b = a.beats; if (!b) return 0; const k = b.beats.findIndex((x, i) => x <= time && (b.beats[i + 1] ?? 1e9) > time); return k >= 0 ? b.positions[k] : 0 })()
  const focusView = (
    <div className="n-focus">
      {lines.length ? <>
        <div className="prev">{curLine > 0 && lines[curLine - 1].words.map((w) => w.word).join(' ')}</div>
        <div className="cur">{curLine >= 0 ? lineEl(lines[curLine], curLine, true) : <span className="n-muted">{t('Press play')}</span>}</div>
        <div className="nextl">{lines[curLine + 1]?.words.map((w) => w.word).join(' ') || (lines[curLine + 1]?.inst ? t('instrumental') : '')}</div>
      </> : noLyrics}
      <div className="n-beats">{Array.from({ length: beatsInBar }).map((_, k) => <i key={k} className={playing && beatPos === k + 1 ? 'on' : ''} />)}</div>
      <div className="n-bignow">
        <div className="n-pop"><span className="n-small n-muted">{t('NOW')}</span><C l={nowLabel} cls="lg now" onClick={() => openShape(nowLabel)} /></div>
        {nextLabel && <div className="n-pop" style={{ opacity: .7 }}><span className="n-small n-muted">{t('NEXT')}</span><C l={nextLabel} cls="lg next" onClick={() => openShape(nextLabel)} /></div>}
      </div>
    </div>
  )

  const diagramsView = (
    <div>
      <div className="n-dtimeline">{changes(segs, 0, dur + 1).map((c, k) => <C key={k} l={c.label} cls={ci === c.i ? 'now' : ''} onClick={() => tapChord(c.i)} />)}</div>
      <div className="n-nownext">
        <div className="card"><span className="lbl">{t('NOW')}</span><ChordShape chord={shown(nowLabel)} capo={capo} size={120} instrument={inst} /></div>
        <div className="card nx"><span className="lbl">{t('NEXT')}</span>{nextLabel ? <ChordShape chord={shown(nextLabel)} capo={capo} size={120} instrument={inst} /> : <span className="n-muted">–</span>}</div>
      </div>
      <div className="n-h2">{t('All chords in this song')}</div>
      <div className="n-allshapes">{unique.map((l) => <div key={l}><ChordShape chord={shown(l)} capo={capo} size={86} instrument={inst} /></div>)}</div>
    </div>
  )

  const stemsView = (
    <div>
      {a.stems.length ? <>
        <div className="n-toggle"><span className="n-grow">{t('Play separated parts')}<div className="n-small n-muted">{t('Turn parts up, down, mute or solo')}</div></span><button className={'n-switch' + (useStems ? ' on' : '')} onClick={() => setUseStems(!useStems)} /></div>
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
            <button className="primary" onClick={() => api(`/api/songs/${id}/rerun`, { method: 'POST', body: JSON.stringify({ stages: ['stems', 'refine_stems'] }) }).then(refresh).catch((e) => setErr(e.message))}>{t('Separate parts')}</button></>}
      </div>}
    </div>
  )

  const levelIdx = LEVELS.findIndex((l) => l.id === level)
  return (
    <div className="n-song">
      <header className="n-songhead">
        <button className="n-iconbtn" onClick={() => (history.length > 1 ? history.back() : (location.hash = '#/'))} aria-label={t('Back')}><I.back /></button>
        <div className="ti"><b className="n-ell">{a.song.title}</b><span className="n-small n-muted n-ell" style={{ display: 'block' }}>{a.song.artist}</span></div>
        <button className="n-iconbtn" onClick={() => setSheet('menu')} aria-label={t('View')}><I.view /></button>
        <button className="n-iconbtn" onClick={() => setSheet('export')} aria-label={t('Share')}><I.share /></button>
      </header>

      <div className="n-ktt">
        <button onClick={() => setSheet('keytempo')}><small>{t('KEY')}</small><b><bdi>{keyLong}</bdi>{transpose !== 0 && <em>{transpose > 0 ? '+' : ''}{transpose}</em>}</b></button>
        <button onClick={() => setSheet('keytempo')}><small>{t('TEMPO')}</small><b>{bpm || '–'} <span className="n-small n-muted">BPM</span>{speed !== 1 && <em>{Math.round(speed * 100)}%</em>}</b></button>
        <button onClick={() => setSheet('keytempo')}><small>{t('TIME')}</small><b>{a.beats?.time_signature || '4/4'}</b></button>
      </div>

      {edit ? <div className="n-editbar"><I.edit style={{ width: 18 }} /><span className="n-grow">{t('Editing chords')}</span>
        <button onClick={() => setUndo((u) => { if (!u.length) return u; setEdit(u[u.length - 1]); return u.slice(0, -1) })} disabled={!undo.length}><I.undo style={{ width: 16 }} /> {t('Undo')}</button>
        <button onClick={() => { setEdit(null); setUndo([]) }}>{t('Cancel')}</button>
        <button className="primary" onClick={save} disabled={saving || !undo.length}>{saving ? t('Saving…') : t('Done')}</button></div>
        : <div className="n-switches">
          <div className="n-seg">{(['guitar', 'piano', 'bass'] as Inst[]).map((i) => <button key={i} className={inst === i ? 'on acc' : ''} onClick={() => setInst(i)}>{t(INST_NAME[i])}{st.instrument === i && <I.star style={{ width: 11, height: 11, marginInlineStart: 3 }} />}</button>)}</div>
          <div className="n-seg">{LEVELS.map((l) => <button key={l.id} title={t(l.name)} className={level === l.id ? 'on acc' : ''} onClick={() => setLevel(l.id)}>{l.icon}</button>)}</div>
          {capo > 0 && <span className="n-badge acc">{t('Capo')} {capo}</span>}
        </div>}
      {edit && <p className="n-small n-muted" style={{ margin: '-4px 2px 10px' }}>{t('Tap a chord to change it. In the chord sheet, long-press a word to add a chord.')}</p>}

      {err && <div className="n-err" onClick={() => setErr('')}>{err}</div>}
      {showVideo && (a.video || a.youtube_id) && tab === 'chords' && <div style={{ marginBottom: 10 }}><VideoPanel a={a} player={player.current} segs={segs} view={shown} time={time} flats={flats} speed={speed} /></div>}

      <nav className="n-song-tabs">
        {(['chords', 'sheet', 'stems'] as Tab[]).map((x) => <button key={x} className={tab === x ? 'on' : ''} onClick={() => setTab(x)}>{t(x === 'chords' ? 'Chords' : x === 'sheet' ? 'Sheet' : 'Stems')}</button>)}
      </nav>

      {tab === 'chords' && (view === 'bars' ? barsView : view === 'sections' ? sectionsView : view === 'sheet' ? sheetView : view === 'focus' ? focusView : diagramsView)}
      {tab === 'sheet' && <SheetMusic a={a} segs={segs} view={shown} flats={flats} transpose={transpose} />}
      {tab === 'stems' && stemsView}

      {/* pinned chord diagrams + player */}
      <div className="n-dock"><div className="inner">
        {st.diagramStrip && view !== 'diagrams' && unique.length > 0 && <div className="n-strip">
          {unique.map((l) => <div key={l} className={'n-stripd' + (l === nowLabel ? ' now' : l === nextLabel ? ' next' : '')} onClick={() => openShape(l)}>
            <ChordShape chord={shown(l)} capo={capo} size={inst === 'piano' ? 40 : 54} instrument={inst} /></div>)}
          <button className="hide" onClick={() => st.set({ diagramStrip: false })}>{t('Hide')} ▾</button>
        </div>}
        <div className="n-player">
          <button className="playbtn" onClick={toggle} disabled={loading > 0 || !a.audio}>{loading > 0 ? `${Math.round(loading * 100)}%` : playing ? <I.pausef /> : <I.playf />}</button>
          <div className="cur"><C l={nowLabel} onClick={() => openShape(nowLabel)} /></div>
          <div className="n-seek"><input type="range" min={0} max={dur || 1} step={0.1} value={time} onChange={(e) => seek(+e.target.value)} />
            <div className="tm"><span>{fmtTime(time)}</span><span>{loop ? `⟲ ${loop.name}` : ''}</span><span>{fmtTime(dur)}</span></div></div>
        </div>
        <div className="n-ctrls">
          <button className={transpose ? 'on' : ''} onClick={() => setSheet('keytempo')}><I.key />{t('Key')}</button>
          <button className={speed !== 1 ? 'on' : ''} onClick={() => setSheet('keytempo')}><I.tempo />{t('Tempo')}</button>
          <button className={loop ? 'on' : ''} onClick={() => {
            if (loop) return setLoop(null)
            const sec = sectionAt(time)
            if (sec) return setLoop({ start: sec.start, end: sec.end, name: sectionName(sec.name) })
            const b0 = Math.max(curBar, 0); const b1 = bars[b0 + 4]
            setLoop({ start: bars[b0]?.start ?? 0, end: b1?.start ?? dur, name: t('4 bars') })
          }}><I.loop />{t('Loop')}</button>
          <button className={tab === 'stems' ? 'on' : ''} onClick={() => setTab(tab === 'stems' ? 'chords' : 'stems')}><I.mix />{t('Mix')}</button>
          {!st.diagramStrip && view !== 'diagrams' && <button onClick={() => st.set({ diagramStrip: true })}><I.grid />{t('Diagrams')}</button>}
        </div>
      </div></div>

      {sheet === 'menu' && <div className="n-scrim" style={{ background: 'transparent' }} onClick={() => setSheet('')}>
        <div className="n-menu" onClick={(e) => e.stopPropagation()}>
          <div className="cap">{t('View — this song')}</div>
          {VIEWS.map((v) => { const Ic = I[v.icon] as any; return <button key={v.id} className={view === v.id ? 'on' : ''} onClick={() => { st.set({ songViews: { ...st.songViews, [id]: v.id } }); setTab('chords'); setSheet('') }}><Ic />{t(v.name)}</button> })}
          <hr />
          <button onClick={() => { setSheet(''); startEdit() }}><I.edit />{t('Edit chords')}</button>
          {(a.video || a.youtube_id) && <button onClick={() => { setShowVideo(!showVideo); setSheet('') }}><I.youtube />{showVideo ? t('Hide video') : t('Show video')}</button>}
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
        <div className="n-small n-muted" style={{ margin: '18px 0 6px' }}>{t('TEMPO')}</div>
        <div className="n-stepper">
          <button onClick={() => setSpeed(Math.max(0.25, +(speed - 0.05).toFixed(2)))}>−</button>
          <div className="v"><b>{bpm} BPM</b><span>{Math.round(speed * 100)}% · {t('same key')}</span></div>
          <button onClick={() => setSpeed(Math.min(2, +(speed + 0.05).toFixed(2)))}>+</button>
        </div>
        <input type="range" min={0.25} max={2} step={0.05} value={speed} onChange={(e) => setSpeed(+e.target.value)} style={{ width: '100%', marginTop: 10 }} />
        <div className="n-presets">{[0.5, 0.75, 0.8, 1, 1.25].map((p) => <button key={p} className={speed === p ? 'on' : ''} onClick={() => setSpeed(p)}>{p * 100}%</button>)}</div>
        <div className="n-row" style={{ marginTop: 8 }}>
          <button className="n-btn ghost" onClick={() => { setTranspose(0); setSpeed(1); setCapo(0) }}>{t('Reset to original')}</button>
          <span className="n-grow" /><button className="primary n-btn" onClick={() => setSheet('')}>{t('Done')}</button>
        </div>
      </Sheet>}

      {sheet === 'chord' && popChord && <Sheet title={nm(popChord)} onClose={() => setSheet('')}>
        <div className="n-pop">
          <ChordShape chord={shown(popChord)} capo={capo} size={inst === 'piano' ? 140 : 170} instrument={inst} />
          <span className="n-small n-muted">{t('Tap the diagram for other shapes')}</span>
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
        flats={flats} onHear={hear} onClose={() => setEditing(null)} onApply={applyChord} />}

      {sheet === 'export' && <ExportSheet a={a} transpose={transpose} capo={capo} level={level} inst={inst} onClose={() => setSheet('')} />}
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

function EditChord({ was, where, initial, candidates, count, flats, onHear, onClose, onApply }: {
  was: string; where: string; initial: string; candidates: { label: string; p: number }[]; count: number; flats: boolean
  onHear: (l: string) => void; onClose: () => void; onApply: (l: string, all: boolean) => void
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
    <div className="n-h2">{slash ? t('Bass note') : t('Root')}</div>
    <div className="n-keys">{names.map((n, i) => <button key={n} className={(slash ? bass === i : root === i) ? 'on' : ''} onClick={() => (slash ? setBass(bass === i ? null : i) : setRoot(i))}>{n}</button>)}</div>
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
  const [remember, setRemember] = useState(true)
  const chip = (c: string, now = false) => <i className={ccClass(c)} style={{ ...ccStyle(c), background: 'hsl(var(--h) var(--s) 45% / .22)', color: 'hsl(var(--h) var(--s) 74%)', outline: now ? '1.5px solid #FFB547' : undefined }}>{c}</i>
  const mini: Record<SongView, React.ReactNode> = {
    bars: <div className="n-mini-bars">{chip('Bm')}{chip('G')}{chip('D', true)}{chip('A')}{chip('Bm')}{chip('G')}{chip('D')}{chip('A')}</div>,
    sections: <><div style={{ fontWeight: 700 }}>VERSE <span style={{ color: '#FFB547' }}>×2</span></div><div className="n-mini-bars">{chip('Bm')}{chip('G')}{chip('D')}{chip('A')}</div><div style={{ fontWeight: 700 }}>CHORUS</div><div className="n-mini-bars">{chip('G')}{chip('D')}{chip('A')}{chip('Bm')}</div></>,
    diagrams: <div style={{ display: 'flex', gap: 6, justifyContent: 'center' }}><div style={{ textAlign: 'center' }}><div style={{ color: '#FFB547', fontWeight: 700 }}>NOW</div>{chip('D', true)}</div><div style={{ textAlign: 'center', opacity: .6 }}><div style={{ fontWeight: 700 }}>NEXT</div>{chip('A')}</div></div>,
    sheet: <div style={{ lineHeight: 1.1 }}><div><b style={{ color: '#7DD3FC' }}>D</b>{' '.repeat(9)}<b style={{ color: '#FDBA74' }}>A</b></div><div>Here I am to worship</div><div style={{ marginTop: 4 }}><b style={{ color: '#E9A8F2' }}>Em7</b>{' '.repeat(7)}<b style={{ color: '#7DD3FC' }}>D/F#</b></div><div>Here I am to bow down</div></div>,
    focus: <div style={{ textAlign: 'center' }}><div style={{ opacity: .45 }}>Here I am to worship</div><div style={{ fontSize: 14, fontWeight: 700, margin: '3px 0' }}><b style={{ color: '#7DD3FC' }}>D</b> Here I am to bow</div><div style={{ display: 'flex', gap: 3, justifyContent: 'center' }}>{[1, 2, 3, 4].map((k) => <span key={k} style={{ width: 6, height: 6, borderRadius: 3, background: k === 2 ? '#FFB547' : '#26304A' }} />)}</div></div>,
  }
  const group = (title: string, ids: SongView[]) => <div className="n-group"><b>{t(title)}</b><div className="n-vpick">{ids.map((v) => { const o = VIEWS.find((x) => x.id === v)!; return (
    <button key={v} className={'n-vopt' + (sel === v ? ' on' : '')} onClick={() => setSel(v)}><div className="mini">{mini[v]}</div><b>{t(o.name)}</b><span>{t(o.desc)}</span></button>) })}</div></div>
  return <div className="n-onb" style={{ maxWidth: 620 }}>
    <h1 style={{ marginTop: 4 }}>{t('How do you want to see this song?')}</h1>
    <p className="sub">{t('You can switch any time from the View button.')}{!hasLyrics && ' ' + t('Lyrics for this song are not ready yet.')}</p>
    {group('Chords only', ['bars', 'sections'])}
    {group('Chords on lyrics', ['sheet', 'focus'])}
    {group('Chord diagrams', ['diagrams'])}
    <label className="n-toggle"><span className="n-grow">{t('Remember for every song')}</span><button className={'n-switch' + (remember ? ' on' : '')} onClick={() => setRemember(!remember)} /></label>
    <div className="foot"><button className="primary n-btn block" onClick={() => onPick(sel, remember)}>{t('Show the song')}</button></div>
  </div>
}

function ExportSheet({ a, transpose, capo, level, inst, onClose }: { a: Analysis; transpose: number; capo: number; level: Level; inst: Inst; onClose: () => void }) {
  const [content, setContent] = useState<'sheet' | 'chords'>(a.lyrics?.lines.length ? 'sheet' : 'chords')
  const [diagrams, setDiagrams] = useState(true)
  const [big, setBig] = useState(false)
  const [busy, setBusy] = useState('')
  const [err, setErr] = useState('')
  const name = `${a.song.title}${a.song.artist ? ' - ' + a.song.artist : ''}.pdf`
  const pdf = async () => {
    const u = url(`/api/songs/${a.id}/export/pdf`, { transpose, capo, level, lyrics_on: content === 'sheet', diagrams, instrument: inst, tuning: 'standard', bars_per_line: big ? 2 : 4 })
    const r = await anyFetch(u)
    if (!r.ok) throw new Error((await r.json().catch(() => ({})))?.detail || r.statusText)
    return new Blob([await r.arrayBuffer()], { type: 'application/pdf' })
  }
  const run = (what: string, fn: (b: Blob) => Promise<void> | void) => async () => {
    setBusy(what); setErr('')
    try { await fn(await pdf()) } catch (e: any) { if (e?.name !== 'AbortError') setErr(e.message || String(e)) } finally { setBusy('') }
  }
  const share = async (b: Blob) => {
    const f = new File([b], name, { type: 'application/pdf' })
    const nav = navigator as any
    if (nav.canShare?.({ files: [f] })) await nav.share({ files: [f], title: a.song.title })
    else await deliver(name, 'application/pdf', b)
  }
  const segs = (level !== 'advanced' && a.simplified?.[level]) || a.chords
  const first = (a.lyrics?.lines || []).slice(0, 4)
  return <Sheet title={t('Send as PDF')} onClose={onClose}>
    <div className="n-pdfprev">
      <div style={{ fontWeight: 700, fontSize: 14 }}>{a.song.title}</div>
      <div style={{ color: '#666', marginBottom: 8 }}>{t('Key')} {keyText(a.key?.name)}{transpose ? ` (${transpose > 0 ? '+' : ''}${transpose})` : ''}{capo ? ` · ${t('Capo')} ${capo}` : ''} · {a.beats?.bpm} BPM</div>
      {content === 'sheet' && first.length ? first.map((l, k) => <div key={k} dir="auto"><div className="c">{display((l.words.find((w) => w.chords?.length)?.chords || [''])[0] || '') || ' '}</div><div>{l.text}</div></div>)
        : <div>{changes(segs, 0, 60).slice(0, 16).map((c, k) => <span key={k} className="c" style={{ display: 'inline-block', width: '25%' }}>| {display(c.label)}</span>)}</div>}
    </div>
    <div className="n-h2">{t('What to include')}</div>
    <div className="n-seg"><button className={content === 'sheet' ? 'on acc' : ''} onClick={() => setContent('sheet')}>{t('Chord sheet')}</button><button className={content === 'chords' ? 'on acc' : ''} onClick={() => setContent('chords')}>{t('Chords only')}</button></div>
    <div className="n-toggle"><span className="n-grow">{t('Chord diagrams at the bottom')} <span className="n-small n-muted">({t(INST_NAME[inst])})</span></span><button className={'n-switch' + (diagrams ? ' on' : '')} onClick={() => setDiagrams(!diagrams)} /></div>
    <div className="n-toggle"><span className="n-grow">{t('Big print')}</span><button className={'n-switch' + (big ? ' on' : '')} onClick={() => setBig(!big)} /></div>
    {err && <div className="n-err">{err}</div>}
    <div className="n-share">
      <button onClick={run('wa', share)}><span className="si" style={{ color: '#4ADE80' }}><I.whatsapp /></span>WhatsApp</button>
      <button onClick={run('mail', share)}><span className="si" style={{ color: '#7DD3FC' }}><I.mail /></span>{t('Email')}</button>
      <button onClick={run('save', (b) => deliver(name, 'application/pdf', b))}><span className="si" style={{ color: 'var(--accent)' }}><I.download /></span>{t('Save PDF')}</button>
      <button onClick={run('print', (b) => { const u = URL.createObjectURL(b); const w = window.open(u); if (!w) return deliver(name, 'application/pdf', b); setTimeout(() => { try { w.print() } catch { /* viewer prints */ } }, 800) })}><span className="si"><I.print /></span>{t('Print')}</button>
      <button onClick={run('more', share)}><span className="si"><I.more /></span>{t('More')}</button>
    </div>
    {busy && <p className="n-small n-muted" style={{ textAlign: 'center' }}>{t('Making the PDF…')}</p>}
  </Sheet>
}
