// Pure helpers for on-device lyrics (unit-tested).
/** [start, end) sample windows of at most `maxS` seconds, each cut at the quietest 50 ms in its last `searchS` seconds. */
export function splitQuiet(x: Float32Array, sr: number, maxS: number, searchS: number): [number, number][] {
  const out: [number, number][] = []
  const hop = Math.round(sr * 0.05)
  let a = 0
  while (a < x.length) {
    let b = Math.min(x.length, a + maxS * sr)
    if (b < x.length) {
      let best = b, bestE = Infinity
      for (let p = b - searchS * sr; p + hop <= b; p += hop) {
        let e = 0
        for (let k = p; k < p + hop; k++) e += x[k] * x[k]
        if (e < bestE) { bestE = e; best = p + (hop >> 1) }
      }
      b = best
    }
    if (b - a > sr * 0.5) out.push([a, b])
    a = b
  }
  return out
}

export function guessLanguage(text: string) {
  const ar = (text.match(/[؀-ۿ]/g) || []).length, lat = (text.match(/[A-Za-z]/g) || []).length
  return ar > lat ? 'ar' : 'en'
}
/** Whisper word chunks -> ChordLab lyric lines (break on pauses, sentence ends, or long lines). */
export function wordsToLines(chunks: { text: string; timestamp: [number, number | null] }[], language: string) {
  const lines: any[] = []
  let cur: any[] = []
  const flush = () => {
    if (!cur.length) return
    lines.push({ start: cur[0].start, end: cur[cur.length - 1].end, text: cur.map((w) => w.word).join(' '), words: cur })
    cur = []
  }
  for (const c of chunks) {
    const word = c.text.trim()
    if (!word) continue
    const start = +(c.timestamp[0] ?? 0).toFixed(3), end = +((c.timestamp[1] ?? c.timestamp[0] ?? 0) as number).toFixed(3)
    const prev = cur[cur.length - 1]
    if (prev && (start - prev.end > 0.9 || cur.length >= 9)) flush()
    cur.push({ start, end, word })
    if (/[.!?؟،,]$/.test(word) && cur.length >= 3) flush()
  }
  flush()
  return { language, language_probability: 1, lines }
}

