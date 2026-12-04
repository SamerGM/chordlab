import { useEffect, useRef, useState } from 'react'
import { t } from '../i18n'
import { I } from '../ui/icons'

const SIGS: [string, number, number][] = [['2/4', 2, 4], ['3/4', 3, 4], ['4/4', 4, 4], ['6/8', 6, 8], ['5/4', 5, 4], ['7/8', 7, 8], ['12/8', 12, 8]]
const SUBS: [string, number][] = [['♩', 1], ['♪♪', 2], ['3 ♪', 3], ['♬', 4]]
const SOUNDS = ['Wood', 'Click', 'Beep', 'Cowbell'] as const
type Accent = 'accent' | 'normal' | 'mute'

function tempoName(b: number) {
  return b < 60 ? 'Largo' : b < 76 ? 'Adagio' : b < 108 ? 'Andante' : b < 120 ? 'Moderato' : b < 168 ? 'Allegro' : 'Presto'
}
const LS = 'chordlab.metronome'

export function MetronomePage() {
  const saved = (() => { try { return JSON.parse(localStorage.getItem(LS) || '{}') } catch { return {} } })()
  const [bpm, setBpm] = useState<number>(saved.bpm || 96)
  const [sig, setSig] = useState<number>(saved.sig ?? 2)
  const [sub, setSub] = useState<number>(saved.sub ?? 0)
  const [sound, setSound] = useState<typeof SOUNDS[number]>(saved.sound || 'Wood')
  const [acc, setAcc] = useState<Accent[]>(saved.acc || [])
  const [on, setOn] = useState(false)
  const [beat, setBeat] = useState(-1)
  const [more, setMore] = useState(false)
  const taps = useRef<number[]>([])
  const ctx = useRef<AudioContext | null>(null)
  const timer = useRef<any>(null)
  const nextT = useRef(0), idx = useRef(0)
  const beats = SIGS[sig][1]
  const accents: Accent[] = Array.from({ length: beats }, (_, i) => acc[i] || (i === 0 ? 'accent' : 'normal'))
  const st = useRef({ bpm, beats, subN: SUBS[sub][1], accents, sound })
  st.current = { bpm, beats, subN: SUBS[sub][1], accents, sound }
  useEffect(() => { localStorage.setItem(LS, JSON.stringify({ bpm, sig, sub, sound, acc })) }, [bpm, sig, sub, sound, acc])

  const click = (when: number, kind: 'accent' | 'normal' | 'sub') => {
    const c = ctx.current!
    const o = c.createOscillator(), g = c.createGain()
    const s = st.current.sound
    const f = { Wood: [1600, 1150, 900], Click: [2600, 2000, 1500], Beep: [1320, 880, 660], Cowbell: [800, 560, 540] }[s]
    o.type = s === 'Beep' ? 'sine' : s === 'Cowbell' ? 'square' : 'triangle'
    o.frequency.value = kind === 'accent' ? f[0] : kind === 'normal' ? f[1] : f[2]
    const v = kind === 'accent' ? 0.9 : kind === 'normal' ? 0.6 : 0.3
    g.gain.setValueAtTime(0, when); g.gain.linearRampToValueAtTime(v, when + 0.002); g.gain.exponentialRampToValueAtTime(0.001, when + (s === 'Cowbell' ? 0.12 : 0.05))
    o.connect(g).connect(c.destination); o.start(when); o.stop(when + 0.15)
  }
  const schedule = () => {
    const c = ctx.current!
    while (nextT.current < c.currentTime + 0.12) {
      const { bpm: b, beats: n, subN, accents: a } = st.current
      const step = idx.current, bi = Math.floor(step / subN) % n, si = step % subN
      const kind = si ? 'sub' : a[bi] === 'accent' ? 'accent' : 'normal'
      if (!(si === 0 && a[bi] === 'mute')) click(nextT.current, kind)
      if (si === 0) { const at = nextT.current; setTimeout(() => setBeat(bi), Math.max(0, (at - c.currentTime) * 1000)) }
      nextT.current += 60 / b / subN
      idx.current++
    }
  }
  const start = async () => {
    ctx.current = ctx.current || new AudioContext()
    await ctx.current.resume()
    nextT.current = ctx.current.currentTime + 0.05; idx.current = 0
    timer.current = setInterval(schedule, 25)
    setOn(true)
  }
  const stop = () => { clearInterval(timer.current); setOn(false); setBeat(-1) }
  useEffect(() => () => { clearInterval(timer.current); ctx.current?.close() }, [])
  // keep the beat counter in step with a changed signature
  useEffect(() => { idx.current = 0 }, [sig, sub])
  const tap = () => {
    const now = performance.now()
    if (taps.current.length && now - taps.current[taps.current.length - 1] > 2000) taps.current = []
    taps.current.push(now)
    if (taps.current.length >= 2) {
      const d = taps.current.slice(-8)
      const gaps = d.slice(1).map((x, i) => x - d[i])
      setBpm(Math.max(30, Math.min(300, Math.round(60000 / (gaps.reduce((s, x) => s + x, 0) / gaps.length)))))
    }
  }
  const cycle = (i: number) => { const a = [...accents]; a[i] = a[i] === 'accent' ? 'normal' : a[i] === 'normal' ? 'mute' : 'accent'; setAcc(a) }
  const set = (v: number) => setBpm(Math.max(30, Math.min(300, Math.round(v))))
  return (
    <div className="n-page">
      <div className="n-top"><button className="n-iconbtn" onClick={() => history.back()} aria-label={t('Back')}><I.back /></button><h1>{t('Metronome')}</h1></div>
      <div className="n-mbeats" style={{ flexWrap: beats > 6 ? 'wrap' : 'nowrap' }}>
        {accents.map((a, i) => (
          <button key={i} className={'n-mbeat ' + a + (beat === i ? ' now' : '')} onClick={() => cycle(i)} aria-label={t('Beat {n}', { n: i + 1 })}>
            <svg viewBox="0 0 150 166"><path d="M75 162C40 132 6 92 6 50 6 20 36 4 75 4s69 16 69 46c0 42-34 82-69 112z" /></svg>
            <span>{a === 'mute' ? '·' : i + 1}</span>
          </button>))}
      </div>
      <p className="n-small n-muted" style={{ textAlign: 'center', margin: '4px 0 0' }}>{t('Tap a beat to accent or mute it')}</p>
      <div className="n-row" style={{ justifyContent: 'space-between', margin: '18px 4px 4px' }}>
        <button className="n-mstep" onClick={() => set(bpm - 1)} aria-label="−1">−</button>
        <div style={{ textAlign: 'center' }}><div className="n-mbpm">{bpm}</div><div style={{ color: 'var(--accent)', fontSize: 14 }}>BPM · {tempoName(bpm)}</div></div>
        <button className="n-mstep" onClick={() => set(bpm + 1)} aria-label="+1">+</button>
      </div>
      <input type="range" min={30} max={300} value={bpm} onChange={(e) => set(+e.target.value)} style={{ width: '100%', margin: '12px 0' }} />
      <button className="n-tap" onClick={tap}><I.hand style={{ width: 24 }} />{t('TAP TEMPO')}<small>{t('tap 4+ times')}</small></button>
      <div className="n-h2">{t('Time signature')}</div>
      <div className="n-row" style={{ gap: 6 }}>
        {SIGS.slice(0, more ? 7 : 4).map(([n], i) => <button key={n} className={'n-chipbtn' + (sig === i ? ' on' : '')} style={{ flex: 1 }} onClick={() => { setSig(i); setAcc([]) }}>{n}</button>)}
        {!more && <button className="n-chipbtn" onClick={() => setMore(true)}>{t('more')}</button>}
      </div>
      <div className="n-h2">{t('Each beat')}</div>
      <div className="n-row" style={{ gap: 6 }}>{SUBS.map(([n], i) => <button key={n} className={'n-chipbtn' + (sub === i ? ' on' : '')} style={{ flex: 1 }} onClick={() => setSub(i)}>{n}</button>)}</div>
      <div className="n-row" style={{ gap: 8, marginTop: 18 }}>
        <select value={sound} onChange={(e) => setSound(e.target.value as any)} style={{ flex: 1, height: 52 }}>{SOUNDS.map((x) => <option key={x} value={x}>{t('Sound')}: {t(x)}</option>)}</select>
        <button className="primary n-btn" style={{ flex: 1.2, height: 52, fontSize: 17 }} onClick={on ? stop : start}>{on ? <><I.pausef style={{ width: 20 }} /> {t('Stop')}</> : <><I.playf style={{ width: 20 }} /> {t('Start')}</>}</button>
      </div>
    </div>
  )
}
