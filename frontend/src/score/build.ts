// Builds alphaTab scores (standard notation, tab, slash charts, drums) from ChordLab analysis data.
//
// Two sources per instrument:
//   recorded - notes transcribed from the audio (quantised to a 16th-note grid on the song's real beats)
//   arranged - clean parts written from the chord progression (patterns get busier from simple -> hard)
import * as alphaTab from '@coderline/alphatab'
import { display, parse, QUALITIES, safeParse } from '../chords'

const M = alphaTab.model

export type SheetType = 'lead' | 'part' | 'chart' | 'full'
export type Instrument = 'vocals' | 'piano' | 'acoustic' | 'electric' | 'bass' | 'drums'
export type Source = 'recorded' | 'arranged'
export type Level = 'simple' | 'medium' | 'hard'

export interface NoteEv { start: number; end: number; pitch: number; velocity?: number }
export interface WordEv { start: number; word: string }
export interface ScoreInput {
  title: string; artist: string
  beats: number[]; positions: number[]; bpm: number; beatsPerBar: number
  chords: { start: number; end: number; label: string }[] // already transposed / simplified
  sections: { start: number; name: string }[]
  words: WordEv[] | null
  keyRoot: number; keyMinor: boolean; flats: boolean
  parts: Partial<Record<Instrument, NoteEv[]>>
  guitarShapes: Record<string, (number | null)[]> // chord label -> frets low string first
}
export interface ScoreOptions {
  type: SheetType; instrument: Instrument; source: Source; words: boolean
  notation: 'score' | 'tab' | 'both'; level: Level
}

export const INSTRUMENT_INFO: Record<Instrument, { name: string; program: number; channel: number }> = {
  vocals: { name: 'Melody', program: 73, channel: 0 },
  piano: { name: 'Piano', program: 0, channel: 1 },
  acoustic: { name: 'Acoustic guitar', program: 25, channel: 2 },
  electric: { name: 'Electric guitar', program: 27, channel: 3 },
  bass: { name: 'Bass guitar', program: 33, channel: 4 },
  drums: { name: 'Drums', program: 0, channel: 9 },
}
const GUITAR_TUNING = [64, 59, 55, 50, 45, 40]
const BASS_TUNING = [43, 38, 33, 28]
const TICKS_PER_BEAT = 4 // 16th notes

// ---------------------------------------------------------------- grid
interface BarGrid { start: number; beats: number[] } // beat times of this bar
function bars(inp: ScoreInput): BarGrid[] {
  const out: BarGrid[] = []
  inp.beats.forEach((t, i) => {
    if (inp.positions[i] === 1 || !out.length) out.push({ start: t, beats: [] })
    out[out.length - 1].beats.push(t)
  })
  // pad a short pickup bar to a full bar so every bar has the same length
  if (out.length && out[0].beats.length < inp.beatsPerBar) {
    const spb = 60 / (inp.bpm || 120)
    while (out[0].beats.length < inp.beatsPerBar) out[0].beats.unshift(out[0].beats[0] - spb)
    out[0].start = out[0].beats[0]
  }
  return out.filter((b) => b.beats.length === inp.beatsPerBar)
}

/** time -> absolute tick on the 16th grid (bar index * barTicks + tick) */
function tickOf(t: number, grid: BarGrid[], bpb: number): number {
  const all: number[] = grid.flatMap((b) => b.beats)
  if (!all.length) return 0
  let i = all.findIndex((b) => b > t) - 1
  if (i < 0) i = t < all[0] ? 0 : all.length - 1
  const next = all[i + 1] ?? all[i] + (all[i] - (all[i - 1] ?? all[i] - 0.5))
  const frac = Math.max(0, Math.min(1, (t - all[i]) / Math.max(0.05, next - all[i])))
  return i * TICKS_PER_BEAT + Math.round(frac * TICKS_PER_BEAT)
}

// ---------------------------------------------------------------- events
interface Ev { tick: number; len: number; pitches: number[]; chord?: string; lyric?: string; text?: string; frets?: (number | null)[] }

function chordAtTick(inp: ScoreInput, grid: BarGrid[], tick: number): string {
  const bpb = inp.beatsPerBar
  const bar = grid[Math.floor(tick / (bpb * TICKS_PER_BEAT))]
  if (!bar) return 'N'
  const local = tick % (bpb * TICKS_PER_BEAT)
  const t = bar.beats[Math.floor(local / TICKS_PER_BEAT)] + 0.02
  const seg = [...inp.chords].reverse().find((c) => c.start <= t)
  return seg && t < seg.end + 0.05 ? seg.label : 'N'
}

/** Chord symbols: at every tick where the chord changes (checked on each beat). */
function chordChanges(inp: ScoreInput, grid: BarGrid[]): Map<number, string> {
  const m = new Map<number, string>()
  let prev = ''
  const total = grid.length * inp.beatsPerBar * TICKS_PER_BEAT
  for (let tk = 0; tk < total; tk += TICKS_PER_BEAT) {
    const c = chordAtTick(inp, grid, tk)
    if (c !== prev) { if (c !== 'N') m.set(tk, c); prev = c }
  }
  return m
}

function wordsAt(inp: ScoreInput, grid: BarGrid[]): Map<number, string> {
  const m = new Map<number, string>()
  for (const w of inp.words || []) {
    const tk = tickOf(w.start, grid, inp.beatsPerBar)
    m.set(tk, m.has(tk) ? m.get(tk) + ' ' + w.word : w.word)
  }
  return m
}

/** Transcribed notes -> monophonic-rhythm events (simultaneous notes form a chord). */
function recordedEvents(notes: NoteEv[], grid: BarGrid[], bpb: number, maxPoly = 4): Ev[] {
  const byTick = new Map<number, NoteEv[]>()
  for (const n of notes) {
    const tk = tickOf(n.start, grid, bpb)
    if (!byTick.has(tk)) byTick.set(tk, [])
    byTick.get(tk)!.push(n)
  }
  const ticks = [...byTick.keys()].sort((a, b) => a - b)
  return ticks.map((tk, i) => {
    const group = byTick.get(tk)!.sort((a, b) => (b.velocity ?? 0) - (a.velocity ?? 0)).slice(0, maxPoly)
    const endTk = Math.max(tk + 1, Math.min(...group.map((n) => tickOf(n.end, grid, bpb))))
    const nextTk = ticks[i + 1] ?? endTk
    return { tick: tk, len: Math.max(1, Math.min(endTk, nextTk) - tk), pitches: [...new Set(group.map((n) => n.pitch))].sort((a, b) => a - b) }
  })
}

// ---------------------------------------------------------------- arranged parts (from chords)
function voicing(label: string, low = 55): number[] {
  const c = safeParse(label)
  if (!c || c.root === null) return []
  let root = c.root
  while (root + 12 <= low + 12) root += 12
  while (root < low) root += 12
  return QUALITIES[c.quality][0].slice(0, 4).map((iv) => root + iv).map((p) => (p > low + 16 ? p - 12 : p)).sort((a, b) => a - b)
}
function bassNote(label: string, low = 28): number | null {
  const c = safeParse(label)
  if (!c || c.root === null) return null
  let p = (c.bass ?? c.root)
  while (p < low) p += 12
  return p
}

const PATTERNS: Record<string, Record<Level, number[][]>> = {
  // per beat: list of [offsetTick, lenTicks]; '4/4' patterns repeat per bar of 4 beats
  pianoRH: { simple: [[0, 16]], medium: [[0, 4], [4, 4], [8, 4], [12, 4]], hard: [[0, 3], [3, 3], [6, 2], [8, 4], [12, 2], [14, 2]] },
  pianoLH: { simple: [[0, 16]], medium: [[0, 8], [8, 8]], hard: [[0, 4], [4, 4], [8, 4], [12, 4]] },
  strum: { simple: [[0, 4], [4, 4], [8, 4], [12, 4]], medium: [[0, 4], [4, 2], [6, 2], [8, 2], [10, 2], [12, 4]], hard: [[0, 2], [2, 2], [4, 2], [6, 2], [8, 2], [10, 2], [12, 2], [14, 2]] },
  electric: { simple: [[0, 8], [8, 8]], medium: [[0, 2], [2, 2], [4, 2], [6, 2], [8, 2], [10, 2], [12, 2], [14, 2]], hard: [[0, 2], [2, 2], [4, 2], [6, 2], [8, 2], [10, 2], [12, 2], [14, 2]] },
  bass: { simple: [[0, 16]], medium: [[0, 8], [8, 8]], hard: [[0, 4], [4, 2], [6, 2], [8, 4], [12, 4]] },
}

function scalePattern(p: number[][], barTicks: number): number[][] {
  if (barTicks === 16) return p
  const f = barTicks / 16
  return p.map(([o, l]) => [Math.round(o * f), Math.max(1, Math.round(l * f))]).filter(([o]) => o < barTicks)
}

function arrangedEvents(inp: ScoreInput, grid: BarGrid[], kind: 'pianoRH' | 'pianoLH' | 'strum' | 'electric' | 'bass', level: Level): Ev[] {
  const barTicks = inp.beatsPerBar * TICKS_PER_BEAT
  const pat = scalePattern(PATTERNS[kind][level], barTicks)
  const out: Ev[] = []
  grid.forEach((_, bi) => {
    for (const [off, len] of pat) {
      const tk = bi * barTicks + off
      const lab = chordAtTick(inp, grid, tk)
      if (lab === 'N') continue
      let pitches: number[] = []
      let frets: (number | null)[] | undefined
      if (kind === 'pianoRH') pitches = voicing(lab, 60)
      else if (kind === 'pianoLH') { const b = bassNote(lab, 40); if (b !== null) pitches = level === 'hard' && off % 8 === 4 ? [b + 7] : [b] }
      else if (kind === 'bass') { const b = bassNote(lab, 28); if (b !== null) pitches = [level !== 'simple' && off === barTicks / 2 && !safeParse(lab)?.bass ? b + 7 : b] }
      else if (kind === 'strum') { frets = inp.guitarShapes[lab]; pitches = frets ? fretsToPitches(frets, GUITAR_TUNING) : voicing(lab, 52) }
      else if (kind === 'electric') {
        // power chord (root + fifth + octave) on the low strings
        const b = bassNote(lab, 40)
        if (b !== null) pitches = [b, b + 7, b + 12]
      }
      if (pitches.length) out.push({ tick: tk, len, pitches, frets })
    }
  })
  return out
}

function drumEvents(inp: ScoreInput, grid: BarGrid[], level: Level, sectionBars: Set<number>): Ev[] {
  const bpb = inp.beatsPerBar
  const barTicks = bpb * TICKS_PER_BEAT
  const out: Ev[] = []
  grid.forEach((_, bi) => {
    const hatStep = level === 'simple' ? 4 : 2
    for (let tk = 0; tk < barTicks; tk += hatStep) {
      const hits: number[] = [42]
      const beat = Math.floor(tk / 4), onBeat = tk % 4 === 0
      if (onBeat && (beat === 0 || (bpb === 4 && beat === 2))) hits.push(36)
      if (level === 'hard' && tk === 10 && bpb === 4) hits.push(36)
      if (onBeat && ((bpb === 4 && (beat === 1 || beat === 3)) || (bpb === 3 && beat > 0))) hits.push(38)
      if (tk === 0 && sectionBars.has(bi)) { hits.splice(hits.indexOf(42), 1); hits.push(49) }
      out.push({ tick: bi * barTicks + tk, len: hatStep, pitches: hits })
    }
  })
  return out
}

function fretsToPitches(frets: (number | null)[], tuningHighToLow: number[]): number[] {
  const low = [...tuningHighToLow].reverse()
  return frets.map((f, i) => (f === null || f === undefined ? null : low[i] + f)).filter((x): x is number => x !== null)
}

// ---------------------------------------------------------------- writing beats
export const DUR: [number, alphaTab.model.Duration, number][] = [
  [24, M.Duration.Whole, 1], [16, M.Duration.Whole, 0], [12, M.Duration.Half, 1], [8, M.Duration.Half, 0],
  [6, M.Duration.Quarter, 1], [4, M.Duration.Quarter, 0], [3, M.Duration.Eighth, 1], [2, M.Duration.Eighth, 0], [1, M.Duration.Sixteenth, 0],
]
/** split `len` ticks starting at `pos` into notatable durations: quarter-or-longer values start on a beat,
 * dotted values start on a multiple of their base value; anything else falls back to shorter tied pieces */
export function pieces(pos: number, len: number): [number, alphaTab.model.Duration, number][] {
  const out: [number, alphaTab.model.Duration, number][] = []
  while (len > 0) {
    let pick = DUR[DUR.length - 1]
    for (const d of DUR) {
      const [ticks, , dots] = d
      if (ticks > len) continue
      const base = dots ? (ticks / 3) * 2 : ticks
      if (ticks >= 4 && pos % 4 !== 0) continue
      if (pos % Math.min(base, 4) !== 0) continue
      pick = d
      break
    }
    out.push(pick)
    pos += pick[0]
    len -= pick[0]
  }
  return out
}

interface StaffSpec {
  kind: 'pitched' | 'guitar' | 'bass' | 'drums' | 'slash'
  clef: alphaTab.model.Clef
  events: Ev[]
  showTab?: boolean; showScore?: boolean; showSlash?: boolean
}

function writeStaff(track: alphaTab.model.Track, spec: StaffSpec, inp: ScoreInput, grid: BarGrid[], chordMap: Map<number, string> | null,
  words: Map<number, string> | null, keySig: alphaTab.model.KeySignature, keyType: alphaTab.model.KeySignatureType) {
  const staff = new M.Staff()
  track.addStaff(staff)
  if (spec.kind === 'guitar') staff.stringTuning = new M.Tuning('Standard', GUITAR_TUNING, true)
  if (spec.kind === 'bass') staff.stringTuning = new M.Tuning('Bass', BASS_TUNING, true)
  if (spec.kind === 'guitar' || spec.kind === 'bass') staff.displayTranspositionPitch = -12
  staff.isPercussion = spec.kind === 'drums'
  staff.showTablature = !!spec.showTab
  staff.showStandardNotation = spec.showScore !== false && spec.kind !== 'slash'
  staff.showSlash = !!spec.showSlash
  const barTicks = inp.beatsPerBar * TICKS_PER_BEAT
  // chord diagrams are defined once per staff
  if (chordMap) {
    for (const lab of new Set(chordMap.values())) {
      const ch = new M.Chord()
      ch.name = display(lab, inp.flats)
      const frets = spec.kind === 'guitar' ? inp.guitarShapes[lab] : undefined
      if (frets) {
        ch.strings = [...frets].reverse().map((f) => (f === null || f === undefined ? -1 : f))
        const fretted = frets.filter((f): f is number => !!f)
        ch.firstFret = fretted.length && Math.max(...fretted) > 4 ? Math.min(...fretted) : 1
        ch.showDiagram = true
      } else ch.showDiagram = false
      ch.showName = true
      staff.addChord(lab, ch)
    }
  }
  const evs = [...spec.events].sort((a, b) => a.tick - b.tick)
  let ei = 0
  grid.forEach((_, bi) => {
    const bar = new M.Bar()
    staff.addBar(bar)
    bar.clef = spec.clef
    bar.keySignature = keySig
    bar.keySignatureType = keyType
    const voice = new M.Voice()
    bar.addVoice(voice)
    const b0 = bi * barTicks
    let pos = 0
    const addBeat = (len: number, ev: Ev | null, tieFrom: alphaTab.model.Beat | null) => {
      let first: alphaTab.model.Beat | null = null
      for (const [t, dur, dots] of pieces(pos, len)) {
        const beat = new M.Beat()
        beat.duration = dur
        beat.dots = dots
        if (ev) {
          for (const p of ev.pitches) beat.addNote(makeNote(p, spec, ev, !!(first || tieFrom)))
          if (!first) {
            const abs = b0 + pos
            if (chordMap?.has(abs)) beat.chordId = chordMap.get(abs)!
            if (words?.has(abs)) beat.lyrics = [words.get(abs)!]
          }
        } else {
          const abs = b0 + pos
          if (chordMap?.has(abs)) beat.chordId = chordMap.get(abs)!
        }
        voice.addBeat(beat)
        first = first || beat
        pos += t
      }
      return first
    }
    while (ei < evs.length && evs[ei].tick < b0 + barTicks) {
      const ev = evs[ei]
      const local = ev.tick - b0
      if (local < pos) { ei++; continue } // overlapped by previous event
      if (local > pos) addBeat(local - pos, null, null)
      const len = Math.min(ev.len, barTicks - pos)
      addBeat(len, ev, null)
      ei++
    }
    if (pos < barTicks) addBeat(barTicks - pos, null, null)
  })
}

function makeNote(pitch: number, spec: StaffSpec, ev: Ev, tied: boolean): alphaTab.model.Note {
  const n = new M.Note()
  if (spec.kind === 'drums') { n.percussionArticulation = pitch; return n }
  if (spec.kind === 'guitar' || spec.kind === 'bass') {
    const tuningLow = [...(spec.kind === 'guitar' ? GUITAR_TUNING : BASS_TUNING)].reverse()
    let s = -1, f = 0
    if (ev.frets) {
      const i = ev.frets.findIndex((fr, k) => fr !== null && fr !== undefined && tuningLow[k] + fr === pitch)
      if (i >= 0) { s = i; f = ev.frets[i]! }
    }
    if (s < 0) {
      // lowest-fret playable position
      let best = Infinity
      tuningLow.forEach((open, k) => { const fr = pitch - open; if (fr >= 0 && fr <= 15 && fr < best) { best = fr; s = k; f = fr } })
      if (s < 0) { s = 0; f = Math.max(0, pitch - tuningLow[0]) }
    }
    n.string = s + 1
    n.fret = f
  } else {
    n.octave = Math.floor(pitch / 12)
    n.tone = pitch % 12
  }
  n.isTieDestination = tied
  return n
}

// ---------------------------------------------------------------- key signature
function keySignature(root: number, minor: boolean): [alphaTab.model.KeySignature, alphaTab.model.KeySignatureType] {
  const major = minor ? (root + 3) % 12 : root
  const FIFTHS: Record<number, number> = { 0: 0, 7: 1, 2: 2, 9: 3, 4: 4, 11: 5, 6: 6, 1: -5, 8: -4, 3: -3, 10: -2, 5: -1 }
  return [FIFTHS[major] as alphaTab.model.KeySignature, minor ? M.KeySignatureType.Minor : M.KeySignatureType.Major]
}

// ---------------------------------------------------------------- public: build
export function buildScore(inp: ScoreInput, opt: ScoreOptions, settings: alphaTab.Settings): alphaTab.model.Score {
  const grid = bars(inp)
  const score = new M.Score()
  score.title = inp.title
  score.artist = inp.artist
  const sectionBars = new Set<number>()
  grid.forEach((b, i) => {
    const mb = new M.MasterBar()
    mb.timeSignatureNumerator = inp.beatsPerBar
    mb.timeSignatureDenominator = 4
    if (i === 0) {
      const a = new M.Automation()
      a.type = M.AutomationType.Tempo
      a.value = Math.round(inp.bpm || 100)
      a.ratioPosition = 0
      mb.tempoAutomations.push(a)
    }
    const sec = inp.sections.find((s) => Math.abs(s.start - b.start) < 60 / (inp.bpm || 100) * 1.5 && s.start <= (grid[i + 1]?.start ?? Infinity))
    if (sec && !(i > 0 && sectionBars.has(i - 1) && inp.sections.indexOf(sec) === -1)) {
      const already = [...sectionBars].some((x) => grid[x] && Math.abs(grid[x].start - sec.start) < 0.01)
      if (!already) { mb.section = new M.Section(); mb.section.text = sec.name; sectionBars.add(i) }
    }
    score.addMasterBar(mb)
  })
  const chordMap = chordChanges(inp, grid)
  const words = opt.words ? wordsAt(inp, grid) : null
  const [ks, kt] = keySignature(inp.keyRoot, inp.keyMinor)
  const newTrack = (inst: Instrument, name?: string) => {
    const tr = new M.Track()
    tr.name = name || INSTRUMENT_INFO[inst].name
    tr.shortName = tr.name.slice(0, 5)
    tr.playbackInfo.program = INSTRUMENT_INFO[inst].program
    tr.playbackInfo.primaryChannel = INSTRUMENT_INFO[inst].channel
    tr.playbackInfo.secondaryChannel = INSTRUMENT_INFO[inst].channel === 9 ? 9 : INSTRUMENT_INFO[inst].channel + 6
    score.addTrack(tr)
    return tr
  }
  const showTab = opt.notation !== 'score'
  const showScore = opt.notation !== 'tab'

  const addInstrument = (inst: Instrument, withChords: boolean, withWords: boolean) => {
    const rec = opt.source === 'recorded' ? inp.parts[inst] : undefined
    const tr = newTrack(inst)
    const cm = withChords ? chordMap : null
    const wm = withWords ? words : null
    if (inst === 'vocals') {
      const ev = rec?.length ? recordedEvents(rec, grid, inp.beatsPerBar, 1) : arrangedEvents(inp, grid, 'pianoRH', 'simple').map((e) => ({ ...e, pitches: [e.pitches[e.pitches.length - 1]] }))
      writeStaff(tr, { kind: 'pitched', clef: M.Clef.G2, events: ev }, inp, grid, cm, wm, ks, kt)
    } else if (inst === 'piano') {
      let rh: Ev[], lh: Ev[]
      if (rec?.length) {
        rh = recordedEvents(rec.filter((n) => n.pitch >= 60), grid, inp.beatsPerBar)
        lh = recordedEvents(rec.filter((n) => n.pitch < 60), grid, inp.beatsPerBar)
      } else { rh = arrangedEvents(inp, grid, 'pianoRH', opt.level); lh = arrangedEvents(inp, grid, 'pianoLH', opt.level) }
      writeStaff(tr, { kind: 'pitched', clef: M.Clef.G2, events: rh }, inp, grid, cm, wm, ks, kt)
      writeStaff(tr, { kind: 'pitched', clef: M.Clef.F4, events: lh }, inp, grid, null, null, ks, kt)
    } else if (inst === 'acoustic' || inst === 'electric') {
      const ev = rec?.length ? recordedEvents(rec.filter((n) => n.pitch >= 40), grid, inp.beatsPerBar, 6)
        : arrangedEvents(inp, grid, inst === 'acoustic' ? 'strum' : 'electric', opt.level)
      writeStaff(tr, { kind: 'guitar', clef: M.Clef.G2, events: ev, showTab, showScore }, inp, grid, cm, wm, ks, kt)
    } else if (inst === 'bass') {
      const ev = rec?.length ? recordedEvents(rec.filter((n) => n.pitch >= 23 && n.pitch < 67), grid, inp.beatsPerBar, 1) : arrangedEvents(inp, grid, 'bass', opt.level)
      writeStaff(tr, { kind: 'bass', clef: M.Clef.F4, events: ev, showTab, showScore }, inp, grid, cm, wm, ks, kt)
    } else if (inst === 'drums') {
      const ev = rec?.length ? recordedEvents(rec, grid, inp.beatsPerBar, 4) : drumEvents(inp, grid, opt.level, sectionBars)
      writeStaff(tr, { kind: 'drums', clef: M.Clef.Neutral, events: ev }, inp, grid, cm, null, ks, kt)
    }
  }

  if (opt.type === 'lead') {
    addInstrument('vocals', true, opt.words)
  } else if (opt.type === 'part') {
    addInstrument(opt.instrument, true, opt.words && opt.instrument !== 'drums')
  } else if (opt.type === 'chart') {
    // slash notation: one slash per beat carrying the chord tones (so the chart also plays the chords)
    const tr = newTrack('piano', 'Chords')
    const ev: Ev[] = []
    grid.forEach((_, bi) => {
      for (let b = 0; b < inp.beatsPerBar; b++) {
        const tk = (bi * inp.beatsPerBar + b) * TICKS_PER_BEAT
        const lab = chordAtTick(inp, grid, tk)
        ev.push({ tick: tk, len: TICKS_PER_BEAT, pitches: lab === 'N' ? [71] : voicing(lab, 60) })
      }
    })
    writeStaff(tr, { kind: 'slash', clef: M.Clef.G2, events: ev, showSlash: true, showScore: false }, inp, grid, chordMap, words, ks, kt)
  } else {
    addInstrument('vocals', true, opt.words)
    addInstrument('piano', false, false)
    addInstrument('acoustic', false, false)
    addInstrument('bass', false, false)
    addInstrument('drums', false, false)
  }
  score.finish(settings)
  return score
}

export function chordLabel(l: string) { try { return parse(l) } catch { return null } }
