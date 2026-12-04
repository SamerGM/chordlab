// Shared song model: lyric lines with chords on words, measures with chords on beats, chord naming
// (letters / solfège / Arabic solfège / Nashville numbers). Used by the song screen and every export.
import type { Analysis, Seg } from './api'
import { display, label as toLabel, safeParse, transpose as tr } from './chords'
import { buildBars, segIndexAt } from './components/ChordGrid'
import { franco, isArabic } from './ui/bits'

export type Word = { start: number; end: number; word: string; chord: string | null; segIdx: number; bar: boolean }
export type Line = { start: number; end: number; words: Word[]; inst?: { label: string; segIdx: number }[]; section?: string; text?: string }

/** Collapse a run of segments into the chord changes (no repeats). */
export function changes(segs: Seg[], from: number, to: number) {
  const out: { label: string; i: number; start: number }[] = []
  segs.forEach((s, i) => {
    if (s.end <= from + 0.01 || s.start >= to - 0.01) return
    if (s.label === 'N' || (out.length && out[out.length - 1].label === s.label)) return
    out.push({ label: s.label, i, start: s.start })
  })
  return out
}

export function segsFor(a: Analysis, level: string): Seg[] {
  if (level !== 'advanced' && a.simplified?.[level]) return a.simplified[level]
  return a.chords
}

/** Lyric lines with each chord change attached to the word it falls on (+ instrumental lines). */
export function buildLines(a: Analysis, segs: Seg[]): Line[] {
  const L = a.lyrics?.lines || []
  if (!L.length) return []
  const downs = a.beats?.downbeats || []
  const out: Line[] = []
  const first = L[0].start
  const pre = changes(segs, 0, first)
  if (pre.length) out.push({ start: 0, end: first, words: [], inst: pre.map((c) => ({ label: c.label, segIdx: c.i })) })
  L.forEach((ln, li) => {
    const nextStart = L[li + 1]?.start ?? (a.audio?.duration || ln.end + 8)
    const ws: Word[] = ln.words.map((w, wi) => ({ start: w.start, end: w.end, word: w.word, chord: null, segIdx: -1,
      bar: downs.some((d) => d >= w.start - 0.05 && d < (ln.words[wi + 1]?.start ?? ln.end)) }))
    if (!ws.length) return
    const ch = changes(segs, ln.start, Math.min(nextStart, ln.end + 0.5))
    ch.forEach((c) => {
      let k = 0
      ws.forEach((w, wi) => { if (w.start <= c.start + 0.15) k = wi })
      if (!ws[k].chord) { ws[k].chord = c.label; ws[k].segIdx = c.i } else if (k + 1 < ws.length && !ws[k + 1].chord) { ws[k + 1].chord = c.label; ws[k + 1].segIdx = c.i }
    })
    out.push({ start: ln.start, end: ln.end, words: ws, text: ln.text })
    const gap = changes(segs, ln.end + 0.5, nextStart)
    if (nextStart - ln.end > 6 && gap.length > 1) out.push({ start: ln.end, end: nextStart, words: [], inst: gap.map((c) => ({ label: c.label, segIdx: c.i })) })
  })
  // section names on the first line of each section
  for (const s of a.sections || []) {
    const ln = out.find((l) => l.end > s.start + 0.2)
    if (ln && !ln.section) ln.section = s.name
  }
  return out
}

export interface Measure { start: number; end: number; cells: { label: string; segIdx: number }[]; words: string[]; section?: string }

/** Measures with the chord that starts on each beat (empty label = keep playing the previous one). */
export function buildMeasures(a: Analysis, segs: Seg[]): Measure[] {
  const bars = buildBars(a)
  const dur = a.audio?.duration || 0
  const words = (a.lyrics?.lines || []).flatMap((l) => l.words)
  const secAt = new Map<number, string>()
  for (const s of a.sections || []) {
    let bi = 0, d = 1e9
    bars.forEach((b, i) => { const dd = Math.abs(b.start - s.start); if (dd < d) { d = dd; bi = i } })
    if (!secAt.has(bi)) secAt.set(bi, s.name)
  }
  let last = ''
  return bars.map((b, bi) => {
    const end = bars[bi + 1]?.start ?? dur
    const cells = b.beats.map((bt, j) => {
      const nb = b.beats[j + 1] ?? end
      let si = segs.findIndex((s) => s.start >= bt - 0.08 && s.start < nb - 0.08 && s.label !== 'N')
      if (si < 0 && j === 0 && !last) { const k = segIndexAt(segs, bt + 0.02); if (k >= 0 && segs[k].label !== 'N') si = k }
      let lab = si >= 0 ? segs[si].label : ''
      if (lab && lab === last && j > 0) lab = ''
      if (lab) last = lab
      return { label: lab, segIdx: si }
    })
    // a measure that starts mid-chord shows that chord on beat 1 so every printed bar reads on its own
    if (!cells[0]?.label && last) {
      const k = segIndexAt(segs, b.start + 0.02)
      if (k >= 0 && segs[k].label !== 'N') cells[0] = { label: segs[k].label, segIdx: k }
    }
    return { start: b.start, end, cells, words: words.filter((w) => w.start >= b.start - 0.05 && w.start < end - 0.05).map((w) => w.word), section: secAt.get(bi) }
  })
}

export type ChordNames = 'letters' | 'solfege' | 'arabic'
const SOLF_S = ['Do', 'Do#', 'Re', 'Re#', 'Mi', 'Fa', 'Fa#', 'Sol', 'Sol#', 'La', 'La#', 'Si']
const SOLF_F = ['Do', 'Reb', 'Re', 'Mib', 'Mi', 'Fa', 'Solb', 'Sol', 'Lab', 'La', 'Sib', 'Si']
const AR_S = ['دو', 'دو#', 'ري', 'ري#', 'مي', 'فا', 'فا#', 'صول', 'صول#', 'لا', 'لا#', 'سي']
const AR_F = ['دو', 'ريb', 'ري', 'ميb', 'مي', 'فا', 'صولb', 'صول', 'لاb', 'لا', 'سيb', 'سي']

/** Transpose a stored label by `shift` semitones (keeps N / unknown labels). */
export function shiftLabel(l: string, shift: number) {
  if (!shift) return l
  const c = safeParse(l)
  return c && c.root !== null ? toLabel(tr(c, shift)) : l
}

/** Display name of a (already transposed) label in the chosen naming system. */
export function chordName(l: string, flats: boolean, names: ChordNames = 'letters'): string {
  if (!l || l === 'N') return '–'
  const txt = display(l, flats)
  if (names === 'letters') return txt
  const c = safeParse(l)
  if (!c || c.root === null) return txt
  const table = names === 'arabic' ? (flats ? AR_F : AR_S) : (flats ? SOLF_F : SOLF_S)
  // display() = Root + suffix (+ /Bass) — swap the letter names, keep the suffix
  const m = txt.match(/^([A-G][#b]?)(.*?)(?:\/([A-G][#b]?))?$/)
  if (!m) return txt
  const bass = c.bass !== null && c.bass !== undefined ? '/' + table[c.bass] : ''
  return table[c.root] + m[2] + bass
}

const NASH_MAJ = ['1', 'b2', '2', 'b3', '3', '4', '#4', '5', 'b6', '6', 'b7', '7']
/** Nashville number of a label relative to the key (minor keys count from the relative major's 6 → we use 1 = tonic). */
export function nashville(l: string, keyRoot: number, flats = false): string {
  if (!l || l === 'N') return '–'
  const c = safeParse(l)
  if (!c || c.root === null) return l
  const deg = NASH_MAJ[(c.root - keyRoot + 120) % 12]
  const txt = display(l, flats)
  const m = txt.match(/^[A-G][#b]?(.*?)(?:\/[A-G][#b]?)?$/)
  let suf = m ? m[1] : ''
  suf = suf.replace(/^m(?!aj)/, '-')
  const bass = c.bass !== null && c.bass !== undefined ? '/' + NASH_MAJ[(c.bass - keyRoot + 120) % 12] : ''
  return deg + suf + bass
}

/** Unique chord labels in order of first appearance. */
export function uniqueChords(segs: Seg[]): string[] {
  const u: string[] = []
  segs.forEach((s) => { if (s.label !== 'N' && !u.includes(s.label)) u.push(s.label) })
  return u
}

export type LyricsMode = 'original' | 'franco' | 'translation' | 'off'

/** Helper line under a lyric line: Franco for Arabic, Arabic letters for English, or a translation. */
export function helperLine(text: string, mode: LyricsMode, translation?: string): string {
  if (!text) return ''
  if (mode === 'franco') return isArabic(text) ? franco(text) : arabicLetters(text)
  if (mode === 'translation') return translation || ''
  return ''
}

/** English → Arabic letters (how it sounds), rule-based. */
export function arabicLetters(text: string): string {
  const rules: [RegExp, string][] = [
    [/tion\b/g, 'شن'], [/sh/g, 'ش'], [/ch/g, 'تش'], [/th/g, 'ذ'], [/ph/g, 'ف'], [/ck/g, 'ك'], [/qu/g, 'كو'], [/oo/g, 'و'], [/ee/g, 'ي'],
    [/ea/g, 'ي'], [/ou/g, 'او'], [/ow\b/g, 'او'], [/igh/g, 'اي'], [/ay\b/g, 'اي'], [/y\b/g, 'ي'], [/gh/g, ''],
    [/a/g, 'ا'], [/b/g, 'ب'], [/c(?=[eiy])/g, 'س'], [/c/g, 'ك'], [/d/g, 'د'], [/e\b/g, ''], [/e/g, 'ي'], [/f/g, 'ف'], [/g/g, 'ج'],
    [/h/g, 'ه'], [/i/g, 'ي'], [/j/g, 'ج'], [/k/g, 'ك'], [/l/g, 'ل'], [/m/g, 'م'], [/n/g, 'ن'], [/o/g, 'و'], [/p/g, 'ب'], [/q/g, 'ك'],
    [/r/g, 'ر'], [/s/g, 'س'], [/t/g, 'ت'], [/u/g, 'ا'], [/v/g, 'ف'], [/w/g, 'و'], [/x/g, 'كس'], [/y/g, 'ي'], [/z/g, 'ز'],
  ]
  return text.toLowerCase().split(/(\s+)/).map((w) => {
    if (/\s/.test(w) || !/[a-z]/.test(w)) return w
    let s = w.replace(/[^a-z']/g, '').replace(/'/g, '')
    for (const [re, to] of rules) s = s.replace(re, to)
    return /^[اوي]/.test(s) ? s : (/^[aeiou]/.test(w) ? 'ا' + s : s)
  }).join('')
}

/** "D major" style key name after transpose. */
export function keyName(a: Analysis, transpose: number, flats: boolean): string {
  if (!a.key) return '–'
  const r = (((a.key.root + transpose) % 12) + 12) % 12
  const n = display(toLabel({ root: r, quality: a.key.mode === 'major' ? 'maj' : 'min', bass: null }), flats).replace(/m$/, '')
  return `${n} ${a.key.mode === 'major' ? 'major' : 'minor'}`
}

export function isArabicSong(a: Analysis) {
  return isArabic((a.lyrics?.lines || []).slice(0, 4).map((l) => l.text).join(' '))
}
