// Live chord view while the song plays (Chord ai / Chordify style):
//  - instrument picker (or compare several instruments side by side)
//  - the current chord pops in on every change, with a progress bar until the next one
//  - a scrolling strip of upcoming chords moving past a playhead
//  - a floating chord bubble for the other tabs
import { useMemo } from 'react'
import { Seg } from '../api'
import { display } from '../chords'
import { t } from '../i18n'
import { useSettings } from '../store'
import { segIndexAt } from './ChordGrid'
import { ChordShape, DEFAULT_TUNING } from './Diagram'
import { ccClass, ccStyle } from '../chordColor'

export const INSTRUMENTS: { id: string; label: string; icon: string }[] = [
  { id: 'guitar', label: 'Guitar', icon: '🎸' }, { id: 'piano', label: 'Piano', icon: '🎹' },
  { id: 'ukulele', label: 'Ukulele', icon: '🪕' }, { id: 'bass', label: 'Bass', icon: '🎸' },
  { id: 'mandolin', label: 'Mandolin', icon: '🪕' }, { id: 'banjo', label: 'Banjo', icon: '🪕' },
]

/** Chord changes only (consecutive repeats merged) after level/transpose are applied. */
export function useChanges(segs: Seg[], view: (l: string) => string) {
  return useMemo(() => {
    const out: { start: number; end: number; label: string; voicing?: (number | null)[] }[] = []
    for (const s of segs) {
      const l = view(s.label)
      if (out.length && out[out.length - 1].label === l) { out[out.length - 1].end = s.end; continue }
      out.push({ start: s.start, end: s.end, label: l, voicing: s.voicing?.frets })
    }
    return out
  }, [segs, view])
}

export function InstrumentPicker({ compare, setCompare }: { compare: string[] | null; setCompare: (c: string[] | null) => void }) {
  const { instrument, set } = useSettings()
  const choose = (id: string) => {
    if (compare) setCompare(compare.includes(id) ? compare.filter((x) => x !== id) : [...compare, id])
    else set({ instrument: id, tuning: DEFAULT_TUNING[id] || 'standard' })
  }
  return (
    <div className="instpick">
      {INSTRUMENTS.map((i) => {
        const on = compare ? compare.includes(i.id) : instrument === i.id
        return <button key={i.id} className={on ? 'on' : ''} onClick={() => choose(i.id)}><span aria-hidden>{i.icon}</span> {t(i.label)}</button>
      })}
      <button className={`cmp${compare ? ' on' : ''}`} onClick={() => setCompare(compare ? null : [instrument, instrument === 'piano' ? 'guitar' : 'piano', 'ukulele'])}
        title={t('Show the chord on several instruments at once')}>⇆ {t('Compare')}</button>
    </div>
  )
}

export function LiveChords({ segs, view, time, flats, capo, playing, compare }: {
  segs: Seg[]; view: (l: string) => string; time: number; flats: boolean; capo: number; playing: boolean; compare: string[] | null
}) {
  const changes = useChanges(segs, view)
  const i = changes.findIndex((c) => c.start <= time + 0.02 && time < c.end)
  const cur = i >= 0 ? changes[i] : null
  const next = i >= 0 ? changes[i + 1] : changes.find((c) => c.start > time)
  const progress = cur ? Math.min(1, Math.max(0, (time - cur.start) / Math.max(0.1, cur.end - cur.start))) : 0
  const soon = next ? next.start - time : Infinity
  const label = cur?.label ?? 'N'
  const instruments = compare && compare.length ? compare : null
  return (
    <div className="live">
      <div className="live-row">
        {/* key={chord start} restarts the pop animation on every chord change */}
        <div className={ccClass(label, `live-card${playing ? ' playing' : ''}${instruments ? ' wide' : ''}`)} style={ccStyle(label)} key={cur ? cur.start : 'none'}>
          <div className="live-name" style={{ fontSize: display(label, flats).length > 5 ? '0.7em' : undefined }}>{display(label, flats)}</div>
          <div className="live-bar"><div style={{ width: `${progress * 100}%` }} /></div>
          {instruments
            ? <div className="live-compare">
                {instruments.map((inst) => (
                  <div key={inst} className="live-inst">
                    <div className="muted small">{t(INSTRUMENTS.find((x) => x.id === inst)?.label || inst)}</div>
                    <ChordShape chord={label} instrument={inst} capo={inst === 'piano' || inst === 'bass' ? 0 : capo} size={inst === 'piano' ? 90 : 96} showName={false} />
                  </div>
                ))}
              </div>
            : <ChordShape chord={label} capo={capo} size={170} showName={false} voicing={capo === 0 ? cur?.voicing : undefined} />}
        </div>
        <div className={`live-next${soon < 1.5 ? ' soon' : ''}${instruments ? ' compact' : ''}`}>
          <div className="pa-label">{t('Next')} {next && <span className="muted">{t('in')} {Math.max(0, soon).toFixed(1)}s</span>}</div>
          <div className={next ? ccClass(next.label, 'live-name small') : 'live-name small'} style={next ? ccStyle(next.label) : undefined}>{next ? display(next.label, flats) : '—'}</div>
          {next && !instruments && <ChordShape chord={next.label} capo={capo} size={96} showName={false} />}
        </div>
      </div>
      <ChordStrip changes={changes} time={time} flats={flats} capo={capo} />
    </div>
  )
}

/** Chordify-style timeline: tiles sized by duration slide left past a fixed playhead. */
function ChordStrip({ changes, time, flats, capo }: { changes: ReturnType<typeof useChanges>; time: number; flats: boolean; capo: number }) {
  const PX = 70 // pixels per second
  const visible = changes.filter((c) => c.end > time - 3 && c.start < time + 12)
  return (
    <div className="strip2" aria-label={t('Upcoming chords')}>
      <div className="strip2-track" style={{ transform: `translateX(${-time * PX}px)` }}>
        {visible.map((c) => {
          const active = c.start <= time && time < c.end
          return (
            <div key={c.start} className={ccClass(c.label, `tile${active ? ' active' : ''}${c.label === 'N' ? ' nc' : ''}`)}
              style={{ ...ccStyle(c.label), left: c.start * PX, width: Math.max(28, (c.end - c.start) * PX - 4) }}>
              <span className="tile-name">{display(c.label, flats)}</span>
              {(c.end - c.start) * PX > 64 && c.label !== 'N' && <ChordShape chord={c.label} capo={capo} size={44} showName={false} />}
            </div>
          )
        })}
      </div>
      <div className="playhead" />
    </div>
  )
}

/** Small floating chord that follows playback on every tab except Play. */
export function ChordBubble({ segs, view, time, flats, capo }: { segs: Seg[]; view: (l: string) => string; time: number; flats: boolean; capo: number }) {
  const i = segIndexAt(segs, time)
  const label = i >= 0 ? view(segs[i].label) : 'N'
  if (label === 'N') return null
  return (
    <div className={ccClass(label, 'bubble')} style={ccStyle(label)} key={label + (i >= 0 ? segs[i].start : 0)}>
      <div className="bubble-name">{display(label, flats)}</div>
      <ChordShape chord={label} capo={capo} size={64} showName={false} />
    </div>
  )
}
