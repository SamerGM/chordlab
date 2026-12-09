// Renders each drum pad of several GeneralUser GS kits to WAV (for choosing a kit by ear).
// usage: node scripts/render-drums.mjs <out dir>
import { readFileSync, writeFileSync } from 'node:fs'
import { SoundBankLoader, SpessaSynthProcessor } from 'spessasynth_core'
const OUT = process.argv[2], SR = 44100
const bank = SoundBankLoader.fromArrayBuffer(readFileSync('public/soundfont/GeneralUser-GS.sf2').buffer)
const KITS = { standard: 0, room: 8, power: 16, electronic: 24, tr808: 25, jazz: 32, brush: 40 }
const PADS = { kick: 36, snare: 38, rim: 37, clap: 39, hatc: 42, hato: 46, crash: 49, ride: 51, tomh: 50, tomm: 47, toml: 45, tamb: 54 }
function wav(pcm) {
  const n = pcm.length, h = Buffer.alloc(44)
  h.write('RIFF', 0); h.writeUInt32LE(36 + n * 2, 4); h.write('WAVE', 8); h.write('fmt ', 12); h.writeUInt32LE(16, 16)
  h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(SR, 24); h.writeUInt32LE(SR * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34)
  h.write('data', 36); h.writeUInt32LE(n * 2, 40)
  return Buffer.concat([h, Buffer.from(pcm.buffer)])
}
for (const [kit, prog] of Object.entries(KITS)) {
  const out = {}
  let peak = 0
  for (const [pad, note] of Object.entries(PADS)) {
    const p = new SpessaSynthProcessor(SR, { effectsEnabled: true })
    p.soundBankManager.addSoundBank(bank, 'main')
    await p.ready
    p.programChange(9, prog)
    p.noteOn(9, note, 115)
    const secs = ['crash', 'ride', 'hato'].includes(pad) ? 1.6 : 0.7
    const n = Math.round(SR * secs), L = new Float32Array(n), R = new Float32Array(n)
    for (let i = 0; i < n; i += 128) p.process(L, R, i, Math.min(128, n - i))
    const m = new Float32Array(n)
    for (let i = 0; i < n; i++) { m[i] = (L[i] + R[i]) / 2; peak = Math.max(peak, Math.abs(m[i])) }
    out[pad] = m
  }
  for (const [pad, m] of Object.entries(out)) {
    const pcm = new Int16Array(m.length), g = 0.9 / (peak || 1)
    for (let i = 0; i < m.length; i++) { const f = i > m.length - 3000 ? (m.length - i) / 3000 : 1; pcm[i] = Math.max(-32767, Math.min(32767, m[i] * g * f * 32767)) }
    writeFileSync(`${OUT}/${kit}-${pad}.wav`, wav(pcm))
  }
  console.log(kit)
}
