import { useEffect, useRef, useState } from 'react'
import { t } from '../i18n'
import { I } from '../ui/icons'
import { audio as appAudio, master } from '../audio/sampler'

// One sound only: Dry wood (4/4, accent on beat 1).
const buffers: Record<string, AudioBuffer> = {}
async function loadDry(c: BaseAudioContext) {
  for (const k of ['dry', 'dry-accent']) {
    if (buffers[k]) continue
    const r = await fetch(`/metronome/${k}.wav`)
    buffers[k] = await c.decodeAudioData(await r.arrayBuffer())
  }
}
function tick(c: AudioContext, when: number, accent: boolean, vol = 1) {
  const g = c.createGain()
  g.gain.value = (accent ? 1 : 0.7) * vol
  g.connect(master())
  const buf = buffers[accent ? 'dry-accent' : 'dry']
  if (!buf) return
  const src = c.createBufferSource(); src.buffer = buf; src.connect(g); src.start(when)
}

/** A Dry-wood click on the shared audio clock. Used by the Metronome page and inside Piano / Guitar. */
export function useClick(onBeat?: (beat: number) => void) {
  const [on, setOn] = useState(false)
  const bpmRef = useRef(96)
  const timer = useRef<any>(null)
  const nextT = useRef(0), idx = useRef(0)
  const beatCb = useRef(onBeat); beatCb.current = onBeat
  const start = async (bpm?: number, at?: number) => {
    if (bpm) bpmRef.current = bpm
    const c = appAudio(); await c.resume(); await loadDry(c).catch(() => {})
    clearInterval(timer.current)
    nextT.current = at ?? c.currentTime + 0.05; idx.current = 0
    timer.current = setInterval(() => {
      while (nextT.current < c.currentTime + 0.12) {
        const b = idx.current % 4, at2 = nextT.current
        tick(c, at2, b === 0)
        if (beatCb.current) setTimeout(() => beatCb.current?.(b), Math.max(0, (at2 - c.currentTime) * 1000))
        nextT.current += 60 / bpmRef.current
        idx.current++
      }
    }, 25)
    setOn(true)
  }
  const stop = () => { clearInterval(timer.current); setOn(false); beatCb.current?.(-1) }
  const setBpm = (b: number) => { bpmRef.current = b }
  useEffect(() => () => clearInterval(timer.current), [])
  return { on, start, stop, setBpm }
}

const LS = 'chordlab.metronome'

export function MetronomePage() {
  const saved = (() => { try { return JSON.parse(localStorage.getItem(LS) || '{}') } catch { return {} } })()
  const [bpm, setBpmS] = useState<number>(saved.bpm || 96)
  const [typing, setTyping] = useState(false)
  const [tapN, setTapN] = useState(0)
  const [flash, setFlash] = useState(false)
  const [beat, setBeat] = useState(-1)
  const taps = useRef<number[]>([])
  const clk = useClick(setBeat)
  useEffect(() => { localStorage.setItem(LS, JSON.stringify({ bpm })) }, [bpm])
  const set = (v: number) => { const b = Math.max(30, Math.min(300, Math.round(v))); setBpmS(b); clk.setBpm(b) }

  const tap = async () => {
    const now = performance.now()
    if (taps.current.length && now - taps.current[taps.current.length - 1] > 2500) taps.current = []
    taps.current.push(now)
    setTapN(taps.current.length); setFlash(true); setTimeout(() => setFlash(false), 90)
    const c = appAudio(); await c.resume(); await loadDry(c).catch(() => {})
    if (!clk.on) tick(c, c.currentTime + 0.005, taps.current.length === 1)
    if (taps.current.length >= 2) {
      const d = taps.current.slice(-7)
      const gaps = d.slice(1).map((x, i) => x - d[i]).sort((x, y) => x - y)
      const med = gaps[Math.floor(gaps.length / 2)]
      const good = gaps.filter((g) => Math.abs(g - med) < med * 0.25)
      const avg = good.reduce((sum, x) => sum + x, 0) / good.length
      const nb = Math.max(30, Math.min(300, Math.round(60000 / avg)))
      set(nb)
      if (taps.current.length === 4 && !clk.on) clk.start(nb, c.currentTime + avg / 1000)
    }
  }
  return (
    <div className="n-page mt-page">
      <div className="n-top"><button className="n-iconbtn" onClick={() => history.back()} aria-label={t('Back')}><I.back /></button><h1>{t('Metronome')}</h1></div>
      <div className="n-mbeats">
        {[0, 1, 2, 3].map((i) => (
          <span key={i} className={'n-mbeat ' + (i === 0 ? 'accent' : 'normal') + (beat === i ? ' now' : '')}>
            <svg viewBox="0 0 150 166"><path d="M75 162C40 132 6 92 6 50 6 20 36 4 75 4s69 16 69 46c0 42-34 82-69 112z" /></svg>
            <span>{i + 1}</span>
          </span>))}
      </div>
      <div className="n-row" style={{ justifyContent: 'space-between', margin: '22px 4px 4px' }}>
        <button className="n-mstep" onClick={() => set(bpm - 1)} aria-label="−1">−</button>
        <div className="n-mring-wrap">{typing
          ? <input className="n-mbpm n-mbpm-in" type="number" inputMode="numeric" autoFocus defaultValue={bpm} min={30} max={300} style={{ width: 190, minWidth: 190, padding: '2px 8px' }}
              onBlur={(e) => { set(+e.target.value || bpm); setTyping(false) }} onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }} />
          : <button className={'n-mring' + (flash ? ' hit' : '') + (clk.on ? ' playing' : '')} aria-label={t('Tap tempo')}
              onContextMenu={(e) => e.preventDefault()}
              onPointerDown={(e) => { e.preventDefault(); tap(); const h = setTimeout(() => { taps.current = []; setTapN(0); setTyping(true) }, 650); const up = () => { clearTimeout(h); window.removeEventListener('pointerup', up) }; window.addEventListener('pointerup', up) }}>
              <span className="n-mbpm">{bpm}</span>
              <span className="n-mring-sub">BPM</span>
              <span className="n-mring-hint"><I.hand style={{ width: 16 }} />{tapN > 0 && tapN < 4 && !clk.on ? `${tapN} / 4` : clk.on ? t('tap to adjust') : t('tap the beat')}</span>
            </button>}
          <div className="n-mring-dots">{[0, 1, 2, 3].map((i) => <i key={i} className={i < Math.min(tapN, 4) ? 'on' : ''} />)}</div>
        </div>
        <button className="n-mstep" onClick={() => set(bpm + 1)} aria-label="+1">+</button>
      </div>
      <p className="n-small n-muted" style={{ textAlign: 'center', margin: '14px 0 4px' }}>{t('Tap the circle 4 times to set the tempo · hold it to type a number')}</p>
      <div className="mt-foot">
        <button className="n-start" onClick={() => (clk.on ? clk.stop() : clk.start(bpm))}><span>{clk.on ? t('Stop') : t('Start')}</span><span className="arr">{clk.on ? <I.pausef /> : <I.playf />}</span></button>
      </div>
    </div>
  )
}
