import { useEffect, useRef, useState } from 'react'
import { t } from '../i18n'
import { I } from '../ui/icons'

const SIGS: [string, number, number][] = [['2/4', 2, 4], ['3/4', 3, 4], ['4/4', 4, 4], ['6/8', 6, 8], ['5/4', 5, 4], ['7/8', 7, 8], ['12/8', 12, 8]]
const SUBS: [string, number][] = [['♩', 1], ['♪♪', 2], ['3 ♪', 3], ['♬', 4]]
const SOUNDS = ['Dry wood', 'Round wood', 'Wood', 'Cowbell', 'Tambourine', 'Rim'] as const
const FILE: Record<string, string> = { 'Dry wood': 'dry', 'Round wood': 'round', Wood: 'wood', Cowbell: 'cowbell', Tambourine: 'tamb', Rim: 'rim' }
const buffers: Record<string, AudioBuffer> = {}
async function loadSound(c: AudioContext, name: string) {
  const f = FILE[name]
  if (!f) return
  for (const k of [f, f + '-accent']) {
    if (buffers[k]) continue
    const r = await fetch(`/metronome/${k}.wav`)
    buffers[k] = await c.decodeAudioData(await r.arrayBuffer())
  }
}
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
  const [sound, setSound] = useState<typeof SOUNDS[number]>(SOUNDS.includes(saved.sound) ? saved.sound : 'Dry wood')
  const [typing, setTyping] = useState(false)
  const [tapN, setTapN] = useState(0)
  const [flash, setFlash] = useState(false)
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
    const snd = st.current.sound
    const g = c.createGain()
    g.gain.value = kind === 'accent' ? 1 : kind === 'normal' ? 0.7 : 0.38
    g.connect(c.destination)
    const f = FILE[snd]
    const buf = f && (kind === 'accent' ? buffers[f + '-accent'] : buffers[f])
    if (buf) { const src = c.createBufferSource(); src.buffer = buf; src.connect(g); src.start(when); return }
    const o = c.createOscillator(), e = c.createGain()
    o.type = 'sine'; o.frequency.value = kind === 'accent' ? 1760 : kind === 'normal' ? 1320 : 990
    e.gain.setValueAtTime(0, when); e.gain.linearRampToValueAtTime(0.6, when + 0.003); e.gain.exponentialRampToValueAtTime(0.001, when + 0.08)
    o.connect(e).connect(g); o.start(when); o.stop(when + 0.1)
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
  const audio = async () => {
    ctx.current = ctx.current || new AudioContext({ latencyHint: 'interactive' })
    await ctx.current.resume()
    await loadSound(ctx.current, st.current.sound).catch(() => {})
    return ctx.current
  }
  const start = async (at?: number) => {
    const c = await audio()
    clearInterval(timer.current)
    nextT.current = at ?? c.currentTime + 0.05; idx.current = 0
    timer.current = setInterval(schedule, 25)
    setOn(true)
  }
  const stop = () => { clearInterval(timer.current); setOn(false); setBeat(-1) }
  useEffect(() => () => { clearInterval(timer.current); ctx.current?.close() }, [])
  // keep the beat counter in step with a changed signature
  useEffect(() => { idx.current = 0 }, [sig, sub])
  const tap = async () => {
    const now = performance.now()
    if (taps.current.length && now - taps.current[taps.current.length - 1] > 2500) taps.current = []
    taps.current.push(now)
    setTapN(taps.current.length); setFlash(true); setTimeout(() => setFlash(false), 90)
    const c = await audio()
    if (!on) click(c.currentTime + 0.005, taps.current.length === 1 ? 'accent' : 'normal')
    if (taps.current.length >= 2) {
      const d = taps.current.slice(-7)
      const gaps = d.slice(1).map((x, i) => x - d[i]).sort((x, y) => x - y)
      const med = gaps[Math.floor(gaps.length / 2)]
      const good = gaps.filter((g) => Math.abs(g - med) < med * 0.25)
      const avg = good.reduce((sum, x) => sum + x, 0) / good.length
      const nb = Math.max(30, Math.min(300, Math.round(60000 / avg)))
      setBpm(nb); st.current.bpm = nb
      if (taps.current.length === 4 && !on) start(c.currentTime + avg / 1000)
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
        <div className="n-mring-wrap">{typing
          ? <input className="n-mbpm n-mbpm-in" type="number" inputMode="numeric" autoFocus defaultValue={bpm} min={30} max={300} style={{ width: 190, minWidth: 190, padding: "2px 8px" }}
              onBlur={(e) => { set(+e.target.value || bpm); setTyping(false) }} onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }} />
          : <button className={'n-mring' + (flash ? ' hit' : '') + (on ? ' playing' : '')} aria-label={t('Tap tempo')}
              onContextMenu={(e) => e.preventDefault()}
              onPointerDown={(e) => { e.preventDefault(); tap(); const h = setTimeout(() => { taps.current = []; setTapN(0); setTyping(true) }, 650); const up = () => { clearTimeout(h); window.removeEventListener('pointerup', up) }; window.addEventListener('pointerup', up) }}>
              <span className="n-mbpm">{bpm}</span>
              <span className="n-mring-sub">BPM · {tempoName(bpm)}</span>
              <span className="n-mring-hint"><I.hand style={{ width: 16 }} />{tapN > 0 && tapN < 4 && !on ? `${tapN} / 4` : on ? t('tap to adjust') : t('tap the beat')}</span>
            </button>}
          <div className="n-mring-dots">{[0, 1, 2, 3].map((i) => <i key={i} className={i < Math.min(tapN, 4) ? 'on' : ''} />)}</div>
        </div>
        <button className="n-mstep" onClick={() => set(bpm + 1)} aria-label="+1">+</button>
      </div>
      <input type="range" min={30} max={300} value={bpm} onChange={(e) => set(+e.target.value)} style={{ width: '100%', margin: '12px 0' }} />
      <p className="n-small n-muted" style={{ textAlign: 'center', margin: '0 0 4px' }}>{t('Tap the circle 4 times to set the tempo · hold it to type a number')}</p>
      <div className="n-h2">{t('Time signature')}</div>
      <div className="n-row" style={{ gap: 6 }}>
        {SIGS.slice(0, more ? 7 : 4).map(([n], i) => <button key={n} className={'n-chipbtn' + (sig === i ? ' on' : '')} style={{ flex: 1 }} onClick={() => { setSig(i); setAcc([]) }}>{n}</button>)}
        {!more && <button className="n-chipbtn" onClick={() => setMore(true)}>{t('more')}</button>}
      </div>
      <div className="n-h2">{t('Sound')}</div>
      <div className="n-msounds">{SOUNDS.map((x) => <button key={x} className={'n-chipbtn' + (sound === x ? ' on' : '')} onClick={async () => { setSound(x); st.current.sound = x; const c = await audio(); await loadSound(c, x).catch(() => {}); click(c.currentTime + 0.01, 'accent') }}>{t(x)}</button>)}</div>
      <div className="n-h2">{t('Each beat')}</div>
      <div className="n-row" style={{ gap: 6 }}>{SUBS.map(([n], i) => <button key={n} className={'n-chipbtn' + (sub === i ? ' on' : '')} style={{ flex: 1 }} onClick={() => setSub(i)}>{n}</button>)}</div>
      <div className="n-row" style={{ gap: 8, marginTop: 18 }}>
        <button className="primary n-btn" style={{ flex: 1, height: 54, fontSize: 17 }} onClick={() => (on ? stop() : start())}>{on ? <><I.pausef style={{ width: 20 }} /> {t('Stop')}</> : <><I.playf style={{ width: 20 }} /> {t('Start')}</>}</button>
      </div>
    </div>
  )
}
