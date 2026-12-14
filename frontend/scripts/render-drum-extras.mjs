// Extra drum pads picked by ear (Dec 2026): splash, a 4th tom and a harder side stick.
// Each kit is normalised with the same peak as scripts/render-drums.mjs, so levels match the existing pads.
// usage: node scripts/render-drum-extras.mjs <out dir>   (then encode to 96 kbps mono MP3 into public/instruments/kit-room)
import { readFileSync, writeFileSync } from 'node:fs'
import { SoundBankLoader, SpessaSynthProcessor } from 'spessasynth_core'
const OUT = process.argv[2], SR = 44100
const bank = SoundBankLoader.fromArrayBuffer(readFileSync('public/soundfont/GeneralUser-GS.sf2').buffer)
const BASE = { kick: 36, snare: 38, rim: 37, clap: 39, hatc: 42, hato: 46, crash: 49, ride: 51, tomh: 50, tomm: 47, toml: 45, tamb: 54 }
const WANT = [['room', 8, 'crash2', 55, 1.8], ['room', 8, 'tomhm', 48, 0.7], ['power', 16, 'rim2', 37, 0.7]]
async function render(prog, note, secs) {
  const p = new SpessaSynthProcessor(SR, { effectsEnabled: true }); p.soundBankManager.addSoundBank(bank, 'main'); await p.ready
  p.programChange(9, prog); p.noteOn(9, note, 115)
  const n = Math.round(SR * secs), L = new Float32Array(n), R = new Float32Array(n)
  for (let i = 0; i < n; i += 128) p.process(L, R, i, Math.min(128, n - i))
  const m = new Float32Array(n); for (let i = 0; i < n; i++) m[i] = (L[i] + R[i]) / 2
  return m
}
const peaks = {}
async function kitPeak(prog) {
  if (peaks[prog]) return peaks[prog]
  let pk = 0
  for (const [pad, note] of Object.entries(BASE)) { const m = await render(prog, note, ['crash', 'ride', 'hato'].includes(pad) ? 1.6 : 0.7); for (const v of m) pk = Math.max(pk, Math.abs(v)) }
  return (peaks[prog] = pk)
}
for (const [kit, prog, name, note, secs] of WANT) {
  const m = await render(prog, note, secs), g = 0.9 / ((await kitPeak(prog)) || 1), pcm = new Int16Array(m.length)
  for (let i = 0; i < m.length; i++) { const f = i > m.length - 3000 ? (m.length - i) / 3000 : 1; pcm[i] = Math.max(-32767, Math.min(32767, m[i] * g * f * 32767)) }
  const n = pcm.length, h = Buffer.alloc(44)
  h.write('RIFF', 0); h.writeUInt32LE(36 + n * 2, 4); h.write('WAVE', 8); h.write('fmt ', 12); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(SR, 24); h.writeUInt32LE(SR * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(n * 2, 40)
  writeFileSync(`${OUT}/${name}.wav`, Buffer.concat([h, Buffer.from(pcm.buffer)]))
  console.log(kit, name)
}
