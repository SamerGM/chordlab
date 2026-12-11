import { anyFetch } from '../engine/client'
// Multi-stem player: per-stem gain/mute/solo -> SoundTouch (tempo + pitch, in sync) -> output.
// Bar-snapped looping and a beat-synchronous metronome with count-in.
import { SimpleFilter, SoundTouch } from 'soundtouchjs'

export interface Track { name: string; buffer: AudioBuffer; gain: number; mute: boolean; solo: boolean; mono: boolean }

const BUF = 4096

/** Zero-delay protection for the play instruments: a gentle curve that rounds off peaks instead of clipping
 *  (a compressor needs ~6 ms look-ahead, which you feel on a drum pad). */
export function softClip(c: BaseAudioContext): AudioNode {
  const w = c.createWaveShaper(), n = 2048, curve = new Float32Array(n)
  for (let i = 0; i < n; i++) { const x = (i / (n - 1)) * 2 - 1; curve[i] = Math.abs(x) < 0.7 ? x : Math.sign(x) * (0.7 + 0.3 * Math.tanh((Math.abs(x) - 0.7) / 0.3)) }
  w.curve = curve; w.oversample = 'none'
  w.connect(c.destination)
  return w
}

/** A brick-wall style limiter: keeps peaks under 0 dBFS so speakers do not crackle. */
export function limiter(c: BaseAudioContext): AudioNode {
  const k = c.createDynamicsCompressor()
  k.threshold.value = -3; k.knee.value = 0; k.ratio.value = 20; k.attack.value = 0.002; k.release.value = 0.12
  k.connect(c.destination)
  return k
}

class MixSource {
  constructor(private p: Player) {}
  extract(target: Float32Array, numFrames: number, position: number): number {
    const tracks = this.p.tracks
    const anySolo = tracks.some((t) => t.solo)
    const len = this.p.length
    const n = Math.max(0, Math.min(numFrames, len - position))
    target.fill(0, 0, numFrames * 2)
    for (const t of tracks) {
      const g = t.mute || (anySolo && !t.solo) ? 0 : t.gain
      if (g === 0) continue
      const L = t.buffer.getChannelData(0)
      const R = t.buffer.numberOfChannels > 1 && !t.mono ? t.buffer.getChannelData(1) : L
      for (let i = 0; i < n; i++) {
        target[i * 2] += L[position + i] * g
        target[i * 2 + 1] += R[position + i] * g
      }
    }
    return n
  }
}

export class Player {
  ctx: AudioContext
  tracks: Track[] = []
  length = 0
  playing = false
  loop: { start: number; end: number } | null = null
  beats: number[] = []
  positions: number[] = []
  metronome = false
  metronomeVolume = 0.6
  countInBars = 0
  onEnd: () => void = () => {}
  private st = new SoundTouch()
  private filter: SimpleFilter
  private node: ScriptProcessorNode
  private master: GainNode
  private clickGain: GainNode
  private scheduled = new Set<number>()
  private timer: number | null = null
  private _speed = 1
  private _semis = 0
  private countingIn = false

  constructor() {
    this.ctx = new AudioContext({ latencyHint: 'playback' })
    // limiter on the way out: loud songs never clip on phone speakers
    const lim = limiter(this.ctx)
    this.master = this.ctx.createGain()
    this.master.gain.value = 0.9
    this.master.connect(lim)
    this.clickGain = this.ctx.createGain()
    this.clickGain.connect(lim)
    this.filter = new SimpleFilter(new MixSource(this), this.st, () => { this.pause(); this.onEnd() })
    this.node = this.ctx.createScriptProcessor(BUF, 2, 2)
    const samples = new Float32Array(BUF * 2)
    const direct = new MixSource(this)
    this.node.onaudioprocess = (ev) => {
      const L = ev.outputBuffer.getChannelData(0), R = ev.outputBuffer.getChannelData(1)
      if (!this.playing || this.countingIn || !this.length) { L.fill(0); R.fill(0); return }
      if (this.loop && this.filter.sourcePosition >= this.loop.end * this.sr) {
        this.filter.sourcePosition = Math.floor(this.loop.start * this.sr)
        this.scheduled.clear()
      }
      // normal speed and key: play the samples as they are (SoundTouch adds a warble even at 100%)
      let got: number
      if (this._speed === 1 && this._semis === 0) {
        const at = this.filter.sourcePosition
        got = direct.extract(samples, BUF, at)
        this.filter.sourcePosition = at + got
      } else got = this.filter.extract(samples, BUF)
      for (let i = 0; i < BUF; i++) {
        L[i] = i < got ? samples[i * 2] : 0
        R[i] = i < got ? samples[i * 2 + 1] : 0
      }
      if (got === 0) this.filter.onEnd()
    }
    this.node.connect(this.master)
  }

  get sr() { return this.ctx.sampleRate }
  get duration() { return this.length / this.sr }

  async load(sources: { name: string; url: string; mono?: boolean }[], onProgress?: (f: number) => void) {
    this.pause()
    const out: Track[] = []
    let done = 0
    await Promise.all(sources.map(async (s) => {
      const r = await anyFetch(s.url)
      if (!r.ok) throw new Error(`could not load ${s.name}`)
      const buf = await this.ctx.decodeAudioData(await r.arrayBuffer())
      out.push({ name: s.name, buffer: buf, gain: 1, mute: false, solo: false, mono: !!s.mono })
      onProgress?.(++done / sources.length)
    }))
    const order = sources.map((s) => s.name)
    this.tracks = out.sort((a, b) => order.indexOf(a.name) - order.indexOf(b.name))
    this.length = Math.max(...this.tracks.map((t) => t.buffer.length))
    this.seek(0)
  }

  /** Current song position in seconds, compensated for buffering latency. */
  get position(): number {
    const lat = this.playing && !this.countingIn ? (BUF * this._speed) / this.sr + (this.ctx.outputLatency || 0) * this._speed : 0
    return Math.max(0, this.filter.sourcePosition / this.sr - lat)
  }

  set speed(v: number) { this._speed = v; this.st.tempo = v }
  get speed() { return this._speed }
  set semitones(v: number) { this._semis = v; this.st.pitchSemitones = v }
  get semitones() { return this._semis }
  set volume(v: number) { this.master.gain.value = v }

  seek(t: number) {
    const clamped = Math.max(0, Math.min(t, this.duration))
    this.filter.sourcePosition = Math.floor(clamped * this.sr)
    this.scheduled.clear()
  }

  async play() {
    if (!this.length) return
    await this.ctx.resume()
    if (this.filter.sourcePosition >= this.length - BUF) this.seek(this.loop?.start ?? 0)
    if (this.countInBars > 0) {
      this.countingIn = true
      this.playing = true
      const dur = this.scheduleCountIn()
      setTimeout(() => { this.countingIn = false }, dur * 1000)
    } else this.playing = true
    this.startScheduler()
  }

  pause() {
    this.playing = false
    this.countingIn = false
    if (this.timer) { clearInterval(this.timer); this.timer = null }
    this.scheduled.clear()
  }

  toggle() { this.playing ? this.pause() : this.play() }

  setLoop(start: number, end: number) { this.loop = end > start ? { start, end } : null }

  private click(when: number, accent: boolean) {
    const o = this.ctx.createOscillator(), g = this.ctx.createGain()
    o.frequency.value = accent ? 1760 : 1175
    g.gain.setValueAtTime(0, when)
    g.gain.linearRampToValueAtTime(this.metronomeVolume * (accent ? 1 : 0.65), when + 0.002)
    g.gain.exponentialRampToValueAtTime(0.0001, when + 0.06)
    o.connect(g).connect(this.clickGain)
    o.start(when)
    o.stop(when + 0.08)
  }

  private beatPeriod(t: number) {
    const i = this.beats.findIndex((b) => b > t)
    if (i > 0) return this.beats[i] - this.beats[i - 1]
    return this.beats.length > 1 ? this.beats[1] - this.beats[0] : 0.5
  }

  private scheduleCountIn(): number {
    const per = this.beatPeriod(this.position) / this._speed
    const bpb = Math.max(2, Math.max(...this.positions.slice(0, 16), 4))
    const n = this.countInBars * bpb
    const t0 = this.ctx.currentTime + 0.05
    for (let i = 0; i < n; i++) this.click(t0 + i * per, i % bpb === 0)
    return n * per + 0.05
  }

  private startScheduler() {
    if (this.timer) clearInterval(this.timer)
    this.timer = window.setInterval(() => {
      if (!this.playing || this.countingIn || !this.metronome || !this.beats.length) return
      const pos = this.position
      const ahead = 0.2 * this._speed
      for (let i = 0; i < this.beats.length; i++) {
        const b = this.beats[i]
        if (b < pos - 0.01) continue
        if (b > pos + ahead) break
        if (this.loop && (b < this.loop.start || b >= this.loop.end)) continue
        if (this.scheduled.has(i)) continue
        this.scheduled.add(i)
        this.click(this.ctx.currentTime + (b - pos) / this._speed, this.positions[i] === 1)
      }
    }, 25)
  }

  dispose() {
    this.pause()
    this.node.disconnect()
    this.ctx.close()
  }
}
