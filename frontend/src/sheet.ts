// Chord sheets: ChordPro parsing/serialising, transpose, skill levels, key, RTL detection.
//
// Stored format is ChordPro, the de-facto standard for chord sheets:
//   {title: يسوع فادي حياتي}
//   {key: F}
//   {c: العدد}                    <- section label
//   [F]يسوع [C]فادي حياتي          <- chord placed on the word that follows it
import { display, FLATS, label as toLabel, parse, safeParse, SHARPS, transpose } from './chords'

export type Level = 'hard' | 'medium' | 'simple'
export interface Token { chords: string[]; word: string }
export type Line =
  | { kind: 'lyric'; tokens: Token[] }
  | { kind: 'section'; text: string }
  | { kind: 'comment'; text: string }
  | { kind: 'blank' }
export interface Sheet {
  id: string; title: string; artist: string; key: string; text: string
  song_id?: string | null; updated: number; capo?: number
}

const DIRECTIVE = /^\{\s*([a-z_]+)\s*(?::\s*(.*?))?\s*\}$/i
const SECTION_DIRECTIVES: Record<string, string> = {
  c: '', comment: '', ci: '', comment_italic: '', soc: 'Chorus', start_of_chorus: 'Chorus',
  sov: 'Verse', start_of_verse: 'Verse', sob: 'Bridge', start_of_bridge: 'Bridge',
}

export function parseSheet(text: string): { meta: Record<string, string>; lines: Line[] } {
  const meta: Record<string, string> = {}
  const lines: Line[] = []
  for (const raw of text.replace(/\r/g, '').split('\n')) {
    const s = raw.trim()
    if (!s) { if (lines.length && lines[lines.length - 1].kind !== 'blank') lines.push({ kind: 'blank' }); continue }
    const d = DIRECTIVE.exec(s)
    if (d) {
      const name = d[1].toLowerCase(), val = (d[2] || '').trim()
      if (name in SECTION_DIRECTIVES) { if (val || SECTION_DIRECTIVES[name]) lines.push({ kind: 'section', text: val || SECTION_DIRECTIVES[name] }) }
      else if (!name.startsWith('end_of') && !['eoc', 'eov', 'eob'].includes(name)) meta[name === 't' ? 'title' : name === 'st' ? 'artist' : name] = val
      continue
    }
    if (s.startsWith('#')) continue
    lines.push({ kind: 'lyric', tokens: tokenize(raw) })
  }
  while (lines.length && lines[lines.length - 1].kind === 'blank') lines.pop()
  return { meta, lines }
}

/** "[F]يسوع [C]فادي حياتي" -> tokens; chords attach to the following word. */
export function tokenize(line: string): Token[] {
  const tokens: Token[] = []
  let pending: string[] = []
  let word = ''
  const flush = () => {
    if (word || pending.length) tokens.push({ chords: pending, word })
    pending = []; word = ''
  }
  let i = 0
  while (i < line.length) {
    const ch = line[i]
    if (ch === '[') {
      const j = line.indexOf(']', i)
      if (j > i) {
        if (word) flush()
        pending.push(line.slice(i + 1, j).trim())
        i = j + 1
        continue
      }
    }
    if (/\s/.test(ch)) { if (word || pending.length) flush(); i++; continue }
    word += ch
    i++
  }
  flush()
  return tokens
}

export function serializeTokens(tokens: Token[]): string {
  return tokens.map((t) => t.chords.map((c) => `[${c}]`).join('') + t.word).join(' ')
}

export function serializeSheet(meta: Record<string, string>, lines: Line[]): string {
  const out: string[] = []
  for (const k of ['title', 'artist', 'key', 'capo', 'tempo']) if (meta[k]) out.push(`{${k}: ${meta[k]}}`)
  if (out.length) out.push('')
  for (const l of lines) {
    if (l.kind === 'section') out.push(`{c: ${l.text}}`)
    else if (l.kind === 'comment') out.push(`# ${l.text}`)
    else if (l.kind === 'blank') out.push('')
    else out.push(serializeTokens(l.tokens))
  }
  return out.join('\n')
}

// ---------------------------------------------------------------- levels (mirror of backend simplify.py)
const MEDIUM: Record<string, string> = {
  '9': '7', '11': '7', '13': '7', '7b9': '7', '7#9': '7', '7#11': '7', '7b13': '7', maj9: 'maj7', maj13: 'maj7',
  'maj7#11': 'maj7', min9: 'min7', min11: 'min7', min13: 'min7', add9: 'maj', add11: 'maj', madd9: 'min',
  '69': 'maj6', m69: 'min6', '9sus4': '7sus4', aug7: '7', minmaj7: 'min',
}
const FAMILY: Record<string, 'maj' | 'min'> = {
  maj: 'maj', maj6: 'maj', '7': 'maj', maj7: 'maj', add9: 'maj', add11: 'maj', '69': 'maj', '9': 'maj', maj9: 'maj',
  '11': 'maj', '13': 'maj', maj13: 'maj', '7b9': 'maj', '7#9': 'maj', '7#11': 'maj', '7b13': 'maj', 'maj7#11': 'maj',
  aug: 'maj', aug7: 'maj', sus2: 'maj', sus4: 'maj', '7sus4': 'maj', '9sus4': 'maj', '5': 'maj',
  min: 'min', min6: 'min', min7: 'min', minmaj7: 'min', madd9: 'min', m69: 'min', min9: 'min', min11: 'min', min13: 'min',
  dim: 'min', dim7: 'min', hdim7: 'min',
}

export function levelChord(lab: string, level: Level): string {
  const c = safeParse(lab)
  if (!c || c.root === null || level === 'hard') return lab
  if (level === 'medium') return toLabel({ ...c, quality: MEDIUM[c.quality] ?? c.quality })
  const q = ['7', '9', '13', '7sus4'].includes(c.quality) ? '7' : FAMILY[c.quality] ?? 'maj'
  return toLabel({ root: c.root, quality: q, bass: null })
}

/** Display a chord written in the sheet after transpose + level, keeping the user's text if unparseable. */
export function renderChord(raw: string, semis: number, level: Level, flats: boolean): string {
  const c = safeParse(raw)
  if (!c) return raw
  if (c.root === null) return raw
  return display(levelChord(toLabel(transpose(c, semis)), level), flats)
}

// ---------------------------------------------------------------- key, direction
export function allChords(lines: Line[]): string[] {
  const out: string[] = []
  for (const l of lines) if (l.kind === 'lyric') for (const t of l.tokens) out.push(...t.chords)
  return out
}

export function guessKey(meta: Record<string, string>, lines: Line[]): { root: number; minor: boolean } | null {
  const k = meta.key && safeParse(meta.key)
  if (k && k.root !== null) return { root: k.root, minor: k.quality.startsWith('min') }
  const chords = allChords(lines).map(safeParse).filter((c): c is NonNullable<typeof c> => !!c && c.root !== null)
  if (!chords.length) return null
  // Krumhansl-style scoring of chord roots + thirds; tie-break on first/last chord
  const prof = new Array(12).fill(0)
  chords.forEach((c) => { prof[c.root!] += 2; prof[(c.root! + (c.quality.startsWith('min') || c.quality.includes('dim') ? 3 : 4)) % 12] += 1; prof[(c.root! + 7) % 12] += 1 })
  const MAJ = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88]
  const MIN = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17]
  let best = { s: -Infinity, root: 0, minor: false }
  for (let r = 0; r < 12; r++) for (const [prf, minor] of [[MAJ, false], [MIN, true]] as const) {
    let s = 0
    for (let i = 0; i < 12; i++) s += prof[(i + r) % 12] * prf[i]
    const first = chords[0], last = chords[chords.length - 1]
    if (first.root === r && first.quality.startsWith('min') === minor) s += 8
    if (last.root === r && last.quality.startsWith('min') === minor) s += 6
    if (s > best.s) best = { s, root: r, minor }
  }
  return { root: best.root, minor: best.minor }
}

export function keyUsesFlats(root: number, minor: boolean): boolean {
  const major = minor ? (root + 3) % 12 : root
  return ['F', 'Bb', 'Eb', 'Ab', 'Db'].includes(FLATS[major])
}

export function keyName(root: number, minor: boolean, flats: boolean) {
  return (flats ? FLATS : SHARPS)[((root % 12) + 12) % 12] + (minor ? 'm' : '')
}

export function isRTL(text: string) {
  const rtl = (text.match(/[֐-ࣿיִ-﷿ﹰ-﻿]/g) || []).length
  const ltr = (text.match(/[A-Za-zÀ-ɏ]/g) || []).length
  return rtl > ltr
}

// ---------------------------------------------------------------- import "chords over lyrics" text
const CHORD_TOKEN = /^[A-G][#b♯♭]?(?:[a-zA-Z0-9#b+°ø()/-]*)$/
export function isChordLine(s: string) {
  const toks = s.trim().split(/\s+/).filter(Boolean)
  const SOLFEGE = /^(Do|Re|Ré|Mi|Fa|Sol|La|Si)([#b]?)(m|7|maj|dim|aug|sus|add|\/|$)/
  return toks.length > 0 && toks.every((t) => ((CHORD_TOKEN.test(t) || SOLFEGE.test(t)) && safeParse(t) !== null) || t === '|' || t === '-' || t === 'N.C.')
}

/** Convert a pasted chords-over-lyrics sheet (the common web format) to ChordPro. */
export function chordsOverLyricsToChordPro(text: string): string {
  const src = text.replace(/\r/g, '').split('\n')
  const out: string[] = []
  for (let i = 0; i < src.length; i++) {
    const line = src[i]
    const sec = /^\s*\[?\s*(intro|verse|chorus|bridge|pre-?chorus|outro|interlude|solo)[^\]]*\]?\s*:?\s*$/i.exec(line)
    if (sec) { out.push(`{c: ${line.trim().replace(/^\[|\]$/g, '').replace(/:$/, '')}}`); continue }
    if (isChordLine(line) && i + 1 < src.length && src[i + 1].trim() && !isChordLine(src[i + 1])) {
      const lyric = src[i + 1]
      const rtl = isRTL(lyric)
      const chords: { col: number; c: string }[] = []
      line.replace(/\S+/g, (m, col: number) => { if (safeParse(m)) chords.push({ col, c: m }); return m })  // letters or Do-Re-Mi
      // word start columns in the lyric line (visual columns from the start of the reading direction)
      const words: { col: number; w: string }[] = []
      lyric.replace(/\S+/g, (m, col: number) => { words.push({ col, w: m }); return m })
      const tokens: Token[] = words.map((w) => ({ chords: [], word: w.w }))
      for (const ch of chords) {
        let wi = 0
        if (!rtl) {
          words.forEach((w, k) => { if (w.col <= ch.col + 1) wi = k })
        } else {
          // RTL lyrics are stored in logical order: align by distance from the right edge
          const target = line.trimEnd().length - ch.col - ch.c.length
          let d = Infinity
          words.forEach((w, k) => { const right = lyric.trimEnd().length - w.col - w.w.length; if (Math.abs(right - target) < d) { d = Math.abs(right - target); wi = k } })
        }
        tokens[wi]?.chords.push(ch.c)
      }
      out.push(serializeTokens(tokens))
      i++
      continue
    }
    if (isChordLine(line)) { out.push(line.trim().split(/\s+/).map((c) => `[${c}]`).join(' ')); continue }
    out.push(line)
  }
  return out.join('\n')
}

export function looksLikeChordPro(text: string) { return /\[[A-G][^\]]*\]/.test(text) || /^\{.+\}$/m.test(text) }

export function newId() { return Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4) }

export const LEVEL_LABEL: Record<Level, string> = { simple: 'Simple', medium: 'Medium', hard: 'Hard' }

export { parse as parseChord }
