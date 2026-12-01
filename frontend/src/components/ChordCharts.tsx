// Printable chord reference pages, styled after classic chord posters:
//  - fretted chord chart (guitar / ukulele / bass / mandolin): x/o, dots, barre, finger numbers, "Nth fret"
//  - piano chord chart: keyboard with highlighted keys, note names, optional inversions
//  - key chord chart: diatonic chords (I ii iii IV V vi vii°) with Nashville numbers, song chords highlighted
import { useEffect, useState } from 'react'
import { getShapes, Shape } from '../api'
import { display, FLATS, label as toLabel, pitchClasses, safeParse, SHARPS } from '../chords'
import { t } from '../i18n'
import { DEFAULT_TUNING } from './Diagram'

// ---------------------------------------------------------------- finger numbers
export function fingering(frets: (number | null)[]): (number | null)[] {
  const fretted = frets.map((f, i) => ({ f, i })).filter((x) => x.f !== null && x.f > 0) as { f: number; i: number }[]
  if (!fretted.length) return frets.map(() => null)
  const min = Math.min(...fretted.map((x) => x.f))
  const atMin = fretted.filter((x) => x.f === min)
  const out: (number | null)[] = frets.map(() => null)
  let next = 1
  // barre: the lowest fret on 2+ strings with nothing open in between -> index finger across them
  if (atMin.length >= 2) {
    const a = atMin[0].i, b = atMin[atMin.length - 1].i
    if (frets.slice(a, b + 1).every((f) => f !== null && f >= min)) { atMin.forEach((x) => (out[x.i] = 1)); next = 2 }
  }
  fretted.filter((x) => out[x.i] === null).sort((p, q) => p.f - q.f || p.i - q.i).forEach((x) => { out[x.i] = next <= 4 ? next++ : null })
  return out
}

export function PosterFretDiagram({ shape, name, size = 120, strings }: { shape: Shape; name: string; size?: number; strings: number }) {
  const frets = shape.frets || []
  const fing = fingering(frets)
  const rows = 5, pad = 22, w = size, gridW = w - pad * 2, sw = gridW / Math.max(1, strings - 1)
  const top = 44, fh = gridW * 1.05 / rows
  const base = shape.base_fret || 1
  const barre = shape.barre
  const h = top + rows * fh + 22
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} className="poster-diagram" role="img" aria-label={name}>
      <text x={w / 2} y={22} textAnchor="middle" className="pd-name">{name}</text>
      {Array.from({ length: strings }).map((_, i) => <line key={i} x1={pad + i * sw} y1={top} x2={pad + i * sw} y2={top + rows * fh} className="pd-line" />)}
      {Array.from({ length: rows + 1 }).map((_, r) => <line key={r} x1={pad} y1={top + r * fh} x2={pad + gridW} y2={top + r * fh} className={r === 0 && base === 1 ? 'pd-nut' : 'pd-line'} />)}
      {base > 1 && <text x={pad - 9} y={top + fh * 0.65} textAnchor="end" className="pd-fret">{base}fr</text>}
      {barre && <rect x={pad + barre.from * sw - 6} y={top + (barre.fret - base + 0.5) * fh - 6} width={(barre.to - barre.from) * sw + 12} height={12} rx={6} className="pd-dot" />}
      {frets.map((f, i) => {
        const x = pad + i * sw
        if (f === null) return <text key={i} x={x} y={top - 7} textAnchor="middle" className="pd-mark">×</text>
        if (f === 0) return <circle key={i} cx={x} cy={top - 11} r={4.5} className="pd-open" />
        if (barre && f === barre.fret && i >= barre.from && i <= barre.to) return null
        return <circle key={i} cx={x} cy={top + (f - base + 0.5) * fh} r={Math.min(7.5, sw * 0.36)} className="pd-dot" />
      })}
      {fing.map((n, i) => (n ? <text key={i} x={pad + i * sw} y={top + rows * fh + 16} textAnchor="middle" className="pd-finger">{n}</text> : null))}
    </svg>
  )
}

const BLACK = new Set([1, 3, 6, 8, 10])
export function PosterKeyboard({ notes, name, width = 230, color = '#f5e35a', startC = 48, octaves = 2, showNames = true, flats = false }: {
  notes: number[]; name?: string; width?: number; color?: string; startC?: number; octaves?: number; showNames?: boolean; flats?: boolean
}) {
  const whites: number[] = []
  for (let m = startC; m < startC + octaves * 12 + 1; m++) if (!BLACK.has(m % 12)) whites.push(m)
  const ww = width / whites.length, h = 78
  const on = new Set(notes)
  const names = flats ? FLATS : SHARPS
  return (
    <div className="poster-kbd">
      {name && <div className="pk-name">{name}</div>}
      <svg width={width} height={h} viewBox={`0 0 ${width} ${h}`} role="img" aria-label={name}>
        {whites.map((m, i) => <rect key={m} x={i * ww} y={0} width={ww - 1} height={h} rx={2} fill={on.has(m) ? color : '#fff'} stroke="#222" strokeWidth={0.8} />)}
        {whites.map((m, i) => (BLACK.has((m + 1) % 12) && m + 1 < startC + octaves * 12
          ? <rect key={m + 1} x={(i + 1) * ww - ww * 0.32} y={0} width={ww * 0.64} height={h * 0.6} rx={1.5} fill={on.has(m + 1) ? color : '#1b1b1b'} stroke="#111" strokeWidth={0.6} />
          : null))}
      </svg>
      {showNames && <div className="pk-notes">{[...notes].sort((a, b) => a - b).map((n) => names[n % 12]).join(' – ')}</div>}
    </div>
  )
}

/** root position + inversions, kept within two octaves from C3 */
export function inversions(label: string): { name: string; notes: number[] }[] {
  const c = safeParse(label)
  if (!c || c.root === null) return []
  const pcs = pitchClasses({ ...c, bass: null })
  const base = pcs.map((pc, i) => 48 + pc + (i > 0 && pc < pcs[0] ? 12 : 0))
  const out = [{ name: t('Root position'), notes: base }]
  let cur = [...base]
  for (let k = 1; k < Math.min(pcs.length, 3); k++) {
    cur = [...cur.slice(1), cur[0] + 12]
    while (Math.min(...cur) >= 60) cur = cur.map((n) => n - 12)
    out.push({ name: k === 1 ? t('1st inversion') : t('2nd inversion'), notes: cur })
  }
  return out
}

// ---------------------------------------------------------------- song chord chart page
export function ChordDiagramsPage({ title, chords, instrument, flats, withInversions, pianoColor }: {
  title: string; chords: string[]; instrument: string; flats: boolean; withInversions: boolean; pianoColor: string
}) {
  const [shapes, setShapes] = useState<Record<string, Shape | null>>({})
  useEffect(() => {
    if (instrument === 'piano') return
    let alive = true
    Promise.all(chords.map((c) => getShapes(c, instrument, DEFAULT_TUNING[instrument] || 'standard').then((r) => [c, r.shapes[0] || null] as const).catch(() => [c, null] as const)))
      .then((pairs) => alive && setShapes(Object.fromEntries(pairs)))
    return () => { alive = false }
  }, [chords.join('|'), instrument])
  const strings = { guitar: 6, ukulele: 4, bass: 4, mandolin: 4, banjo: 5 }[instrument] || 6
  const instName = { guitar: 'Guitar', ukulele: 'Ukulele', bass: 'Bass guitar', mandolin: 'Mandolin', banjo: 'Banjo', piano: 'Piano' }[instrument] || instrument
  return (
    <div className="print-page">
      <div className="pp-title">{t(instName)} {t('chord chart')}</div>
      <div className="pp-sub">{title}</div>
      {instrument === 'piano'
        ? <div className={withInversions ? 'piano-rows' : 'piano-grid'}>
            {chords.map((c) => withInversions
              ? <div key={c} className="piano-row"><div className="pr-label">{display(c, flats)}</div>
                  {inversions(c).map((inv) => <div key={inv.name} className="pr-cell"><div className="pr-inv">{inv.name}</div><PosterKeyboard notes={inv.notes} width={180} color={pianoColor} flats={flats} /></div>)}
                </div>
              : <PosterKeyboard key={c} name={display(c, flats)} notes={inversions(c)[0]?.notes || []} color={pianoColor} flats={flats} />)}
          </div>
        : <div className="fret-grid">
            {chords.map((c) => shapes[c]
              ? <PosterFretDiagram key={c} shape={shapes[c]!} name={display(c, flats)} strings={strings} />
              : <div key={c} className="pd-missing">{display(c, flats)}</div>)}
          </div>}
      <div className="pp-foot">ChordLab</div>
    </div>
  )
}

// ---------------------------------------------------------------- key chord chart page
const MAJOR = [[0, 'maj', 'I', '1'], [2, 'min', 'ii', '2m'], [4, 'min', 'iii', '3m'], [5, 'maj', 'IV', '4'], [7, 'maj', 'V', '5'], [9, 'min', 'vi', '6m'], [11, 'dim', 'vii°', '7°']] as const
const MINOR = [[0, 'min', 'i', '1m'], [2, 'dim', 'ii°', '2°'], [3, 'maj', 'III', '♭3'], [5, 'min', 'iv', '4m'], [7, 'min', 'v', '5m'], [8, 'maj', 'VI', '♭6'], [10, 'maj', 'VII', '♭7']] as const

/** reduce a chord label to root + triad quality so Bmaj7 matches B and G#m7 matches G#m */
function triadOf(label: string): string {
  const m = /^([A-G][#b]?)(.*)$/.exec(label.split('/')[0])
  if (!m) return label
  const q = m[2]
  const qual = /^(dim|°|m7b5|ø)/.test(q) ? 'dim' : /^m(?!aj)/.test(q) ? 'm' : /^aug|^\+/.test(q) ? 'aug' : ''
  return m[1] + qual
}

export function KeyChartPage({ title, keyRoot, minor, used, allKeys, flats }: { title: string; keyRoot: number; minor: boolean; used: Set<string>; allKeys: boolean; flats: boolean }) {
  const names = (f: boolean) => (f ? FLATS : SHARPS)
  const majorKeys = allKeys ? [0, 7, 2, 9, 4, 11, 6, 5, 10, 3, 8, 1] : minor ? [] : [keyRoot]
  const minorKeys = allKeys ? [9, 4, 11, 6, 1, 8, 3, 2, 7, 0, 5, 10] : minor ? [keyRoot] : []
  const usesFlat = (r: number, m: boolean) => ['F', 'Bb', 'Eb', 'Ab', 'Db', 'Gb'].includes(FLATS[m ? (r + 3) % 12 : r])
  const row = (r: number, m: boolean) => {
    const degs = m ? MINOR : MAJOR
    const f = allKeys ? usesFlat(r, m) : flats
    const mine = r === keyRoot && m === minor
    return (
      <tr key={`${r}${m}`} className={mine ? 'mine' : ''}>
        <th>{names(f)[r]}{m ? 'm' : ''}</th>
        {degs.map(([d, q]) => {
          const lab = toLabel({ root: (r + d) % 12, quality: q, bass: null })
          const hit = mine && [...used].some((u) => triadOf(u) === triadOf(lab))
          return <td key={d} className={hit ? 'hit' : ''}>{display(lab, f).replace('dim', '°')}</td>
        })}
      </tr>
    )
  }
  return (
    <div className="print-page">
      <div className="pp-title">{t('Key chord chart')}</div>
      <div className="pp-sub">{title} · {t('Key')} {names(flats)[keyRoot]}{minor ? 'm' : ''} · {t('highlighted = used in this song')}</div>
      {majorKeys.length > 0 && <table className="key-chart">
        <thead><tr><th>{t('Major key')}</th>{MAJOR.map((d) => <th key={d[2]}>{d[2]}<div className="nash">{d[3]}</div></th>)}</tr></thead>
        <tbody>{majorKeys.map((r) => row(r, false))}</tbody>
      </table>}
      {minorKeys.length > 0 && <table className="key-chart">
        <thead><tr><th>{t('Minor key')}</th>{MINOR.map((d) => <th key={d[2]}>{d[2]}<div className="nash">{d[3]}</div></th>)}</tr></thead>
        <tbody>{minorKeys.map((r) => row(r, true))}</tbody>
      </table>}
      <div className="pp-foot">ChordLab</div>
    </div>
  )
}
