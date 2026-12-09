// "Confirm the lyrics": shown once a new song has its chords and lyrics, before it opens.
// Best match + other sources (each with % match against the singing), add them yourself
// (paste, import a file, search a lyrics website inside the app) and Skip.
import { useEffect, useRef, useState } from 'react'
import { Analysis, api, getAnalysis, isNative } from '../api'
import { t } from '../i18n'
import { Candidate, clearLyricsSearch, findLyrics, matchPct, SOURCE_NAME, SourceId } from '../lyricsSources'
import { isArabicSong } from '../songModel'
import { Confirm } from '../ui/bits'
import { I } from '../ui/icons'
import { AddLyrics, MatchBadge, readLyricsFile } from './LyricsCheck'

const SITES = [
  { id: 'sttakla', name: 'St-Takla', host: 'st-takla.org', mark: 'ST', tone: 'r' },
  { id: 'taranim', name: 'Taranim Arabia', host: 'taranimarabia.org', mark: 'TA', tone: 'g' },
  { id: 'tasbe7na', name: 'Tasbe7na', host: 'tasbe7na.com', mark: 'T7', tone: 'b' },
] as const
const siteUrl = (s: typeof SITES[number], q: string) =>
  s.id === 'tasbe7na' ? 'https://tasbe7na.com/web/' : `https://duckduckgo.com/?q=${encodeURIComponent(`site:${s.host} ${q}`)}`


/** Lyrics text → clean sections: Verse 1, Chorus, Verse 2… (uses headings like [Chorus] / القرار,
 *  blank lines between stanzas, and repeated stanzas = chorus). */
export interface LySection { name: string; lines: string[]; repeat?: boolean }
const HEAD = /^\s*(?:\[(.+?)\]|\{(?:c|comment):\s*(.+?)\}|((?:verse|chorus|refrain|bridge|pre-?chorus|intro|outro|tag|ending|القرار|قرار|المقطع|مقطع|العدد|عدد|الكورال|كورال|الختام|المدخل)(?=$|[\s:：\d(-])[^\n]{0,14}?))\s*[:：]?\s*$/i
function kind(h: string): 'chorus' | 'verse' | 'bridge' | 'other' {
  if (/chorus|refrain|قرار|كورال/i.test(h)) return 'chorus'
  if (/verse|مقطع|عدد|^\d+$/i.test(h)) return 'verse'
  if (/bridge|جسر/i.test(h)) return 'bridge'
  return 'other'
}
export function splitSections(text: string, arabic: boolean, title = ''): LySection[] {
  const key = (x: string) => x.replace(/[\s\u064B-\u065F.,!؟?،:;"'()\-]+/g, '').replace(/^ترنيم[ةه]/, '')
  let raw = text.replace(/\r/g, '').split('\n')
  // drop the song title at the top and lines repeated right after each other (page headings)
  const tk = key(title)
  while (raw.length && (!raw[0].trim() || (tk && key(raw[0]) && (tk.includes(key(raw[0])) || key(raw[0]).includes(tk)) && raw[0].trim().split(/\s+/).length <= 4))) raw = raw.slice(1)
  raw = raw.filter((l, i) => !l.trim() || key(l) !== key(raw[i - 1] || ''))
  const blocks: { head?: string; lines: string[] }[] = []
  let cur: { head?: string; lines: string[] } = { lines: [] }
  const push = () => { if (cur.lines.length) blocks.push(cur); cur = { lines: [] } }
  for (const l of raw) {
    const m = l.trim().match(HEAD)
    if (m && l.trim().split(/\s+/).length <= 4) { push(); cur.head = (m[1] || m[2] || m[3] || '').trim(); continue }
    if (!l.trim()) { const h = cur.head; push(); if (!blocks.length && h) cur.head = h; continue }
    cur.lines.push(l.trim())
  }
  push()
  // one long block with no breaks: cut it into 4-line stanzas so repeats can be found
  if (blocks.length === 1 && blocks[0].lines.length > 8 && !blocks[0].head) {
    const all = blocks.pop()!.lines
    for (let i = 0; i < all.length; i += 4) blocks.push({ lines: all.slice(i, i + 4) })
  }
  const norm = (b: { lines: string[] }) => b.lines.join(' ').replace(/[\s\u064B-\u065F.,!؟?،:;"'()-]+/g, '')
  const count = new Map<string, number>()
  blocks.forEach((b) => count.set(norm(b), (count.get(norm(b)) || 0) + 1))
  const seen = new Set<string>()
  let v = 0
  const L = arabic ? { verse: 'المقطع', chorus: 'القرار', bridge: 'الجسر' } : { verse: 'Verse', chorus: 'Chorus', bridge: 'Bridge' }
  return blocks.map((b) => {
    const k = b.head ? kind(b.head) : (count.get(norm(b))! > 1 ? 'chorus' : 'verse')
    const repeat = seen.has(norm(b)); seen.add(norm(b))
    const name = k === 'chorus' ? L.chorus : k === 'bridge' ? L.bridge : k === 'verse' ? `${L.verse} ${++v}` : b.head!
    return { name, lines: b.lines, repeat }
  })
}

const SkipIcon = () => <svg viewBox="0 0 48 48" width="46" height="46" aria-hidden="true"><path d="M10 12h28a4 4 0 0 1 4 4v14a4 4 0 0 1-4 4H22l-8 7v-7h-4a4 4 0 0 1-4-4V16a4 4 0 0 1 4-4z" fill="none" stroke="#FFB547" strokeWidth="3" strokeLinejoin="round" /><path d="M14 20h20M14 26h12" stroke="#FFB547" strokeWidth="3" strokeLinecap="round" /><path d="M8 40 40 8" stroke="#1E1A12" strokeWidth="7" strokeLinecap="round" /><path d="M8 40 40 8" stroke="#FF6B6B" strokeWidth="3" strokeLinecap="round" /></svg>

export function ConfirmLyricsPage({ id }: { id: string }) {
  const [a, setA] = useState<Analysis | null>(null)
  const [cands, setCands] = useState<Candidate[]>([])
  const [finished, setFinished] = useState(false)
  const [pick, setPick] = useState(0)
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [add, setAdd] = useState<string | null>(null)
  const [sites, setSites] = useState(false)
  const [askSkip, setAskSkip] = useState(false)
  const file = useRef<HTMLInputElement>(null)
  const openSong = () => location.replace(`#/song/${id}?autoplay=1`)

  useEffect(() => { getAnalysis(id).then(setA).catch((e) => setErr(e.message)) }, [id])
  useEffect(() => {
    if (!a) return
    let live = true
    const sortC = (c: Candidate[]) => [...c].filter((x) => x.text.trim()).sort((x, y) => (x.source === 'ai' ? 1 : 0) - (y.source === 'ai' ? 1 : 0) || matchPct(y) - matchPct(x))
    findLyrics(a, undefined, (l) => { if (live) setCands(sortC(l)) })
      .then((c) => { if (live) { setCands(sortC(c)); setFinished(true) } })
      .catch(() => live && setFinished(true))
    return () => { live = false }
  }, [a?.id])

  const confirm = async () => {
    const c = cands[pick]
    if (!c || !a) return
    setBusy(true); setErr('')
    try {
      const meta = a.lyrics_meta
      const same = meta && meta.source === c.source && (!c.url || meta.url === c.url)
      if (!same) {
        if (c.source === 'ai') await api(`/api/songs/${id}/lyrics/restore`, { method: 'POST' }).catch(() => {})
        else await api(`/api/songs/${id}/lyrics`, { method: 'PUT', body: JSON.stringify({ text: c.text, source: c.source, url: c.url }) })
      }
      await api(`/api/songs/${id}/lyrics/confirm`, { method: 'POST' }).catch(() => {})
      clearLyricsSearch(id)
      openSong()
    } catch (e: any) { setErr(e.message); setBusy(false) }
  }
  const skip = () => { localStorage.setItem('chordlab.skipCheck.' + id, '1'); openSong() }
  const browse = async (s: typeof SITES[number]) => {
    setSites(false)
    const q = a?.song.title || ''
    if (!isNative()) { window.open(siteUrl(s, q), '_blank'); setAdd(''); return }
    const { registerPlugin } = await import('@capacitor/core')
    const P = registerPlugin<any>('LinkImport')
    const r = await P.browse({ site: 'web', url: siteUrl(s, q) }).catch(() => null)
    if (r?.text) setAdd(r.text)
  }

  if (add !== null && a) return <AddLyrics a={a} initial={add} onClose={() => setAdd(null)}
    onChanged={async () => { await api(`/api/songs/${id}/lyrics/confirm`, { method: 'POST' }).catch(() => {}); clearLyricsSearch(id); openSong() }} />

  const best = cands[pick]
  const others = cands.map((c, i) => ({ c, i })).filter(({ i }) => i !== pick)
  const rtl = a ? isArabicSong(a) : false
  const none = finished && !cands.length
  const secs = best ? splitSections(best.text, rtl, a?.song.title || '') : []

  return (
    <div className="n-page cl-page">
      <div className="n-top"><button className="n-iconbtn" onClick={() => setAskSkip(true)} aria-label={t('Back')}><I.back /></button>
        <div className="n-grow" style={{ minWidth: 0 }}><h1 style={{ margin: 0 }}>{t('Confirm the lyrics')}</h1>
          <div className="n-small n-muted n-ell" dir="auto">{a?.song.title || ''}</div></div></div>

      {!finished && !cands.length && <div className="card cl-searching"><span className="cl-spin" />{t('Looking for the lyrics…')}<div className="n-small n-muted">St-Takla · Taranim Arabia · YouTube</div></div>}

      {none && <div className="cl-empty">
        <SkipIcon />
        <b>{t('No lyrics found')}</b>
        <span>{t('Add them yourself, or skip and play with the chords.')}</span>
      </div>}

      {best && <div className="cl-best">
        <div className="cl-best-top">
          <span className="cl-tag acc">{pick === 0 ? t('Best match') : t('Your choice')}</span>
          <span className="cl-tag">{t(SOURCE_NAME[best.source as SourceId] || best.source)}</span>
          {best.source !== 'ai' && <MatchBadge pct={matchPct(best)} />}
        </div>
        <div className="cl-secs" dir={rtl ? 'rtl' : 'auto'}>{(open ? secs : secs.slice(0, 2)).map((sec, k) => <div key={k} className={'cl-sec' + (/قرار|chorus/i.test(sec.name) ? ' ch' : '')}>
          <div className="cl-sec-name">{sec.name}{sec.repeat && <span> · {rtl ? 'تكرار' : t('repeat')}</span>}</div>
          {sec.repeat && !open ? <div className="cl-sec-rep">{sec.lines[0]} …</div> : sec.lines.map((l, j) => <div key={j} className="cl-line">{l}</div>)}
        </div>)}</div>
        {secs.length > 2 && <button className="cl-more" onClick={() => setOpen(!open)}>{open ? t('Show less') : `${t('Show all')} · ${secs.length} ${t('sections')}`}</button>}
      </div>}

      {others.length > 0 && <><div className="n-h2">{t('Other sources found')}</div>
        {others.map(({ c, i }) => <button key={i} className="cl-src" onClick={() => { setPick(i); setOpen(false); window.scrollTo({ top: 0, behavior: 'smooth' }) }}>
          <span className="cl-tag">{t(SOURCE_NAME[c.source as SourceId] || c.source)}</span>
          <span className="n-grow n-small n-muted n-ell" dir="auto">{c.text.split('\n').find((l) => l.trim() && !/^\[/.test(l)) || ''}</span>
          {c.source !== 'ai' && <span className="cl-pct">{matchPct(c)}%</span>}
          <I.back style={{ width: 16, transform: 'scaleX(-1)', color: 'var(--muted)' }} />
        </button>)}</>}

      <div className="n-h2">{t('Or add them yourself')}</div>
      <div className="cl-tiles">
        <button className="cl-tile" onClick={() => setAdd('')}><I.clip /><b>{t('Paste lyrics')}</b><span>{t('From anything you copied')}</span></button>
        <button className="cl-tile" onClick={() => file.current?.click()}><I.file /><b>{t('Import a file')}</b><span>{t('Text or Word file on your phone')}</span></button>
        <button className="cl-tile wide" onClick={() => setSites(true)}><I.search /><span className="n-grow"><b>{t('Search a website')}</b><span>St-Takla · Taranim Arabia · Tasbe7na</span></span><I.back style={{ width: 16, transform: 'scaleX(-1)', color: 'var(--muted)' }} /></button>
      </div>
      <input ref={file} type="file" hidden accept=".txt,.cho,.chopro,.chordpro,.crd,.pro,.xml,.docx,text/plain" onChange={async (e) => { const f = e.target.files?.[0]; if (f) { try { setAdd((await readLyricsFile(f)).text) } catch (x: any) { setErr(x.message) } } e.target.value = '' }} />
      {err && <div className="n-err">{err}</div>}

      <div className="cl-foot">
        <button className="n-btn" onClick={() => setAskSkip(true)}>{t('Skip')}</button>
        {best && <button className="primary n-btn" disabled={busy} onClick={confirm}><I.check style={{ width: 18 }} /> {busy ? t('Placing the words on the song…') : t('Confirm lyrics')}</button>}
      </div>

      {sites && <div className="n-scrim" onClick={() => setSites(false)}><div className="n-sheetbox" onClick={(e) => e.stopPropagation()}>
        <div className="grab" /><h3>{t('Search a website')}</h3>
        <p className="n-small n-muted" style={{ marginTop: -6 }}>{t('Opens inside Chord Lab. Select the lyrics, tap Copy, then tap "Use the copied lyrics".')}</p>
        {SITES.map((s) => <button key={s.id} className="cl-site" onClick={() => browse(s)}><span className={'cl-mark ' + s.tone}>{s.mark}</span><span className="n-grow"><b>{s.name}</b><span className="n-small n-muted">{s.host}</span></span><I.link style={{ width: 18, color: 'var(--muted)' }} /></button>)}
      </div></div>}
      {askSkip && <Confirm icon={<SkipIcon />} tone="ly" title={t('Skip the lyrics?')} text={t('The song opens with the chords only. You can add lyrics any time from the song menu.')} onYes={skip} onNo={() => setAskSkip(false)} />}
    </div>
  )
}
