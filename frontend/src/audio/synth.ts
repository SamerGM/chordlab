import { softClip } from './engine'
// Shared General-MIDI synth for the touch instruments and the sing page (SpessaSynth + GeneralUser GS, a full
// 32 MB General MIDI bank with sampled piano, guitars, basses and drums; SoniVox is the small fallback).
import { WorkletSynthesizer } from 'spessasynth_lib'

let ctx: AudioContext | null = null
let synth: WorkletSynthesizer | null = null
let loading: Promise<WorkletSynthesizer> | null = null

export const GM = { piano: 0, epiano: 4, organ: 16, nylon: 24, acoustic: 25, clean: 27, muted: 28, overdrive: 29, distortion: 30, bassFinger: 33, bassPick: 34, strings: 48, pad: 89 }
export const DRUM_CH = 9

export async function getSynth(): Promise<{ synth: WorkletSynthesizer; ctx: AudioContext }> {
  if (synth && ctx) { if (ctx.state !== 'running') await ctx.resume(); return { synth, ctx } }
  if (!loading) loading = (async () => {
    ctx = new AudioContext({ latencyHint: 'interactive' })
    { const k = ctx.createConstantSource(), z = ctx.createGain(); z.gain.value = 0; k.connect(z).connect(ctx.destination); k.start() } // keep awake
    await ctx.audioWorklet.addModule('/spessasynth_processor.min.js')
    const s = new WorkletSynthesizer(ctx)
    s.connect(softClip(ctx))
    let r = await fetch('/soundfont/GeneralUser-GS.sf2').catch(() => null)
    if (!r || !r.ok) r = await fetch('/soundfont/sonivox.sf2')
    const buf = await r.arrayBuffer()
    await s.soundBankManager.addSoundBank(buf, 'main')
    await s.isReady
    synth = s
    return s
  })()
  const s = await loading
  if (ctx!.state !== 'running') await ctx!.resume()
  return { synth: s, ctx: ctx! }
}

/** fire-and-forget note with automatic release */
export function pluck(s: WorkletSynthesizer, ch: number, note: number, vel = 100, ms = 1500) {
  s.noteOn(ch, note, vel)
  setTimeout(() => s.noteOff(ch, note), ms)
}

/** playable voicing for a chord on a fretted instrument (open position first, then the lowest movable shape) */
export function voicing(pcs: number[], root: number, tuning: number[], maxFret = 12): (number | null)[] {
  let best: (number | null)[] | null = null, bestScore = 1e9
  for (let pos = 0; pos <= maxFret - 3; pos++) {
    const lo = pos === 0 ? 0 : pos, hi = pos === 0 ? 3 : pos + 3
    const frets: (number | null)[] = tuning.map((open) => {
      for (let f = lo; f <= hi; f++) if (pcs.includes((open + f) % 12)) return f
      return null
    })
    // bass must be the root: mute low strings until the root appears
    let i = 0
    while (i < frets.length && (frets[i] === null || (tuning[i] + (frets[i] as number)) % 12 !== root)) { frets[i] = null; i++ }
    const notes = frets.map((f, k) => (f === null ? null : (tuning[k] + f) % 12)).filter((x) => x !== null) as number[]
    const cover = pcs.filter((p) => notes.includes(p)).length
    const sounding = notes.length
    if (sounding < 3) continue
    const score = (pcs.length - cover) * 10 + (frets.length - sounding) * 2 + pos * 1.5
    if (score < bestScore) { bestScore = score; best = frets }
    if (pos === 0 && cover === pcs.length && sounding >= tuning.length - 2) break
  }
  return best || tuning.map(() => null)
}
