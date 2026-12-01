import { useRef, useState } from 'react'
import { Analysis } from '../api'
import { sectionName } from '../i18n'

const COLORS: Record<string, string> = { Intro: '#64748b', Verse: '#2563eb', 'Pre-Chorus': '#7c3aed', Chorus: '#f59e0b', Bridge: '#db2777', Interlude: '#0d9488', Instrumental: '#0d9488', Outro: '#64748b', Song: '#475569' }

export function Timeline({ a, time, loop, onSeek, onLoop }: {
  a: Analysis; time: number; loop: { start: number; end: number } | null
  onSeek: (t: number) => void; onLoop: (l: { start: number; end: number } | null) => void
}) {
  const ref = useRef<HTMLDivElement>(null)
  const [drag, setDrag] = useState<number | null>(null)
  const dur = a.audio?.duration || 1
  const peaks = a.audio?.peaks || []
  const snap = (t: number) => {
    const db = a.beats?.downbeats || []
    if (!db.length) return t
    return db.reduce((p, c) => (Math.abs(c - t) < Math.abs(p - t) ? c : p), db[0])
  }
  const toT = (e: React.PointerEvent) => {
    const r = ref.current!.getBoundingClientRect()
    return Math.max(0, Math.min(dur, ((e.clientX - r.left) / r.width) * dur))
  }
  return (
    <div className="timeline">
      <div className="sections">
        {(a.sections || []).map((s, i) => (
          <button key={i} className="sec" style={{ left: `${(s.start / dur) * 100}%`, width: `${((s.end - s.start) / dur) * 100}%`, background: COLORS[s.label] || '#475569' }}
            title={sectionName(s.name)} onClick={() => onLoop(loop && loop.start === s.start ? null : { start: s.start, end: s.end })}>
            {sectionName(s.name)}
          </button>
        ))}
      </div>
      <div className="wave" ref={ref}
        onPointerDown={(e) => { (e.target as HTMLElement).setPointerCapture(e.pointerId); setDrag(toT(e)) }}
        onPointerUp={(e) => {
          const t = toT(e)
          if (drag !== null && Math.abs(t - drag) > dur * 0.01) {
            const s = snap(Math.min(t, drag)), en = snap(Math.max(t, drag))
            onLoop(en > s ? { start: s, end: en } : null)
          } else onSeek(t)
          setDrag(null)
        }}>
        <svg viewBox={`0 0 ${peaks.length || 1} 100`} preserveAspectRatio="none">
          {peaks.map((p, i) => <rect key={i} x={i} y={50 - p * 48} width={0.8} height={Math.max(1, p * 96)} className={i / peaks.length < time / dur ? 'pk played' : 'pk'} />)}
        </svg>
        {loop && <div className="loop" style={{ left: `${(loop.start / dur) * 100}%`, width: `${((loop.end - loop.start) / dur) * 100}%` }} />}
        <div className="cursor" style={{ left: `${(time / dur) * 100}%` }} />
      </div>
    </div>
  )
}
