// Chord symbol utilities (mirror of backend chordlab/theory/chords.py)
import { useSettings } from './store'

export const SHARPS = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
// Fixed-do solfège, as used by many Arabic and European musicians
const SOL_SHARP = ['Do', 'Do#', 'Re', 'Re#', 'Mi', 'Fa', 'Fa#', 'Sol', 'Sol#', 'La', 'La#', 'Si']
const SOL_FLAT = ['Do', 'Reb', 'Re', 'Mib', 'Mi', 'Fa', 'Solb', 'Sol', 'Lab', 'La', 'Sib', 'Si']
const SOL_AR_SHARP = ['دو', 'دو#', 'ري', 'ري#', 'مي', 'فا', 'فا#', 'صول', 'صول#', 'لا', 'لا#', 'سي']
const SOL_AR_FLAT = ['دو', 'ريb', 'ري', 'ميb', 'مي', 'فا', 'صولb', 'صول', 'لاb', 'لا', 'سيb', 'سي']
// longest names first so "Sol" wins over "Si"-style prefixes and "صول" over "سول"
const SOLFEGE_IN: [string, number][] = [
  ['sol', 7], ['do', 0], ['ut', 0], ['re', 2], ['ré', 2], ['mi', 4], ['fa', 5], ['so', 7], ['la', 9], ['si', 11], ['ti', 11],
  ['صول', 7], ['سول', 7], ['دو', 0], ['ري', 2], ['رى', 2], ['مي', 4], ['مى', 4], ['فا', 5], ['لا', 9], ['سي', 11], ['سى', 11],
]

function noteNames(flats: boolean): string[] {
  const n = useSettings.getState().notation
  if (n === 'solfege') return flats ? SOL_FLAT : SOL_SHARP
  if (n === 'solfege_ar') return flats ? SOL_AR_FLAT : SOL_AR_SHARP
  return flats ? FLATS : SHARPS
}

/** Convert a leading solfège note name ("Sol", "La", "صول") to a letter name so the rest of the parser works. */
function solfegeToLetter(s: string): string {
  const low = s.toLowerCase()
  for (const [name, pc] of SOLFEGE_IN) {
    if (low.startsWith(name)) {
      const rest = s.slice(name.length).replace(/^\s+/, '')
      // Arabic quality words: م / مينور = minor, ماجور / ماجير = major
      return SHARPS[pc][0] + rest.replace(/^(مينور|م)(?=$|[\d/\s(]|add|sus|aj)/, 'm').replace(/^(ماجور|ماجير)/, '')
    }
  }
  return s
}
export const FLATS = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B']

export const QUALITIES: Record<string, [number[], string]> = {
  maj: [[0, 4, 7], ''], min: [[0, 3, 7], 'm'], dim: [[0, 3, 6], 'dim'], aug: [[0, 4, 8], 'aug'],
  sus2: [[0, 2, 7], 'sus2'], sus4: [[0, 5, 7], 'sus4'], '5': [[0, 7], '5'], maj6: [[0, 4, 7, 9], '6'],
  min6: [[0, 3, 7, 9], 'm6'], '7': [[0, 4, 7, 10], '7'], maj7: [[0, 4, 7, 11], 'maj7'], min7: [[0, 3, 7, 10], 'm7'],
  minmaj7: [[0, 3, 7, 11], 'm(maj7)'], dim7: [[0, 3, 6, 9], 'dim7'], hdim7: [[0, 3, 6, 10], 'm7b5'],
  aug7: [[0, 4, 8, 10], '7#5'], '7sus4': [[0, 5, 7, 10], '7sus4'], add9: [[0, 2, 4, 7], 'add9'],
  madd9: [[0, 2, 3, 7], 'm(add9)'], add11: [[0, 4, 5, 7], 'add11'], '69': [[0, 2, 4, 7, 9], '6/9'],
  m69: [[0, 2, 3, 7, 9], 'm6/9'], '9': [[0, 2, 4, 7, 10], '9'], maj9: [[0, 2, 4, 7, 11], 'maj9'],
  min9: [[0, 2, 3, 7, 10], 'm9'], '11': [[0, 2, 4, 5, 7, 10], '11'], min11: [[0, 2, 3, 5, 7, 10], 'm11'],
  '13': [[0, 2, 4, 7, 9, 10], '13'], maj13: [[0, 2, 4, 7, 9, 11], 'maj13'], min13: [[0, 2, 3, 7, 9, 10], 'm13'],
  '7b9': [[0, 1, 4, 7, 10], '7b9'], '7#9': [[0, 3, 4, 7, 10], '7#9'], '7#11': [[0, 4, 6, 7, 10], '7#11'],
  '7b13': [[0, 4, 7, 8, 10], '7b13'], 'maj7#11': [[0, 4, 6, 7, 11], 'maj7#11'], '9sus4': [[0, 2, 5, 7, 10], '9sus4'],
}
const SUFFIX: Record<string, string> = Object.fromEntries(Object.entries(QUALITIES).map(([q, [, s]]) => [s, q]))
Object.assign(SUFFIX, { M: 'maj', '-': 'min', min: 'min', maj: 'maj', m7b5: 'hdim7', ø: 'hdim7', '°': 'dim', '°7': 'dim7',
  '+': 'aug', sus: 'sus4', M7: 'maj7', mmaj7: 'minmaj7', add2: 'add9', madd9: 'madd9', '69': '69', m9: 'min9', m11: 'min11' })

export interface Chord { root: number | null; quality: string; bass: number | null }

export function notePc(s: string): number {
  const m = /^([A-Ga-g])([#b♯♭]*)/.exec(s.trim())
  if (!m) throw new Error('bad note ' + s)
  let pc = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[m[1].toUpperCase() as 'C']
  for (const a of m[2]) pc += a === '#' || a === '♯' ? 1 : -1
  return ((pc % 12) + 12) % 12
}

export function parse(label: string): Chord {
  // letter names first (so Fadd9 / Faug stay F chords), then solfège (Fa, Sol, لا م …)
  try { return parseLetters((label || '').trim()) } catch (e) {
    const sol = solfegeToLetter((label || '').trim())
    if (sol === (label || '').trim()) throw e
    return parseLetters(sol)
  }
}

function parseLetters(label: string): Chord {
  let s = label
  if (!s || s === 'N' || s === 'N.C.' || s === 'X') return { root: null, quality: 'maj', bass: null }
  let bass: number | null = null
  const slash = s.lastIndexOf('/')
  if (slash > 0) {
    const tail = s.slice(slash + 1)
    const tl = solfegeToLetter(tail)
    if (/^[A-Ga-g]([#b♯♭]|$)/.test(tl) && /^[A-Ga-g][#b♯♭]?$/.test(tl)) { bass = notePc(tl); s = s.slice(0, slash) }
  }
  const m = /^([A-Ga-g][#b♯♭]*)/.exec(s)
  if (!m) throw new Error('bad chord ' + label)
  const root = notePc(m[1])
  let rest = s.slice(m[1].length)
  let q: string | undefined
  if (rest.startsWith(':')) { rest = rest.slice(1); q = QUALITIES[rest] ? rest : SUFFIX[rest] }
  else q = SUFFIX[rest]
  if (!q) throw new Error('unknown quality ' + rest)
  return { root, quality: q, bass: bass === root ? null : bass }
}

export function label(c: Chord): string {
  if (c.root === null) return 'N'
  return `${SHARPS[c.root]}:${c.quality}` + (c.bass !== null ? '/' + SHARPS[c.bass] : '')
}

export function display(c: Chord | string, flats = false): string {
  const ch = typeof c === 'string' ? safeParse(c) : c
  if (!ch || ch.root === null) return 'N.C.'
  const names = noteNames(flats)
  let suffix = QUALITIES[ch.quality][1]
  if (useSettings.getState().notation === 'solfege_ar' && /^m(?!aj)/.test(suffix)) suffix = ' م' + suffix.slice(1)
  return names[ch.root] + suffix + (ch.bass !== null ? '/' + names[ch.bass] : '')
}

export function safeParse(l: string): Chord | null {
  try { return parse(l) } catch { return null }
}

export function transpose(c: Chord, n: number): Chord {
  if (c.root === null) return c
  const t = (x: number) => (((x + n) % 12) + 12) % 12
  return { root: t(c.root), quality: c.quality, bass: c.bass === null ? null : t(c.bass) }
}

export function transposeLabel(l: string, n: number): string {
  const c = safeParse(l)
  return c ? label(transpose(c, n)) : l
}

export function pitchClasses(c: Chord): number[] {
  if (c.root === null) return []
  const pcs = QUALITIES[c.quality][0].map((i) => (c.root! + i) % 12)
  if (c.bass !== null && !pcs.includes(c.bass)) pcs.push(c.bass)
  return pcs
}

export function noteName(midi: number, flats = false): string {
  return (flats ? FLATS : SHARPS)[midi % 12] + (Math.floor(midi / 12) - 1)
}

export const fmtTime = (t: number) => {
  if (!isFinite(t)) return '0:00'
  const m = Math.floor(t / 60), s = Math.floor(t % 60)
  return `${m}:${s.toString().padStart(2, '0')}`
}
