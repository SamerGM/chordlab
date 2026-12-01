// Tuner: monophonic (McLeod Pitch Method) + polyphonic strum check (per-string FFT peaks).

export function mpm(buf: Float32Array, sr: number): { freq: number; clarity: number } {
  const n = buf.length
  let rms = 0
  for (let i = 0; i < n; i++) rms += buf[i] * buf[i]
  if (Math.sqrt(rms / n) < 0.008) return { freq: 0, clarity: 0 }
  const maxLag = Math.floor(sr / 40), minLag = Math.floor(sr / 1400)
  const nsdf = new Float32Array(maxLag)
  for (let tau = minLag; tau < maxLag; tau++) {
    let acf = 0, m = 0
    for (let i = 0; i < n - tau; i++) { acf += buf[i] * buf[i + tau]; m += buf[i] * buf[i] + buf[i + tau] * buf[i + tau] }
    nsdf[tau] = m ? (2 * acf) / m : 0
  }
  // key maxima after each positive zero crossing
  const peaks: number[] = []
  let pos = false, best = -1
  for (let t = minLag + 1; t < maxLag - 1; t++) {
    if (nsdf[t - 1] < 0 && nsdf[t] >= 0) { pos = true; best = t }
    else if (pos && nsdf[t] < 0) { pos = false; if (best > 0) peaks.push(best); best = -1 }
    if (pos && nsdf[t] > nsdf[best]) best = t
  }
  if (!peaks.length) return { freq: 0, clarity: 0 }
  const top = Math.max(...peaks.map((p) => nsdf[p]))
  const chosen = peaks.find((p) => nsdf[p] >= 0.9 * top)!
  const a = nsdf[chosen - 1], b = nsdf[chosen], c = nsdf[chosen + 1]
  const shift = (a - c) / (2 * (a - 2 * b + c) || 1)
  return { freq: sr / (chosen + shift), clarity: b }
}

export function freqToNote(f: number, a4 = 440) {
  const midi = 69 + 12 * Math.log2(f / a4)
  const n = Math.round(midi)
  return { midi: n, cents: Math.round((midi - n) * 100) }
}

export function midiToFreq(m: number, a4 = 440) { return a4 * Math.pow(2, (m - 69) / 12) }

export interface StringReading { midi: number; cents: number | null; strength: number }

export function polyCheck(spec: Float32Array, sr: number, fftSize: number, targets: number[], a4 = 440): StringReading[] {
  const binHz = sr / fftSize
  let maxDb = -Infinity
  for (let i = Math.floor(60 / binHz); i < Math.floor(1500 / binHz); i++) maxDb = Math.max(maxDb, spec[i])
  return targets.map((m) => {
    const readings: number[] = []
    let strength = -Infinity
    for (const h of [1, 2, 3]) {
      const f = midiToFreq(m, a4) * h
      const lo = Math.floor((f * Math.pow(2, -0.6 / 12)) / binHz), hi = Math.ceil((f * Math.pow(2, 0.6 / 12)) / binHz)
      let bi = lo
      for (let i = lo; i <= hi; i++) if (spec[i] > spec[bi]) bi = i
      if (spec[bi] < maxDb - 30) continue
      const a = spec[bi - 1], b = spec[bi], c = spec[bi + 1]
      const p = bi + (a - c) / (2 * (a - 2 * b + c) || 1)
      readings.push(1200 * Math.log2((p * binHz) / f))
      strength = Math.max(strength, b - maxDb)
    }
    if (!readings.length) return { midi: m, cents: null, strength: -60 }
    readings.sort((x, y) => x - y)
    return { midi: m, cents: Math.round(readings[Math.floor(readings.length / 2)]), strength }
  })
}

export class MicInput {
  ctx?: AudioContext
  analyser?: AnalyserNode
  stream?: MediaStream
  async start(fftSize = 32768) {
    this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } })
    this.ctx = new AudioContext()
    this.analyser = this.ctx.createAnalyser()
    this.analyser.fftSize = fftSize
    this.analyser.smoothingTimeConstant = 0.3
    this.ctx.createMediaStreamSource(this.stream).connect(this.analyser)
  }
  stop() { this.stream?.getTracks().forEach((t) => t.stop()); this.ctx?.close() }
}
