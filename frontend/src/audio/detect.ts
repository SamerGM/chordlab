// Real-time chord detection from the microphone (browser-side): FFT -> chroma -> template matching.
import { label, QUALITIES } from '../chords'

const LIVE_QUALITIES = ['maj', 'min', '7', 'maj7', 'min7', 'sus2', 'sus4', 'dim', 'aug', 'hdim7', 'dim7', 'maj6', 'min6', 'add9', '9', 'min9', 'maj9']

interface Template { root: number; quality: string; vec: Float32Array; size: number }
const TEMPLATES: Template[] = []
for (let r = 0; r < 12; r++) {
  for (const q of LIVE_QUALITIES) {
    const v = new Float32Array(12)
    QUALITIES[q][0].forEach((iv, i) => { v[(r + iv) % 12] = i === 0 ? 1 : i === 1 ? 0.9 : i === 2 ? 0.75 : 0.8 })
    TEMPLATES.push({ root: r, quality: q, vec: normalize(v), size: QUALITIES[q][0].length })
  }
}

function normalize(v: Float32Array) {
  let n = 0
  for (const x of v) n += x * x
  n = Math.sqrt(n) || 1
  return v.map((x) => x / n) as Float32Array
}

/** chord types allowed for each chord level: fewer choices = far fewer wrong guesses */
export const LEVEL_QUALITIES: Record<string, string[]> = {
  beginner: ['maj', 'min'],
  intermediate: ['maj', 'min', '7', 'maj7', 'min7', 'sus2', 'sus4', 'add9'],
  advanced: LIVE_QUALITIES,
}
const PCN = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']

export function matchPcs(chroma: Float32Array, bass: number | null, allowed?: string[], keyPcs?: number[] | null): { label: string; score: number } {
  const c = normalize(chroma)
  let best = { label: 'N', score: 0 }
  for (const t of TEMPLATES) {
    if (allowed && !allowed.includes(t.quality)) continue
    let s = 0
    for (let i = 0; i < 12; i++) s += c[i] * t.vec[i]
    s -= (t.size - 3) * 0.025
    if (bass !== null && bass === t.root) s += 0.04
    // key lock: chords whose notes are all in the song's key get a small push
    if (keyPcs && QUALITIES[t.quality][0].every((iv) => keyPcs.includes((t.root + iv) % 12))) s += 0.035
    if (s > best.score) best = { label: label({ root: t.root, quality: t.quality, bass: null }), score: s }
  }
  if (bass !== null && best.label !== 'N') {
    const root = TEMPLATES.find((t) => label({ root: t.root, quality: t.quality, bass: null }) === best.label)!.root
    if (bass !== root && chroma[bass] > 0.2 && (!allowed || allowed !== LEVEL_QUALITIES.beginner)) best.label += '/' + PCN[bass]
  }
  return best
}

export interface LiveResult { label: string; confidence: number; chroma: number[]; bass: number | null; level: number }

export class LiveChordDetector {
  private ctx?: AudioContext
  private stream?: MediaStream
  private an?: AnalyserNode
  private ema = new Float32Array(12)
  private candidate = 'N'
  private streak = 0
  private current = 'N'
  private curScore = 0
  private since = 0
  private raf = 0
  a4 = 440
  /** chord types to look for (from the chord level) */
  allowed: string[] = LIVE_QUALITIES
  /** pitch classes of the key, once it is known (from the chords heard) */
  keyPcs: number[] | null = null
  /** a new chord must be heard this long before it replaces the current one (about one beat) */
  holdMs = 420
  onResult: (r: LiveResult) => void = () => {}

  async start(deviceId?: string) {
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: { deviceId, echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    })
    this.ctx = new AudioContext()
    const src = this.ctx.createMediaStreamSource(this.stream)
    this.an = this.ctx.createAnalyser()
    this.an.fftSize = 16384
    this.an.smoothingTimeConstant = 0.5
    src.connect(this.an)
    const spec = new Float32Array(this.an.frequencyBinCount)
    const binHz = this.ctx.sampleRate / this.an.fftSize
    let last = 0
    const tick = (ts: number) => {
      this.raf = requestAnimationFrame(tick)
      if (ts - last < 90) return
      last = ts
      this.an!.getFloatFrequencyData(spec)
      const chroma = new Float32Array(12)
      let level = 0, bassBin = -1, bassMag = 0, maxMag = 0
      for (let i = Math.floor(55 / binHz); i < Math.min(spec.length, 2100 / binHz); i++) {
        const mag = Math.pow(10, spec[i] / 20)
        if (mag > maxMag) maxMag = mag
      }
      for (let i = Math.floor(55 / binHz); i < Math.min(spec.length, 2100 / binHz); i++) {
        const mag = Math.pow(10, spec[i] / 20)
        level += mag
        // local peaks only, to reduce smearing between neighbouring semitones
        if (mag < 0.08 * maxMag || spec[i] < spec[i - 1] || spec[i] < spec[i + 1]) continue
        const f = i * binHz
        const midi = 69 + 12 * Math.log2(f / this.a4)
        const pc = ((Math.round(midi) % 12) + 12) % 12
        const w = mag * mag * (f < 300 ? 1.2 : 1)
        chroma[pc] += w
        if (f < 260 && bassBin < 0 && mag > 0.35 * maxMag) { bassBin = i; bassMag = mag }
      }
      const total = chroma.reduce((a, b) => a + b, 0)
      for (let k = 0; k < 12; k++) this.ema[k] = this.ema[k] * 0.55 + (total ? chroma[k] / total : 0) * 0.45
      const bass = bassBin >= 0 ? ((Math.round(69 + 12 * Math.log2((bassBin * binHz) / this.a4)) % 12) + 12) % 12 : null
      const silent = maxMag < 1e-3
      const m = silent ? { label: 'N', score: 0 } : matchPcs(this.ema, bass, this.allowed, this.keyPcs)
      if (m.label === this.candidate) this.streak++
      else { this.candidate = m.label; this.streak = 1; this.since = ts }
      // change only when the new chord is steady for ~a beat and clearly better than holding the old one
      if (m.label === this.current) this.curScore = m.score
      else this.curScore *= 0.93 // the old chord fades while it is not heard
      if (m.label !== this.current && this.candidate === m.label && (ts - this.since >= this.holdMs && m.score > 0.6 && m.score > this.curScore * 0.97)) { this.current = m.label; this.curScore = m.score }
      if (silent) this.current = 'N'
      void bassMag
      this.onResult({ label: this.current, confidence: m.score, chroma: Array.from(this.ema), bass, level })
    }
    this.raf = requestAnimationFrame(tick)
  }

  stop() {
    cancelAnimationFrame(this.raf)
    this.stream?.getTracks().forEach((t) => t.stop())
    this.ctx?.close()
  }
}
