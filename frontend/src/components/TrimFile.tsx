// "My files": preview a picked song/video and optionally keep only part of it before getting the chords.
import { useEffect, useRef, useState } from 'react'
import { fmtTime } from '../chords'
import { t } from '../i18n'
import { I } from '../ui/icons'

function wav(buf: AudioBuffer, from: number, to: number): Blob {
  const sr = 22050
  const len = Math.max(1, Math.floor((to - from) * sr))
  const out = new Int16Array(len)
  const ratio = buf.sampleRate / sr
  const chans = Array.from({ length: buf.numberOfChannels }, (_, c) => buf.getChannelData(c))
  const s0 = Math.floor(from * buf.sampleRate)
  for (let i = 0; i < len; i++) {
    const k = s0 + Math.floor(i * ratio)
    let v = 0
    for (const ch of chans) v += ch[k] || 0
    out[i] = Math.max(-1, Math.min(1, v / chans.length)) * 32767
  }
  const head = new DataView(new ArrayBuffer(44))
  const w = (o: number, s: string) => [...s].forEach((c, i) => head.setUint8(o + i, c.charCodeAt(0)))
  w(0, 'RIFF'); head.setUint32(4, 36 + len * 2, true); w(8, 'WAVE'); w(12, 'fmt ')
  head.setUint32(16, 16, true); head.setUint16(20, 1, true); head.setUint16(22, 1, true); head.setUint32(24, sr, true)
  head.setUint32(28, sr * 2, true); head.setUint16(32, 2, true); head.setUint16(34, 16, true); w(36, 'data'); head.setUint32(40, len * 2, true)
  return new Blob([head, out], { type: 'audio/wav' })
}

export function TrimFile({ file, onUse, onCancel }: { file: File; onUse: (f: File) => void; onCancel: () => void }) {
  const [dur, setDur] = useState(0)
  const [a, setA] = useState(0)
  const [b, setB] = useState(0)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const el = useRef<HTMLAudioElement>(null)
  const src = useRef(URL.createObjectURL(file))
  useEffect(() => () => URL.revokeObjectURL(src.current), [])
  const trimmed = dur > 0 && (a > 0.5 || b < dur - 0.5)
  const use = async () => {
    if (!trimmed) return onUse(file)
    setBusy(true)
    try {
      const ctx = new AudioContext()
      const buf = await ctx.decodeAudioData(await file.arrayBuffer())
      ctx.close()
      onUse(new File([wav(buf, a, b)], file.name.replace(/\.[^.]+$/, '') + ' (part).wav', { type: 'audio/wav' }))
    } catch (e: any) { setErr(t('Could not cut this file — using the whole song.')); setTimeout(() => onUse(file), 1200) } finally { setBusy(false) }
  }
  return <div className="n-scrim" onClick={onCancel}><div className="n-sheetbox" onClick={(e) => e.stopPropagation()}>
    <div className="grab" /><h3 dir="auto" className="n-ell">{file.name}</h3>
    <audio ref={el} src={src.current} controls style={{ width: '100%' }} onLoadedMetadata={(e) => { const d = e.currentTarget.duration; if (isFinite(d)) { setDur(d); setB(d) } }} />
    {dur > 0 && <>
      <div className="n-h2">{t('Keep only part of it')} <span className="n-muted" style={{ marginInlineStart: 8, textTransform: 'none' }}>{fmtTime(a)} – {fmtTime(b)}</span></div>
      <div className="tr-range">
        <label>{t('Start')}<input type="range" min={0} max={dur} step={0.5} value={a} onChange={(e) => { const v = Math.min(+e.target.value, b - 2); setA(v); if (el.current) el.current.currentTime = v }} /></label>
        <label>{t('End')}<input type="range" min={0} max={dur} step={0.5} value={b} onChange={(e) => { const v = Math.max(+e.target.value, a + 2); setB(v); if (el.current) el.current.currentTime = Math.max(0, v - 3) }} /></label>
      </div>
      <div className="n-row" style={{ gap: 8 }}>
        <button className="n-btn" onClick={() => { if (el.current) { el.current.currentTime = a; el.current.play() } }}><I.playf style={{ width: 14 }} /> {t('Play from start')}</button>
        <button className="n-btn" onClick={() => setA(Math.min(el.current?.currentTime || 0, b - 2))}>{t('Start here')}</button>
        <button className="n-btn" onClick={() => setB(Math.max(el.current?.currentTime || dur, a + 2))}>{t('End here')}</button>
      </div>
    </>}
    {err && <div className="n-err">{err}</div>}
    <div className="n-row" style={{ gap: 8, marginTop: 14 }}>
      <button className="n-btn" onClick={onCancel}>{t('Cancel')}</button>
      <button className="primary n-btn n-grow" disabled={busy} onClick={use}>{busy ? t('Cutting…') : trimmed ? t('Get chords of this part') : t('Get chords')}</button>
    </div>
  </div></div>
}
