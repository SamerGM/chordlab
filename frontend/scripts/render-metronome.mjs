// Renders the metronome sounds from the GeneralUser GS bank (General MIDI percussion) into small WAV files.
import { readFileSync, writeFileSync } from 'node:fs'
import { SoundBankLoader, SpessaSynthProcessor } from 'spessasynth_core'

const SR = 44100
const bank = SoundBankLoader.fromArrayBuffer(readFileSync('public/soundfont/GeneralUser-GS.sf2').buffer)
const SOUNDS = {
  wood: [[76, 120], [77, 100]], claves: [[75, 120], [75, 90]], click: [[34, 115], [33, 110]],
  cowbell: [[56, 125], [56, 95]], stick: [[37, 125], [37, 95]], hihat: [[46, 110], [42, 100]],
}
async function render(note, vel, secs = 0.45) {
  const p = new SpessaSynthProcessor(SR, { effectsEnabled: false })
  p.soundBankManager.addSoundBank(bank, 'main')
  await p.ready
  p.noteOn(9, note, vel)
  const n = Math.round(SR * secs), L = new Float32Array(n), R = new Float32Array(n)
  for (let i = 0; i < n; i += 128) p.process(L, R, i, Math.min(128, n - i))
  let peak = 0
  for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i]))
  const g = peak > 0 ? 0.9 / peak : 1
  const pcm = new Int16Array(n)
  for (let i = 0; i < n; i++) {
    const fade = i > n - 2000 ? (n - i) / 2000 : 1
    pcm[i] = Math.max(-32767, Math.min(32767, ((L[i] + R[i]) / 2) * g * fade * 32767))
  }
  const h = Buffer.alloc(44)
  h.write('RIFF', 0); h.writeUInt32LE(36 + n * 2, 4); h.write('WAVE', 8); h.write('fmt ', 12); h.writeUInt32LE(16, 16)
  h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(SR, 24); h.writeUInt32LE(SR * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34)
  h.write('data', 36); h.writeUInt32LE(n * 2, 40)
  return Buffer.concat([h, Buffer.from(pcm.buffer)])
}
for (const [name, [[an, av], [bn, bv]]] of Object.entries(SOUNDS)) {
  writeFileSync(`public/metronome/${name}-accent.wav`, await render(an, av))
  writeFileSync(`public/metronome/${name}.wav`, await render(bn, bv))
  console.log(name)
}
