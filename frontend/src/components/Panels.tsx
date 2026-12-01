import { t } from '../i18n'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Analysis, api, Seg, url } from '../api'
import { display } from '../chords'
import { useSettings } from '../store'
import { ChordShape } from './Diagram'
import { ccClass, ccStyle } from '../chordColor'
import { isRTL } from '../sheet'
import { InstrumentPicker, LiveChords } from './LiveChords'
import { buildBars, segIndexAt } from './ChordGrid'

export function PlayAlong({ a, segs, view, time, flats, capo, playing = false }: { a: Analysis; segs: Seg[]; view: (l: string) => string; time: number; flats: boolean; capo: number; playing?: boolean }) {
  const [compare, setCompare] = useState<string[] | null>(null)
  const beats = a.beats?.beats || []
  const bi = beats.findIndex((b) => b > time) - 1
  const pos = bi >= 0 ? a.beats!.positions[bi] : 0
  const bpb = a.beats?.beats_per_bar || 4
  const lines = a.lyrics?.lines || []
  const li = lines.findIndex((l) => l.end + 1.2 > time)
  const line = li >= 0 && lines[li].start - 4 < time ? lines[li] : null
  return (
    <div className="playalong">
      <InstrumentPicker compare={compare} setCompare={setCompare} />
      <LiveChords segs={segs} view={view} time={time} flats={flats} capo={capo} playing={playing} compare={compare} />
      <div className="beatdots">{Array.from({ length: bpb }).map((_, k) => <span key={k} className={k + 1 === pos ? 'on' : ''} />)}</div>
      {line && (
        <div className="pa-lyric" dir={isRTL(line.text) ? 'rtl' : 'ltr'}>
          {line.words.map((w, k) => (
            <span key={k} className={`w${time >= w.start && time < w.end + 0.05 ? ' on' : time > w.end ? ' past' : ''}`}>
              {w.chords.length > 0 && <sup>{w.chords.map((c, j) => { const n = display(view(c), flats); return <span key={j} className={ccClass(n, 'kchip')} style={ccStyle(n)}>{n}</span> })}</sup>}
              {w.word}{' '}
            </span>
          ))}
        </div>
      )}
    </div>
  )
}

export function LyricsView({ a, view, time, flats, onSeek, playing = false }: { a: Analysis; view: (l: string) => string; time: number; flats: boolean; onSeek: (t: number) => void; playing?: boolean }) {
  const box = useRef<HTMLDivElement>(null)
  const autoScroll = useSettings((s) => s.autoScroll)
  const lines = a.lyrics?.lines || []
  const cur = lines.findIndex((l) => time >= l.start - 0.3 && time <= l.end + 0.6)
  // the word whose chord is sounding now = last word with chords that has started
  let activeChord = ''
  lines.forEach((l, li) => l.words.forEach((w, wi) => { if (w.chords.length && w.start <= time + 0.1) activeChord = `${li}:${wi}` }))
  useEffect(() => {
    if (!autoScroll || !playing || cur < 0) return
    box.current?.querySelector(`[data-li="${cur}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' })
  }, [cur, playing, autoScroll])
  if (!a.lyrics) {
    const st = a.status?.lyrics
    return <div className="muted pad">{st ? `${t('Lyrics')}: ${st.status}${st.info ? ' — ' + st.info : ''}` : t('Lyrics are transcribed after stem separation. Not available yet.')}</div>
  }
  return (
    <div className="lyrics karaoke" ref={box}>
      <div className="muted small">{t('Language')}: {a.lyrics.language} · {t('Karaoke')} — {t('tap a line to jump there')}</div>
      {lines.map((l, i) => (
        <div key={i} data-li={i} dir={isRTL(l.text) ? 'rtl' : 'ltr'} className={`lline${i === cur ? ' now' : time > l.end + 0.6 ? ' past' : ''}`} onClick={() => onSeek(l.start)}>
          {l.words.map((w, k) => {
            const names = w.chords.map((c) => display(view(c), flats))
            const on = time >= w.start && time < Math.max(w.end, w.start + 0.2)
            return (
              <span key={k} className="lw">
                <span className="lc">{names.length ? names.map((n, j) => (
                  <span key={j} className={ccClass(n, 'kchip') + (activeChord === `${i}:${k}` && j === names.length - 1 ? ' now' : '')} style={ccStyle(n)}>{n}</span>
                )) : '\u00a0'}</span>
                <span className={on ? 'kw on' : time >= w.end ? 'kw past' : 'kw'}>{w.word}</span>
              </span>
            )
          })}
        </div>
      ))}
    </div>
  )
}

export function HarmonyView({ a, flats, onSeek, transpose }: { a: Analysis; flats: boolean; onSeek: (t: number) => void; transpose: number }) {
  if (!a.harmony) return <div className="muted pad">{t("Harmony analysis not available.")}</div>
  const fnClass: Record<string, string> = { T: 'fT', S: 'fS', D: 'fD' }
  const rows: typeof a.harmony.segments = []
  for (const s of a.harmony.segments) if (s.numeral !== '–' && (!rows.length || rows[rows.length - 1].label !== s.label)) rows.push(s)
  return (
    <div className="harmony">
      <div className="cards">
        <div className="card"><div className="muted">{t("Key")}</div><b>{a.key?.name}</b> <small className="muted">conf {a.key?.confidence}</small>
          {a.key && a.key.alternatives?.length > 0 && <div className="muted">alt: {a.key.alternatives.map((x) => x.name).join(', ')}</div>}</div>
        {a.key && a.key.regions?.length > 1 && <div className="card"><div className="muted">{t("Modulations")}</div>{a.key.regions.map((r, i) => <div key={i}>{r.start.toFixed(0)}s → {r.name}</div>)}</div>}
        {a.harmony.loops.length > 0 && <div className="card"><div className="muted">{t("Repeated progressions")}</div>{a.harmony.loops.map((l, i) => <div key={i}><b>{l.progression}</b> ×{l.count}</div>)}</div>}
      </div>
      {transpose !== 0 && <div className="muted">{t("Roman numerals are relative to the key, so they don't change when you transpose.")}</div>}
      <table className="tbl">
        <thead><tr><th>{t("Time")}</th><th>{t("Chord")}</th><th>{t("Roman")}</th><th>{t("Function")}</th><th>{t("Note")}</th><th>{t("Scale to improvise")}</th></tr></thead>
        <tbody>
          {rows.map((s, i) => (
            <tr key={i} onClick={() => onSeek(s.start)}>
              <td>{s.start.toFixed(1)}</td><td><b>{display(s.label, flats)}</b></td><td className="roman">{s.numeral}</td>
              <td><span className={'fn ' + (fnClass[s.function || ''] || '')}>{s.function || '—'}</span></td>
              <td className="muted">{s.note || (s.function ? 'diatonic' : '')}</td><td>{s.scale}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export function TabView({ a, loop }: { a: Analysis; loop: { start: number; end: number } | null }) {
  const { instrument, tuning } = useSettings()
  const [src, setSrc] = useState('mix')
  const [melody, setMelody] = useState(true)
  const [txt, setTxt] = useState('')
  const [err, setErr] = useState('')
  const inst = ['guitar', 'bass', 'ukulele', 'mandolin', 'banjo'].includes(instrument) ? instrument : 'guitar'
  const tun = inst === instrument ? tuning : 'standard'
  useEffect(() => {
    setErr('')
    const q = new URLSearchParams({ instrument: inst, tuning: tun, source: src, melody_only: String(melody), start: String(loop?.start ?? 0), end: String(loop?.end ?? 0) })
    api<{ text: string }>(`/api/songs/${a.id}/tab?${q}`).then((r) => setTxt(r.text)).catch((e) => { setTxt(''); setErr(e.message) })
  }, [a.id, inst, tun, src, melody, loop?.start, loop?.end])
  return (
    <div className="tabview">
      <div className="toolbar">
        <label>{t("Source")} <select value={src} onChange={(e) => setSrc(e.target.value)}>
          <option value="mix">{t("Full mix")}</option><option value="accompaniment">{t("Accompaniment stem")}</option><option value="bass">{t("Bass stem")}</option></select></label>
        <label className="chk"><input type="checkbox" checked={melody} onChange={(e) => setMelody(e.target.checked)} /> {t("Lead line only")}</label>
        <span className="muted">{loop ? `Loop ${loop.start.toFixed(1)}–${loop.end.toFixed(1)}s` : 'Whole song — set a loop to tab one solo'} · {inst} ({tun}) · beta</span>
        <a className="btn" href={url(`/api/songs/${a.id}/export/musicxml`, { source: src, melody_only: melody })}>{t("MusicXML")}</a>
        <a className="btn" href={url(`/api/songs/${a.id}/export/midi`, { kind: 'notes' })}>{t("Notes MIDI")}</a>
      </div>
      {err ? <div className="muted pad">{err}</div> : <pre className="tab">{txt || 'No notes in range.'}</pre>}
    </div>
  )
}

export function ShapesView({ a, segs, view, flats, capo, transpose }: { a: Analysis; segs: Seg[]; view: (l: string) => string; flats: boolean; capo: number; transpose: number }) {
  const { instrument, tuning, level } = useSettings()
  const [capos, setCapos] = useState<{ capo: number; score: number; play_as: Record<string, string> }[]>([])
  const uniq = useMemo(() => {
    const m = new Map<string, number>()
    segs.forEach((s) => { const l = view(s.label); if (l !== 'N') m.set(l, (m.get(l) || 0) + (s.end - s.start)) })
    return [...m.entries()].sort((x, y) => y[1] - x[1]).map(([l]) => l)
  }, [segs, view])
  useEffect(() => {
    api(`/api/songs/${a.id}/capo?instrument=${instrument}&tuning=${tuning}&level=${level}&transpose=${transpose}`).then(setCapos).catch(() => setCapos([]))
  }, [a.id, instrument, tuning, level, transpose, a.edit_version])
  return (
    <div>
      {capos.length > 0 && (
        <div className="cards">
          {capos.slice(0, 3).map((c, i) => (
            <div key={c.capo} className={'card' + (i === 0 ? ' best' : '')}>
              <div className="muted">{i === 0 ? 'Best capo' : 'Alternative'}</div>
              <b>{c.capo === 0 ? 'No capo' : `Capo ${c.capo}`}</b> <small className="muted">difficulty {c.score}</small>
              <div className="muted small">{Object.values(c.play_as).slice(0, 6).join(' · ')}</div>
            </div>
          ))}
        </div>
      )}
      <div className="muted">Click a diagram for the next voicing. {capo ? `Shapes shown relative to capo ${capo}.` : ''}</div>
      <div className="shapes">{uniq.map((l) => <ChordShape key={l} chord={l} capo={0} size={96} />)}</div>
      <div className="muted small">{uniq.length} unique chords · names shown {flats ? 'with flats' : 'with sharps'}</div>
    </div>
  )
}

export function ExportView({ a, transpose, capo, speed, gains }: { a: Analysis; transpose: number; capo: number; speed: number; gains: Record<string, number> }) {
  const { level, instrument, tuning } = useSettings()
  const [bpl, setBpl] = useState(4)
  const [lyr, setLyr] = useState(true)
  const [dia, setDia] = useState(true)
  const [fmt, setFmt] = useState('mp3')
  const mix = Object.entries(gains).map(([k, v]) => `${k}:${v.toFixed(2)}`).join(',')
  const id = a.id
  return (
    <div className="export">
      <section>
        <h4>{t("PDF chord sheet")}</h4>
        <div className="toolbar">
          <label>{t("Bars/line")} <input type="number" min={1} max={8} value={bpl} onChange={(e) => setBpl(+e.target.value)} /></label>
          <label className="chk"><input type="checkbox" checked={lyr} onChange={(e) => setLyr(e.target.checked)} /> {t("Lyrics")}</label>
          <label className="chk"><input type="checkbox" checked={dia} onChange={(e) => setDia(e.target.checked)} /> {t("Diagrams")}</label>
          <a className="btn primary" href={url(`/api/songs/${id}/export/pdf`, { transpose, capo, level, bars_per_line: bpl, lyrics_on: lyr, diagrams: dia, instrument, tuning })}>{t("Download PDF")}</a>
        </div>
        <div className="muted small">Uses current transpose ({transpose >= 0 ? '+' : ''}{transpose}), capo {capo}, level {level}, {instrument}/{tuning}.</div>
      </section>
      <section>
        <h4>{t("MIDI · MusicXML · text")}</h4>
        <div className="toolbar">
          <a className="btn" href={url(`/api/songs/${id}/export/midi`, { kind: 'chords', transpose })}>{t("Chords MIDI")}</a>
          <a className="btn" href={url(`/api/songs/${id}/export/midi`, { kind: 'notes' })}>{t("Full-audio MIDI (all notes)")}</a>
          <a className="btn" href={url(`/api/songs/${id}/export/musicxml`)}>{t("MusicXML (lead line)")}</a>
          <a className="btn" href={url(`/api/songs/${id}/export/txt`, { transpose, capo, level })} target="_blank">{t("Text chart")}</a>
          <a className="btn" href={url(`/api/songs/${id}/export/json`)}>{t("Analysis JSON")}</a>
        </div>
      </section>
      <section>
        <h4>{t("Audio / stems")}</h4>
        <div className="toolbar">
          <label>{t("Format")} <select value={fmt} onChange={(e) => setFmt(e.target.value)}><option>{t("mp3")}</option><option>{t("wav")}</option></select></label>
          <a className="btn primary" href={url(`/api/songs/${id}/export/audio`, { mix: a.stems.length ? mix : '', fmt, semitones: transpose, speed })}>{t("Export current mix")}</a>
          {[...a.stems, ...(a.stems_advanced || [])].map((s) => <a key={s} className="btn" href={url(`/api/songs/${id}/export/audio`, { mix: `${s}:1`, fmt })}>{a.stem_labels?.[s] || s}</a>)}
          {a.stems.length > 0 && <a className="btn" href={url(`/api/songs/${id}/export/audio`, { mix: a.stems.filter((s) => s !== 'vocals').map((s) => s + ':1').join(','), fmt })}>{t("Instrumental (no vocals)")}</a>}
        </div>
        <div className="muted small">The mix export applies your mixer levels, transpose ({transpose}) and speed ({Math.round(speed * 100)}%) with Rubber Band (server-side, high quality).</div>
      </section>
    </div>
  )
}
