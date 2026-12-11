import { softClip } from './engine'
// Sample-based instruments for the Play tab: real recordings in public/instruments (see CREDITS.txt there).
// Pitched sounds hold a handful of notes; any other note is played from the nearest one at a shifted rate.
// Pads (drums, percussion, tabla) are one-shots. Electric sounds go through a small amp + effects chain.

type Manifest = { pitched: Record<string, Record<string, number>>; pads: Record<string, (string | [string, string, number])[]> }

let ctx: AudioContext | null = null
let man: Promise<Manifest> | null = null
const bufs = new Map<string, Promise<AudioBuffer | null>>()

export function audio(): AudioContext {
  if (!ctx) {
    ctx = new AudioContext({ latencyHint: 'interactive' })
    // keep the audio path awake so the first tap after a pause is not late (Android sleeps idle audio)
    const k = ctx.createConstantSource(), z = ctx.createGain(); z.gain.value = 0; k.connect(z).connect(ctx.destination); k.start()
  }
  if (ctx.state !== 'running') ctx.resume().catch(() => {})
  return ctx
}
let masterOut: GainNode | null = null
/** Everything the Play tab and the metronome make goes through here: a volume, then a limiter (no clipping). */
export function master(): GainNode {
  const c = audio()
  if (!masterOut) { masterOut = c.createGain(); masterOut.gain.value = 0.85; masterOut.connect(softClip(c)) }
  return masterOut
}
export function manifest(): Promise<Manifest> {
  if (!man) man = fetch('instruments/manifest.json').then((r) => r.json())
  return man
}
/** MP3 files start with ~25–40 ms of silence (encoder padding). Cut it so a tap sounds at once. */
function trimStart(b: AudioBuffer): AudioBuffer {
  const d = b.getChannelData(0)
  let peak = 0
  for (let i = 0; i < d.length; i++) { const v = Math.abs(d[i]); if (v > peak) peak = v }
  const th = peak * 0.02
  let i = 0
  while (i < d.length && Math.abs(d[i]) < th) i++
  i = Math.max(0, i - Math.round(b.sampleRate * 0.001)) // keep 1 ms before the attack
  if (i < 16) return b
  const out = new AudioBuffer({ length: b.length - i, numberOfChannels: b.numberOfChannels, sampleRate: b.sampleRate })
  for (let ch = 0; ch < b.numberOfChannels; ch++) out.copyToChannel(b.getChannelData(ch).subarray(i), ch)
  return out
}
function load(url: string): Promise<AudioBuffer | null> {
  let p = bufs.get(url)
  if (!p) {
    p = fetch(url).then((r) => r.arrayBuffer()).then((a) => new Promise<AudioBuffer>((res, rej) => audio().decodeAudioData(a, res, rej))).then(trimStart).catch(() => null)
    bufs.set(url, p)
  }
  return p
}

// ------------------------------------------------------------------ effects
export type Fx = 'none' | 'clean' | 'ambient' | 'chorus' | 'room'
function impulse(c: AudioContext, sec: number, dec: number) {
  const n = Math.floor(c.sampleRate * sec), b = c.createBuffer(2, n, c.sampleRate)
  for (let ch = 0; ch < 2; ch++) { const x = b.getChannelData(ch); for (let i = 0; i < n; i++) x[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, dec) }
  return b
}
function curve(k: number) { const n = 2048, c = new Float32Array(n); for (let i = 0; i < n; i++) { const x = (i / n) * 2 - 1; c[i] = ((1 + k) * x) / (1 + k * Math.abs(x)) } return c }
const FX: Record<Exclude<Fx, 'none'>, { pre: number; k: number; post: number; mid: number; pres: number; cab: number; rev: number; revT: number; dly: number; dfb: number; ch: number }> = {
  clean: { pre: 1.2, k: 1.2, post: 0.8, mid: 1, pres: 2, cab: 6500, rev: 0.18, revT: 1.6, dly: 0, dfb: 0, ch: 0 },
  ambient: { pre: 1.1, k: 1, post: 0.75, mid: 0, pres: 2.5, cab: 7000, rev: 0.45, revT: 3.6, dly: 0.38, dfb: 0.38, ch: 0.4 },
  chorus: { pre: 1.1, k: 1, post: 0.8, mid: 0, pres: 2, cab: 7000, rev: 0.25, revT: 2, dly: 0, dfb: 0, ch: 1 },
  room: { pre: 1, k: 0.6, post: 0.9, mid: 1.5, pres: -1, cab: 4500, rev: 0.16, revT: 1.1, dly: 0, dfb: 0, ch: 0 },
}
function chain(fx: Fx): { inp: AudioNode; out: GainNode } {
  const c = audio(), out = c.createGain()
  out.connect(master())
  if (fx === 'none') return { inp: out, out }
  const P = FX[fx], inp = c.createGain()
  const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 90
  const pre = c.createGain(), ws = c.createWaveShaper(), post = c.createGain()
  const mid = c.createBiquadFilter(); mid.type = 'peaking'; mid.frequency.value = 800; mid.Q.value = 0.8
  const pres = c.createBiquadFilter(); pres.type = 'peaking'; pres.frequency.value = 2500; pres.Q.value = 1
  const cab = c.createBiquadFilter(); cab.type = 'lowpass'; cab.Q.value = 0.7
  pre.gain.value = P.pre; ws.curve = curve(P.k); ws.oversample = '4x'; post.gain.value = P.post; mid.gain.value = P.mid; pres.gain.value = P.pres; cab.frequency.value = P.cab
  inp.connect(hp); hp.connect(pre); pre.connect(ws); ws.connect(post); post.connect(mid); mid.connect(pres); pres.connect(cab); cab.connect(out)
  if (P.ch) {
    const d = c.createDelay(), l = c.createOscillator(), lg = c.createGain(), cg = c.createGain()
    d.delayTime.value = 0.018; l.frequency.value = 0.8; lg.gain.value = 0.004; l.connect(lg); lg.connect(d.delayTime); l.start(); cg.gain.value = P.ch * 0.7
    cab.connect(d); d.connect(cg); cg.connect(out)
  }
  if (P.dly) {
    const d = c.createDelay(2), fb = c.createGain(), wet = c.createGain(), lp = c.createBiquadFilter()
    lp.type = 'lowpass'; lp.frequency.value = 3000; d.delayTime.value = P.dly; fb.gain.value = P.dfb; wet.gain.value = 0.4
    cab.connect(d); d.connect(lp); lp.connect(fb); fb.connect(d); lp.connect(wet); wet.connect(out)
  }
  const cv = c.createConvolver(), rw = c.createGain(); cv.buffer = impulse(c, P.revT, 3); rw.gain.value = P.rev
  cab.connect(cv); cv.connect(rw); rw.connect(out)
  return { inp, out }
}

// ------------------------------------------------------------------ pitched instruments
export class Pitched {
  private notes: [number, number, AudioBuffer][] = []
  private ch: { inp: AudioNode; out: GainNode } | null = null
  private live = new Map<number, { src: AudioBufferSourceNode; g: GainNode }[]>()
  constructor(readonly base: string, readonly fx: Fx = 'none') {}
  async load() {
    const m = await manifest(), set = m.pitched[this.base] || {}
    const got = await Promise.all(Object.entries(set).map(async ([n, r]) => [+n, r, await load(`instruments/${this.base}/${n}.mp3`)] as const))
    this.notes = got.filter((x) => x[2]).map((x): [number, number, AudioBuffer] => [x[0], x[1], x[2]!]).sort((a, b) => a[0] - b[0])
    this.ch = chain(this.fx)
    return this
  }
  /** play a MIDI note; ring = seconds before it fades (sustain keeps it longer) */
  play(midi: number, vel = 100, ring = 2.6, when = 0) {
    if (!this.notes.length || !this.ch) return
    const c = audio()
    let best = this.notes[0]
    for (const n of this.notes) if (Math.abs(n[0] - midi) < Math.abs(best[0] - midi)) best = n
    const src = c.createBufferSource(), g = c.createGain()
    src.buffer = best[2]; src.playbackRate.value = best[1] * Math.pow(2, (midi - best[0]) / 12)
    const t = Math.max(c.currentTime, when), v = Math.pow(vel / 127, 1.4) * 0.9
    g.gain.setValueAtTime(v, t)
    g.gain.setTargetAtTime(0, t + ring, 0.25)
    src.connect(g).connect(this.ch.inp); src.start(t); src.stop(t + ring + 1.5)
    const arr = this.live.get(midi) || []; arr.push({ src, g }); this.live.set(midi, arr)
    src.onended = () => { const a = this.live.get(midi); if (a) this.live.set(midi, a.filter((x) => x.src !== src)) }
  }
  release(midi: number, fade = 0.12) {
    const c = audio()
    for (const { g } of this.live.get(midi) || []) { g.gain.cancelScheduledValues(c.currentTime); g.gain.setTargetAtTime(0, c.currentTime, fade) }
  }
  stopAll() { for (const m of [...this.live.keys()]) this.release(m, 0.05) }
  dispose() { this.stopAll(); setTimeout(() => this.ch?.out.disconnect(), 500) }
}

// ------------------------------------------------------------------ pads
export type PadSound = { set: string; file: string; name: string; gain: number }
export async function padList(set: string): Promise<PadSound[]> {
  const m = await manifest(), l = m.pads[set] || []
  return l.map((x) => (typeof x === 'string' ? { set, file: x, name: x, gain: 1 } : { set, file: x[0], name: x[1], gain: x[2] }))
}
export function padUrl(p: { set: string; file: string }) { return `instruments/${p.set}/${p.file}.mp3` }
export function preload(urls: string[]) { return Promise.all(urls.map(load)) }
const padOut: { g: GainNode | null } = { g: null }
export async function hitPad(p: { set: string; file: string; gain?: number }, vel = 1, when = 0) {
  const b = await load(padUrl(p))
  if (!b) return
  const c = audio()
  if (!padOut.g) { padOut.g = c.createGain(); padOut.g.gain.value = 0.9; padOut.g.connect(master()) }
  const s = c.createBufferSource(), g = c.createGain()
  s.buffer = b; g.gain.value = (p.gain ?? 1) * vel
  s.connect(g).connect(padOut.g); s.start(Math.max(c.currentTime, when))
}
