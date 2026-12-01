declare module 'soundtouchjs' {
  export class SoundTouch { tempo: number; rate: number; pitch: number; pitchSemitones: number; clear(): void }
  export class SimpleFilter {
    constructor(source: { extract(t: Float32Array, n: number, p: number): number }, pipe: SoundTouch, onEnd?: () => void)
    sourcePosition: number; position: number
    extract(target: Float32Array, numFrames: number): number
    onEnd(): void; clear(): void
  }
}
