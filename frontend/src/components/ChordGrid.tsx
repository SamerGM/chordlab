import { t } from '../i18n'
import { useMemo, useState } from 'react'
import { Analysis, Seg } from '../api'
import { display, safeParse, label as toLabel, parse } from '../chords'
import { sectionName } from '../i18n'
import { ccClass, ccStyle } from '../chordColor'

export function segIndexAt(segs: Seg[], t: number): number {
  let lo = 0, hi = segs.length - 1, ans = -1
  while (lo <= hi) {
    const m = (lo + hi) >> 1
    if (segs[m].start <= t + 1e-3) { ans = m; lo = m + 1 } else hi = m - 1
  }
  return ans
}

interface Bar { beats: number[]; start: number }
export function buildBars(a: Analysis): Bar[] {
  const b = a.beats
  if (!b || !b.beats.length) return []
  const bars: Bar[] = []
  b.beats.forEach((t, i) => {
    if (b.positions[i] === 1 || !bars.length) bars.push({ beats: [], start: t })
    bars[bars.length - 1].beats.push(t)
  })
  return bars
}

export function ChordGrid({ a, segs, view, time, flats, onSeek, editable, onChange, barsPerRow = 4 }: {
  a: Analysis; segs: Seg[]; view: (label: string) => string; time: number; flats: boolean
  onSeek: (t: number) => void; editable: boolean; onChange?: (s: Seg[]) => void; barsPerRow?: number
}) {
  const bars = useMemo(() => buildBars(a), [a])
  const [sel, setSel] = useState<{ seg: number; beat: number } | null>(null)
  const cur = segIndexAt(segs, time)
  const secStarts = useMemo(() => {
    const m = new Map<number, string>()
    for (const s of a.sections || []) {
      let bi = 0, d = Infinity
      bars.forEach((b, i) => { if (Math.abs(b.start - s.start) < d) { d = Math.abs(b.start - s.start); bi = i } })
      m.set(bi, s.name)
    }
    return m
  }, [a, bars])

  if (!bars.length) return <div className="muted">{t("No beat grid available.")}</div>
  let prev = ''
  const rows: JSX.Element[] = []
  let row: JSX.Element[] = []
  const flush = () => { if (row.length) rows.push(<div className="grid-row" key={'r' + rows.length}>{row}</div>); row = [] }
  bars.forEach((bar, bi) => {
    if (secStarts.has(bi)) { flush(); rows.push(<div key={'s' + bi} className="grid-sec">{sectionName(secStarts.get(bi)!)}</div>) }
    row.push(
      <div className="bar" key={bi}>
        {bar.beats.map((t, k) => {
          const si = segIndexAt(segs, t + 0.02)
          const lab = si >= 0 ? view(segs[si].label) : 'N'
          const show = lab !== prev
          prev = lab
          const active = si === cur && time >= t && (k + 1 < bar.beats.length ? time < bar.beats[k + 1] : bi + 1 < bars.length ? time < bars[bi + 1].start : true)
          const lowConf = si >= 0 && (segs[si].confidence ?? 1) < 0.35
          return (
            <div key={k} className={`beat${active ? ' now' : ''}${sel && sel.seg === si ? ' sel' : ''}${lowConf && show ? ' low' : ''}`}
              onClick={() => { onSeek(t); if (editable && si >= 0) setSel({ seg: si, beat: t }) }}>
              {show ? <span className={ccClass(lab, 'cname')} style={ccStyle(lab)}>{display(lab, flats)}</span> : <span className="cdot">·</span>}
            </div>
          )
        })}
      </div>,
    )
    if (row.length >= barsPerRow) flush()
  })
  flush()
  return (
    <div className="grid">
      {rows}
      {editable && sel && sel.seg < segs.length && onChange && (
        <Editor segs={segs} idx={sel.seg} beat={sel.beat} flats={flats} onClose={() => setSel(null)}
          onChange={(s, nextIdx) => { onChange(s); setSel(nextIdx === null ? null : { seg: nextIdx, beat: sel.beat }) }} />
      )}
    </div>
  )
}

function Editor({ segs, idx, beat, flats, onChange, onClose }: {
  segs: Seg[]; idx: number; beat: number; flats: boolean; onChange: (s: Seg[], nextIdx: number | null) => void; onClose: () => void
}) {
  const seg = segs[idx]
  const [text, setText] = useState(display(seg.label, flats))
  const [all, setAll] = useState(false)
  const parsed = safeParse(text)
  const apply = (lab: string) => {
    const L = toLabel(parse(lab))
    const out = segs.map((s, i) => (i === idx || (all && s.label === seg.label) ? { ...s, label: L, confidence: 1 } : s))
    onChange(out, idx)
  }
  const split = () => {
    if (beat <= seg.start + 0.05 || beat >= seg.end - 0.05) return
    const out = [...segs.slice(0, idx), { ...seg, end: beat }, { ...seg, start: beat }, ...segs.slice(idx + 1)]
    onChange(out, idx + 1)
  }
  const mergeNext = () => {
    if (idx + 1 >= segs.length) return
    const out = [...segs.slice(0, idx), { ...seg, end: segs[idx + 1].end }, ...segs.slice(idx + 2)]
    onChange(out, idx)
  }
  const remove = () => onChange(segs.map((s, i) => (i === idx ? { ...s, label: 'N' } : s)), idx)
  const same = segs.filter((s) => s.label === seg.label).length
  return (
    <div className="editor">
      <div className="ed-head">
        <b>{t("Edit chord")}</b> <span className="muted">{seg.start.toFixed(2)}s – {seg.end.toFixed(2)}s · confidence {Math.round((seg.confidence ?? 1) * 100)}%</span>
        <button className="x" onClick={onClose}>✕</button>
      </div>
      {seg.candidates && (
        <div className="cands">
          <span className="muted">{t("Model suggestions:")}</span>
          {seg.candidates.map((c) => (
            <button key={c.label} className="chip" onClick={() => apply(c.label)}>{display(c.label, flats)} <small>{Math.round(c.p * 100)}%</small></button>
          ))}
        </div>
      )}
      <div className="ed-row">
        <input value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && parsed && apply(text)}
          className={parsed ? '' : 'bad'} placeholder={t("e.g. Cmaj7/E")} autoFocus />
        <button disabled={!parsed} onClick={() => apply(text)}>{t("Apply")}</button>
        <label className="chk"><input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} /> all {same} identical</label>
      </div>
      <div className="ed-row">
        <button onClick={split} title={t("Split this chord at the selected beat")}>{t("Split at beat")}</button>
        <button onClick={mergeNext}>{t("Merge with next")}</button>
        <button onClick={remove}>{t("Set N.C.")}</button>
      </div>
    </div>
  )
}
