// Sing: detect the note, key and scale from your voice live, suggest chords that fit what you sing
// (optionally detect chords from an instrument at the same time), or record a melody over a click
// and let the server write it out with key, chords and a lead sheet.
import { useEffect, useRef, useState } from 'react'
import { api } from '../api'
import { display, FLATS, noteName, SHARPS } from '../chords'
import { t } from '../i18n'
import { LiveChordDetector } from '../audio/detect'
import { DRUM_CH, getSynth, GM } from '../audio/synth'
import { MicInput, mpm } from '../audio/tuner'
import { useSettings } from '../store'
import { NowBadge } from '../components/Views2'

const KK_MAJ = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88]
const KK_MIN = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17]
const STEPS_MAJ = [0, 2, 4, 5, 7, 9, 11], STEPS_MIN = [0, 2, 3, 5, 7, 8, 10]
const Q_MAJ = ['', 'm', 'm', '', '', 'm', 'dim'], Q_MIN = ['m', 'dim', '', 'm', 'm', '', '']
const TRIAD: Record<string, number[]> = { '': [0, 4, 7], m: [0, 3, 7], dim: [0, 3, 6], '7': [0, 4, 7, 10] }

function corr(a: number[], b: number[]) {
  const ma = a.reduce((x, y) => x + y, 0) / 12, mb = b.reduce((x, y) => x + y, 0) / 12
  let n = 0, da = 0, db = 0
  for (let i = 0; i < 12; i++) { n += (a[i] - ma) * (b[i] - mb); da += (a[i] - ma) ** 2; db += (b[i] - mb) ** 2 }
  return da && db ? n / Math.sqrt(da * db) : 0
}
export function estimateKey(hist: number[]) {
  let best = { root: 0, minor: false, score: -2 }, second = -2
  for (let r = 0; r < 12; r++) for (const minor of [false, true]) {
    const prof = minor ? KK_MIN : KK_MAJ
    const sc = corr(hist, hist.map((_, i) => prof[(i - r + 12) % 12]))
    if (sc > best.score) { second = best.score; best = { root: r, minor, score: sc } } else if (sc > second) second = sc
  }
  return { ...best, margin: best.score - second }
}
export const isFlatKey = (root: number, minor: boolean) => (minor ? [2, 7, 0, 5, 10, 3] : [5, 10, 3, 8, 1, 6]).includes(root)
export function keyChords(root: number, minor: boolean) {
  const steps = minor ? STEPS_MIN : STEPS_MAJ, q = minor ? Q_MIN : Q_MAJ
  const out = steps.map((s, i) => ({ root: (root + s) % 12, q: q[i], deg: i }))
  out.push({ root: (root + 7) % 12, q: '7', deg: 4 })
  return out
}
function fitChords(recent: number[], root: number, minor: boolean): { root: number; q: string; score: number }[] {
  const total = recent.reduce((a, b) => a + b, 0)
  if (total < 0.15) return []
  return keyChords(root, minor).map((c) => {
    const pcs = TRIAD[c.q].map((i) => (c.root + i) % 12)
    let sc = 0
    for (let pc = 0; pc < 12; pc++) sc += pcs.includes(pc) ? recent[pc] * (pc === c.root ? 1.3 : 1) : -0.6 * recent[pc]
    sc += c.deg === 0 ? 0.05 * total : 0
    if (c.q === '7') sc -= 0.1 * total
    return { root: c.root, q: c.q, score: sc }
  }).sort((a, b) => b.score - a.score)
}
function fitChord(recent: number[], root: number, minor: boolean) {
  const total = recent.reduce((a, b) => a + b, 0)
  if (total < 0.15) return null
  let best: { root: number; q: string; score: number } | null = null
  for (const c of keyChords(root, minor)) {
    const pcs = TRIAD[c.q].map((i) => (c.root + i) % 12)
    let sc = 0
    for (let pc = 0; pc < 12; pc++) sc += pcs.includes(pc) ? recent[pc] * (pc === c.root ? 1.3 : 1) : -0.6 * recent[pc]
    sc += c.deg === 0 ? 0.05 * total : 0
    if (c.q === '7') sc -= 0.1 * total
    if (!best || sc > best.score) best = { root: c.root, q: c.q, score: sc }
  }
  return best
}

export function SingPage() {
  const [mode, setMode] = useState<'live' | 'record'>('live')
  return (
    <div className="sing">
      <div className="seg"><button className={mode === 'live' ? 'on' : ''} onClick={() => setMode('live')}>🎤 {t('Live')}</button><button className={mode === 'record' ? 'on' : ''} onClick={() => setMode('record')}>⏺ {t('Record a melody')}</button></div>
      {mode === 'live' ? <LiveSing /> : <RecordSing />}
    </div>
  )
}

export function LiveSing({ inst }: { inst?: 'guitar' | 'piano' | 'bass' } = {}) {
  const s = useSettings()
  const [on, setOn] = useState(false)
  const [note, setNote] = useState<{ midi: number; cents: number } | null>(null)
  const [hist, setHist] = useState<number[]>(Array(12).fill(0))
  const [chord, setChord] = useState<string>('')
  const [alts, setAlts] = useState<string[]>([])
  const [history, setHistory] = useState<string[]>([])
  const [accomp, setAccomp] = useState(false)
  const [instr, setInstr] = useState(false)
  const [instChord, setInstChord] = useState('')
  const [err, setErr] = useState('')
  const mic = useRef<MicInput | null>(null)
  const det = useRef<LiveChordDetector | null>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const trace = useRef<(number | null)[]>([])
  const recent = useRef<{ t: number; pc: number; w: number }[]>([])
  const histRef = useRef<number[]>(Array(12).fill(0))
  const lastChord = useRef(''), cand = useRef(''), candSince = useRef(0), sounding = useRef<number[]>([])

  const key = estimateKey(hist)
  const haveKey = hist.reduce((a, b) => a + b, 0) > 3
  const flats = s.flatsOverride === 'flats' || (s.flatsOverride !== 'sharps' && haveKey && isFlatKey(key.root, key.minor))
  const names = flats ? FLATS : SHARPS
  const scale = (key.minor ? STEPS_MIN : STEPS_MAJ).map((x) => (key.root + x) % 12)

  const stop = () => { mic.current?.stop(); mic.current = null; det.current?.stop?.(); det.current = null; setOn(false); release() }
  const release = () => { getSynth().then(({ synth }) => sounding.current.forEach((n) => synth.noteOff(3, n))); sounding.current = [] }
  useEffect(() => () => stop(), [])
  useEffect(() => { if (!accomp) release() }, [accomp])

  const start = async () => {
    setErr('')
    try {
      const m = new MicInput(); await m.start(4096); mic.current = m; setOn(true)
      if (accomp) { const { synth } = await getSynth(); synth.programChange(3, GM.strings) }
      const buf = new Float32Array(m.analyser!.fftSize)
      let lastTs = performance.now()
      const loop = () => {
        if (!mic.current) return
        requestAnimationFrame(loop)
        const now = performance.now(), dt = (now - lastTs) / 1000
        if (dt < 0.03) return
        lastTs = now
        m.analyser!.getFloatTimeDomainData(buf)
        let rms = 0; for (let i = 0; i < buf.length; i += 4) rms += buf[i] * buf[i]; rms = Math.sqrt(rms / (buf.length / 4))
        const { freq, clarity } = rms > 0.01 ? mpm(buf, m.ctx!.sampleRate) : { freq: 0, clarity: 0 }
        let midiF: number | null = null
        if (freq > 70 && freq < 1100 && clarity > 0.85) {
          midiF = 69 + 12 * Math.log2(freq / s.a4)
          const midi = Math.round(midiF), pc = ((midi % 12) + 12) % 12
          setNote({ midi, cents: Math.round((midiF - midi) * 100) })
          const w = dt * Math.min(1, rms * 20)
          histRef.current[pc] += w
          recent.current.push({ t: now, pc, w })
        } else setNote(null)
        recent.current = recent.current.filter((r) => now - r.t < 1800)
        trace.current.push(midiF); if (trace.current.length > 300) trace.current.shift()
        draw()
        // throttle React state for the slower stuff
        if (Math.random() < 0.25) {
          setHist([...histRef.current])
          const k = estimateKey(histRef.current)
          const rc = Array(12).fill(0); recent.current.forEach((r) => (rc[r.pc] += r.w))
          const f = histRef.current.reduce((a, b) => a + b, 0) > 3 ? fitChord(rc, k.root, k.minor) : null
          const nm = s.flatsOverride === 'flats' || (s.flatsOverride !== 'sharps' && isFlatKey(k.root, k.minor)) ? FLATS : SHARPS
          const label = f ? nm[f.root] + f.q : ''
          if (histRef.current.reduce((a, b) => a + b, 0) > 3) setAlts(fitChords(rc, k.root, k.minor).slice(1, 3).map((x) => nm[x.root] + x.q))
          if (label !== cand.current) { cand.current = label; candSince.current = now }
          if (label && label !== lastChord.current && now - candSince.current > 500) {
            lastChord.current = label; setChord(label); setHistory((h) => [...h.slice(-15), label])
            if (accomp && f) getSynth().then(({ synth }) => {
              sounding.current.forEach((n) => synth.noteOff(3, n))
              const base = 48 + f.root
              sounding.current = [base - 12, ...TRIAD[f.q].map((i) => base + i)]
              sounding.current.forEach((n) => synth.noteOn(3, n, 55))
            })
          }
        }
      }
      requestAnimationFrame(loop)
      if (instr) {
        const d = new LiveChordDetector(); d.a4 = s.a4
        d.onResult = (r) => setInstChord(r.label === 'N' ? '' : r.label)
        await d.start(); det.current = d
      }
    } catch (e: any) { setErr(e.message || String(e)); stop() }
  }

  const draw = () => {
    const c = canvas.current; if (!c) return
    const g = c.getContext('2d')!, W = c.width, H = c.height
    g.clearRect(0, 0, W, H)
    const vals = trace.current.filter((v): v is number => v !== null)
    const mid = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : 60
    const lo = Math.round(mid) - 12, hi = lo + 24
    for (let m = lo; m <= hi; m++) {
      const y = H - ((m - lo) / (hi - lo)) * H
      g.strokeStyle = m % 12 === 0 ? '#3A4560' : '#1A2133'; g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke()
      if (m % 12 === 0 || haveKeyRef(m)) { g.fillStyle = '#8A94AD'; g.font = '10px sans-serif'; g.fillText(noteName(m, flats), 2, y - 2) }
    }
    g.strokeStyle = '#FFB547'; g.lineWidth = 3; g.beginPath()
    let pen = false, prev: number | null = null
    trace.current.forEach((v, i) => { const x = (i / 300) * W; if (v === null || v < lo - 1 || v > hi + 1 || (prev !== null && Math.abs(v - prev) > 9)) { pen = false; prev = v; return } prev = v; const y = H - ((v - lo) / (hi - lo)) * H; if (pen) g.lineTo(x, y); else g.moveTo(x, y); pen = true })
    g.stroke()
  }
  const haveKeyRef = (m: number) => m % 12 === estimateKey(histRef.current).root

  const reset = () => { histRef.current = Array(12).fill(0); setHist(Array(12).fill(0)); setHistory([]); setChord(''); lastChord.current = ''; trace.current = [] }
  const maxH = Math.max(...hist, 0.001)
  return (
    <div className="sg">
      <div className="sg-top">
        <div className="sg-box"><span>{t('You sing')}</span><b className={note && Math.abs(note.cents) < 15 ? 'ok' : ''}>{note ? noteName(note.midi, flats) : '–'}</b><small>{note ? `${note.cents > 0 ? '+' : ''}${note.cents}¢` : t('sing a note')}</small></div>
        <div className="sg-box"><span>{t('Key')}</span><b>{haveKey ? `${display(names[key.root], flats)}${key.minor ? 'm' : ''}` : '…'}</b><small>{haveKey ? `${t(key.minor ? 'minor' : 'major')} · ${Math.min(100, Math.round(key.margin * 400 + key.score * 50))}%` : t('listening…')}</small></div>
        <div className="sg-box now"><span>{t('Chord that fits')}</span><b>{chord ? display(chord, flats) : '–'}</b><small>{alts.length ? `${t('or')} ${alts.map((x) => display(x, flats)).join(' · ')}` : instr && instChord ? `${t('Instrument')}: ${display(instChord, flats)}` : ' '}</small></div>
      </div>
      {inst && chord && <div className="sg-shape"><NowBadge chord={chord} inst={inst} size={120} /></div>}
      <canvas ref={canvas} width={900} height={220} className="sg-trace" />
      {haveKey && <div className="sg-scale">{scale.map((pc, i) => <span key={i} className={i === 0 ? 'tonic' : ''}>{display(names[pc], flats)}</span>)}</div>}
      {haveKey && <><div className="n-h2">{t('Chords in this key')}</div><div className="sg-chords">{keyChords(key.root, key.minor).map((c, i) => <span key={i} className={names[c.root] + c.q === chord ? 'on' : ''}>{display(names[c.root] + c.q, flats)}</span>)}</div></>}
      {history.length > 0 && <><div className="n-h2">{t('Progression so far')}</div><div className="sg-prog">{history.map((h, i) => <b key={i}>{display(h, flats)}</b>)}</div></>}
      <label className="n-toggle"><span className="n-grow">{t('Play the chords along')}<div className="n-small n-muted">{t('Use headphones')}</div></span><button disabled={on} className={'n-switch' + (accomp ? ' on' : '')} onClick={() => setAccomp(!accomp)} /></label>
      <label className="n-toggle"><span className="n-grow">{t('Also detect chords from my instrument')}</span><button disabled={on} className={'n-switch' + (instr ? ' on' : '')} onClick={() => setInstr(!instr)} /></label>
      {err && <div className="n-err">{err}</div>}
      <div className="n-row" style={{ gap: 8, marginTop: 10 }}>
        <button className="primary n-btn n-grow" onClick={on ? stop : start}>{on ? t('Stop') : t('Start singing')}</button>
        <button className="n-btn" onClick={reset}>{t('Reset key')}</button>
      </div>
      <div className="sg-hist">{hist.map((v, i) => <div key={i} className={scale.includes(i) && haveKey ? 'in' : ''}><i style={{ height: `${(v / maxH) * 100}%` }} /><span>{display(names[i], flats)}</span></div>)}</div>
    </div>
  )
}

export function RecordSing() {
  const [bpm, setBpm] = useState(90)
  const [bpb, setBpb] = useState(4)
  const [cpb, setCpb] = useState(1)
  const [title, setTitle] = useState(t('My melody'))
  const [state, setState] = useState<'idle' | 'count' | 'rec' | 'upload'>('idle')
  const [beat, setBeat] = useState(0)
  const [err, setErr] = useState('')
  const rec = useRef<MediaRecorder | null>(null)
  const timer = useRef<number>(0)
  const stream = useRef<MediaStream | null>(null)
  const offset = useRef(0)

  const begin = async () => {
    setErr('')
    try {
      const { synth } = await getSynth()
      stream.current = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: false, autoGainControl: true } })
      const mr = new MediaRecorder(stream.current)
      const chunks: Blob[] = []
      mr.ondataavailable = (e) => e.data.size && chunks.push(e.data)
      mr.onstop = async () => {
        stream.current?.getTracks().forEach((x) => x.stop())
        setState('upload')
        const fd = new FormData()
        fd.append('file', new Blob(chunks, { type: mr.mimeType }), 'voice.' + (mr.mimeType.includes('mp4') ? 'm4a' : mr.mimeType.includes('ogg') ? 'ogg' : 'webm'))
        fd.append('bpm', String(bpm)); fd.append('beats_per_bar', String(bpb)); fd.append('offset', String(offset.current))
        fd.append('title', title); fd.append('chords_per_bar', String(cpb))
        try { const r = await api<{ id: string }>('/api/voice', { method: 'POST', body: fd }); location.hash = '#/song/' + r.id }
        catch (e: any) { setErr(e.message); setState('idle') }
      }
      const spb = 60 / bpm
      let n = 0, t0 = 0
      mr.onstart = () => {
        t0 = performance.now()
        setState('count')
        const tick = () => {
          const b = n % bpb
          synth.noteOn(DRUM_CH, b === 0 ? 76 : 77, n < bpb ? 120 : 80); setTimeout(() => synth.noteOff(DRUM_CH, b === 0 ? 76 : 77), 80)
          setBeat(b + 1)
          if (n === bpb) { setState('rec'); offset.current = (performance.now() - t0) / 1000 }
          n++
          timer.current = window.setTimeout(tick, t0 + n * spb * 1000 - performance.now())
        }
        tick()
      }
      mr.start(250)
      rec.current = mr
    } catch (e: any) { setErr(e.message || String(e)); setState('idle') }
  }
  const finish = () => { clearTimeout(timer.current); rec.current?.stop() }
  useEffect(() => () => { clearTimeout(timer.current); stream.current?.getTracks().forEach((x) => x.stop()) }, [])

  return (
    <div className="sg">
      <input className="n-input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder={t('Title')} dir="auto" />
      <div className="ex-row"><span>{t('Tempo')}</span><div className="ex-step"><button onClick={() => setBpm(Math.max(40, bpm - 5))}>−</button><span>{bpm} BPM</span><button onClick={() => setBpm(Math.min(220, bpm + 5))}>+</button></div></div>
      <div className="ex-row"><span>{t('Beats per bar')}</span><div className="n-seg">{[2, 3, 4, 6].map((x) => <button key={x} className={bpb === x ? 'on acc' : ''} onClick={() => setBpb(x)}>{x}</button>)}</div></div>
      <div className="ex-row"><span>{t('Chords per bar')}</span><div className="n-seg">{[1, 2].map((x) => <button key={x} className={cpb === x ? 'on acc' : ''} onClick={() => setCpb(x)}>{x}</button>)}</div></div>
      <div className="sg-rec">
        {state === 'idle' && <button className="sg-recbtn" onClick={begin}><i />{t('Record')}</button>}
        {(state === 'count' || state === 'rec') && <>
          <div className={'sg-beat ' + state}>{state === 'count' ? `${t('Count-in')} ${beat}` : `● ${t('Recording')} · ${beat}`}</div>
          <button className="primary n-btn" onClick={finish} disabled={state === 'count'}>■ {t('Stop and write it out')}</button>
        </>}
        {state === 'upload' && <div className="n-muted">{t('Writing out your melody…')}</div>}
      </div>
      <p className="n-small n-muted">{t('Tip: use headphones so the click is not recorded. One bar of count-in plays first.')}</p>
      {err && <div className="n-err">{err}</div>}
    </div>
  )
}
