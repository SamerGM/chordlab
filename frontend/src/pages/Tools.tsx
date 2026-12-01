import { t } from '../i18n'
import { useEffect, useMemo, useRef, useState } from 'react'
import { api, listSongs, SongRow } from '../api'
import { LiveChordDetector, LiveResult, matchPcs } from '../audio/detect'
import { midi } from '../audio/midi'
import { freqToNote, MicInput, mpm, polyCheck, StringReading } from '../audio/tuner'
import { display, noteName, notePc, safeParse, SHARPS } from '../chords'
import { ChordShape, PianoDiagram } from '../components/Diagram'
import { useSettings } from '../store'

// ------------------------------------------------------------------ live chords
export function LivePage() {
  const [on, setOn] = useState(false)
  const [r, setR] = useState<LiveResult | null>(null)
  const [hist, setHist] = useState<string[]>([])
  const [err, setErr] = useState('')
  const det = useRef<LiveChordDetector | null>(null)
  const a4 = useSettings((s) => s.a4)
  const start = async () => {
    try {
      const d = new LiveChordDetector()
      d.a4 = a4
      d.onResult = (x) => { setR(x); setHist((h) => (h[h.length - 1] === x.label || x.label === 'N' ? h : [...h.slice(-23), x.label])) }
      await d.start()
      det.current = d; setOn(true); setErr('')
    } catch (e: any) { setErr(e.message || 'microphone permission denied') }
  }
  const stop = () => { det.current?.stop(); det.current = null; setOn(false) }
  useEffect(() => () => det.current?.stop(), [])
  return (
    <div className="pad live">
      <h2>{t("Live chord detection")}</h2>
      <p className="muted">Runs entirely in your browser from the microphone. Play or hold a chord; works best with guitar/piano near the mic.</p>
      <button className="primary big" onClick={on ? stop : start}>{on ? t('Stop') : t('🎤 Start listening')}</button>
      {err && <div className="err">{err}</div>}
      {r && (
        <div className="live-main">
          <div className="pa-chord">{display(r.label)}</div>
          <div className="muted">match {Math.round(r.confidence * 100)}% {r.bass !== null ? `· bass ${SHARPS[r.bass]}` : ''}</div>
          <ChordShape chord={r.label} size={150} showName={false} />
          <div className="chroma">{r.chroma.map((v, i) => <div key={i} className="cbar"><div style={{ height: `${Math.min(100, v * 250)}%` }} /><span>{SHARPS[i]}</span></div>)}</div>
        </div>
      )}
      {hist.length > 0 && <div className="history">{hist.map((h, i) => <span key={i} className="chip">{display(h)}</span>)}</div>}
      <MidiPanel />
    </div>
  )
}

function MidiPanel() {
  const [ready, setReady] = useState(false)
  const [outs, setOuts] = useState<MIDIOutput[]>([])
  const [ins, setIns] = useState<MIDIInput[]>([])
  const [held, setHeld] = useState<number[]>([])
  const [err, setErr] = useState('')
  const init = async () => {
    try { await midi.init(); setReady(true); setOuts(midi.outputs()); setIns(midi.inputs()); midi.onNotes = setHeld }
    catch (e: any) { setErr(e.message) }
  }
  const chord = useMemo(() => {
    if (held.length < 2) return null
    const ch = new Float32Array(12)
    held.forEach((n) => (ch[n % 12] = 1))
    return matchPcs(ch, held[0] % 12)
  }, [held])
  return (
    <section className="card">
      <h4>{t("MIDI keyboard / device")}</h4>
      {!ready ? <button onClick={init}>{t("Connect MIDI")}</button> : (
        <div>
          <div className="muted small">Inputs: {ins.map((i) => i.name).join(', ') || 'none'}</div>
          <label>{t("Output (song chords play here)")} <select onChange={(e) => midi.selectOutput(e.target.value)} defaultValue="">
            <option value="">{t("— none —")}</option>{outs.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select></label>
          {held.length > 0 && <div><PianoDiagram notes={held} width={260} /> <b>{chord ? display(chord.label) : ''}</b> <span className="muted">{held.map((n) => noteName(n)).join(' ')}</span></div>}
        </div>
      )}
      {err && <div className="err small">{err}</div>}
    </section>
  )
}

// ------------------------------------------------------------------ tuner
export function TunerPage() {
  const { instrument, tuning, a4, set } = useSettings()
  const [tunings, setTunings] = useState<Record<string, Record<string, string>>>({})
  const [notes, setNotes] = useState<number[]>([])
  const [on, setOn] = useState(false)
  const [mono, setMono] = useState<{ note: string; cents: number; freq: number } | null>(null)
  const [poly, setPoly] = useState<StringReading[]>([])
  const [mode, setMode] = useState<'mono' | 'poly'>('mono')
  const mic = useRef<MicInput | null>(null)
  const raf = useRef(0)
  useEffect(() => { api('/api/tunings').then(setTunings).catch(() => {}) }, [])
  const inst = instrument === 'piano' ? 'guitar' : instrument
  useEffect(() => {
    const t = tunings[inst]
    if (!t) return
    const str = t[tuning] || Object.values(t)[0]
    setNotes(str.split(' ').map((n) => { const m = /^([A-G][#b]?)(-?\d)$/.exec(n)!; return 12 * (+m[2] + 1) + notePc(m[1]) }))
  }, [inst, tuning, tunings])
  const start = async () => {
    const m = new MicInput()
    await m.start(32768)
    mic.current = m; setOn(true)
    const td = new Float32Array(4096)
    const fd = new Float32Array(m.analyser!.frequencyBinCount)
    const loop = () => {
      raf.current = requestAnimationFrame(loop)
      const an = mic.current?.analyser
      if (!an) return
      an.getFloatTimeDomainData(td)
      const p = mpm(td, m.ctx!.sampleRate)
      if (p.freq > 0 && p.clarity > 0.88) { const n = freqToNote(p.freq, a4); setMono({ note: noteName(n.midi), cents: n.cents, freq: p.freq }) }
      an.getFloatFrequencyData(fd)
      setPoly(polyCheck(fd, m.ctx!.sampleRate, an.fftSize, notes, a4))
    }
    loop()
  }
  const stop = () => { cancelAnimationFrame(raf.current); mic.current?.stop(); mic.current = null; setOn(false) }
  useEffect(() => () => stop(), [])
  const needle = mono ? Math.max(-50, Math.min(50, mono.cents)) : 0
  return (
    <div className="pad tuner">
      <h2>{t("Tuner")}</h2>
      <div className="toolbar">
        <label>{t("Instrument")} <select value={inst} onChange={(e) => set({ instrument: e.target.value, tuning: Object.keys(tunings[e.target.value] || { standard: '' })[0] })}>
          {['guitar', 'bass', 'ukulele', 'mandolin', 'banjo'].map((i) => <option key={i}>{i}</option>)}</select></label>
        <label>{t("Tuning")} <select value={tuning} onChange={(e) => set({ tuning: e.target.value })}>{Object.keys(tunings[inst] || { standard: '' }).map((t) => <option key={t}>{t}</option>)}</select></label>
        <label>A4 <input type="number" value={a4} min={415} max={466} onChange={(e) => set({ a4: +e.target.value })} /> {t("Hz")}</label>
        <label className="chk"><input type="radio" checked={mode === 'mono'} onChange={() => setMode('mono')} /> {t("One string")}</label>
        <label className="chk"><input type="radio" checked={mode === 'poly'} onChange={() => setMode('poly')} /> {t("Strum all (polyphonic)")}</label>
        <button className="primary" onClick={on ? stop : start}>{on ? t('Stop') : t('🎤 Start')}</button>
      </div>
      {mode === 'mono' ? (
        <div className="meter">
          <div className="note">{mono?.note ?? '—'}</div>
          <div className="dial"><div className="needle" style={{ left: `${50 + needle}%`, background: Math.abs(needle) < 5 ? '#22c55e' : '#f59e0b' }} /><div className="zero" /></div>
          <div className="muted">{mono ? `${mono.cents > 0 ? '+' : ''}${mono.cents} cents · ${mono.freq.toFixed(1)} Hz` : 'play a single string'}</div>
          <div className="strings">{notes.map((n, i) => <span key={i} className={mono && noteName(n) === mono.note ? 'on' : ''}>{noteName(n)}</span>)}</div>
        </div>
      ) : (
        <div className="poly">
          {poly.map((s, i) => (
            <div key={i} className="pstring">
              <b>{noteName(s.midi)}</b>
              <div className="dial small"><div className="needle" style={{ left: `${50 + Math.max(-50, Math.min(50, s.cents ?? 0))}%`, opacity: s.cents === null ? 0.15 : 1, background: s.cents !== null && Math.abs(s.cents) < 5 ? '#22c55e' : '#f59e0b' }} /><div className="zero" /></div>
              <span className="muted">{s.cents === null ? 'not heard' : `${s.cents > 0 ? '+' : ''}${s.cents}¢`}</span>
            </div>
          ))}
          <div className="muted small">{t("Strum all open strings and let them ring.")}</div>
        </div>
      )}
    </div>
  )
}

// ------------------------------------------------------------------ chord trainer
interface Session { at: number; a: string; b: string; changes: number; bpm: number; verified: boolean }
export function TrainerPage() {
  const [a, setA] = useState('C:maj')
  const [b, setB] = useState('G:maj')
  const [bpm, setBpm] = useState(60)
  const [secs, setSecs] = useState(60)
  const [left, setLeft] = useState(0)
  const [count, setCount] = useState(0)
  const [verify, setVerify] = useState(false)
  const [heard, setHeard] = useState('N')
  const [hist, setHist] = useState<Session[]>(() => { try { return JSON.parse(localStorage.getItem('chordlab.trainer') || '[]') } catch { return [] } })
  const [songs, setSongs] = useState<SongRow[]>([])
  const ctx = useRef<AudioContext | null>(null)
  const det = useRef<LiveChordDetector | null>(null)
  const last = useRef<string>('N')
  const timer = useRef(0)
  const PRESETS = [['C:maj', 'G:maj'], ['G:maj', 'D:maj'], ['A:min', 'E:min'], ['D:maj', 'A:maj'], ['C:maj', 'F:maj'], ['E:min', 'C:maj'], ['A:maj', 'E:maj'], ['G:maj', 'C:maj']]
  useEffect(() => { listSongs().then(setSongs).catch(() => {}) }, [])
  const running = left > 0
  const stopAll = () => { clearInterval(timer.current); det.current?.stop(); det.current = null; ctx.current?.close(); ctx.current = null }
  const finish = (n: number) => {
    stopAll()
    setLeft(0)
    const s = { at: Date.now(), a, b, changes: n, bpm, verified: verify }
    const h = [s, ...hist].slice(0, 100)
    setHist(h)
    try { localStorage.setItem('chordlab.trainer', JSON.stringify(h)) } catch { /* ignore */ }
  }
  const start = async () => {
    setCount(0); last.current = 'N'
    ctx.current = new AudioContext()
    const c = ctx.current
    const per = 60 / bpm
    for (let i = 0; i < Math.ceil(secs / per); i++) {
      const o = c.createOscillator(), g = c.createGain()
      const t = c.currentTime + 0.1 + i * per
      o.frequency.value = i % 4 === 0 ? 1600 : 1100
      g.gain.setValueAtTime(0.4, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.05)
      o.connect(g).connect(c.destination); o.start(t); o.stop(t + 0.06)
    }
    if (verify) {
      const d = new LiveChordDetector()
      d.onResult = (r) => {
        setHeard(r.label)
        const root = (l: string) => l.split('/')[0]
        if (r.label === 'N') return
        if ((root(r.label) === root(a) || root(r.label) === root(b)) && root(r.label) !== last.current) {
          if (last.current !== 'N') setCount((x) => x + 1)
          last.current = root(r.label)
        }
      }
      await d.start(); det.current = d
    }
    setLeft(secs)
    const t0 = Date.now()
    timer.current = window.setInterval(() => {
      const l = Math.max(0, secs - (Date.now() - t0) / 1000)
      setLeft(l)
      if (l <= 0) setCount((n) => { finish(n); return n })
    }, 100)
  }
  useEffect(() => () => stopAll(), [])
  const best = hist.filter((h) => h.a === a && h.b === b).reduce((m, h) => Math.max(m, h.changes), 0)
  return (
    <div className="pad trainer">
      <h2>{t("Chord trainer — one-minute changes")}</h2>
      <div className="toolbar">
        {PRESETS.map(([x, y]) => <button key={x + y} className={x === a && y === b ? 'on' : ''} onClick={() => { setA(x); setB(y) }}>{display(x)} ↔ {display(y)}</button>)}
      </div>
      <div className="toolbar">
        <ChordInput label={t('Chord A')} value={a} onChange={setA} />
        <ChordInput label={t('Chord B')} value={b} onChange={setB} />
        <label>{t("Click BPM")} <input type="number" value={bpm} min={30} max={200} onChange={(e) => setBpm(+e.target.value)} /></label>
        <label>{t("Seconds")} <input type="number" value={secs} min={15} max={300} onChange={(e) => setSecs(+e.target.value)} /></label>
        <label className="chk"><input type="checkbox" checked={verify} onChange={(e) => setVerify(e.target.checked)} /> {t("Count changes with the mic")}</label>
        {songs.length > 0 && <label>{t("From a song")} <select onChange={(e) => {
          const id = e.target.value; if (!id) return
          api(`/api/songs/${id}/analysis`).then((an) => {
            const pairs = new Map<string, number>()
            const c = an.chords.filter((s: any) => s.label !== 'N')
            for (let i = 0; i + 1 < c.length; i++) if (c[i].label !== c[i + 1].label) { const k = c[i].label + '|' + c[i + 1].label; pairs.set(k, (pairs.get(k) || 0) + 1) }
            const top = [...pairs.entries()].sort((x, y) => y[1] - x[1])[0]
            if (top) { const [x, y] = top[0].split('|'); setA(x); setB(y) }
          })
        }}><option value="">{t("pick song (hardest change)")}</option>{songs.map((s) => <option key={s.id} value={s.id}>{s.title}</option>)}</select></label>}
      </div>
      <div className="trainer-main">
        <ChordShape chord={a} size={140} />
        <div className="trainer-center">
          <div className="big-count">{count}</div>
          <div className="muted">changes {verify ? `(heard: ${display(heard)})` : '(tap the button or press Space each change)'}</div>
          <div className="time-left">{running ? `${left.toFixed(0)}s` : ''}</div>
          {!running ? <button className="primary big" onClick={start}>{t("Start")}</button>
            : <>{!verify && <button className="big" onClick={() => setCount(count + 1)}>{t("+1 change")}</button>}<button onClick={() => finish(count)}>{t("Stop")}</button></>}
          <div className="muted small">Personal best for this pair: {best}</div>
        </div>
        <ChordShape chord={b} size={140} />
      </div>
      <KeyTap active={running && !verify} onTap={() => setCount((c) => c + 1)} />
      <table className="tbl">
        <thead><tr><th>{t("When")}</th><th>{t("Pair")}</th><th>{t("Changes")}</th><th>{t("BPM")}</th><th>{t("Mic")}</th></tr></thead>
        <tbody>{hist.slice(0, 15).map((h, i) => <tr key={i}><td>{new Date(h.at).toLocaleString()}</td><td>{display(h.a)} ↔ {display(h.b)}</td><td><b>{h.changes}</b></td><td>{h.bpm}</td><td>{h.verified ? '✓' : ''}</td></tr>)}</tbody>
      </table>
    </div>
  )
}

function ChordInput({ label: lab, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  const [txt, setTxt] = useState(display(value))
  useEffect(() => { setTxt(display(value)) }, [value])
  const ok = !!safeParse(txt)
  return <label>{lab} <input className={ok ? '' : 'bad'} value={txt} onChange={(e) => { setTxt(e.target.value); const c = safeParse(e.target.value); if (c && c.root !== null) onChange(e.target.value) }} /></label>
}

function KeyTap({ active, onTap }: { active: boolean; onTap: () => void }) {
  useEffect(() => {
    if (!active) return
    const h = (e: KeyboardEvent) => { if (e.code === 'Space') { e.preventDefault(); onTap() } }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [active, onTap])
  return null
}
