// Renders single notes of General MIDI programs from the GeneralUser GS bank (for comparing instrument sounds).
// usage: node scripts/render-notes.mjs <out dir> <program> <name> <midi notes comma-separated>
import { readFileSync, writeFileSync } from 'node:fs'
import { SoundBankLoader, SpessaSynthProcessor } from 'spessasynth_core'
const [OUT, prog, name, list] = process.argv.slice(2), SR = 44100
const bank = SoundBankLoader.fromArrayBuffer(readFileSync('public/soundfont/GeneralUser-GS.sf2').buffer)
for (const note of list.split(',').map(Number)) {
  const p = new SpessaSynthProcessor(SR, { effectsEnabled: true })
  p.soundBankManager.addSoundBank(bank, 'main')
  await p.ready
  p.programChange(0, +prog)
  p.noteOn(0, note, 105)
  const n = SR * 2.2, L = new Float32Array(n), R = new Float32Array(n)
  for (let i = 0; i < n; i += 128) { if (i === SR * 1.6) p.noteOff(0, note); p.process(L, R, i, Math.min(128, n - i)) }
  const pcm = new Int16Array(n)
  for (let i = 0; i < n; i++) pcm[i] = Math.max(-32767, Math.min(32767, (L[i] + R[i]) / 2 * 32767 * 1.6))
  const h = Buffer.alloc(44)
  h.write('RIFF', 0); h.writeUInt32LE(36 + n * 2, 4); h.write('WAVE', 8); h.write('fmt ', 12); h.writeUInt32LE(16, 16)
  h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(SR, 24); h.writeUInt32LE(SR * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34)
  h.write('data', 36); h.writeUInt32LE(n * 2, 40)
  writeFileSync(`${OUT}/${name}_${note}.wav`, Buffer.concat([h, Buffer.from(pcm.buffer)]))
}
console.log(name)
