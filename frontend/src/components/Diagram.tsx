import { useEffect, useState } from 'react'
import { getShapes, Shape } from '../api'
import { display, noteName, safeParse } from '../chords'
import { useSettings } from '../store'

export function FretDiagram({ shape, name, size = 92, leftHanded = false }: { shape: Shape; name?: string; size?: number; leftHanded?: boolean }) {
  const frets = shape.frets || []
  const strings = frets.length
  const rows = 5
  const pad = 16
  const w = size, h = size * 1.15
  const sw = (w - pad * 2) / Math.max(1, strings - 1)
  const fh = (h - pad * 2 - 8) / rows
  const base = shape.base_fret || 1
  const top = pad + 8
  const order = leftHanded ? [...frets].reverse() : frets
  return (
    <svg width={w} height={h + (name ? 16 : 0)} viewBox={`0 0 ${w} ${h + (name ? 16 : 0)}`} className="diagram">
      {name && <text x={w / 2} y={12} textAnchor="middle" className="dname">{name}</text>}
      <g transform={`translate(0, ${name ? 16 : 0})`}>
        {Array.from({ length: strings }).map((_, i) => (
          <line key={i} x1={pad + i * sw} y1={top} x2={pad + i * sw} y2={top + rows * fh} className="dline" />
        ))}
        {Array.from({ length: rows + 1 }).map((_, r) => (
          <line key={r} x1={pad} y1={top + r * fh} x2={w - pad} y2={top + r * fh} className={r === 0 && base === 1 ? 'dnut' : 'dline'} />
        ))}
        {base > 1 && <text x={pad - 6} y={top + fh * 0.7} textAnchor="end" className="dfret">{base}</text>}
        {shape.barre && (() => {
          const a = leftHanded ? strings - 1 - shape.barre.to : shape.barre.from
          const b = leftHanded ? strings - 1 - shape.barre.from : shape.barre.to
          const y = top + (shape.barre.fret - base + 0.5) * fh
          return <rect x={pad + a * sw - 5} y={y - 5} width={(b - a) * sw + 10} height={10} rx={5} className="ddot" />
        })()}
        {order.map((f, i) => {
          const x = pad + i * sw
          if (f === null) return <text key={i} x={x} y={top - 4} textAnchor="middle" className="dmark">×</text>
          if (f === 0) return <circle key={i} cx={x} cy={top - 7} r={3.5} className="dopen" />
          return <circle key={i} cx={x} cy={top + (f - base + 0.5) * fh} r={Math.min(6, sw * 0.38)} className="ddot" />
        })}
      </g>
    </svg>
  )
}

export function PianoDiagram({ notes, name, width = 180 }: { notes: number[]; name?: string; width?: number }) {
  const lo = Math.min(...notes, 48) - (Math.min(...notes, 48) % 12)
  const hi = Math.max(...notes, lo + 23)
  const whites: number[] = []
  for (let m = lo; m <= hi; m++) if (![1, 3, 6, 8, 10].includes(m % 12)) whites.push(m)
  const ww = width / whites.length
  const h = 70
  const set = new Set(notes)
  return (
    <svg width={width} height={h + (name ? 16 : 0)} className="diagram">
      {name && <text x={width / 2} y={12} textAnchor="middle" className="dname">{name}</text>}
      <g transform={`translate(0, ${name ? 16 : 0})`}>
        {whites.map((m, i) => <rect key={m} x={i * ww} y={0} width={ww - 1} height={h} className={set.has(m) ? 'kwhite on' : 'kwhite'} />)}
        {whites.map((m, i) => {
          const b = m + 1
          if ([1, 3, 6, 8, 10].includes(b % 12) && b <= hi)
            return <rect key={b} x={(i + 1) * ww - ww * 0.3} y={0} width={ww * 0.6} height={h * 0.6} className={set.has(b) ? 'kblack on' : 'kblack'} />
          return null
        })}
      </g>
    </svg>
  )
}

/** Fetches generated shapes for a chord and lets the user cycle through them. */
export const DEFAULT_TUNING: Record<string, string> = { guitar: 'standard', bass: 'standard', ukulele: 'standard', mandolin: 'standard', banjo: 'open_g', piano: 'standard' }

export function ChordShape({ chord, capo = 0, size = 92, showName = true, voicing, instrument: instOverride }: {
  chord: string; capo?: number; size?: number; showName?: boolean; voicing?: (number | null)[]; instrument?: string
}) {
  const st = useSettings()
  const leftHanded = st.leftHanded
  // an explicit instrument (compare mode) uses its default tuning; otherwise the user's instrument + tuning
  const instrument = instOverride || st.instrument
  const tuning = instOverride && instOverride !== st.instrument ? DEFAULT_TUNING[instOverride] || 'standard' : st.tuning
  const [shapes, setShapes] = useState<Shape[]>([])
  const [i, setI] = useState(0)
  const c = safeParse(chord)
  useEffect(() => {
    setI(0)
    if (!c || c.root === null) { setShapes([]); return }
    getShapes(chord, instrument, tuning, capo).then((r) => setShapes(r.shapes)).catch(() => setShapes([]))
  }, [chord, instrument, tuning, capo])
  const name = showName ? display(chord) : undefined
  if (!c || c.root === null) return <div className="shape-empty" style={{ width: size }}>{showName ? 'N.C.' : ''}</div>
  if (!shapes.length) return <div className="shape-empty" style={{ width: size }}>{name}</div>
  // prefer the detected voicing when it is among the generated shapes
  let shape = shapes[i % shapes.length]
  if (voicing && i === 0) {
    const vi = shapes.findIndex((s) => JSON.stringify(s.frets) === JSON.stringify(voicing))
    if (vi >= 0) shape = shapes[vi]
  }
  return (
    <div className="shape" onClick={() => setI(i + 1)} title={`Shape ${(i % shapes.length) + 1}/${shapes.length} (${shape.level}) — click for next`}>
      {instrument === 'piano'
        ? <PianoDiagram notes={shape.notes.filter((n): n is number => n !== null)} name={name} width={size * 1.8} />
        : <FretDiagram shape={shape} name={name} size={size} leftHanded={leftHanded} />}
      <div className="shape-meta">{shape.level}{voicing && i === 0 && JSON.stringify(shape.frets) === JSON.stringify(voicing) ? ' · as played' : ''}</div>
    </div>
  )
}

export function notesLabel(notes: number[]) { return notes.map((n) => noteName(n)).join(' ') }
