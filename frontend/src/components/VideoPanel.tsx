import { t } from '../i18n'
// Video that follows the ChordLab player (which keeps playing the audio, so speed, pitch and stems still
// apply) with the current/next chord overlaid. Uses the server's local copy of the video when there is one,
// otherwise embeds the original YouTube video.
import { useEffect, useRef, useState } from 'react'
import { Analysis, Seg, url } from '../api'
import { Player } from '../audio/engine'
import { display } from '../chords'
import { segIndexAt } from './ChordGrid'
import { ChordShape } from './Diagram'
import { ccClass, ccStyle } from '../chordColor'

interface Media {
  time(): number
  seek(t: number): void
  play(): void
  pause(): void
  paused(): boolean
  rate(r: number): void
}

declare global { interface Window { YT?: any; onYouTubeIframeAPIReady?: () => void } }

let ytReady: Promise<void> | null = null
function loadYT(): Promise<void> {
  if (window.YT?.Player) return Promise.resolve()
  if (!ytReady) {
    ytReady = new Promise((res, rej) => {
      window.onYouTubeIframeAPIReady = () => res()
      const s = document.createElement('script')
      s.src = 'https://www.youtube.com/iframe_api'
      s.onerror = () => rej(new Error('YouTube could not be loaded (offline?)'))
      document.head.appendChild(s)
    })
  }
  return ytReady
}

export function VideoPanel({ a, player, segs, view, time, flats, speed }: {
  a: Analysis; player: Player | null; segs: Seg[]; view: (l: string) => string; time: number; flats: boolean; speed: number
}) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const ytBox = useRef<HTMLDivElement>(null)
  const media = useRef<Media | null>(null)
  const [err, setErr] = useState('')
  const [overlay, setOverlay] = useState(true)
  const local = a.video
  const ytId = !local ? a.youtube_id : null

  // build the media adapter
  useEffect(() => {
    setErr('')
    if (local && videoRef.current) {
      const v = videoRef.current
      media.current = {
        time: () => v.currentTime, seek: (t) => { v.currentTime = t }, play: () => { v.play().catch(() => {}) },
        pause: () => v.pause(), paused: () => v.paused, rate: (r) => { v.playbackRate = r },
      }
      return
    }
    if (ytId && ytBox.current) {
      let yp: any
      let alive = true
      loadYT().then(() => {
        if (!alive) return
        yp = new window.YT.Player(ytBox.current, {
          videoId: ytId, playerVars: { controls: 0, disablekb: 1, modestbranding: 1, rel: 0, playsinline: 1, mute: 1 },
          events: {
            onReady: () => {
              yp.mute()
              const rates: number[] = yp.getAvailablePlaybackRates?.() || [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2]
              media.current = {
                time: () => yp.getCurrentTime?.() ?? 0, seek: (t) => yp.seekTo(t, true), play: () => yp.playVideo(),
                pause: () => yp.pauseVideo(), paused: () => yp.getPlayerState?.() !== 1,
                // YouTube only offers fixed speeds: use the nearest, drift correction handles the rest
                rate: (r) => yp.setPlaybackRate(rates.reduce((p, c) => (Math.abs(c - r) < Math.abs(p - r) ? c : p), 1)),
              }
            },
            onError: () => setErr('This video cannot be embedded (the owner disabled it). Audio and chords still work.'),
          },
        })
      }).catch((e) => setErr(e.message))
      return () => { alive = false; media.current = null; try { yp?.destroy() } catch { /* already gone */ } }
    }
  }, [local, ytId, a.id])

  // keep the video locked to the audio engine
  useEffect(() => {
    const iv = window.setInterval(() => {
      const m = media.current, p = player
      if (!m || !p) return
      const target = p.position
      const tolerance = local ? 0.12 : 0.35
      if (p.playing) {
        m.rate(speed)
        if (m.paused()) m.play()
        if (Math.abs(m.time() - target) > tolerance) m.seek(target + (local ? 0.03 : 0.1))
      } else {
        if (!m.paused()) m.pause()
        if (Math.abs(m.time() - target) > 0.08) m.seek(target)
      }
    }, 200)
    return () => clearInterval(iv)
  }, [player, speed, local])

  const i = segIndexAt(segs, time)
  const cur = i >= 0 ? view(segs[i].label) : 'N'
  let next = -1
  for (let j = i + 1; j < segs.length; j++) if (view(segs[j].label) !== cur) { next = j; break }
  const lines = a.lyrics?.lines || []
  const line = lines.find((l) => l.start - 0.5 <= time && time <= l.end + 0.5)

  if (!local && !ytId) return null
  return (
    <div className="videopanel">
      <div className="vwrap">
        {local
          ? <video ref={videoRef} src={url(`/api/songs/${a.id}/video`)} muted playsInline preload="auto" />
          : <div className="yt"><div ref={ytBox} /></div>}
        {overlay && (
          <div className="voverlay">
            <div className="vrow">
              <div className={ccClass(cur, 'vchord')} style={ccStyle(cur)} key={i}>{display(cur, flats)}</div>
              {cur !== 'N' && <div className="vdiag"><ChordShape chord={cur} size={64} showName={false} /></div>}
            </div>
            {next >= 0 && <div className="vnext">→ {display(view(segs[next].label), flats)} <small>{Math.max(0, segs[next].start - time).toFixed(1)}s</small></div>}
            {line && <div className="vlyric" dir="auto">{line.text}</div>}
          </div>
        )}
      </div>
      <div className="vbar">
        <label className="chk"><input type="checkbox" checked={overlay} onChange={(e) => setOverlay(e.target.checked)} /> {t("Chords on video")}</label>
        <span className="muted small">{local ? t('Local copy · synced to the player') : t('YouTube embed (muted) · synced to the player')}</span>
        {err && <span className="err small">{err}</span>}
      </div>
    </div>
  )
}
