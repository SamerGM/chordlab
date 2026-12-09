// Lyrics screens shown over the song (the music keeps playing):
//  - CheckSong: chords on words, unsure chords dashed / unsure words dotted, quick chord changer, confirm.
//  - FindLyrics: every source with a "% match" against the singing.
//  - AddLyrics: paste, file (txt / ChordPro / OpenLyrics / Word), share from Tasbe7na or WhatsApp.
//  - LyricsFull: full-screen lyrics with عربي / Franco / English tabs and line editing.
import { useEffect, useMemo, useRef, useState } from 'react'
import { Analysis, api, LyLine, Seg } from '../api'
import { display, label as toLabel, safeParse, SHARPS } from '../chords'
import { sectionName, t } from '../i18n'
import { Candidate, clearLyricsSearch, findLyrics, matchPct, prefetchLyrics, SOURCE_NAME, SourceId, tier } from '../lyricsSources'
import { buildLines, isArabicSong } from '../songModel'
import { cachedTranslation, translateLines } from '../translate'
import { arabicLetters } from '../songModel'
import { franco } from '../ui/bits'
import { I } from '../ui/icons'

const UNSURE_CHORD = 0.45
const unsureWord = (w: { est?: boolean; p?: number }) => !!w.est || (w.p !== undefined && w.p < 0.5)

interface Common { a: Analysis; onClose: () => void; onChanged: () => void }

function Overlay({ title, sub, onClose, children, foot, right }: { title: string; sub?: string; onClose: () => void; children: React.ReactNode; foot?: React.ReactNode; right?: React.ReactNode }) {
  return <div className="ly-ov">
    <div className="ly-head"><button className="n-iconbtn" onClick={onClose} aria-label={t('Back')}><I.back /></button>
      <div className="n-grow"><b>{title}</b>{sub && <div className="n-small n-muted">{sub}</div>}</div>{right}</div>
    <div className="ly-body">{children}</div>
    {foot && <div className="ly-foot">{foot}</div>}
  </div>
}

export function MatchBadge({ pct }: { pct: number }) {
  const tr = tier(pct)
  return <span className="ly-badge" style={{ color: tr.color, borderColor: tr.color }}>{pct}% · {t(tr.label)}</span>
}

// ------------------------------------------------------------------ Check the song
export function CheckSong({ a, segs, shown, nm, time, playing, seek, toggle, onClose, onChanged, onEditChords }: Common & {
  segs: Seg[]; shown: (l: string) => string; nm: (l: string) => string; time: number; playing: boolean
  seek: (t: number) => void; toggle: () => void; onEditChords: () => void
}) {
  const [mode, setMode] = useState<'' | 'find' | 'add' | 'full'>('')
  const [quick, setQuick] = useState<number | null>(null)
  const [unlocked, setUnlocked] = useState<Set<number>>(new Set())
  const [busy, setBusy] = useState(false)
  const lines = useMemo(() => buildLines(a, segs), [a, segs])
  const words = useMemo(() => (a.lyrics?.lines || []).flatMap((l) => l.words), [a.lyrics])
  const unsureW = words.filter(unsureWord).length
  const unsureC = segs.filter((s) => s.label !== 'N' && (s.confidence ?? 1) < UNSURE_CHORD).length
  const meta = a.lyrics_meta
  const pct = meta?.source && meta.source !== 'ai' ? Math.round((meta.matched ?? 0) * 100) : null
  const cur = (() => { let k = -1; lines.forEach((l, i) => { if (l.start <= time + 0.05) k = i }); return k })()
  const wordAt = (start: number) => words.find((w) => Math.abs(w.start - start) < 0.001)
  const chordsLocked = !!a.locks?.chords
  useEffect(() => { prefetchLyrics(a) }, [a.id])

  const setChord = async (segIdx: number, shownLabel: string) => {
    setBusy(true)
    try {
      const delta = (() => { const s = safeParse(segs[segIdx].label), v = safeParse(shown(segs[segIdx].label)); return s && v && s.root !== null && v.root !== null ? (v.root - s.root + 12) % 12 : 0 })()
      const c = safeParse(shownLabel)
      const lab = c && c.root !== null ? toLabel({ ...c, root: (c.root - delta + 12) % 12, bass: c.bass === null ? null : (c.bass - delta + 12) % 12 }) : shownLabel
      const base = a.chords.map((s) => ({ start: s.start, end: s.end, label: s.label }))
      const k = base.findIndex((s) => Math.abs(s.start - segs[segIdx].start) < 0.05)
      if (k >= 0) base[k].label = lab
      else base.forEach((s) => { if (s.start < segs[segIdx].end - 0.05 && s.end > segs[segIdx].start + 0.05) s.label = lab })
      await api(`/api/songs/${a.id}/chords`, { method: 'PUT', body: JSON.stringify({ chords: base, note: 'fixed in Check the song' }) })
      onChanged()
    } finally { setBusy(false); setQuick(null) }
  }
  const flatWords = useMemo(() => lines.flatMap((l) => l.words), [lines])
  /** Move a chord onto the previous / next sung word (its start time becomes that word's start). */
  const moveTarget = (segIdx: number, dir: -1 | 1) => {
    const wi = flatWords.findIndex((w) => w.segIdx === segIdx)
    const tg = wi >= 0 ? flatWords[wi + dir] : undefined
    if (!tg) return { ok: false, why: t('No word') } as const
    if (tg.chord) return { ok: false, why: t('Has a chord') } as const
    const sg = segs[segIdx], prev = segs[segIdx - 1]
    if (prev && tg.start <= prev.start + 0.05) return { ok: false, why: t('Has a chord') } as const
    if (tg.start >= sg.end - 0.05) return { ok: false, why: t('Has a chord') } as const
    return { ok: true, word: tg.word, start: tg.start } as const
  }
  const moveChord = async (segIdx: number, dir: -1 | 1) => {
    const m = moveTarget(segIdx, dir)
    if (!m.ok) return
    setBusy(true)
    try {
      const sg = segs[segIdx]
      const base = a.chords.map((x) => ({ start: x.start, end: x.end, label: x.label }))
      const k = base.findIndex((x) => Math.abs(x.start - sg.start) < 0.05)
      if (k < 0) { alert(t('Switch to the Pro level (★★★★) to move this chord.')); return }
      base[k].start = m.start
      if (k > 0) base[k - 1].end = m.start
      await api(`/api/songs/${a.id}/chords`, { method: 'PUT', body: JSON.stringify({ chords: base, note: 'moved in Check the song' }) })
      onChanged()
    } finally { setBusy(false) }
  }
  const confirm = async () => { await api(`/api/songs/${a.id}/lyrics/confirm`, { method: 'POST' }).catch(() => {}); onChanged(); onClose() }

  if (mode === 'find') return <FindLyrics a={a} onClose={() => setMode('')} onChanged={() => { onChanged(); setMode('') }} onManual={() => setMode('add')} />
  if (mode === 'add') return <AddLyrics a={a} onClose={() => setMode('')} onChanged={() => { onChanged(); setMode('') }} />
  if (mode === 'full') return <LyricsFull a={a} time={time} seek={seek} playing={playing} toggle={toggle} startEdit onClose={() => setMode('')} onChanged={onChanged} />

  return <Overlay title={t('Check the song')} sub={t('The music keeps playing while you check')} onClose={onClose}
    right={<button className="n-iconbtn" onClick={toggle}>{playing ? <I.pausef /> : <I.playf />}</button>}
    foot={<>
      <button className="primary n-btn block" onClick={confirm}><I.check style={{ width: 18 }} /> {t('Everything looks right')}</button>
      <div className="ly-row3">
        <button className="n-btn" onClick={() => setMode('full')}><I.edit style={{ width: 16 }} /> {t('Edit lyrics')}</button>
        <button className="n-btn" onClick={() => { onClose(); onEditChords() }}><I.edit style={{ width: 16 }} /> {t('Edit chords')}</button>
        <button className="n-btn ghost" onClick={() => { localStorage.setItem('chordlab.skipCheck.' + a.id, '1'); onClose() }}>{t('Skip')}</button>
      </div>
    </>}>
    <div className="ly-src">
      <div className="n-grow"><span className="n-small n-muted">{t('Lyrics from')}</span>
        <div><b>{t(SOURCE_NAME[(meta?.source as SourceId) || 'ai'] || meta?.source || 'What the AI heard')}</b> {pct !== null && <MatchBadge pct={pct} />}</div></div>
      <button className="n-btn" onClick={() => setMode('find')}><I.search style={{ width: 16 }} /> {t('Find lyrics')}</button>
      <button className="n-btn" onClick={() => setMode('add')}>{t('Paste / import')}</button>
    </div>
    <div className="ly-lockline"><span className="ly-lk">🔒</span><span className="n-grow">{t('Chords are locked in place. Tap a chord to unlock it, move it or change it.')}</span>
      {unlocked.size > 0 && <button className="n-chipbtn" onClick={() => setUnlocked(new Set())}>{t('Lock all')}</button>}</div>
    {(unsureC > 0 || unsureW > 0) && <div className="ly-legend">
      {unsureC > 0 && <span><i className="dash" /> {unsureC} {t('unsure chords')}</span>}
      {unsureW > 0 && <span><i className="dot" /> {unsureW} {t('unsure words')}</span>}
      <span className="n-muted">{t('Tap a chord to change it, tap a word to hear it')}</span>
    </div>}
    {!lines.length ? <div className="card" style={{ textAlign: 'center' }}>
      <p>{t('No lyrics were found in the singing.')}</p>
      <div className="n-row" style={{ justifyContent: 'center', gap: 8 }}><button className="primary n-btn" onClick={() => setMode('find')}>{t('Find lyrics')}</button><button className="n-btn" onClick={() => setMode('add')}>{t('Paste / import')}</button></div>
    </div> : <div className="ly-check" dir={isArabicSong(a) ? 'rtl' : 'ltr'}>
      {lines.map((ln, k) => <div key={k} className={'ly-cline' + (k === cur ? ' now' : '')}>
        {ln.section && <div className="n-section-label" dir="auto">{sectionName(ln.section)}</div>}
        {ln.inst ? <div className="ly-inst">{ln.inst.map((c, j) => <button key={j} className={'ly-ch' + ((segs[c.segIdx]?.confidence ?? 1) < UNSURE_CHORD ? ' unsure' : '') + (unlocked.has(c.segIdx) ? ' open' : '')} onClick={() => setQuick(c.segIdx)}><bdi>{nm(c.label)}</bdi></button>)}</div>
          : <div className="ly-words">{ln.words.map((w, j) => {
            const raw = wordAt(w.start)
            return <span key={j} className="ly-w">
              {w.chord ? <button className={'ly-ch' + ((segs[w.segIdx]?.confidence ?? 1) < UNSURE_CHORD ? ' unsure' : '') + (unlocked.has(w.segIdx) ? ' open' : '')} onClick={() => setQuick(w.segIdx)}><bdi>{nm(w.chord)}</bdi></button> : <span className="ly-ch none" />}
              <span className={'t' + (raw && unsureWord(raw) ? ' unsure' : '') + (time >= w.start && k === cur ? ' sung' : '')} onClick={() => seek(w.start)}>{w.word}</span>
            </span>
          })}</div>}
      </div>)}
    </div>}
    {quick !== null && segs[quick] && <QuickChord seg={segs[quick]} shown={shown} busy={busy} onClose={() => setQuick(null)} onPick={(l) => setChord(quick, l)}
      locked={!unlocked.has(quick)} rtl={isArabicSong(a)} word={flatWords.find((w) => w.segIdx === quick)?.word}
      onLock={(on) => { const n = new Set(unlocked); if (on) n.delete(quick); else n.add(quick); setUnlocked(n) }}
      prev={moveTarget(quick, -1)} next={moveTarget(quick, 1)} onMove={(d) => moveChord(quick, d)} />}
  </Overlay>
}

type MoveT = { ok: boolean; word?: string; why?: string }
function QuickChord({ seg, shown, busy, onPick, onClose, locked = false, rtl = false, word, onLock, prev, next, onMove }: { seg: Seg; shown: (l: string) => string; busy: boolean; onPick: (l: string) => void; onClose: () => void
  locked?: boolean; rtl?: boolean; word?: string; onLock?: (on: boolean) => void; prev?: MoveT; next?: MoveT; onMove?: (d: -1 | 1) => void }) {
  const now = shown(seg.label)
  const c = safeParse(now)
  const [root, setRoot] = useState(c?.root ?? 0)
  const [q, setQ] = useState(c?.quality || 'maj')
  const [more, setMore] = useState(false)
  const cands = (seg.candidates || []).map((x) => ({ l: shown(x.label), p: x.p })).filter((x) => x.l !== 'N' && x.l !== now).slice(0, 4)
  const QS: [string, string][] = [['maj', ''], ['min', 'm'], ['7', '7'], ['min7', 'm7'], ['maj7', 'maj7'], ['sus4', 'sus4'], ['sus2', 'sus2'], ['add9', 'add9'], ['dim', 'dim']]
  return <div className="n-scrim" onClick={onClose}><div className="n-sheetbox" onClick={(e) => e.stopPropagation()}>
    <div className="grab" /><h3><span className={'ly-sheetch'}>{display(now)}</span>{word && <span className="n-muted n-small" style={{ marginInlineStart: 10 }} dir="auto">{t('on')} «{word}»</span>}</h3>
    {onLock && locked ? <div className="ly-locked">
      <span className="ly-lk big">🔒</span>
      <div className="n-grow"><b>{t('Locked in place')}</b><div className="n-small n-muted">{t('Unlock to move this chord or change it.')}</div></div>
      <button className="primary n-btn" onClick={() => onLock(false)}>{t('Unlock')}</button>
    </div> : <>
    {onMove && <><div className="n-small n-muted" style={{ margin: '2px 0 6px' }}>{t('Move to another word')}</div>
      <div className="ly-move" dir={rtl ? 'rtl' : 'ltr'}>
        <button disabled={busy || !prev?.ok} onClick={() => onMove(-1)}><span className="ar">{rtl ? '→' : '←'}</span><span className="n-ell" dir="auto">{prev?.ok ? prev.word : (prev?.why || '')}</span></button>
        <button disabled={busy || !next?.ok} onClick={() => onMove(1)}><span className="n-ell" dir="auto">{next?.ok ? next.word : (next?.why || '')}</span><span className="ar">{rtl ? '←' : '→'}</span></button>
      </div></>}
    <div className="n-small n-muted" style={{ margin: '12px 0 4px' }}>{t('Change the chord')}</div>
    {cands.length > 0 && <><div className="n-small n-muted">{t('The AI also heard')}</div>
      <div className="ly-cands">{cands.map((x) => <button key={x.l} disabled={busy} onClick={() => onPick(x.l)}><b>{display(x.l)}</b><span>{Math.round(x.p * 100)}%</span></button>)}</div></>}
    {!more ? <button className="n-btn block" style={{ marginTop: 10 }} onClick={() => setMore(true)}>{t('Other chord…')}</button> : <>
      <div className="ex-roots" style={{ marginTop: 10 }}>{SHARPS.map((n, i) => <button key={i} className={root === i ? 'on' : ''} onClick={() => setRoot(i)}>{n}</button>)}</div>
      <div className="ex-roots q">{QS.map(([k, s]) => <button key={k} className={q === k ? 'on' : ''} onClick={() => setQ(k)}>{s || t('major')}</button>)}</div>
      <button className="primary n-btn block" disabled={busy} onClick={() => onPick(toLabel({ root, quality: q, bass: null }))}>{t('Use')} {display(toLabel({ root, quality: q, bass: null }))}</button>
    </>}
    {onLock && <button className="n-btn block" style={{ marginTop: 10 }} onClick={() => { onLock(true); onClose() }}>🔒 {t('Lock it again')}</button>}
    </>}
  </div></div>
}

// ------------------------------------------------------------------ Find lyrics
export function FindLyrics({ a, onClose, onChanged, onManual }: Common & { onManual: () => void }) {
  const [done, setDone] = useState<SourceId[]>([])
  const [cands, setCands] = useState<Candidate[]>([])
  const [finished, setFinished] = useState(false)
  const [open, setOpen] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const sortC = (c: Candidate[]) => [...c].sort((x, y) => (x.source === 'ai' ? 1 : 0) - (y.source === 'ai' ? 1 : 0) || matchPct(y) - matchPct(x))
  useEffect(() => {
    let live = true
    findLyrics(a, undefined, (l, d) => { if (live) { setCands(sortC(l)); setDone(d) } })
      .then((c) => { if (live) { setCands(sortC(c)); setFinished(true) } })
      .catch((e) => live && setErr(e.message))
    return () => { live = false }
  }, [a.id])
  const use = async (c: Candidate) => {
    setBusy(true); setErr('')
    try {
      if (c.source === 'ai') await api(`/api/songs/${a.id}/lyrics/restore`, { method: 'POST' }).catch(() => {})
      else await api(`/api/songs/${a.id}/lyrics`, { method: 'PUT', body: JSON.stringify({ text: c.text, source: c.source, url: c.url }) })
      clearLyricsSearch(a.id)
      onChanged()
    } catch (e: any) { setErr(e.message) } finally { setBusy(false) }
  }
  const order: SourceId[] = ['library', 'captions', 'sttakla', 'taranim', 'hymnary', 'lrclib']
  return <Overlay title={t('Find lyrics')} sub={a.song.title} onClose={onClose} foot={<button className="n-btn block" onClick={onManual}>{t('Paste, import a file or share from another app')}</button>}>
    <div className="ly-srcchips">{order.filter((s) => s !== 'lrclib' || !isArabicSong(a)).filter((s) => !(isArabicSong(a) ? false : ['sttakla', 'taranim'].includes(s))).map((s) => <span key={s} className={done.includes(s) || finished ? 'done' : 'now'}><i />{t(SOURCE_NAME[s])}</span>)}</div>
    {err && <div className="n-err">{err}</div>}
    {finished && !cands.some((c) => c.source !== 'ai') && <div className="card">{t('No lyrics found online for this song. Paste them or import a file.')}</div>}
    {cands.map((c, i) => {
      const pct = matchPct(c)
      const lines = c.text.split('\n').filter(Boolean)
      return <div key={i} className={'ly-cand' + (i === 0 && c.source !== 'ai' && pct >= 80 ? ' best' : '')}>
        <div className="n-row" style={{ gap: 8, alignItems: 'flex-start' }}>
          <div className="n-grow"><b>{t(SOURCE_NAME[c.source])}</b>{c.title && <div className="n-small n-muted n-ell" dir="auto">{c.title}</div>}</div>
          {c.source !== 'ai' ? <MatchBadge pct={pct} /> : <span className="ly-badge">{t('AI')}</span>}
        </div>
        <div className="ly-prev" dir="auto" onClick={() => setOpen(open === i ? null : i)}>{(open === i ? lines : lines.slice(0, 4)).map((l, k) => <div key={k}>{l}</div>)}
          {lines.length > 4 && <div className="n-small" style={{ color: '#FFB547' }}>{open === i ? t('Show less') : `+ ${lines.length - 4} ${t('more lines')}`}</div>}</div>
        <div className="n-row" style={{ gap: 8 }}>
          {c.url && <a className="n-small n-muted n-ell n-grow" href={c.url} target="_blank" rel="noreferrer">{c.url.replace(/^https?:\/\//, '').slice(0, 48)}</a>}
          <span className="n-grow" />
          <button className="primary n-btn" disabled={busy} onClick={() => use(c)}>{t('Use these')}</button>
        </div>
      </div>
    })}
    <p className="n-small n-muted">{t('Every source is compared with the words actually sung. 80%+ is a strong match.')}</p>
  </Overlay>
}

// ------------------------------------------------------------------ Paste / import
export async function readLyricsFile(f: File): Promise<{ title: string; text: string }> {
  const name = f.name.replace(/\.[^.]+$/, '')
  const ext = (f.name.split('.').pop() || '').toLowerCase()
  if (ext === 'docx') {
    const JSZip = (await import('jszip')).default
    const z = await JSZip.loadAsync(await f.arrayBuffer())
    const xml = await z.file('word/document.xml')!.async('string')
    const text = xml.split(/<\/w:p>/).map((p) => p.replace(/<w:tab\/>/g, ' ').replace(/<w:br\/>/g, '\n').replace(/<[^>]+>/g, '')).join('\n')
    return { title: name, text: decodeXml(text).replace(/\n{3,}/g, '\n\n').trim() }
  }
  const raw = await f.text()
  if (ext === 'xml' || /<song[\s>]/.test(raw)) {
    const doc = new DOMParser().parseFromString(raw, 'application/xml')
    const title = doc.querySelector('title')?.textContent || name
    const verses = Array.from(doc.querySelectorAll('verse')).map((v) => {
      const lines = Array.from(v.querySelectorAll('lines')).map((l) => l.innerHTML.replace(/<br\s*\/?>/g, '\n').replace(/<[^>]+>/g, '')).join('\n')
      return `[${v.getAttribute('name') || ''}]\n${decodeXml(lines)}`
    })
    return { title, text: verses.join('\n\n') }
  }
  if (['cho', 'chopro', 'chordpro', 'crd', 'pro'].includes(ext) || /^\{(title|t):/m.test(raw)) {
    const title = (raw.match(/^\{(?:title|t):\s*(.+?)\}/m) || [])[1] || name
    const text = raw.split('\n').map((l) => {
      const d = l.match(/^\{(?:c|comment|start_of_\w+|soc|sov|sob)(?::\s*(.*))?\}\s*$/i)
      if (d) return d[1] ? `[${d[1]}]` : ''
      if (/^\{.*\}\s*$/.test(l)) return null
      return l.replace(/\[[^\]]*\]/g, '').replace(/\s{2,}/g, ' ')
    }).filter((l) => l !== null).join('\n')
    return { title, text: text.replace(/\n{3,}/g, '\n\n').trim() }
  }
  return { title: name, text: raw.replace(/\r/g, '').trim() }
}
const decodeXml = (s: string) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&')

export function AddLyrics({ a, onClose, onChanged, initial = '' }: Common & { initial?: string }) {
  const [text, setText] = useState(initial)
  const [keep, setKeep] = useState(true)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [score, setScore] = useState<number | null>(null)
  const file = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (!text.trim()) { setScore(null); return }
    const h = setTimeout(() => api<{ matched: number; coverage: number }[]>(`/api/songs/${a.id}/lyrics/score`, { method: 'POST', body: JSON.stringify({ texts: [text] }) })
      .then((r) => setScore(matchPct({ source: 'paste', title: '', url: '', text, matched: r[0].matched, coverage: r[0].coverage }))).catch(() => setScore(null)), 600)
    return () => clearTimeout(h)
  }, [text])
  const save = async () => {
    setBusy(true); setErr('')
    try {
      await api(`/api/songs/${a.id}/lyrics`, { method: 'PUT', body: JSON.stringify({ text, source: 'paste' }) })
      if (keep) await api('/api/lyrics_library', { method: 'POST', body: JSON.stringify([{ title: a.song.title, artist: a.song.artist, text, source: 'paste' }]) }).catch(() => {})
      onChanged()
    } catch (e: any) { setErr(e.message) } finally { setBusy(false) }
  }
  const paste = async () => { try { const s = await navigator.clipboard.readText(); if (s) setText(s) } catch { setErr(t('Long-press in the box and choose Paste.')) } }
  return <Overlay title={t('Paste or import lyrics')} sub={a.song.title} onClose={onClose}
    foot={<button className="primary n-btn block" disabled={busy || !text.trim()} onClick={save}>{busy ? t('Placing the words on the song…') : t('Use these lyrics')}</button>}>
    <div className="n-row" style={{ gap: 8, flexWrap: 'wrap' }}>
      <button className="n-btn" onClick={paste}><I.clip style={{ width: 16 }} /> {t('Paste')}</button>
      <button className="n-btn" onClick={() => file.current?.click()}><I.file style={{ width: 16 }} /> {t('From a file')}</button>
      <input ref={file} type="file" hidden accept=".txt,.cho,.chopro,.chordpro,.crd,.pro,.xml,.docx,text/plain" onChange={async (e) => { const f = e.target.files?.[0]; if (f) { try { setText((await readLyricsFile(f)).text) } catch (x: any) { setErr(x.message) } } e.target.value = '' }} />
      {score !== null && <MatchBadge pct={score} />}
    </div>
    <textarea className="ly-ta" dir="auto" value={text} onChange={(e) => setText(e.target.value)} placeholder={t('Paste the words here. Section names like [Chorus] or القرار are kept.')} />
    <label className="n-toggle"><span className="n-grow">{t('Also save to My lyrics library')}</span><button className={'n-switch' + (keep ? ' on' : '')} onClick={() => setKeep(!keep)} /></label>
    <div className="ly-tip"><b>{t('From Tasbe7na or WhatsApp')}</b><span>{t('Open the song there and tap Share → Chord Lab. Or copy the words, come back and tap Paste.')}</span></div>
    <p className="n-small n-muted">{t('Files: .txt, ChordPro, OpenLyrics (.xml), Word (.docx). Chords in the text are ignored; the song\'s own chords are placed on your words.')}</p>
    {err && <div className="n-err">{err}</div>}
  </Overlay>
}

// ------------------------------------------------------------------ Full-screen lyrics + line editor
type Tab = 'orig' | 'help' | 'trans'
export function LyricsFull({ a, time, seek, playing, toggle, onClose, onChanged, startEdit = false }: Common & { time: number; seek: (t: number) => void; playing: boolean; toggle: () => void; startEdit?: boolean }) {
  const arabic = isArabicSong(a)
  const [tab, setTab] = useState<Tab>('orig')
  const [lines, setLines] = useState<LyLine[]>(() => JSON.parse(JSON.stringify(a.lyrics?.lines || [])))
  const [edit, setEdit] = useState(startEdit && !a.locks?.words)
  const [sel, setSel] = useState<number | null>(null)
  const [dirty, setDirty] = useState(false)
  const [busy, setBusy] = useState(false)
  const [locks, setLocks] = useState(a.locks || { chords: false, words: false })
  const [trans, setTrans] = useState<string[] | null>(null)
  const [trMsg, setTrMsg] = useState('')
  const box = useRef<HTMLDivElement>(null)
  const cur = (() => { let k = -1; lines.forEach((l, i) => { if (l.start <= time + 0.05) k = i }); return k })()
  useEffect(() => { if (!edit) box.current?.querySelector('.now')?.scrollIntoView({ block: 'center', behavior: 'smooth' }) }, [cur, edit])
  useEffect(() => {
    if (tab !== 'trans' || trans) return
    const texts = (a.lyrics?.lines || []).map((l) => l.text)
    const from = arabic ? 'ar' : 'en', to = arabic ? 'en' : 'ar'
    cachedTranslation(a.id, texts.length, from, to).then((hit) => {
      if (hit) return setTrans(hit)
      setTrMsg(t('Getting the translation pack…'))
      translateLines(a.id, texts, from, to, (p) => setTrMsg(p.download !== undefined ? `${t('Downloading translation')} ${Math.round(p.download * 100)}%` : `${t('Translating')} ${Math.round((p.done || 0) * 100)}%`))
        .then((r) => { setTrans(r); setTrMsg('') }).catch((e) => setTrMsg(t('Translation failed: ') + e.message))
    })
  }, [tab])
  const helperOf = (l: LyLine, i: number) => tab === 'help' ? (arabic ? franco(l.text) : arabicLetters(l.text)) : tab === 'trans' ? (trans?.[i] || '') : ''

  const change = (fn: (ls: LyLine[]) => LyLine[]) => { setLines((ls) => fn(JSON.parse(JSON.stringify(ls)))); setDirty(true) }
  const retime = (l: LyLine, words: string[], start: number, end: number): LyLine => {
    const n = Math.max(1, words.length), step = Math.max(0.1, (end - start) / n)
    return { ...l, text: words.join(' '), start, end, words: words.map((w, k) => ({ word: w, start: start + k * step, end: start + (k + 1) * step, chords: [], est: true })) }
  }
  const ops = {
    hear: (i: number) => { seek(lines[i].start); if (!playing) toggle() },
    setStart: (i: number) => change((ls) => { const d = time - ls[i].start; ls[i].words.forEach((w) => { w.start += d; w.end += d }); ls[i].start += d; ls[i].end += d; return ls.sort((x, y) => x.start - y.start) }),
    split: (i: number, at: number) => change((ls) => {
      const l = ls[i]; if (at <= 0 || at >= l.words.length) return ls
      const a1 = { ...l, words: l.words.slice(0, at) }, b1 = { ...l, words: l.words.slice(at), section: undefined }
      ;[a1, b1].forEach((x) => { x.start = x.words[0].start; x.end = x.words[x.words.length - 1].end; x.text = x.words.map((w) => w.word).join(' ') })
      ls.splice(i, 1, a1, b1); return ls
    }),
    join: (i: number) => change((ls) => { if (i + 1 >= ls.length) return ls; const l = ls[i], n = ls[i + 1]; l.words = [...l.words, ...n.words]; l.end = n.end; l.text = l.words.map((w) => w.word).join(' '); ls.splice(i + 1, 1); return ls }),
    del: (i: number) => { change((ls) => { ls.splice(i, 1); return ls }); setSel(null) },
    add: (i: number) => {
      const s = prompt(t('Words of the new line'))
      if (!s?.trim()) return
      change((ls) => { const st0 = ls[i]?.end ?? time, en = ls[i + 1]?.start ?? st0 + 3; ls.splice(i + 1, 0, retime({ start: 0, end: 0, text: '', words: [] }, s.trim().split(/\s+/), st0 + 0.05, Math.max(st0 + 0.5, en - 0.05))); return ls })
    },
    text: (i: number, s: string) => change((ls) => {
      const l = ls[i], ws = s.trim().split(/\s+/).filter(Boolean)
      if (!ws.length) return ls
      if (ws.length === l.words.length) { l.words.forEach((w, k) => (w.word = ws[k])); l.text = ws.join(' '); return ls }
      ls[i] = { ...retime(l, ws, l.start, l.end), section: l.section }; return ls
    }),
  }
  const saveLines = async () => {
    setBusy(true)
    try { await api(`/api/songs/${a.id}/lyrics/lines`, { method: 'PUT', body: JSON.stringify({ lines }) }); setDirty(false); setEdit(false); setSel(null); onChanged() } finally { setBusy(false) }
  }
  const lock = async (k: 'chords' | 'words') => { const r = await api<typeof locks>(`/api/songs/${a.id}/locks`, { method: 'PUT', body: JSON.stringify({ [k]: !locks[k] }) }); setLocks(r); if (k === 'words' && r.words) setEdit(false); onChanged() }

  return <Overlay title={t('Lyrics')} sub={a.song.title} onClose={() => { if (!dirty || confirm(t('Leave without saving your changes?'))) onClose() }}
    right={<button className="n-iconbtn" onClick={toggle}>{playing ? <I.pausef /> : <I.playf />}</button>}
    foot={edit ? <div className="n-row" style={{ gap: 8 }}>
      <button className="n-btn" onClick={() => { setLines(JSON.parse(JSON.stringify(a.lyrics?.lines || []))); setDirty(false); setEdit(false); setSel(null) }}>{t('Cancel')}</button>
      <button className="primary n-btn n-grow" disabled={!dirty || busy} onClick={saveLines}>{busy ? t('Saving…') : t('Save lyrics')}</button></div>
      : <div className="n-row" style={{ gap: 8 }}>
        <button className={'n-btn' + (locks.words ? ' on' : '')} onClick={() => lock('words')}>{locks.words ? '🔒' : '🔓'} {t('Words')}</button>
        <button className={'n-btn' + (locks.chords ? ' on' : '')} onClick={() => lock('chords')}>{locks.chords ? '🔒' : '🔓'} {t('Chords')}</button>
        <span className="n-grow" />
        <button className="primary n-btn" disabled={locks.words} onClick={() => setEdit(true)}><I.edit style={{ width: 16 }} /> {t('Edit')}</button></div>}>
    <div className="n-seg" style={{ marginBottom: 10 }}>
      <button className={tab === 'orig' ? 'on acc' : ''} onClick={() => setTab('orig')}>{arabic ? 'عربي' : 'English'}</button>
      <button className={tab === 'help' ? 'on acc' : ''} onClick={() => setTab('help')}>{arabic ? 'Franco' : 'حروف عربية'}</button>
      <button className={tab === 'trans' ? 'on acc' : ''} onClick={() => setTab('trans')}>{arabic ? 'English' : 'عربي'}</button>
    </div>
    {trMsg && <p className="n-small n-muted">{trMsg}</p>}
    {locks.words && <p className="n-small n-muted">🔒 {t('Words are locked — a new analysis will not change them. Unlock to edit.')}</p>}
    <div className="ly-full" ref={box}>
      {lines.map((l, i) => <div key={i} className={'ly-fl' + (i === cur ? ' now' : '') + (sel === i ? ' sel' : '')} onClick={() => (edit ? setSel(i) : seek(l.start))}>
        {l.section && <div className="n-section-label" dir="auto" style={{ textAlign: arabic ? "right" : "left" }}>{sectionName(l.section)}</div>}
        {edit && sel === i
          ? <input className="ly-edit" dir="auto" defaultValue={l.text} onBlur={(e) => e.target.value !== l.text && ops.text(i, e.target.value)} autoFocus />
          : <div className="tx" dir="auto">{l.words.map((w, k) => <span key={k} className={(unsureWord(w) ? 'unsure ' : '') + (time >= w.start && i === cur ? 'sung' : '')}
              onClick={(e) => { if (edit && sel === i) { e.stopPropagation(); ops.split(i, k) } }}>{w.word} </span>)}</div>}
        {tab !== 'orig' && <div className="hp" dir="auto">{helperOf(l, i)}</div>}
        {edit && sel === i && <div className="ly-tools" onClick={(e) => e.stopPropagation()}>
          <button onClick={() => ops.hear(i)}><I.hear />{t('Hear line')}</button>
          <button onClick={() => ops.setStart(i)}><I.clock />{t('Start = now')} <span className="n-muted">{time.toFixed(1)}s</span></button>
          <button onClick={() => { const at = Math.ceil(l.words.length / 2); ops.split(i, at) }}>✂ {t('Split')}</button>
          <button onClick={() => ops.join(i)} disabled={i + 1 >= lines.length}>⤓ {t('Join next')}</button>
          <button onClick={() => ops.add(i)}>＋ {t('Add line')}</button>
          <button className="danger" onClick={() => ops.del(i)}>✕ {t('Delete')}</button>
        </div>}
      </div>)}
      {!lines.length && <div className="card">{t('No lyrics yet.')}</div>}
    </div>
    {edit && <p className="n-small n-muted">{t('Tap a line to edit it. Tap a word in the selected line to split the line there.')}</p>}
  </Overlay>
}

/** Lyrics shared into the app from another app: choose the song, or keep in My lyrics library. */
export function SharedLyrics({ text, onDone }: { text: string; onDone: () => void }) {
  const [songs, setSongs] = useState<{ id: string; title: string; artist: string }[]>([])
  const [q, setQ] = useState('')
  const [msg, setMsg] = useState('')
  useEffect(() => { api<any[]>('/api/songs').then(setSongs).catch(() => {}) }, [])
  const first = text.split('\n').find((l) => l.trim())?.trim() || 'Lyrics'
  const list = songs.filter((s) => !q || (s.title + ' ' + s.artist).toLowerCase().includes(q.toLowerCase())).slice(0, 30)
  const apply = async (id: string) => { await api(`/api/songs/${id}/lyrics`, { method: 'PUT', body: JSON.stringify({ text, source: 'paste' }) }); location.hash = `#/song/${id}`; onDone() }
  const keep = async () => { await api('/api/lyrics_library', { method: 'POST', body: JSON.stringify([{ title: first.slice(0, 60), text, source: 'share' }]) }); setMsg(t('Saved to My lyrics library')); setTimeout(onDone, 900) }
  return <Overlay title={t('Lyrics received')} sub={first} onClose={onDone} foot={<button className="n-btn block" onClick={keep}>{t('Save to My lyrics library')}</button>}>
    <div className="ly-prev" dir="auto" style={{ maxHeight: 180, overflow: 'auto' }}>{text.split('\n').slice(0, 12).map((l, k) => <div key={k}>{l}</div>)}</div>
    <div className="n-h2">{t('Use them for a song')}</div>
    <input className="n-input" placeholder={t('Search your songs')} value={q} onChange={(e) => setQ(e.target.value)} />
    <div className="ex-list">{list.map((s) => <button key={s.id} className="ex-li2" onClick={() => apply(s.id)}><b dir="auto">{s.title}</b><span>{s.artist}</span></button>)}</div>
    {msg && <p style={{ color: '#FFB547' }}>{msg}</p>}
  </Overlay>
}
