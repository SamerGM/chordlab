// Listen live (NOW badge, likely next, hold, save as a song) and the Tuner (pick dial, amber ✓).
import { useEffect, useMemo, useRef, useState } from 'react'
import { api } from '../api'
import { LEVEL_QUALITIES, LiveChordDetector, LiveResult } from '../audio/detect'
import { InstIcon } from '../ui/icons'
import { StartBtn } from './Onboarding'
import { freqToNote, MicInput, mpm, polyCheck, StringReading } from '../audio/tuner'
import { display, noteName, notePc, safeParse, SHARPS } from '../chords'
import { NowBadge, chordColor } from '../components/Views2'
import { t } from '../i18n'
import { useSettings } from '../store'
import { I, Inst, INST_NAME } from '../ui/icons'
import { LiveSing, RecordSing } from './Sing'

const MAJ = [0, 2, 4, 5, 7, 9, 11]

/** Most likely next chords: what followed this chord before (this session), then strong key moves. */
function likelyNext(hist: string[], cur: string): string[] {
  const counts: Record<string, number> = {}
  for (let i = 0; i + 1 < hist.length; i++) if (hist[i] === cur && hist[i + 1] !== cur) counts[hist[i + 1]] = (counts[hist[i + 1]] || 0) + 3
  // key guess from the chords heard: the major key containing most roots
  const roots = hist.map((h) => safeParse(h)?.root).filter((r): r is number => r !== null && r !== undefined)
  let key = 0, best = -1
  for (let k = 0; k < 12; k++) { const sc = roots.filter((r) => MAJ.includes((r - k + 12) % 12)).length; if (sc > best) { best = sc; key = k } }
  const c = safeParse(cur)
  if (c && c.root !== null) {
    const deg = (c.root - key + 12) % 12
    const moves: Record<number, number[]> = { 0: [5, 7, 9], 2: [7, 5], 4: [9, 5], 5: [7, 0, 2], 7: [0, 9, 5], 9: [5, 2, 7], 11: [0, 4] }
    for (const m of moves[deg] || [5, 7]) {
      const r = (key + m) % 12
      const minor = [2, 4, 9].includes(m)
      const lab = `${SHARPS[r]}:${minor ? 'min' : 'maj'}`
      counts[lab] = (counts[lab] || 0) + 1
    }
  }
  return Object.entries(counts).sort((a, b) => b[1] - a[1]).map(([l]) => l).filter((l) => l !== cur).slice(0, 3)
}

/** the major key (pitch classes) that fits most of the chords heard so far — used to lock onto the key */
function keyOf(hist: string[]): number[] | null {
  if (hist.length < 4) return null
  const pcs = hist.flatMap((h) => { const c = safeParse(h); return c && c.root !== null ? [c.root] : [] })
  let best = -1, key = 0
  for (let k = 0; k < 12; k++) { const sc = pcs.filter((r) => MAJ.includes((r - k + 12) % 12)).length; if (sc > best) { best = sc; key = k } }
  return best >= pcs.length * 0.75 ? MAJ.map((x) => (key + x) % 12) : null
}

export function LivePage2({ embedded = false, inst: fixed }: { embedded?: boolean; inst?: Inst } = {}) {
  const st = useSettings()
  const inst = fixed || ((['guitar', 'piano', 'bass'].includes(st.instrument) ? st.instrument : 'guitar') as Inst)
  const [view, setView] = useState<Inst>(inst)
  const [on, setOn] = useState(false)
  const [r, setR] = useState<LiveResult | null>(null)
  const [hold, setHold] = useState(false)
  const [hist, setHist] = useState<string[]>([])
  const [err, setErr] = useState('')
  const [rec, setRec] = useState(true)
  const [saving, setSaving] = useState('')
  const det = useRef<LiveChordDetector | null>(null)
  const recorder = useRef<MediaRecorder | null>(null)
  const chunks = useRef<Blob[]>([])
  const holdRef = useRef(false)
  holdRef.current = hold
  const start = async () => {
    try {
      const d = new LiveChordDetector()
      d.a4 = st.a4
      d.allowed = LEVEL_QUALITIES[st.level] || LEVEL_QUALITIES.advanced
      d.onResult = (x) => { if (holdRef.current) return; setR(x); setHist((h) => (h[h.length - 1] === x.label || x.label === 'N' || x.confidence < 0.55 ? h : [...h.slice(-63), x.label])) }
      await d.start()
      det.current = d; setOn(true); setErr(''); setHist([])
      if (rec && 'MediaRecorder' in window) {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false } })
        const m = new MediaRecorder(stream)
        chunks.current = []
        m.ondataavailable = (e) => e.data.size && chunks.current.push(e.data)
        m.start(1000)
        recorder.current = m
      }
    } catch (e: any) { setErr(e.message || t('Microphone permission denied')) }
  }
  const stop = () => {
    det.current?.stop(); det.current = null; setOn(false)
    const m = recorder.current
    if (m && m.state !== 'inactive') { m.stop(); m.stream.getTracks().forEach((x) => x.stop()) }
  }
  useEffect(() => () => stop(), [])
  const save = async () => {
    stop()
    await new Promise((res) => setTimeout(res, 400))
    if (!chunks.current.length) { setErr(t('Nothing recorded yet.')); return }
    setSaving(t('Saving…'))
    try {
      const type = chunks.current[0].type || 'audio/webm'
      const fd = new FormData()
      const name = `${t('Live')} ${new Date().toLocaleString()}`
      fd.append('file', new File(chunks.current, `live.${type.includes('mp4') ? 'm4a' : 'webm'}`, { type }))
      fd.append('title', name)
      const res = await api<{ id: string }>('/api/songs/upload', { method: 'POST', body: fd })
      location.hash = `#/getting/${res.id}`
    } catch (e: any) { setErr(e.message) } finally { setSaving('') }
  }
  useEffect(() => { if (det.current) det.current.keyPcs = keyOf(hist) }, [hist])
  const cur = r && r.label !== 'N' ? r.label : hist[hist.length - 1] || ''
  const next = useMemo(() => (cur ? likelyNext(hist, cur) : []), [hist, cur])
  return (
    <div className={embedded ? 'lv' : 'n-page lv'}>
      {!embedded ? <div className="n-top"><h1>{t('Listen live')}</h1>{on && <span className="lv-dot">● {t('Listening')}</span>}</div> : on && <div className="lv-dot" style={{ marginBottom: 6 }}>● {t('Listening')}</div>}
      {!fixed && <div className="n-seg" style={{ marginBottom: 12 }}>{(['guitar', 'piano', 'bass'] as Inst[]).map((i) => <button key={i} className={view === i ? 'on acc' : ''} onClick={() => setView(i)}>{t(INST_NAME[i])}</button>)}</div>}
      <div className="lv-stage">
        {cur ? <>
          <div className="lv-now">{t('NOW')}{hold && <span> · {t('held')}</span>}</div>
          <div className="lv-name" style={{ color: chordColor(cur) }}>{display(cur)}</div>
          <NowBadge chord={cur} inst={view} size={168} />
          {r && <div className="lv-conf"><div style={{ width: `${Math.round(r.confidence * 100)}%` }} /></div>}
          {r?.bass !== null && r?.bass !== undefined && <div className="n-small n-muted">{t('Bass')} {SHARPS[r.bass]}</div>}
        </> : <div className="lv-idle"><I.live style={{ width: 54, color: '#FFB547' }} /><p>{on ? t('Play or sing a chord…') : t('Play near your phone or laptop. Chords appear as you play.')}</p></div>}
      </div>
      {next.length > 0 && <div className="lv-next"><span className="n-small n-muted">{t('Likely next')}</span>{next.map((l) => <b key={l} style={{ color: chordColor(l) }}>{display(l)}</b>)}</div>}
      <div className="lv-btns">
        <button className={'primary n-btn' + (on ? ' stop' : '')} onClick={on ? stop : start}>{on ? t('Stop') : <><I.mic style={{ width: 18 }} /> {t('Start listening')}</>}</button>
        <button className={'n-btn' + (hold ? ' on' : '')} disabled={!on} onClick={() => setHold(!hold)}>{hold ? t('Release') : t('Hold')}</button>
        <button className="n-btn" disabled={!chunks.current.length && !on} onClick={save}>{t('Save as song')}</button>
      </div>
      {!on && <label className="n-toggle"><span className="n-grow">{t('Record while listening')}<div className="n-small n-muted">{t('So you can save it as a song with full chords afterwards')}</div></span><button className={'n-switch' + (rec ? ' on' : '')} onClick={() => setRec(!rec)} /></label>}
      {saving && <p className="n-small n-muted">{saving}</p>}
      {err && <div className="n-err">{err}</div>}
      {hist.length > 0 && <><div className="n-h2">{t('Heard so far')}</div><div className="lv-hist">{hist.map((h, i) => <span key={i} style={{ color: chordColor(h) }}>{display(h)}</span>)}</div></>}
    </div>
  )
}

// ------------------------------------------------------------------ Tuner
function PickDial({ cents, ok, note }: { cents: number | null; ok: boolean; note: string }) {
  const c = cents === null ? 0 : Math.max(-50, Math.min(50, cents))
  const ang = (c / 50) * 55
  return (
    <svg viewBox="0 0 260 290" className="tn-dial">
      <path d="M130 284C62 230 6 158 6 82 6 36 60 8 130 8s124 28 124 74c0 76-56 148-124 202z" fill="#151C2E" stroke={ok ? '#FFB547' : '#2A3350'} strokeWidth={ok ? 4 : 2} />
      {Array.from({ length: 21 }).map((_, k) => {
        const a = ((k - 10) / 10) * 55 * Math.PI / 180
        const r1 = 96, r2 = k % 5 === 0 ? 80 : 88
        return <line key={k} x1={130 + Math.sin(a) * r1} y1={150 - Math.cos(a) * r1} x2={130 + Math.sin(a) * r2} y2={150 - Math.cos(a) * r2} stroke={k === 10 ? '#FFB547' : '#4A5574'} strokeWidth={k % 5 === 0 ? 2.5 : 1.3} />
      })}
      <text x={60} y={78} fill="#8A94AD" fontSize={13} textAnchor="middle">♭</text>
      <text x={200} y={78} fill="#8A94AD" fontSize={13} textAnchor="middle">♯</text>
      <g style={{ transition: 'transform .12s linear', transform: `rotate(${ang}deg)`, transformOrigin: '130px 150px' }}>
        <line x1={130} y1={150} x2={130} y2={58} stroke={ok ? '#FFB547' : '#E8ECF5'} strokeWidth={3.5} strokeLinecap="round" opacity={cents === null ? 0.25 : 1} />
      </g>
      <circle cx={130} cy={150} r={7} fill={ok ? '#FFB547' : '#E8ECF5'} />
      <text x={130} y={212} textAnchor="middle" fontSize={50} fontWeight={800} fill={ok ? '#FFB547' : '#E8ECF5'} fontFamily="Inter">{note}</text>
      {ok && <text x={130} y={248} textAnchor="middle" fontSize={26} fill="#FFB547">✓</text>}
    </svg>
  )
}

export function TunerPage2() {
  const { instrument, tuning, a4, set } = useSettings()
  const [tunings, setTunings] = useState<Record<string, Record<string, string>>>({})
  const [inst, setInst] = useState(['bass', 'piano'].includes(instrument) ? instrument : 'guitar')
  const [notes, setNotes] = useState<number[]>([])
  const [on, setOn] = useState(false)
  const [mono, setMono] = useState<{ note: string; midi: number; cents: number; freq: number } | null>(null)
  const [poly, setPoly] = useState<StringReading[]>([])
  const [mode, setMode] = useState<'mono' | 'poly'>('mono')
  const [err, setErr] = useState('')
  const [refOpen, setRefOpen] = useState(false)
  const mic = useRef<MicInput | null>(null)
  const raf = useRef(0)
  const chromatic = inst === 'piano'
  useEffect(() => { api('/api/tunings').then(setTunings).catch(() => {}) }, [])
  useEffect(() => {
    const tt = tunings[inst]
    if (!tt) return
    const str = tt[tuning] || Object.values(tt)[0]
    setNotes(str.split(' ').map((n) => { const m = /^([A-G][#b]?)(-?\d)$/.exec(n)!; return 12 * (+m[2] + 1) + notePc(m[1]) }))
  }, [inst, tuning, tunings])
  const start = async () => {
    try {
      const m = new MicInput()
      await m.start(32768)
      mic.current = m; setOn(true); setErr('')
      const td = new Float32Array(4096)
      const fd = new Float32Array(m.analyser!.frequencyBinCount)
      const loop = () => {
        raf.current = requestAnimationFrame(loop)
        const an = mic.current?.analyser
        if (!an) return
        an.getFloatTimeDomainData(td)
        const p = mpm(td, m.ctx!.sampleRate)
        if (p.freq > 0 && p.clarity > 0.88) { const n = freqToNote(p.freq, a4); setMono({ note: noteName(n.midi).replace(/-?\d+$/, ''), midi: n.midi, cents: n.cents, freq: p.freq }) }
        an.getFloatFrequencyData(fd)
        setPoly(polyCheck(fd, m.ctx!.sampleRate, an.fftSize, notes, a4))
      }
      loop()
    } catch (e: any) { setErr(e.message || t('Microphone permission denied')) }
  }
  const stop = () => { cancelAnimationFrame(raf.current); mic.current?.stop(); mic.current = null; setOn(false) }
  useEffect(() => () => stop(), [])
  const ok = !!mono && Math.abs(mono.cents) < 5
  const target = mono ? notes.reduce((b, n) => (Math.abs(n - mono.midi) < Math.abs(b - mono.midi) ? n : b), notes[0] ?? 0) : -1
  return (
    <div className="n-page tn">
      <div className="n-top"><a className="n-iconbtn btn" href="#/tools" aria-label={t('Back')}><I.back /></a><h1>{t('Tuner')}</h1></div>
      <div className="n-seg" style={{ marginBottom: 8 }}>{['guitar', 'bass', 'piano'].map((i) => <button key={i} className={inst === i ? 'on acc' : ''} onClick={() => { setInst(i); if (i !== 'piano') set({ tuning: Object.keys(tunings[i] || { standard: '' })[0] }); else setMode('mono') }}>{t(i[0].toUpperCase() + i.slice(1))}</button>)}</div>
      {!chromatic ? <select className="n-input" style={{ marginBottom: 6 }} value={tuning} onChange={(e) => set({ tuning: e.target.value })}>{Object.keys(tunings[inst] || { standard: '' }).map((x) => <option key={x} value={x}>{t('Tuning')}: {x}</option>)}</select>
        : <p className="n-small n-muted" style={{ margin: '4px 2px 6px' }}>{t('Play any key or note — the tuner shows which note it is and how far it is from perfect. Also works for voice, violin, oud and keyboards.')}</p>}
      {mode === 'mono' ? <>
        <PickDial cents={mono?.cents ?? null} ok={ok} note={mono?.note || '–'} />
        <div className="tn-read">{mono ? `${mono.cents > 0 ? '+' : ''}${mono.cents} ${t('cents')} · ${mono.freq.toFixed(1)} Hz` : on ? t('Play one string') : t('Tap Start, then play one string')}</div>
        {chromatic ? <div className="tn-strings">{mono ? <span className={ok ? 'ok' : 'on'}>{noteName(mono.midi)}{ok && ' ✓'}</span> : <span>–</span>}</div> : <div className="tn-strings">{notes.map((n, i) => <span key={i} className={n === target ? (ok ? 'ok' : 'on') : ''}>{noteName(n).replace(/-?\d+$/, '')}{n === target && ok && ' ✓'}</span>)}</div>}
      </> : <div className="tn-poly">{poly.map((s, i) => {
        const good = s.cents !== null && Math.abs(s.cents) < 5
        return <div key={i} className="row"><b>{noteName(s.midi).replace(/-?\d+$/, '')}</b>
          <div className="bar"><i style={{ left: `${50 + Math.max(-50, Math.min(50, s.cents ?? 0))}%`, opacity: s.cents === null ? 0.15 : 1, background: good ? '#FFB547' : '#E8ECF5' }} /><u /></div>
          <span className={good ? 'ok' : 'n-muted'}>{s.cents === null ? t('not heard') : good ? '✓' : `${s.cents > 0 ? '+' : ''}${s.cents}¢`}</span></div>
      })}<p className="n-small n-muted">{t('Strum all open strings and let them ring.')}</p></div>}
      {!chromatic && <div className="n-seg" style={{ margin: '12px 0' }}><button className={mode === 'mono' ? 'on acc' : ''} onClick={() => setMode('mono')}>{t('One string')}</button><button className={mode === 'poly' ? 'on acc' : ''} onClick={() => setMode('poly')}>{t('All strings')}</button></div>}
      <button className="primary n-btn block" onClick={on ? stop : start}>{on ? t('Stop') : <><I.mic style={{ width: 18 }} /> {t('Start')}</>}</button>
      {err && <div className="n-err">{err}</div>}
      <button className="n-btn ghost block" style={{ marginTop: 10 }} onClick={() => setRefOpen(!refOpen)}>{t('Reference pitch')}: A = {a4} Hz {a4 === 440 ? `(${t('standard')})` : ''} {refOpen ? '▴' : '▾'}</button>
      {refOpen && <div className="card" style={{ marginTop: 6 }}>
        <p className="n-small n-muted" style={{ marginTop: 0 }}>{t('Almost everyone tunes to A = 440 Hz. Change it only if your band or a recording is tuned slightly higher or lower (for example 432 or 442).')}</p>
        <div className="ex-step"><button onClick={() => set({ a4: Math.max(415, a4 - 1) })}>−</button><span>A = {a4} Hz</span><button onClick={() => set({ a4: Math.min(466, a4 + 1) })}>+</button></div>
        {a4 !== 440 && <button className="n-btn block" style={{ marginTop: 8 }} onClick={() => set({ a4: 440 })}>{t('Back to 440 Hz')}</button>}
      </div>}
    </div>
  )
}

/** Listen: 1) play an instrument or sing  2) which instrument to write the chords for  3) listen. */
export function ListenPage({ mode: m0 }: { mode?: string }) {
  const st = useSettings()
  const first = m0 === 'voice' || m0 === 'record' ? 'sing' : m0 === 'chords' ? 'play' : ''
  const [src, setSrc] = useState<'' | 'play' | 'sing'>(first as any)
  const [step, setStep] = useState<1 | 2 | 3>(first ? 2 : 1)
  const saved = (['guitar', 'piano', 'bass'].includes(st.listenInst || '') ? st.listenInst : ['guitar', 'piano', 'bass'].includes(st.instrument) ? st.instrument : 'guitar') as Inst
  const [inst, setInst] = useState<Inst>(saved)
  const [rec, setRec] = useState(m0 === 'record')
  const back = () => (step === 3 ? setStep(2) : step === 2 ? setStep(1) : history.back())
  const DESC: Partial<Record<Inst, string>> = { guitar: 'Chord boxes, capo and strumming', piano: "The chord's keys, with fingers", bass: 'Root notes for every chord' }
  return (
    <div className="n-page">
      <div className="n-top">{step > 1 && <button className="n-iconbtn" onClick={back} aria-label={t('Back')}><I.back /></button>}
        <h1>{t('Listen')}</h1>
        {step === 3 && <span className="n-grow" />}{step === 3 && <span className="n-badge acc">{src === 'sing' ? t('Singing') : t('Playing')} · {t(INST_NAME[inst])}</span>}</div>
      {step === 1 && <>
        <div className="n-small n-muted" style={{ margin: '4px 2px 6px' }}>{t('Step {n} of {of}', { n: 1, of: 2 })}</div>
        <h2 className="lst-h">{t('How should we find the chords?')}</h2>
        <button className={'n-choice' + (src === 'play' ? ' on' : '')} onClick={() => { setSrc('play'); setStep(2) }}>
          <span className="ic" style={{ background: '#FFB547' }}><I.logo style={{ width: 30, height: 32 }} /></span>
          <span className="n-grow"><b>{t('Play an instrument')}</b><span>{t('Live chords as you play guitar, piano or anything')}</span></span><span className="hm-arr">›</span>
        </button>
        <button className={'n-choice' + (src === 'sing' ? ' on' : '')} onClick={() => { setSrc('sing'); setStep(2) }}>
          <span className="ic"><I.mic style={{ width: 30, height: 30, color: '#7DD3FC' }} /></span>
          <span className="n-grow"><b>{t('Sing or hum')}</b><span>{t('Chords that fit your melody')}</span></span><span className="hm-arr">›</span>
        </button>
      </>}
      {step === 2 && <>
        <div className="n-small n-muted" style={{ margin: '4px 2px 6px' }}>{t('Step {n} of {of}', { n: 2, of: 2 })}</div>
        <h2 className="lst-h">{t('Write the chords for')}</h2>
        {(['guitar', 'piano', 'bass'] as Inst[]).map((i) => (
          <button key={i} className={'n-choice' + (inst === i ? ' on' : '')} onClick={() => setInst(i)}>
            <span className="ic" style={{ height: 64 }}><InstIcon inst={i} size={i === 'piano' ? 46 : 54} /></span>
            <span className="n-grow"><b>{t(INST_NAME[i])}</b><span>{t(DESC[i] || "")}</span></span><i className="tick" />
          </button>))}
        {src === 'sing' && <label className="n-toggle"><span className="n-grow">{t('Record a melody instead')}<div className="n-small n-muted">{t('Sing over a click, then get a full chord chart')}</div></span><button className={'n-switch' + (rec ? ' on' : '')} onClick={() => setRec(!rec)} /></label>}
        <div style={{ marginTop: 16 }}><StartBtn label={t('Start listening')} onClick={() => { st.set({ listenInst: inst }); setStep(3) }} /></div>
        <p className="n-small n-muted" style={{ textAlign: 'center' }}>{t('Remembered for next time')}</p>
      </>}
      {step === 3 && (src === 'play' ? <LivePage2 key={'c' + inst} embedded inst={inst} /> : rec ? <RecordSing key="r" /> : <LiveSing key="v" inst={inst as "guitar" | "piano" | "bass"} />)}
    </div>
  )
}
