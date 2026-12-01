// Web MIDI: play chords on a connected device and read played notes.
export class Midi {
  access: MIDIAccess | null = null
  out: MIDIOutput | null = null
  held = new Set<number>()
  private sounding: number[] = []
  onNotes: (notes: number[]) => void = () => {}

  get supported() { return typeof navigator !== 'undefined' && 'requestMIDIAccess' in navigator }

  async init() {
    if (!this.supported) throw new Error('Web MIDI is not supported in this browser (use Chrome/Edge/Android).')
    this.access = await navigator.requestMIDIAccess()
    this.access.inputs.forEach((i) => this.listen(i))
    this.access.onstatechange = () => this.access!.inputs.forEach((i) => this.listen(i))
  }

  outputs(): MIDIOutput[] { return this.access ? Array.from(this.access.outputs.values()) : [] }
  inputs(): MIDIInput[] { return this.access ? Array.from(this.access.inputs.values()) : [] }
  selectOutput(id: string) { this.out = this.outputs().find((o) => o.id === id) || null }

  private listen(i: MIDIInput) {
    i.onmidimessage = (e) => {
      const [st, note, vel] = e.data as unknown as number[]
      const cmd = st & 0xf0
      if (cmd === 0x90 && vel > 0) this.held.add(note)
      else if (cmd === 0x80 || (cmd === 0x90 && vel === 0)) this.held.delete(note)
      this.onNotes(Array.from(this.held).sort((a, b) => a - b))
    }
  }

  playChord(notes: number[], velocity = 80) {
    if (!this.out) return
    this.stop()
    for (const n of notes) this.out.send([0x90, n, velocity])
    this.sounding = notes
  }

  stop() {
    if (!this.out) return
    for (const n of this.sounding) this.out.send([0x80, n, 0])
    this.sounding = []
  }
}

export const midi = new Midi()
