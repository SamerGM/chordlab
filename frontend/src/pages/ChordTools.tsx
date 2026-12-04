// Chord finder (tap keys → chord name) and Transpose & capo (chords → any key, easiest capo).
import { useMemo, useState } from 'react'
import { display, label as toLabel, QUALITIES, safeParse, SHARPS, transpose as tr } from '../chords'
import { t } from '../i18n'
import { I } from '../ui/icons'
import { GuitarBox, OPEN_SHAPES, PianoKeys } from '../ui/diagrams'

/** Best chord names for a set of pitch classes (exact match first, then closest). */
export function identify(pcs: number[]): string[] {
  if (pcs.length < 2) return []
  const set = new Set(pcs)
  const res: { name: string; score: number }[] = []
  for (let r = 0; r < 12; r++) for (const [q, [iv]] of Object.entries(QUALITIES)) {
    const tones = iv.map((x) => (r + x) % 12)
    const hit = tones.filter((x) => set.has(x)).length, extra = [...set].filter((x) => !tones.includes(x)).length
    const score = hit * 2 - extra * 2 - (tones.length - hit) * 1.5 + (set.has(r) ? 1 : 0)
    if (hit >= 2) res.push({ name: toLabel({ root: r, quality: q, bass: null }), score })
  }
  return res.sort((a, b) => b.score - a.score).slice(0, 4).map((x) => x.name)
}

export function ChordFinderPage() {
  const [on, setOn] = useState<number[]>([])
  const names = useMemo(() => identify(on), [on])
  const white = [0, 2, 4, 5, 7, 9, 11, 12, 14, 16, 17, 19, 21, 23]
  const black: [number, number][] = [[1, 0], [3, 1], [6, 3], [8, 4], [10, 5], [13, 7], [15, 8], [18, 10], [20, 11], [22, 12]]
  const tog = (n: number) => { const pc = n % 12; setOn(on.includes(pc) ? on.filter((x) => x !== pc) : [...on, pc]) }
  const W = 340, kw = W / 14, H = 150
  return (
    <div className="n-page">
      <div className="n-top"><button className="n-iconbtn" onClick={() => history.back()} aria-label={t('Back')}><I.back /></button><h1>{t('Chord finder')}</h1></div>
      <p className="n-muted n-small">{t('Tap the keys you hear or play. The chord name appears below.')}</p>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" style={{ maxWidth: 520, display: 'block', margin: '0 auto' }}>
        {white.map((n, i) => <rect key={n} x={i * kw} y={0} width={kw - 1.5} height={H} rx={4} fill={on.includes(n % 12) ? '#FFB547' : '#F4F1EA'} onClick={() => tog(n)} style={{ cursor: 'pointer' }} />)}
        {black.map(([n, i]) => <rect key={n} x={(i + 1) * kw - kw * 0.3} y={0} width={kw * 0.6} height={H * 0.6} rx={3} fill={on.includes(n % 12) ? '#FFB547' : '#1A1F2E'} stroke="#0D1220" onClick={() => tog(n)} style={{ cursor: 'pointer' }} />)}
      </svg>
      <div className="n-row" style={{ margin: '12px 0', gap: 6, flexWrap: 'wrap' }}>
        <span className="n-small n-muted">{t('Notes')}:</span>{on.map((p) => <span key={p} className="n-badge acc">{SHARPS[p]}</span>)}
        {on.length > 0 && <button className="n-chipbtn" style={{ marginInlineStart: 'auto' }} onClick={() => setOn([])}>{t('Clear')}</button>}
      </div>
      {names.length ? <div className="card" style={{ textAlign: 'center' }}>
        <div style={{ fontSize: 40, fontWeight: 800, color: 'var(--accent)' }}>{display(names[0])}</div>
        {names.length > 1 && <div className="n-small n-muted">{t('Could also be')}: {names.slice(1).map((n) => display(n)).join(' · ')}</div>}
        <div className="n-row" style={{ justifyContent: 'center', gap: 16, marginTop: 10 }}>
          <PianoKeys chord={names[0]} width={150} />{OPEN_SHAPES[names[0]] && <GuitarBox frets={OPEN_SHAPES[names[0]]} width={70} />}
        </div>
      </div> : <div className="n-empty">{t('Pick at least two notes.')}</div>}
    </div>
  )
}

const HARD = new Set(['F', 'Bm', 'B', 'F#', 'F#m', 'C#m', 'G#m', 'Bb', 'Eb', 'Ab', 'Db', 'Gb', 'C#', 'G#', 'D#m', 'A#m', 'Fm', 'Cm', 'Gm'])
const shapeCost = (chords: string[]) => chords.reduce((s, c) => { const p = safeParse(c); if (!p) return s; const base = toLabel({ ...p, quality: p.quality.startsWith('min') ? 'min' : 'maj', bass: null }); const d = display(base); return s + (HARD.has(d) ? 2 : OPEN_SHAPES[d] ? 0 : 1) }, 0)

export function TransposePage() {
  const [text, setText] = useState('G D Em C')
  const [n, setN] = useState(2)
  const chords = text.split(/[\s,|]+/).filter((x) => safeParse(x))
  const moved = chords.map((c) => display(toLabel(tr(safeParse(c)!, n))))
  // best capo: play shapes from a lower key so that capo × semitones lands on the target
  const capos = useMemo(() => Array.from({ length: 8 }, (_, capo) => {
    const shapes = chords.map((c) => display(toLabel(tr(safeParse(c)!, n - capo))))
    return { capo, shapes, cost: shapeCost(shapes) + capo * 0.3 }
  }).sort((a, b) => a.cost - b.cost), [text, n])
  const best = capos[0]
  return (
    <div className="n-page">
      <div className="n-top"><button className="n-iconbtn" onClick={() => history.back()} aria-label={t('Back')}><I.back /></button><h1>{t('Transpose and capo')}</h1></div>
      <label className="n-small n-muted">{t('Your chords')}</label>
      <textarea value={text} onChange={(e) => setText(e.target.value)} rows={2} style={{ width: '100%', fontSize: 18, marginTop: 4 }} />
      <div className="n-stepper" style={{ marginTop: 12 }}>
        <button onClick={() => setN(Math.max(-11, n - 1))}>−</button>
        <div className="v"><b>{n > 0 ? '+' : ''}{n} {t('semitones')}</b><span>{chords[0] ? `${display(chords[0])} → ${moved[0]}` : ''}</span></div>
        <button onClick={() => setN(Math.min(11, n + 1))}>+</button>
      </div>
      <div className="n-h2">{t('New chords')}</div>
      <div className="n-chordrow">{moved.map((c, i) => <span key={i} className="n-chord">{c}</span>)}</div>
      {best && best.capo > 0 && <div className="card" style={{ marginTop: 14, background: '#1E1A12', borderColor: '#5A4314' }}>
        <b style={{ color: 'var(--accent)' }}>{t('Easier on guitar: capo {n}', { n: best.capo })}</b>
        <div className="n-small n-muted" style={{ margin: '4px 0 8px' }}>{t('Play these shapes:')}</div>
        <div className="n-chordrow">{best.shapes.map((c, i) => <span key={i} className="n-chord">{c}</span>)}</div>
      </div>}
    </div>
  )
}
