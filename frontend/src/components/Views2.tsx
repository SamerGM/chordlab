// v2 song views: shared beat timeline, Bars (2 big bars per row), Beat grid (4 cells per measure, RTL for Arabic),
// Diagrams queue (NOW → NEXT → THEN, slides up), instrument-shaped NOW badge with the real position, countdown helpers.
import { useEffect, useMemo, useState } from 'react'
import { Analysis, getShapes, Seg } from '../api'
import { display } from '../chords'
import { ccStyle } from '../chordColor'
import { sectionName, t } from '../i18n'
import { useSettings } from '../store'
import { Ring } from '../ui/bits'
import { BassRoot, GuitarBox, OPEN_SHAPES, PianoKeys } from '../ui/diagrams'
import type { Inst } from '../ui/icons'
import { buildBars, segIndexAt } from './ChordGrid'

export type Bar = { beats: number[]; start: number }

/** Colour of a chord's text (bright) from the colour-per-chord palette. */
export function chordColor(label: string): string {
  const s = ccStyle(label) as any
  return s['--h'] !== undefined ? `hsl(${s['--h']} ${s['--s']} 74%)` : '#E8ECF5'
}
export function chordBg(label: string): string {
  const s = ccStyle(label) as any
  return s['--h'] !== undefined ? `hsl(${s['--h']} ${s['--s']} 45% / .2)` : '#1B2338'
}

export interface Timeline {
  bars: Bar[]
  beatAt: (t: number) => number
  ci: number
  changeAt: number | null
  nextLabel: string
  left: number
  total: number
  secsLeft: number
}

/** Beats and countdown to the next chord change. */
export function useTimeline(a: Analysis | null, segs: Seg[], time: number): Timeline {
  const bars = useMemo(() => (a ? buildBars(a) : []), [a])
  const beats = a?.beats?.beats || []
  const beatAt = (tt: number) => { let lo = 0, hi = beats.length - 1, k = -1; while (lo <= hi) { const m = (lo + hi) >> 1; if (beats[m] <= tt + 0.02) { k = m; lo = m + 1 } else hi = m - 1 } return k }
  const ci = segIndexAt(segs, time)
  let j = ci + 1
  const cur = ci >= 0 ? segs[ci].label : 'N'
  while (j < segs.length && (segs[j].label === cur || segs[j].label === 'N')) j++
  const changeAt = j < segs.length ? segs[j].start : null
  const nextLabel = j < segs.length ? segs[j].label : ''
  const bNow = beatAt(time)
  const bChange = changeAt !== null ? beatAt(changeAt - 0.05) + 1 : beats.length
  const bStart = ci >= 0 ? beatAt(segs[ci].start) : bNow
  const left = Math.max(1, bChange - Math.max(bNow, 0))
  const total = Math.max(left, bChange - Math.max(bStart, 0))
  return { bars, beatAt, ci, changeAt, nextLabel, left, total, secsLeft: changeAt !== null ? Math.max(0, changeAt - time) : 0 }
}

/** "2" (beats) or "1.4" (seconds) depending on Settings. */
export function CountRing({ tl, size = 30, color }: { tl: Timeline; size?: number; color?: string }) {
  const secs = useSettings((s) => s.countdown) === 'seconds'
  if (!tl.nextLabel) return null
  return <Ring left={secs ? Math.ceil(tl.secsLeft) : tl.left} total={secs ? Math.max(1, Math.ceil(tl.secsLeft)) : tl.total} label={secs ? tl.secsLeft.toFixed(1) : String(tl.left)} size={size} color={color} />
}

// ---------------- diagrams ----------------
export function useGuitarFrets(chord: string, capo = 0): (number | null)[] | null {
  const tuning = useSettings((s) => s.tuning)
  const [fr, setFr] = useState<(number | null)[] | null>(OPEN_SHAPES[chord] || null)
  useEffect(() => {
    let live = true
    setFr(OPEN_SHAPES[chord] || null)
    if (!chord || chord === 'N') return
    getShapes(chord, 'guitar', tuning || 'standard', capo).then((r: any) => { const s = (r.shapes || r)[0]; if (live && s?.frets) setFr(s.frets) }).catch(() => {})
    return () => { live = false }
  }, [chord, capo, tuning])
  return fr
}

export function Dia({ chord, inst, size = 80, capo = 0, flats }: { chord: string; inst: Inst; size?: number; capo?: number; flats?: boolean }) {
  const fr = useGuitarFrets(inst === 'guitar' ? chord : '', capo)
  if (!chord || chord === 'N') return <span className="n-muted">–</span>
  if (inst === 'piano') return <PianoKeys chord={chord} width={size * 1.3} flats={flats} />
  if (inst === 'bass') return <BassRoot chord={chord} width={size * 1.2} />
  return fr ? <GuitarBox frets={fr} width={size} /> : <span className="n-muted n-small">{display(chord, flats)}</span>
}

/** NOW badge: guitar pick (guitar, bass) or piano keys (piano), with the real position inside. */
export function NowBadge({ chord, inst, capo = 0, flats, size = 150 }: { chord: string; inst: Inst; capo?: number; flats?: boolean; size?: number }) {
  const col = chord && chord !== 'N' ? chordColor(chord) : '#8A94AD'
  const bg = chord && chord !== 'N' ? chordBg(chord) : '#151C2E'
  const name = chord && chord !== 'N' ? display(chord, flats) : '–'
  const fr = useGuitarFrets(inst === 'guitar' ? chord : '', capo)
  if (inst === 'piano') return (
    <div className="n-nowbadge piano" style={{ width: size * 1.1, borderColor: col, background: '#151C2E' }}>
      <span className="lbl" style={{ color: col }}>{t('NOW')}</span>
      <b style={{ color: col }}><bdi>{name}</bdi></b>
      <PianoKeys chord={chord} width={size * 0.95} flats={flats} />
    </div>
  )
  return (
    <div className="n-nowbadge" style={{ width: size, height: size * 1.1 }}>
      <svg viewBox="0 0 150 166" width={size} height={size * 1.1} className="pick"><path d="M75 162C40 132 6 92 6 50 6 20 36 4 75 4s69 16 69 46c0 42-34 82-69 112z" fill="#151C2E" stroke={col} strokeWidth={4} /><path d="M75 162C40 132 6 92 6 50 6 20 36 4 75 4s69 16 69 46c0 42-34 82-69 112z" fill={bg} /></svg>
      <div className="in">
        <span className="lbl" style={{ color: col }}>{t('NOW')}</span>
        <b style={{ color: col }}><bdi>{name}</bdi></b>
        {inst === 'guitar' ? (fr ? <GuitarBox frets={fr} width={size * 0.36} /> : null) : <BassRoot chord={chord} width={size * 0.5} />}
      </div>
    </div>
  )
}

// ---------------- Bars v3 ----------------
export function BarsView({ a, segs, time, tl, nm, shown, onSeek, onEdit, editing, words }: {
  a: Analysis; segs: Seg[]; time: number; tl: Timeline; nm: (l: string) => string; shown: (l: string) => string
  onSeek: (t: number) => void; onEdit?: (segIdx: number) => void; editing: boolean; words: { start: number; word: string }[]
}) {
  const { bars } = tl
  const curBar = bars.findIndex((b, i) => b.start <= time + 0.02 && (bars[i + 1]?.start ?? 1e9) > time + 0.02)
  const secAt = (b: Bar) => (a.sections || []).find((s) => Math.abs(s.start - b.start) < 0.5 * ((b.beats[1] ?? b.start + 0.5) - b.start) * 4)
  return (
    <div className="n-bars2">
      {bars.map((b, bi) => {
        const end = bars[bi + 1]?.start ?? (b.beats[b.beats.length - 1] + 0.6)
        const labs: { l: string; i: number }[] = []
        b.beats.forEach((bt) => { const k = segIndexAt(segs, bt + 0.02); const l = k >= 0 ? segs[k].label : 'N'; if (!labs.length || labs[labs.length - 1].l !== l) labs.push({ l, i: k }) })
        const sec = secAt(b)
        const now = bi === curBar, past = bi < curBar
        const beatIn = now ? b.beats.filter((x) => x <= time + 0.02).length : 0
        const ly = words.filter((w) => w.start >= b.start - 0.05 && w.start < end - 0.05).map((w) => w.word).join(' ')
        return [
          sec ? <div key={'s' + bi} className="n-section-label" style={{ gridColumn: '1 / -1' }}>{sectionName(sec.name)}</div> : null,
          <div key={bi} className={'b2' + (now ? ' now' : past ? ' past' : '')} onClick={() => onSeek(b.start)}>
            <div className="top"><span>{bi + 1}</span>{now ? <CountRing tl={tl} size={22} /> : bi === curBar + 1 ? <span>{t('next')}</span> : null}</div>
            <div className="chs">{labs.slice(0, 3).map((x, k) => (
              <span key={k} className={editing ? 'ed' : ''} style={{ color: x.l === 'N' ? '#5A6680' : chordColor(shown(x.l)), fontSize: labs.length > 1 ? 20 : 32 }}
                onClick={(e) => { if (editing && onEdit && x.i >= 0) { e.stopPropagation(); onEdit(x.i) } }}><bdi>{nm(x.l)}</bdi></span>))}</div>
            <div className="dots">{b.beats.map((_, k) => <i key={k} className={k < beatIn ? 'on' : ''} />)}</div>
            <div className="ly" dir="auto">{ly || ' '}</div>
            {now && <div className="pb"><div style={{ width: `${(beatIn / b.beats.length) * 100}%` }} /></div>}
          </div>,
        ]
      })}
    </div>
  )
}

// ---------------- Beat grid ----------------
export function BeatGrid({ a, segs, time, nm, shown, onSeek, onEdit, editing, words, rtl, perRow }: {
  a: Analysis; segs: Seg[]; time: number; nm: (l: string) => string; shown: (l: string) => string
  onSeek: (t: number) => void; onEdit?: (segIdx: number, at: number) => void; editing: boolean; words: { start: number; word: string }[]; rtl: boolean; perRow: number
}) {
  const bars = useMemo(() => buildBars(a), [a])
  const beats = a.beats?.beats || []
  const curBeat = beats.findIndex((b, i) => b <= time + 0.02 && (beats[i + 1] ?? 1e9) > time + 0.02)
  const rows: Bar[][] = []
  // start a new row at every section start so sections line up like a written chart
  const secStarts = new Set((a.sections || []).map((s) => { let bi = 0, d = 1e9; bars.forEach((b, i) => { const dd = Math.abs(b.start - s.start); if (dd < d) { d = dd; bi = i } }); return bi }))
  bars.forEach((b, i) => { if (!rows.length || rows[rows.length - 1].length >= perRow || (secStarts.has(i) && rows[rows.length - 1].length)) rows.push([]); rows[rows.length - 1].push(b) })
  let lastLabel = ''
  return (
    <div className="n-grid">
      {rows.map((row, ri) => {
        const first = bars.indexOf(row[0])
        const sec = secStarts.has(first) ? (a.sections || []).find((s) => Math.abs(s.start - row[0].start) < 3) : undefined
        const rEnd = bars[first + row.length]?.start ?? 1e9
        const ly = words.filter((w) => w.start >= row[0].start - 0.05 && w.start < rEnd - 0.05)
        const sung = ly.filter((w) => w.start <= time).length
        return (
          <div key={ri}>
            {sec && <div className="n-section-label" style={{ textAlign: rtl ? 'right' : 'left' }}>{sectionName(sec.name)}</div>}
            <div className="row" dir={rtl ? 'rtl' : 'ltr'}>
              {row.map((b, k) => (
                <div key={k} className="m" style={{ flex: 1 }}>
                  {b.beats.map((bt, j) => {
                    const nextBt = b.beats[j + 1] ?? (row[k + 1]?.start ?? rEnd)
                    const si = segs.findIndex((s) => s.start >= bt - 0.08 && s.start < nextBt - 0.08 && s.label !== 'N')
                    let lab = si >= 0 ? segs[si].label : ''
                    if (!lab && lastLabel === '' ) { const k2 = segIndexAt(segs, bt + 0.02); if (k2 >= 0 && segs[k2].label !== 'N') lab = segs[k2].label }
                    if (lab && lab === lastLabel && si < 0) lab = ''
                    if (lab) lastLabel = lab
                    const gi = beats.indexOf(bt)
                    return <div key={j} className={'c' + (gi === curBeat ? ' on' : gi < curBeat ? ' past' : '') + (editing ? ' ed' : '')} style={{ color: lab ? chordColor(shown(lab)) : undefined }}
                      onClick={() => { if (editing && onEdit) onEdit(si >= 0 ? si : segIndexAt(segs, bt + 0.02), bt); else onSeek(bt) }}><bdi>{lab ? nm(lab) : ''}</bdi></div>
                  })}
                </div>
              ))}
            </div>
            {ly.length > 0 && <div className="ly" dir="auto">{ly.map((w, i) => <span key={i} className={i < sung ? 'sung' : ''}>{w.word} </span>)}</div>}
          </div>
        )
      })}
    </div>
  )
}

// ---------------- Diagrams queue ----------------
export function DiagramQueue({ segs, ci, inst, capo, flats, shown, tl }: { segs: Seg[]; ci: number; inst: Inst; capo: number; flats: boolean; shown: (l: string) => string; tl: Timeline }) {
  const q: { l: string; i: number }[] = []
  for (let i = Math.max(ci, 0); i < segs.length && q.length < 3; i++) { const l = segs[i].label; if (l === 'N' || (q.length && q[q.length - 1].l === l)) continue; q.push({ l, i }) }
  const [anim, setAnim] = useState(0)
  useEffect(() => { setAnim((x) => x + 1) }, [ci])
  return (
    <div className="n-queue" key={anim}>
      {q.map((x, k) => {
        const l = shown(x.l)
        return (
          <div key={x.i} className={'qi' + (k === 0 ? ' now' : k === 1 ? ' next' : ' then')}>
            <div className="d"><Dia chord={l} inst={inst} capo={capo} flats={flats} size={k === 0 ? 110 : k === 1 ? 78 : 56} /></div>
            <div className="i">
              <span className="lbl">{t(k === 0 ? 'NOW' : k === 1 ? 'NEXT' : 'THEN')}</span>
              <b style={{ color: chordColor(l), fontSize: k === 0 ? 32 : k === 1 ? 22 : 17 }}><bdi>{display(l, flats)}</bdi></b>
              {k === 0 && <div className="n-row" style={{ gap: 6, marginTop: 4 }}><CountRing tl={tl} size={36} /><span className="n-small n-muted">{t('beats left')}</span></div>}
              {k === 1 && tl.nextLabel && <span className="n-small n-muted">{t('in {n}', { n: tl.left })}</span>}
            </div>
          </div>
        )
      })}
    </div>
  )
}
