// Every way to play a chord, on every screen:
//  guitar  all positions from the shape engine (open, barre, up the neck) with finger numbers, barre and "5fr"
//  piano   root position, 1st and 2nd inversion (3rd for 4-note chords) on the real keys, with note names
//  bass    the root on each string / octave
// The shape the user picks (tap to cycle, or choose in "Chord shapes") is remembered per instrument and chord,
// and every view (NOW badge, strip, queue, sheet panel, Live, Play, export) shows that same shape.
import { useEffect, useState } from 'react'
import { getShapes } from '../api'
import { display, pitchClasses, safeParse } from '../chords'
import { t } from '../i18n'
import { useSettings } from '../store'
import { noteName, OPEN_SHAPES } from '../ui/diagrams'
import { fingering } from './ChordCharts'

export type ShapeInst = 'guitar' | 'piano' | 'bass'
export type Variant =
  | { kind: 'guitar'; frets: (number | null)[]; name: string }
  | { kind: 'piano'; notes: number[]; name: string }
  | { kind: 'bass'; string: number; fret: number; name: string }

// ------------------------------------------------------------------ variants
const guitarCache = new Map<string, (number | null)[][]>()
const pending = new Map<string, Promise<(number | null)[][]>>()

// Movable "CAGED" forms every guitarist knows: [string the root is on (0 = low E), fret of the root in the form, frets]
type Form = [number, number, (number | null)[]]
const X = null
const FORMS: Record<string, Form[]> = {
  maj: [[0, 0, [0, 2, 2, 1, 0, 0]], [1, 0, [X, 0, 2, 2, 2, 0]], [2, 0, [X, X, 0, 2, 3, 2]], [1, 3, [X, 3, 2, 0, 1, 0]], [0, 3, [3, 2, 0, 0, 0, 3]]],
  min: [[0, 0, [0, 2, 2, 0, 0, 0]], [1, 0, [X, 0, 2, 2, 1, 0]], [2, 0, [X, X, 0, 2, 3, 1]], [1, 3, [X, 3, 1, 0, 1, X]]],
  '7': [[0, 0, [0, 2, 0, 1, 0, 0]], [1, 0, [X, 0, 2, 0, 2, 0]], [2, 0, [X, X, 0, 2, 1, 2]], [1, 3, [X, 3, 2, 3, 1, 0]], [0, 0, [0, 2, 0, 1, 3, 0]]],
  min7: [[0, 0, [0, 2, 0, 0, 0, 0]], [1, 0, [X, 0, 2, 0, 1, 0]], [2, 0, [X, X, 0, 2, 1, 1]], [0, 0, [0, 2, 2, 0, 3, 0]]],
  maj7: [[0, 0, [0, X, 1, 1, 0, X]], [1, 0, [X, 0, 2, 1, 2, 0]], [2, 0, [X, X, 0, 2, 2, 2]], [1, 3, [X, 3, 2, 0, 0, 0]]],
  sus4: [[0, 0, [0, 2, 2, 2, 0, 0]], [1, 0, [X, 0, 2, 2, 3, 0]], [2, 0, [X, X, 0, 2, 3, 3]]],
  sus2: [[1, 0, [X, 0, 2, 2, 0, 0]], [2, 0, [X, X, 0, 2, 3, 0]], [0, 0, [0, 2, 4, 4, 0, 0]]],
  '7sus4': [[0, 0, [0, 2, 0, 2, 0, 0]], [1, 0, [X, 0, 2, 0, 3, 0]], [2, 0, [X, X, 0, 2, 1, 3]]],
  add9: [[1, 3, [X, 3, 2, 0, 3, 0]], [0, 3, [3, X, 0, 2, 0, 3]], [2, 0, [X, X, 0, 2, 3, 0]], [0, 0, [0, 2, 4, 1, 0, 0]]],
  madd9: [[1, 0, [X, 0, 2, 4, 1, 0]], [0, 0, [0, 2, 4, 0, 0, 0]]],
  maj6: [[1, 0, [X, 0, 2, 2, 2, 2]], [0, 0, [0, 2, 2, 1, 2, 0]], [2, 0, [X, X, 0, 2, 0, 2]]],
  min6: [[1, 0, [X, 0, 2, 2, 1, 2]], [0, 0, [0, 2, 2, 0, 2, 0]], [2, 0, [X, X, 0, 2, 0, 1]]],
  dim: [[1, 0, [X, 0, 1, 2, 1, X]], [2, 0, [X, X, 0, 1, 3, 1]], [0, 0, [0, 1, 2, 0, X, X]]],
  dim7: [[1, 0, [X, 0, 1, 2, 1, 2]], [2, 0, [X, X, 0, 1, 0, 1]], [0, 0, [0, 1, 2, 0, 2, 0]]],
  hdim7: [[1, 0, [X, 0, 1, 0, 1, X]], [2, 0, [X, X, 0, 1, 1, 1]], [0, 0, [0, X, 0, 0, X, X]]],
  aug: [[1, 0, [X, 0, 3, 2, 2, 1]], [2, 0, [X, X, 0, 3, 3, 2]], [0, 0, [0, 3, 2, 1, 1, 0]]],
  '9': [[1, 3, [X, 3, 2, 3, 3, X]], [0, 0, [0, 2, 0, 1, 0, 2]]],
  maj9: [[1, 3, [X, 3, 2, 4, 3, X]], [2, 0, [X, X, 0, 2, 2, 0]]],
  min9: [[1, 0, [X, 0, 2, 4, 1, 3]], [0, 0, [0, 2, 0, 0, 0, 2]]],
  '5': [[0, 0, [0, 2, 2, X, X, X]], [1, 0, [X, 0, 2, 2, X, X]], [2, 0, [X, X, 0, 2, 3, X]]],
  minmaj7: [[1, 0, [X, 0, 2, 1, 1, 0]], [0, 0, [0, 2, 1, 0, 0, 0]]],
}
const OPEN_PC = [4, 9, 2, 7, 11, 4] // E A D G B E

/** Every standard position of a chord, from the open form up the neck (each form once, lowest first). */
export function cagedShapes(label: string): (number | null)[][] {
  const c = safeParse(label)
  if (!c || c.root === null || (c.bass !== null && c.bass !== undefined && c.bass !== c.root)) return []
  const forms = FORMS[c.quality]
  if (!forms) return []
  const out: { frets: (number | null)[]; low: number }[] = []
  for (const [str, rf, fr] of forms) {
    let off = (c.root - OPEN_PC[str] - rf + 24) % 12
    for (const o of [off, off + 12]) {
      const frets = fr.map((f) => (f === null ? null : f + o))
      const played = frets.filter((f): f is number => f !== null)
      if (!played.length || Math.max(...played) > 15) continue
      const low = Math.min(...played.filter((f) => f > 0), 99)
      // an "open" form shifted up needs a barre where the zeros were — that's what the fret numbers already say
      out.push({ frets, low: o === 0 ? 0 : low })
      if (o >= 3) break // keep one copy of each form per chord unless the low one is open-ish
    }
  }
  const seen = new Set<string>()
  return out.sort((a, b) => a.low - b.low).map((x) => x.frets).filter((f) => { const k = f.join(','); if (seen.has(k)) return false; seen.add(k); return true }).slice(0, 7)
}

/** Shape B adds nothing when it is shape A with strings left out. */
const subsetOf = (b: (number | null)[], a: (number | null)[]) => b.every((f, i) => f === null || f === a[i])

function guitarShapes(label: string, tuning: string, capo: number): Promise<(number | null)[][]> {
  const k = `${label}|${tuning}|${capo}`
  if (guitarCache.has(k)) return Promise.resolve(guitarCache.get(k)!)
  if (!pending.has(k)) pending.set(k, getShapes(label, 'guitar', tuning || 'standard', capo)
    .then((r: any) => (r.shapes || r).map((s: any) => s.frets).filter(Boolean) as (number | null)[][])
    .catch(() => [] as (number | null)[][])
    .then((engine) => {
      const std = tuning === 'standard' || !tuning
      const caged = std && capo === 0 ? cagedShapes(label) : []
      const open = std && capo === 0 ? OPEN_SHAPES[display(label)] : undefined
      const all: (number | null)[][] = []
      for (const s of [...(open ? [open] : []), ...caged, ...engine]) {
        if (all.some((a) => subsetOf(s, a) || a.join() === s.join())) continue
        all.push(s)
      }
      // a few distinct positions from the engine when there is no standard form (slash and rare chords)
      const out = all.slice(0, caged.length ? 8 : 6)
      guitarCache.set(k, out); pending.delete(k)
      return out
    }))
  return pending.get(k)!
}

const INV_NAME = ['Root position', '1st inversion', '2nd inversion', '3rd inversion']

/** Root position and every inversion, as MIDI notes around middle C. */
export function pianoVoicings(label: string): { notes: number[]; name: string }[] {
  const c = safeParse(label)
  if (!c || c.root === null) return []
  const pcs = pitchClasses(c)
  const ordered = [c.root, ...pcs.filter((p) => p !== c.root)].slice(0, 4)
  const base = 48 + c.root // root in the octave of C3
  const root: number[] = []
  let prev = base - 1
  for (const pc of ordered) { let n = 48 + pc; while (n <= prev) n += 12; root.push(n); prev = n }
  const out: { notes: number[]; name: string }[] = []
  let cur = root.map((n) => (n > 64 ? n - 12 : n))
  for (let k = 0; k < ordered.length; k++) {
    out.push({ notes: [...cur], name: INV_NAME[k] })
    const [first, ...rest] = cur
    cur = [...rest, first + 12]
    while (cur[0] > 59) cur = cur.map((n) => n - 12)
  }
  // slash chord: the bass note under everything
  if (c.bass !== null && c.bass !== undefined && c.bass !== c.root) {
    return out.map((v) => { const b = 36 + c.bass!; return { notes: [b, ...v.notes], name: v.name } })
  }
  return out
}

/** Where the root (or slash bass) sits on a 4-string bass, lowest first. */
export function bassPositions(label: string): { string: number; fret: number; name: string }[] {
  const c = safeParse(label)
  if (!c || c.root === null) return []
  const pc = c.bass !== null && c.bass !== undefined ? c.bass : c.root
  const OPEN = [4, 9, 2, 7] // E A D G
  const NAMES = ['E', 'A', 'D', 'G']
  const out: { string: number; fret: number; name: string }[] = []
  OPEN.forEach((o, s) => {
    const f = (pc - o + 12) % 12
    out.push({ string: s, fret: f, name: `${NAMES[s]} ${t('string')} · ${f === 0 ? t('open') : `${t('fret')} ${f}`}` })
    if (f + 12 <= 15 && s < 2) out.push({ string: s, fret: f + 12, name: `${NAMES[s]} ${t('string')} · ${t('fret')} ${f + 12}` })
  })
  return out.sort((a, b) => a.fret - b.fret || a.string - b.string).slice(0, 5)
}

export function useVariants(label: string, inst: ShapeInst, capo = 0): Variant[] {
  const tuning = useSettings((s) => s.tuning)
  const k = `${label}|${tuning}|${capo}`
  const [g, setG] = useState<(number | null)[][]>(() => guitarCache.get(k) || (OPEN_SHAPES[display(label)] ? [OPEN_SHAPES[display(label)]] : []))
  useEffect(() => {
    if (inst !== 'guitar' || !label || label === 'N') return
    let live = true
    setG(guitarCache.get(k) || (OPEN_SHAPES[display(label)] ? [OPEN_SHAPES[display(label)]] : []))
    guitarShapes(label, tuning, capo).then((l) => { if (live) setG(l) })
    return () => { live = false }
  }, [k, inst])
  if (!label || label === 'N') return []
  if (inst === 'piano') return pianoVoicings(label).map((v) => ({ kind: 'piano', ...v }))
  if (inst === 'bass') return bassPositions(label).map((v) => ({ kind: 'bass', ...v }))
  return g.map((frets) => {
    const played = frets.filter((f): f is number => f !== null && f > 0)
    const low = played.length ? Math.min(...played) : 0
    const hasOpen = frets.some((f) => f === 0)
    return { kind: 'guitar', frets, name: hasOpen && low <= 3 ? t('Open position') : `${t('Fret')} ${low}` }
  })
}

/** Which shape the user picked for this chord (remembered across songs and screens). */
export function useShapePick(label: string, inst: ShapeInst): [number, (i: number) => void] {
  const key = `${inst}:${label}`
  const pick = useSettings((s) => (s.shapePick || {})[key] ?? (s.shapeStyle === 'alt' ? 1 : 0))
  const set = useSettings((s) => s.set)
  return [pick, (i: number) => set({ shapePick: { ...(useSettings.getState().shapePick || {}), [key]: i } })]
}

// ------------------------------------------------------------------ drawings
/** Guitar box with barre, finger numbers and the starting fret ("5fr"). */
export function GuitarShape({ frets, width = 70, color = '#FFB547', line = '#5A6680', ink = '#E8ECF5', fingers = true }: {
  frets: (number | null)[]; width?: number; color?: string; line?: string; ink?: string; fingers?: boolean
}) {
  const n = frets.length
  const played = frets.filter((f): f is number => f !== null && f > 0)
  const maxF = played.length ? Math.max(...played) : 0
  const base = maxF > 4 ? Math.min(...played) : 1
  const fing = fingering(frets)
  const w = width, x0 = base > 1 ? w * 0.24 : w * 0.14, x1 = w * 0.1, sx = (w - x0 - x1) / (n - 1), y0 = w * 0.2, sy = w * 0.22, rows = 4
  const h = y0 + rows * sy + (fingers ? w * 0.2 : 6)
  const y = (f: number) => y0 + (f - base + 0.5) * sy
  // barre: index finger on 2+ strings at the lowest fret
  const bStrings = fing.map((f, i) => (f === 1 ? i : -1)).filter((i) => i >= 0)
  const barre = bStrings.length >= 2 ? { a: bStrings[0], b: bStrings[bStrings.length - 1], f: frets[bStrings[0]] as number } : null
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`}>
      {base === 1 ? <rect x={x0 - 1} y={y0 - 3} width={sx * (n - 1) + 2} height={3.5} fill={ink} rx={1} />
        : <text x={x0 - w * 0.05} y={y0 + sy * 0.68} textAnchor="end" fontSize={w * 0.13} fontWeight={700} fill={color}>{base}</text>}
      {Array.from({ length: rows + 1 }).map((_, f) => <line key={'f' + f} x1={x0} x2={x0 + sx * (n - 1)} y1={y0 + f * sy} y2={y0 + f * sy} stroke={line} strokeWidth={1.1} />)}
      {frets.map((_, s) => <line key={'s' + s} x1={x0 + s * sx} x2={x0 + s * sx} y1={y0} y2={y0 + rows * sy} stroke={line} strokeWidth={1.1} />)}
      {barre && <rect x={x0 + barre.a * sx - w * 0.06} y={y(barre.f) - w * 0.06} width={(barre.b - barre.a) * sx + w * 0.12} height={w * 0.12} rx={w * 0.06} fill={color} />}
      {frets.map((f, s) => f === null
        ? <text key={'m' + s} x={x0 + s * sx} y={y0 - 6} textAnchor="middle" fontSize={w * 0.14} fill="#8A94AD">×</text>
        : f === 0 ? <circle key={'o' + s} cx={x0 + s * sx} cy={y0 - 9} r={w * 0.045} fill="none" stroke={ink} strokeWidth={1.2} />
          : (barre && fing[s] === 1 && f === barre.f) ? null
            : <circle key={'d' + s} cx={x0 + s * sx} cy={y(f)} r={w * 0.075} fill={color} />)}
      {fingers && fing.map((f, s) => f ? <text key={'n' + s} x={x0 + s * sx} y={y0 + rows * sy + w * 0.15} textAnchor="middle" fontSize={w * 0.12} fill="#8A94AD">{f}</text> : null)}
    </svg>
  )
}

/** Real keys for a voicing: the exact notes lit (so inversions look different), names on the keys. */
export function PianoVoicing({ notes, width = 150, flats = false, dark = true }: { notes: number[]; width?: number; flats?: boolean; dark?: boolean }) {
  if (!notes.length) return null
  const isWhite = (m: number) => [0, 2, 4, 5, 7, 9, 11].includes(((m % 12) + 12) % 12)
  let lo = Math.min(...notes), hi = Math.max(...notes)
  while (!isWhite(lo) || ![0, 5].includes(((lo % 12) + 12) % 12)) lo-- // start on C or F
  while (!isWhite(hi)) hi++
  const whites: number[] = []
  for (let m = lo; m <= hi + 2 || whites.length < 7; m++) if (isWhite(m)) whites.push(m)
  const kw = width / whites.length, h = Math.min(width * 0.55, 90)
  const on = new Set(notes)
  return (
    <svg width={width} height={h} viewBox={`0 0 ${width} ${h}`}>
      {whites.map((m, i) => <g key={'w' + m}>
        <rect x={i * kw} y={0} width={kw - 1.4} height={h} rx={3} fill={on.has(m) ? '#FFB547' : dark ? '#F4F1EA' : '#fff'} stroke={dark ? 'none' : '#333'} strokeWidth={0.6} />
        {on.has(m) && <text x={i * kw + kw / 2 - 0.7} y={h - 5} textAnchor="middle" fontSize={Math.max(7.5, kw * 0.36)} fontWeight={800} fill="#1A1206" fontFamily="Inter">{noteName(m, flats)}</text>}
        {m % 12 === 0 && !on.has(m) && <text x={i * kw + kw / 2} y={h - 5} textAnchor="middle" fontSize={Math.max(6.5, kw * 0.26)} fill="#9AA" fontFamily="Inter">C{Math.floor(m / 12) - 1}</text>}
      </g>)}
      {whites.map((m, i) => i < whites.length - 1 && !isWhite(m + 1) ? <g key={'b' + m}>
        <rect x={(i + 1) * kw - kw * 0.3} y={0} width={kw * 0.6} height={h * 0.6} rx={2} fill={on.has(m + 1) ? '#FFB547' : '#1A1F2E'} stroke="#0D1220" strokeWidth={0.8} />
        {on.has(m + 1) && <text x={(i + 1) * kw} y={h * 0.6 - 4} textAnchor="middle" fontSize={Math.max(6.5, kw * 0.27)} fontWeight={800} fill="#1A1206" fontFamily="Inter">{noteName(m + 1, flats)}</text>}
      </g> : null)}
    </svg>
  )
}

/** 4-string bass neck window with the root marked. */
export function BassFret({ string, fret, width = 110, flats = false, label = '' }: { string: number; fret: number; width?: number; flats?: boolean; label?: string }) {
  const lo = Math.max(0, Math.min(fret - 1, 12)), span = 5
  const h = width * 0.5, x0 = width * 0.1, sx = (width - x0 - 6) / span, y0 = h * 0.15, sy = (h - y0 * 2) / 3
  const yS = (s: number) => y0 + (3 - s) * sy // G on top, E at the bottom
  return (
    <svg width={width} height={h} viewBox={`0 0 ${width} ${h}`}>
      {lo === 0 ? <rect x={x0 - 2} y={y0 - 2} width={3.5} height={3 * sy + 4} fill="#E8ECF5" /> : <text x={2} y={h - 2} fontSize={width * 0.09} fill="#8A94AD">{lo + 1}fr</text>}
      {[0, 1, 2, 3].map((s) => <line key={s} x1={x0} x2={width - 6} y1={yS(s)} y2={yS(s)} stroke="#8A94AD" strokeWidth={1 + (3 - s) * 0.35} />)}
      {Array.from({ length: span + 1 }).map((_, k) => <line key={'f' + k} x1={x0 + k * sx} x2={x0 + k * sx} y1={y0} y2={y0 + 3 * sy} stroke="#3A4560" strokeWidth={1} />)}
      {fret === 0 ? <circle cx={x0 - 8} cy={yS(string)} r={width * 0.04} fill="none" stroke="#FFB547" strokeWidth={2} />
        : <circle cx={x0 + (fret - lo - 0.5) * sx} cy={yS(string)} r={width * 0.055} fill="#FFB547" />}
      {label && <text x={width - 4} y={y0 - 2} textAnchor="end" fontSize={width * 0.09} fontWeight={800} fill="#FFB547">{label}</text>}
    </svg>
  )
}

export function VariantDrawing({ v, size = 70, flats = false, paper = false }: { v: Variant; size?: number; flats?: boolean; paper?: boolean }) {
  if (v.kind === 'guitar') return paper ? <GuitarShape frets={v.frets} width={size} color="#D97706" line="#777" ink="#222" /> : <GuitarShape frets={v.frets} width={size} />
  if (v.kind === 'piano') return <PianoVoicing notes={v.notes} width={size * 1.7} flats={flats} dark={!paper} />
  return <BassFret string={v.string} fret={v.fret} width={size * 1.5} flats={flats} />
}

/**
 * The chord as the user plays it: the picked shape, tap to go to the next one ("2 / 6" under it).
 * Used by the NOW badge, the diagram strip, the queue, the sheet panel, Live and Play.
 */
export function ShapeView({ chord, inst, size = 70, capo = 0, flats = false, cycle = true, counter = true }: {
  chord: string; inst: ShapeInst; size?: number; capo?: number; flats?: boolean; cycle?: boolean; counter?: boolean
}) {
  const vs = useVariants(chord, inst, capo)
  const [pick, setPick] = useShapePick(chord, inst)
  if (!chord || chord === 'N') return <span className="n-muted">–</span>
  if (!vs.length) return <span className="n-muted n-small">{display(chord, flats)}</span>
  const i = Math.min(pick, vs.length - 1)
  return (
    <span className={'shp' + (cycle && vs.length > 1 ? ' cyc' : '')} onClick={cycle && vs.length > 1 ? (e) => { e.stopPropagation(); setPick((i + 1) % vs.length) } : undefined}
      title={cycle ? t('Tap for the next shape') : undefined}>
      <VariantDrawing v={vs[i]} size={size} flats={flats} />
      {counter && vs.length > 1 && <small>{i + 1}/{vs.length} ⟳</small>}
    </span>
  )
}

/** "Chord shapes" chart: every chord of the song with all its shapes side by side; tap one to make it yours. */
export function ShapesChart({ chords, inst, capo = 0, flats = false, names }: { chords: string[]; inst: ShapeInst; capo?: number; flats?: boolean; names?: (l: string) => string }) {
  return <div className="shp-chart">{chords.map((c) => <ShapeRow key={c} chord={c} inst={inst} capo={capo} flats={flats} name={names ? names(c) : display(c, flats)} />)}</div>
}

function ShapeRow({ chord, inst, capo, flats, name }: { chord: string; inst: ShapeInst; capo: number; flats: boolean; name: string }) {
  const vs = useVariants(chord, inst, capo)
  const [pick, setPick] = useShapePick(chord, inst)
  const notes = (() => { const c = safeParse(chord); return c && c.root !== null ? [c.root, ...pitchClasses(c).filter((p) => p !== c.root)].map((p) => noteName(p, flats)).join(' · ') : '' })()
  return <div className="shp-row">
    <div className="shp-name"><b><bdi>{name}</bdi></b><span>{notes}</span><span>{vs.length} {t(inst === 'piano' ? 'voicings' : 'shapes')}</span></div>
    <div className="shp-list">{vs.map((v, i) => <button key={i} className={'shp-item' + (i === Math.min(pick, vs.length - 1) ? ' on' : '')} onClick={() => setPick(i)}>
      <VariantDrawing v={v} size={inst === 'guitar' ? 78 : 64} flats={flats} />
      <span>{v.kind === 'piano' ? t(v.name) : v.name}</span>
    </button>)}</div>
  </div>
}

/** All guitar shapes for a chord (same order as on screen), for exports. */
export function allGuitarShapes(label: string, tuning = 'standard'): Promise<(number | null)[][]> { return guitarShapes(label, tuning, 0) }
/** The index the user picked for this chord on this instrument. */
export function pickedIndex(label: string, inst: ShapeInst): number { return (useSettings.getState().shapePick || {})[`${inst}:${label}`] ?? 0 }
