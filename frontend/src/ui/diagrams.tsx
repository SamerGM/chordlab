// Lightweight local chord drawings for the v2 screens (no engine call needed):
// PianoKeys (7–10 keys zoomed on the chord, keys lit amber with note names), GuitarBox (fret pattern), BassRoot.
import { pitchClasses, safeParse } from '../chords'

const NM_SHARP = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
const NM_FLAT = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B']
const WHITE = [0, 2, 4, 5, 7, 9, 11]

export function chordNotes(label: string): number[] {
  const c = safeParse(label)
  if (!c || c.root === null) return []
  const pcs = pitchClasses(c)
  const out = [c.root, ...pcs.filter((p) => p !== c.root)]
  if (c.bass !== null && !out.includes(c.bass)) out.unshift(c.bass)
  return out
}

export function noteName(pc: number, flats = false) {
  return (flats ? NM_FLAT : NM_SHARP)[((pc % 12) + 12) % 12]
}

/**
 * Piano keys zoomed on the chord: one octave of white keys starting at C or F (whichever fits the chord best),
 * lit keys in amber with note names.
 */
export function PianoKeys({ chord, width = 160, flats = false, dark = true }: { chord: string; width?: number; flats?: boolean; dark?: boolean }) {
  const on = chordNotes(chord)
  const startF = on.some((p) => p === 5 || p === 6) && !on.some((p) => p === 0 || p === 1) // keep the shape inside the view
  const whites = startF ? [5, 7, 9, 11, 0, 2, 4] : WHITE
  const kw = width / 7, h = width * 0.55
  const blackAfter = (w: number) => [0, 2, 5, 7, 9].includes(w) // a black key sits right of these whites
  return (
    <svg width={width} height={h} viewBox={`0 0 ${width} ${h}`} aria-label={`${chord}: ${on.map((p) => noteName(p, flats)).join(' ')}`}>
      {whites.map((p, i) => (
        <g key={'w' + i}>
          <rect x={i * kw} y={0} width={kw - 1.5} height={h} rx={3} fill={on.includes(p) ? '#FFB547' : dark ? '#F4F1EA' : '#fff'} stroke={dark ? 'none' : '#333'} strokeWidth={0.6} />
          {on.includes(p) && <text x={i * kw + kw / 2 - 0.75} y={h - 5} textAnchor="middle" fontSize={Math.max(8, kw * 0.38)} fontWeight={800} fill="#1A1206" fontFamily="Inter">{noteName(p, flats)}</text>}
        </g>
      ))}
      {whites.map((p, i) => blackAfter(p) && i < 6 ? (
        <g key={'b' + i}>
          <rect x={(i + 1) * kw - kw * 0.3} y={0} width={kw * 0.6} height={h * 0.6} rx={2} fill={on.includes(p + 1) ? '#FFB547' : '#1A1F2E'} stroke="#0D1220" strokeWidth={0.8} />
          {on.includes(p + 1) && <text x={(i + 1) * kw} y={h * 0.6 - 4} textAnchor="middle" fontSize={Math.max(7, kw * 0.28)} fontWeight={800} fill="#1A1206" fontFamily="Inter">{noteName(p + 1, flats)}</text>}
        </g>
      ) : null)}
    </svg>
  )
}

/** Guitar chord box from a fret pattern (low E → high E), null = muted, 0 = open. */
export function GuitarBox({ frets, width = 60, color = '#FFB547', line = '#5A6680', ink = '#E8ECF5' }: { frets: (number | null)[]; width?: number; color?: string; line?: string; ink?: string }) {
  const played = frets.filter((f): f is number => f !== null && f > 0)
  const base = played.length && Math.max(...played) > 4 ? Math.min(...played) : 1
  const w = width, h = width * 1.25, x0 = w * 0.13, sx = (w - 2 * x0) / 5, y0 = h * 0.16, sy = (h - y0 - 4) / 4
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`}>
      {base === 1 ? <rect x={x0 - 1} y={y0 - 2.5} width={sx * 5 + 2} height={3} fill={ink} /> : <text x={1} y={y0 + sy * 0.7} fontSize={w * 0.14} fill="#8A94AD">{base}</text>}
      {[0, 1, 2, 3, 4].map((f) => <line key={'f' + f} x1={x0} x2={x0 + sx * 5} y1={y0 + f * sy} y2={y0 + f * sy} stroke={line} strokeWidth={1.2} />)}
      {[0, 1, 2, 3, 4, 5].map((s) => <line key={'s' + s} x1={x0 + s * sx} x2={x0 + s * sx} y1={y0} y2={y0 + 4 * sy} stroke={line} strokeWidth={1.2} />)}
      {frets.map((f, s) => f === null
        ? <text key={'m' + s} x={x0 + s * sx} y={y0 - 5} textAnchor="middle" fontSize={w * 0.13} fill="#8A94AD">×</text>
        : f === 0 ? <circle key={'o' + s} cx={x0 + s * sx} cy={y0 - 7} r={w * 0.04} fill="none" stroke={ink} strokeWidth={1} />
          : <circle key={'d' + s} cx={x0 + s * sx} cy={y0 + (f - base + 0.5) * sy} r={w * 0.075} fill={color} />)}
    </svg>
  )
}

/** Common open shapes for the setup preview and fallbacks. */
export const OPEN_SHAPES: Record<string, (number | null)[]> = {
  G: [3, 2, 0, 0, 0, 3], D: [null, null, 0, 2, 3, 2], Em: [0, 2, 2, 0, 0, 0], C: [null, 3, 2, 0, 1, 0], A: [null, 0, 2, 2, 2, 0],
  Am: [null, 0, 2, 2, 1, 0], E: [0, 2, 2, 1, 0, 0], Dm: [null, null, 0, 2, 3, 1], Em7: [0, 2, 2, 0, 3, 0], Bm: [null, 2, 4, 4, 3, 2],
  A7: [null, 0, 2, 0, 2, 0], E7: [0, 2, 0, 1, 0, 0], D7: [null, null, 0, 2, 1, 2], G7: [3, 2, 0, 0, 0, 1], C7: [null, 3, 2, 3, 1, 0],
  F: [1, 3, 3, 2, 1, 1], Gmaj7: [3, null, 0, 0, 0, 2], Cadd9: [null, 3, 2, 0, 3, 0], 'D/F#': [2, null, 0, 2, 3, 2], Asus: [null, 0, 2, 2, 3, 0],
}

/** Where to play the chord's root (or slash bass) on a 4-string bass, frets 0–4 on E/A/D. */
export function bassRoot(label: string): { string: number; fret: number; note: string } | null {
  const c = safeParse(label)
  if (!c || c.root === null) return null
  const pc = c.bass ?? c.root
  for (const [s, open] of [[0, 4], [1, 9], [2, 2]] as const) {
    const f = (pc - open + 12) % 12
    if (f <= 4) return { string: s, fret: f, note: noteName(pc) }
  }
  return { string: 0, fret: (pc - 4 + 12) % 12, note: noteName(pc) }
}

export function BassRoot({ chord, width = 120 }: { chord: string; width?: number }) {
  const r = bassRoot(chord)
  const h = width * 0.5, x0 = 14, sx = (width - x0 - 4) / 5, sy = (h - 8) / 3
  return (
    <svg width={width} height={h} viewBox={`0 0 ${width} ${h}`}>
      {[0, 1, 2, 3].map((i) => <line key={i} x1={x0} x2={width - 2} y1={4 + (3 - i) * sy} y2={4 + (3 - i) * sy} stroke="#8A94AD" strokeWidth={1 + i * 0.4} />)}
      {[0, 1, 2, 3, 4, 5].map((f) => <line key={'f' + f} x1={x0 + f * sx} x2={x0 + f * sx} y1={4} y2={4 + 3 * sy} stroke="#3A4560" strokeWidth={f ? 1 : 3} />)}
      {['E', 'A', 'D', 'G'].map((s, i) => <text key={s} x={2} y={4 + (3 - i) * sy + 3} fontSize={8} fill="#8A94AD">{s}</text>)}
      {r && <g>
        <circle cx={r.fret ? x0 + (r.fret - 0.5) * sx : x0 - 1} cy={4 + (3 - r.string) * sy} r={7} fill={r.fret ? '#FFB547' : 'none'} stroke="#FFB547" strokeWidth={2} />
        <text x={r.fret ? x0 + (r.fret - 0.5) * sx : x0 - 1} y={4 + (3 - r.string) * sy + 3} textAnchor="middle" fontSize={7.5} fontWeight={800} fill={r.fret ? '#1A1206' : '#FFB547'}>{r.note}</text>
      </g>}
    </svg>
  )
}
