// Karaoke play mode for chord sheets linked to an analysed song: plays the song, lights up each word as it
// is sung, fills in the chord that is sounding, dims what has passed and keeps the current line in view.
import { RefObject, useEffect, useMemo, useRef, useState } from 'react'
import { api, url } from '../api'
import { Player } from '../audio/engine'
import { fmtTime } from '../chords'
import { t } from '../i18n'
import { Line, Sheet } from '../sheet'
import { useSettings } from '../store'

export interface KaraokeState {
  time: number
  playing: boolean
  currentLine: number
  activeChordTok: number
  state: (tok: number) => string
  setTime: (t: number) => void
  setPlaying: (p: boolean) => void
  ready: boolean
  mode: string
}

/** Word timings for the sheet (fetched from the server) and the derived highlight state at `time`. */
export function useSheetTimes(sheet: Sheet | null, lines: Line[] | null): KaraokeState {
  const [times, setTimes] = useState<number[][] | null>(null)
  const [mode, setMode] = useState('')
  const [time, setTime] = useState(0)
  const [playing, setPlaying] = useState(false)
  const songId = sheet?.song_id
  const text = sheet?.text
  useEffect(() => {
    if (!songId || !text) return
    const h = setTimeout(() => {
      api<{ times: number[][]; mode: string }>(`/api/songs/${songId}/word_times`, { method: 'POST', body: JSON.stringify({ text }) })
        .then((r) => { setTimes(r.times); setMode(r.mode) }).catch(() => setTimes(null))
    }, 400)
    return () => clearTimeout(h)
  }, [songId, text])

  // token index (line*1000+tok) -> [start, end]; chord-only tokens borrow the previous word's end
  const map = useMemo(() => {
    const m = new Map<number, [number, number]>()
    const chordToks: { id: number; t: number; line: number }[] = []
    if (!times || !lines) return { m, chordToks }
    let k = 0
    let lastEnd = 0
    lines.forEach((l, li) => {
      if (l.kind !== 'lyric') return
      l.tokens.forEach((tk, ti) => {
        const id = li * 1000 + ti
        if (tk.word) {
          const tt = times[k++] || [lastEnd, lastEnd + 0.3]
          m.set(id, [tt[0], tt[1]])
          lastEnd = tt[1]
        } else m.set(id, [lastEnd + 0.05, lastEnd + 0.3])
        if (tk.chords.length) chordToks.push({ id, t: m.get(id)![0], line: li })
      })
    })
    chordToks.sort((a, b) => a.t - b.t)
    return { m, chordToks }
  }, [times, lines])

  let activeChordTok = -1
  for (const c of map.chordToks) { if (c.t <= time + 0.08) activeChordTok = c.id; else break }
  let currentLine = -1
  for (const [id, [a]] of map.m) if (a <= time + 0.05) currentLine = Math.max(currentLine, Math.floor(id / 1000))
  const active = !!times && (playing || time > 0)
  return {
    time, playing, currentLine: active ? currentLine : -1, activeChordTok: active ? activeChordTok : -1, setTime, setPlaying,
    ready: !!times, mode,
    state: (tok) => {
      if (!active) return ''
      const tt = map.m.get(tok)
      if (!tt) return ''
      if (time >= tt[0] && time < Math.max(tt[1], tt[0] + 0.2)) return ' k-on'
      return time >= tt[1] ? ' k-past' : ''
    },
  }
}

export function SheetKaraoke({ songId, semis, k, paper }: { songId: string; semis: number; k: KaraokeState; paper: RefObject<HTMLDivElement> }) {
  const player = useRef<Player | null>(null)
  const [loading, setLoading] = useState(false)
  const [err, setErr] = useState('')
  const { autoScroll, set } = useSettings()
  const ensure = async () => {
    if (player.current) return player.current
    const p = new Player()
    setLoading(true)
    try { await p.load([{ name: 'mix', url: url(`/api/songs/${songId}/audio`) }]) } catch (e: any) { setErr(e.message); setLoading(false); throw e }
    setLoading(false)
    p.onEnd = () => k.setPlaying(false)
    player.current = p
    return p
  }
  useEffect(() => { if (player.current) player.current.semitones = semis }, [semis])
  useEffect(() => {
    let raf = 0
    const tick = () => { if (player.current) k.setTime(player.current.position); raf = requestAnimationFrame(tick) }
    raf = requestAnimationFrame(tick)
    return () => { cancelAnimationFrame(raf); player.current?.dispose(); player.current = null }
  }, [])
  // keep the line being sung in view
  useEffect(() => {
    if (!autoScroll || !k.playing || k.currentLine < 0) return
    paper.current?.querySelector(`[data-li="${k.currentLine}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' })
  }, [k.currentLine, k.playing, autoScroll])
  const toggle = async () => {
    const p = await ensure()
    p.semitones = semis
    if (p.playing) p.pause(); else await p.play()
    k.setPlaying(p.playing)
  }
  return (
    <div className="kbar">
      <button className="kplay" onClick={toggle} disabled={loading}>{loading ? '…' : k.playing ? '❚❚' : '▶'}</button>
      <button onClick={async () => { const p = await ensure(); p.seek(p.position - 5) }} aria-label="-5s">⟲ 5</button>
      <span className="ktime">{fmtTime(k.time)}{player.current ? ' / ' + fmtTime(player.current.duration) : ''}</span>
      <span className="muted small">{t('Karaoke')}{k.ready ? '' : ' · ' + t('syncing words…')}{k.mode === 'estimated' ? ' · ' + t('timing estimated') : ''}</span>
      <label className="chk small"><input type="checkbox" checked={autoScroll} onChange={(e) => set({ autoScroll: e.target.checked })} /> {t('Auto-scroll')}</label>
      {err && <span className="err small">{err}</span>}
    </div>
  )
}
