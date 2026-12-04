import { t } from '../i18n'
import { useEffect, useMemo, useRef, useState } from 'react'
import { api, listSongs, SongRow } from '../api'
import { display, safeParse, transpose, label as toLabel } from '../chords'
import { ChordShape } from '../components/Diagram'
import { exportPDF, exportPNG, exportText } from '../export'
import {
  allChords, chordsOverLyricsToChordPro, guessKey, isRTL, keyName, keyUsesFlats, Level, LEVEL_LABEL, Line,
  looksLikeChordPro, newId, parseSheet, renderChord, serializeSheet, Sheet, Token,
} from '../sheet'
import { deleteSheet, getSheet, localSheets, saveSheet, syncSheets } from '../sheets-store'
import { ccClass, ccStyle } from '../chordColor'
import { SheetKaraoke, useSheetTimes } from '../components/Karaoke'
import { useSettings } from '../store'
import { I } from '../ui/icons'

const TEMPLATE = `{title: New song}
{key: C}

{c: Verse 1}
[C]Type your lyrics here, put [G]chords in [Am]brackets
[F]before the [C]word they [G]land on

{c: Chorus}
[F]Tap any word in edit mode to [C]add a chord
`

// ------------------------------------------------------------------ list
export function SheetsPage({ go }: { go: (h: string) => void }) {
  const params = new URLSearchParams(location.hash.split('?')[1] || '')
  const [rows, setRows] = useState<Sheet[]>([])
  const [q, setQ] = useState('')
  const [paste, setPaste] = useState<string | null>(params.get('song') ? '' : null)
  const [songs, setSongs] = useState<SongRow[]>([])
  const [songId, setSongId] = useState(params.get('song') || '')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const [preview, setPreview] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)
  const load = () => localSheets().then(setRows)
  useEffect(() => { load(); syncSheets().then(load); listSongs().then((r) => setSongs(r.filter((x) => x.state === 'ready'))).catch(() => {}) }, [])

  const create = async (text = TEMPLATE) => {
    const chordpro = looksLikeChordPro(text) ? text : chordsOverLyricsToChordPro(text)
    const { meta } = parseSheet(chordpro)
    const s = await saveSheet({ id: newId(), title: meta.title || firstLine(text) || 'Untitled', artist: meta.artist || '', key: meta.key || '', text: chordpro, updated: 0 })
    go(`#/sheet/${s.id}${text === TEMPLATE ? '?edit=1' : ''}`)
  }
  /** Lyrics + an analysed song: the server aligns the words to the audio and places its chords on them. */
  const createWithSongChords = async (text: string) => {
    setBusy(true); setMsg('')
    try {
      const r = await api<{ text: string; title: string; artist: string; key: string; mode: string; matched: number }>(
        `/api/songs/${songId}/chordpro_from_text`, { method: 'POST', body: JSON.stringify({ text }) })
      const s = await saveSheet({ id: newId(), title: r.title, artist: r.artist, key: r.key, text: r.text, song_id: songId, updated: 0 })
      const note = r.mode === 'aligned' ? `aligned=${Math.round(r.matched * 100)}` : 'estimated=1'
      go(`#/sheet/${s.id}?${note}`)
    } catch (e: any) { setMsg(e.message) } finally { setBusy(false) }
  }
  const readFile = async (f: File) => {
    const buf = await f.arrayBuffer()
    let text: string
    try { text = new TextDecoder('utf-8', { fatal: true }).decode(buf) }
    catch { text = new TextDecoder('windows-1256').decode(buf) } // older Arabic Windows text files
    setPaste(text.replace(/^\uFEFF/, ''))
  }
  const shown = rows.filter((r) => !q || (r.title + r.artist).toLowerCase().includes(q.toLowerCase()))
  const isChordWord = (w: string) => /^[A-G][#b]?[a-z0-9#+°ø]*(\/[A-G][#b]?)?$/.test(w)
  const recognised = !!paste && !looksLikeChordPro(paste) && paste.split('\n').some((l) => l.trim() && l.trim().split(/\s+/).every(isChordWord))
  const previewText = paste ? (looksLikeChordPro(paste) ? paste : chordsOverLyricsToChordPro(paste)) : ''
  return (
    <div className="n-page">
      <div className="n-top"><a className="n-iconbtn btn" href="#/" aria-label={t('Back')}><I.back /></a><h1>{t('Chord sheets')}</h1></div>
      <div className="sh-actions">
        <button className="primary n-btn" onClick={() => create()}><I.edit style={{ width: 18 }} /> {t('Write a new sheet')}</button>
        <button className="n-btn" onClick={() => setPaste('')}><I.clip style={{ width: 18 }} /> {t('Paste or import')}</button>
      </div>
      <div className="n-search" style={{ margin: '10px 0 12px' }}><I.search /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('Search sheets')} dir="auto" /></div>
      {shown.map((r) => (
        <div key={r.id} className="n-songrow" style={{ cursor: 'pointer' }} onClick={() => go(`#/sheet/${r.id}`)}>
          <span className="n-thumb"><I.sheet style={{ width: 22 }} /></span>
          <span className="n-grow" style={{ minWidth: 0 }}><span className="t n-ell" dir="auto" style={{ display: 'block' }}>{r.title}</span>
            <span className="n-small n-muted n-ell" dir="auto" style={{ display: 'block' }}>{[r.artist, r.key ? `${t('Key')} ${display(r.key)}` : '', r.song_id ? t('linked to audio') : ''].filter(Boolean).join(' · ')}</span></span>
          <button className="n-iconbtn" style={{ width: 36, height: 36 }} onClick={async (e) => { e.stopPropagation(); if (confirm(t('Delete this sheet?'))) { await deleteSheet(r.id); load() } }} aria-label={t('Delete')}><I.close /></button>
        </div>
      ))}
      {!shown.length && <div className="n-empty">{t('No chord sheets yet. Write one, paste lyrics with chords, or open a song and export it as a chord sheet.')}</div>}
      <p className="n-small n-muted">{t('Saved on this device')}{rows.length ? ' · ' + t('synced to your laptop when connected') : ''}</p>

      {paste !== null && <div className="ly-ov">
        <div className="ly-head"><button className="n-iconbtn" onClick={() => { setPaste(null); setMsg('') }} aria-label={t('Back')}><I.back /></button><div className="n-grow"><b>{t('Paste or import')}</b></div></div>
        <div className="ly-body">
          <div className="n-row" style={{ gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
            <button className="n-btn" onClick={async () => { try { const x = await navigator.clipboard.readText(); if (x) setPaste(x) } catch { /* long-press paste */ } }}><I.clip style={{ width: 16 }} /> {t('Paste')}</button>
            <button className="n-btn" onClick={() => fileRef.current?.click()}><I.file style={{ width: 16 }} /> {t('From a file')}</button>
            <input ref={fileRef} type="file" hidden accept=".txt,.text,.chopro,.cho,.crd,.pro,.chordpro,.md,text/plain" onChange={(e) => { const f = e.target.files?.[0]; if (f) readFile(f); e.target.value = '' }} />
          </div>
          <div className="n-seg" style={{ marginBottom: 8 }}>
            <button className={!preview ? 'on acc' : ''} onClick={() => setPreview(false)}>{t('Write')}</button>
            <button className={preview ? 'on acc' : ''} onClick={() => setPreview(true)} disabled={!paste.trim()}>{t('Preview')}</button>
          </div>
          {!preview ? <textarea className="ly-ta" value={paste} onChange={(e) => setPaste(e.target.value)} dir="auto"
            placeholder={t('Paste lyrics, lyrics with chords above the lines, or ChordPro ([C]word). Arabic works.')} />
            : <SheetPreview text={previewText} />}
          {paste.trim() && <div className="ly-tip" style={{ marginTop: 0 }}><b>{looksLikeChordPro(paste) ? t('ChordPro recognised') : recognised ? t('Chords above lyrics recognised') : t('Plain lyrics')}</b>
            <span>{looksLikeChordPro(paste) ? t('Chords in [brackets] are kept on their words.') : recognised ? t('Each chord was moved onto the word under it. Check it in Preview.') : t('Link a song below to place its chords on your words automatically, or add chords by tapping words.')}</span></div>}
          <div className="n-h2">{t('Link audio (optional)')}</div>
          <select className="n-input" value={songId} onChange={(e) => setSongId(e.target.value)}>
            <option value="">{t('No song — I will add the chords myself')}</option>
            {songs.map((x) => <option key={x.id} value={x.id}>{x.title}{x.key ? ` (${x.key})` : ''}</option>)}
          </select>
          {songId && <p className="n-small n-muted" style={{ marginTop: 0 }}>{t("Your words and line breaks stay exactly as typed. The song's chords are placed on the words where they are sung, and the sheet scrolls with the music.")}</p>}
          {msg && <div className="n-err">{msg}</div>}
        </div>
        <div className="ly-foot">
          {songId ? <button className="primary n-btn block" disabled={!paste.trim() || busy} onClick={() => createWithSongChords(paste)}>{busy ? t('Placing the chords…') : t("Put the song's chords on my words")}</button>
            : <button className="primary n-btn block" disabled={!paste.trim()} onClick={() => create(paste)}>{t('Create the sheet')}</button>}
        </div>
      </div>}
    </div>
  )
}

function SheetPreview({ text }: { text: string }) {
  const { lines } = parseSheet(text)
  return <div className="sh-prev">{lines.map((l, i) => l.kind === 'blank' ? <div key={i} style={{ height: 10 }} /> : l.kind === 'section' ? <div key={i} className="n-section-label" dir="auto">{l.text}</div>
    : l.kind === 'comment' ? <div key={i} className="n-small n-muted">{l.text}</div>
    : <div key={i} className="sh-line" dir={isRTL(l.tokens.map((x) => x.word).join(' ')) ? 'rtl' : 'ltr'}>{l.tokens.map((tk, k) => <span key={k} className="sh-tok"><b>{tk.chords.map((c) => display(c)).join(' ') || '\u00a0'}</b><span>{tk.word || '\u00a0'}</span></span>)}</div>)}</div>
}

function firstLine(text: string) {
  const chordOnly = (l: string) => l.split(/\s+/).every((w) => /^[A-G][#b]?[a-z0-9#+°ø]*(\/[A-G][#b]?)?$/.test(w))
  return text.split('\n').map((l) => l.replace(/\[[^\]]*\]/g, '').trim()).find((l) => l && !/^[{[(]/.test(l) && !chordOnly(l))?.slice(0, 60) || ''
}

// ------------------------------------------------------------------ viewer / editor
export function SheetView({ id, go }: { id: string; go: (h: string) => void }) {
  const [sheet, setSheet] = useState<Sheet | null>(null)
  const [missing, setMissing] = useState(false)
  const [semis, setSemis] = useState(0)
  const [level, setLevel] = useState<Level>('hard')
  const [edit, setEdit] = useState(() => location.hash.includes('edit=1'))
  const [raw, setRaw] = useState(false)
  const [pick, setPick] = useState<{ line: number; tok: number } | null>(null)
  const [menu, setMenu] = useState(false)
  const [busy, setBusy] = useState('')
  const [diagrams, setDiagrams] = useState(false)
  const [linking, setLinking] = useState(false)
  const [placement, setPlacement] = useState(() => (location.hash.split('?')[1] || '').split('&').find((x) => x.startsWith('aligned=') || x.startsWith('estimated=')) || '')
  const { sheetTheme, sheetFont, set } = useSettings()
  const paper = useRef<HTMLDivElement>(null)

  useEffect(() => { getSheet(id).then((s) => (s ? setSheet(s) : setMissing(true))) }, [id])
  const parsed = useMemo(() => (sheet ? parseSheet(sheet.text) : null), [sheet?.text])
  const kara = useSheetTimes(sheet, parsed?.lines ?? null)
  if (missing) return <div className="pad muted">{t("Sheet not found.")} <a href="#/sheets">{t("Back to sheets")}</a></div>
  if (!sheet || !parsed) return <div className="pad muted">{t("Loading…")}</div>
  const { meta, lines } = parsed
  const key = guessKey(meta, lines)
  const shownKey = key ? { root: (key.root + semis + 120) % 12, minor: key.minor } : null
  const flats = shownKey ? keyUsesFlats(shownKey.root, shownKey.minor) : false
  const rtl = isRTL(lines.map((l) => (l.kind === 'lyric' ? l.tokens.map((t) => t.word).join(' ') : '')).join(' '))
  const bg = sheetTheme === 'dark' ? '#0e0e10' : '#ffffff'

  const update = (text: string) => {
    const m = parseSheet(text).meta
    const s = { ...sheet, text, title: m.title || sheet.title, artist: m.artist ?? sheet.artist, key: m.key ?? sheet.key }
    setSheet(s)
    saveSheet(s)
  }
  const updateLines = (ls: Line[]) => update(serializeSheet(meta, ls))
  const setTokenChords = (li: number, ti: number, chords: string[]) => {
    const ls = lines.map((l, i) => (i === li && l.kind === 'lyric' ? { ...l, tokens: l.tokens.map((t, j) => (j === ti ? { ...t, chords } : t)) } : l))
    updateLines(ls)
  }
  /** Make the current transposition permanent (rewrites every chord and the key). */
  const applyTranspose = () => {
    const tr = (c: string) => { const p = safeParse(c); return p && p.root !== null ? display(toLabel(transpose(p, semis)), flats) : c }
    const ls = lines.map((l) => (l.kind === 'lyric' ? { ...l, tokens: l.tokens.map((t) => ({ ...t, chords: t.chords.map(tr) })) } : l))
    const m = { ...meta, ...(shownKey ? { key: keyName(shownKey.root, shownKey.minor, flats) } : {}) }
    update(serializeSheet(m, ls))
    setSemis(0)
  }
  const doExport = async (kind: 'pdf' | 'png' | 'text') => {
    setMenu(false)
    if (kind === 'text') return exportText(sheet.text, sheet.title)
    const wasEdit = edit
    setEdit(false); setPick(null); setBusy(kind.toUpperCase())
    await new Promise((r) => setTimeout(r, 80))
    try { await (kind === 'pdf' ? exportPDF : exportPNG)(paper.current!, `${sheet.title}${shownKey ? ' (' + keyName(shownKey.root, shownKey.minor, flats) + ')' : ''}`, bg) }
    catch (e: any) { alert('Export failed: ' + e.message) }
    finally { setBusy(''); setEdit(wasEdit) }
  }
  const uniqueChords = [...new Set(allChords(lines).map((c) => renderChord(c, semis, level, flats)))]
  const tokIndex = (li: number, ti: number) => li * 1000 + ti

  return (
    <div className={`n-page sheet-page sh-view theme-${sheetTheme}`}>
      <div className="n-top">
        <button className="n-iconbtn" onClick={() => go('#/sheets')} aria-label={t('Back')}><I.back /></button>
        <h1 className="n-ell" dir="auto" style={{ fontSize: 18 }}>{sheet.title}</h1>
        <button className={'n-iconbtn' + (edit ? ' on' : '')} onClick={() => { if (!edit) { setSemis(0); setLevel('hard') } setEdit(!edit); setPick(null); setRaw(false) }} aria-label={t('Edit')}><I.edit /></button>
        <div className="share-wrap" style={{ position: 'relative' }}>
          <button className="n-iconbtn" onClick={() => setMenu(!menu)} aria-label={t('Share')}>{busy ? '…' : <I.share />}</button>
          {menu && <div className="n-menu" style={{ position: 'absolute', right: 0, top: 48, zIndex: 30 }}>
            <button onClick={() => doExport('pdf')}><I.pdf />{t('PDF')}</button>
            <button onClick={() => doExport('png')}><I.view />{t('Image')}</button>
            <button onClick={() => doExport('text')}><I.edit />ChordPro</button>
            {sheet.song_id && <button onClick={() => go(`#/export/${sheet.song_id}`)}><I.share />{t('All export layouts…')}</button>}
          </div>}
        </div>
      </div>
      <div className="sh-tools">
        <div className="ex-step"><button onClick={() => setSemis(semis - 1)} aria-label={t('Lower')}>−</button><span onClick={() => setSemis(0)}>{t('Key')} {shownKey ? keyName(shownKey.root, shownKey.minor, flats) : '?'}{semis ? ` (${semis > 0 ? '+' : ''}${semis})` : ''}</span><button onClick={() => setSemis(semis + 1)} aria-label={t('Higher')}>+</button></div>
        {semis !== 0 && <button className="n-chipbtn" onClick={applyTranspose}>{t('Keep this key')}</button>}
        <div className="n-seg">{(['simple', 'medium', 'hard'] as Level[]).map((l, i) => <button key={l} className={level === l ? 'on acc' : ''} onClick={() => setLevel(l)} title={t(['Simple', 'Intermediate', 'Pro'][i])}>{'★'.repeat(i + 2)}</button>)}</div>
        <div className="n-row" style={{ gap: 6, flexWrap: 'wrap' }}>
          <button className="n-chipbtn" onClick={() => set({ sheetFont: Math.max(14, sheetFont - 2) })}>A−</button>
          <button className="n-chipbtn" onClick={() => set({ sheetFont: Math.min(40, sheetFont + 2) })}>A+</button>
          <button className={'n-chipbtn' + (diagrams ? ' on' : '')} onClick={() => setDiagrams(!diagrams)}>{t('Diagrams')}</button>
          <button className="n-chipbtn" onClick={() => set({ sheetTheme: sheetTheme === 'dark' ? 'light' : 'dark' })}>{sheetTheme === 'dark' ? t('Light page') : t('Dark page')}</button>
          {!sheet.song_id && <button className="n-chipbtn" onClick={() => setLinking(true)}>{t('Link audio')}</button>}
        </div>
      </div>
      {linking && <LinkAudio onClose={() => setLinking(false)} onPick={async (sid) => { const s2 = { ...sheet, song_id: sid }; setSheet(s2); await saveSheet(s2); setLinking(false) }} />}
      {placement && (
        <div className="placement">
          {placement.startsWith('aligned')
            ? <>{t('Chords placed from the audio:')} {placement.split('=')[1]}% {t('of your words matched the sung lyrics. Tap ✎ and any word to fix a chord.')}</>
            : <>{t('Chords placed by estimate (no lyrics transcription available yet). Check them: tap ✎ and any word to move a chord.')}</>}
          <button className="x" onClick={() => setPlacement('')}>✕</button>
        </div>
      )}
      {edit && (
        <div className="edit-bar card">
          <div className="n-seg" style={{ marginBottom: 8 }}><button className={!raw ? 'on acc' : ''} onClick={() => setRaw(false)}>{t('Tap words')}</button><button className={raw ? 'on acc' : ''} onClick={() => setRaw(true)}>{t('Write as text')}</button></div>
          {!raw && <p className="n-small n-muted" style={{ margin: '0 0 8px' }}>{t('Tap a word to add or change its chord.')}</p>}
          <SheetMetaEditor sheet={sheet} meta={meta} onChange={(m) => update(serializeSheet(m, lines))} />
        </div>
      )}
      {edit && raw && (
        <textarea className="raw" dir="auto" value={sheet.text} onChange={(e) => update(e.target.value)}
          onPaste={(e) => {
            const t = e.clipboardData.getData('text')
            if (t && !looksLikeChordPro(t) && t.split('\n').length > 1) { e.preventDefault(); const ta = e.currentTarget; update(ta.value.slice(0, ta.selectionStart) + chordsOverLyricsToChordPro(t) + ta.value.slice(ta.selectionEnd)) }
          }} />
      )}

      {sheet.song_id && !edit && <SheetKaraoke songId={sheet.song_id} semis={semis} k={kara} paper={paper} />}

      {diagrams && <div className="sheet-diagrams">{uniqueChords.map((c) => <ChordShape key={c} chord={c} size={70} />)}</div>}

      <div className="paper" ref={paper} style={{ background: bg, fontSize: sheetFont }} dir={rtl ? 'rtl' : 'ltr'}>
        <div className="paper-title" data-line>
          <div className="t">{sheet.title}</div>
          <div className="m"><bdi>{[sheet.artist, shownKey ? `${t('Key')} ${keyName(shownKey.root, shownKey.minor, flats)}` : '', level !== 'hard' ? t(LEVEL_LABEL[level]) : ''].filter(Boolean).join(' · ')}</bdi></div>
        </div>
        {lines.map((l, li) => {
          if (l.kind === 'blank') return <div key={li} className="gap" data-line />
          if (l.kind === 'section') return <div key={li} data-line dir="auto" className="section-row"><span className="section-pill">{l.text}</span></div>
          if (l.kind === 'comment') return <div key={li} className="comment" data-line>{l.text}</div>
          const hasChords = l.tokens.some((t) => t.chords.length)
          const chordOnly = hasChords && l.tokens.every((t) => !t.word)
          return (
            <div key={li} className={`lyric-line${hasChords ? '' : ' nochords'}${chordOnly ? ' chordonly' : ''}${kara.currentLine === li ? ' kline' : ''}`} data-line data-li={li}
              dir={chordOnly ? undefined : isRTL(l.tokens.map((t) => t.word).join(' ')) ? 'rtl' : /[A-Za-z]/.test(l.tokens.map((t) => t.word).join('')) ? 'ltr' : undefined}>
              {l.tokens.map((t, ti) => (
                <span key={ti} className={`tok${edit ? ' editable' : ''}${pick && pick.line === li && pick.tok === ti ? ' picked' : ''}${kara.state(tokIndex(li, ti))}`}
                  onClick={() => edit && setPick({ line: li, tok: ti })}>
                  <span className="chips">{t.chords.map((c, k) => { const r = renderChord(c, semis, level, flats); return <span key={k} className={ccClass(r, 'chip-c') + (kara.activeChordTok === tokIndex(li, ti) && k === t.chords.length - 1 ? ' now' : '')} style={ccStyle(r)}>{r}</span> })}{edit && !t.chords.length && <span className="chip-add">+</span>}</span>
                  {!chordOnly && <span className="word">{t.word || ' '}</span>}
                </span>
              ))}
            </div>
          )
        })}
        <div className="paper-foot" data-line>{t("ChordLab")}</div>
      </div>

      {edit && !raw && pick && lines[pick.line]?.kind === 'lyric' && (
        <ChordPicker token={(lines[pick.line] as { tokens: Token[] }).tokens[pick.tok]} keyRoot={key}
          songChords={[...new Set(allChords(lines))]} flats={keyUsesFlats(key?.root ?? 0, key?.minor ?? false)}
          onChange={(chords) => setTokenChords(pick.line, pick.tok, chords)} onClose={() => setPick(null)}
          onNext={() => {
            const toks = (lines[pick.line] as { tokens: Token[] }).tokens
            if (pick.tok + 1 < toks.length) setPick({ line: pick.line, tok: pick.tok + 1 })
            else { const nl = lines.findIndex((x, i) => i > pick.line && x.kind === 'lyric'); setPick(nl >= 0 ? { line: nl, tok: 0 } : null) }
          }} />
      )}
    </div>
  )
}

function SheetMetaEditor({ sheet, meta, onChange }: { sheet: Sheet; meta: Record<string, string>; onChange: (m: Record<string, string>) => void }) {
  const [title, setTitle] = useState(meta.title || sheet.title)
  const [artist, setArtist] = useState(meta.artist || sheet.artist || '')
  const [key, setKey] = useState(meta.key || '')
  const commit = () => onChange({ ...meta, title, artist, key })
  return (
    <div className="sh-meta">
      <input className="n-input" dir="auto" value={title} placeholder={t('Title')} onChange={(e) => setTitle(e.target.value)} onBlur={commit} />
      <input className="n-input" dir="auto" value={artist} placeholder={t('Artist')} onChange={(e) => setArtist(e.target.value)} onBlur={commit} />
      <input className="n-input" value={key} placeholder={t('Key (auto)')} onChange={(e) => setKey(e.target.value)} onBlur={commit} />
    </div>
  )
}

function ChordPicker({ token, keyRoot, songChords, flats, onChange, onClose, onNext }: {
  token: Token; keyRoot: { root: number; minor: boolean } | null; songChords: string[]; flats: boolean
  onChange: (c: string[]) => void; onClose: () => void; onNext: () => void
}) {
  const [txt, setTxt] = useState(token.chords.join(' '))
  useEffect(() => setTxt(token.chords.join(' ')), [token])
  const parts = txt.trim().split(/\s+/).filter(Boolean)
  const valid = parts.every((p) => safeParse(p) !== null)
  const diatonic = useMemo(() => {
    if (!keyRoot) return []
    const r = keyRoot.root
    const degs: [number, string][] = keyRoot.minor
      ? [[0, 'min'], [3, 'maj'], [5, 'min'], [7, 'min'], [7, '7'], [8, 'maj'], [10, 'maj']]
      : [[0, 'maj'], [2, 'min'], [4, 'min'], [5, 'maj'], [7, 'maj'], [7, '7'], [9, 'min']]
    return degs.map(([d, q]) => display(toLabel({ root: (r + d) % 12, quality: q, bass: null }), flats))
  }, [keyRoot, flats])
  const add = (c: string) => { const next = [...token.chords, c]; setTxt(next.join(' ')); onChange(next) }
  return (
    <div className="picker">
      <div className="picker-head">
        <b dir="auto">“{token.word || '—'}”</b>
        <button className="x" onClick={onClose}>✕</button>
      </div>
      <div className="ed-row">
        <input value={txt} onChange={(e) => setTxt(e.target.value)} className={valid ? '' : 'bad'} placeholder={t("e.g. C  or  C Gm7")} autoFocus
          onKeyDown={(e) => { if (e.key === 'Enter' && valid) { onChange(parts); onNext() } }} />
        <button disabled={!valid} className="primary" onClick={() => { onChange(parts); onNext() }}>{t("Set →")}</button>
        <button onClick={() => { setTxt(''); onChange([]) }}>{t("Clear")}</button>
      </div>
      <div className="palette">
        {[...new Set([...songChords, ...diatonic])].slice(0, 24).map((c) => <button key={c} className="chip" onClick={() => add(c)}>{display(c, flats)}</button>)}
      </div>
    </div>
  )
}

/** Create (or reopen) a chord sheet from an analysed song's lyrics + chords. */
export async function sheetFromSong(songId: string): Promise<string> {
  const existing = (await localSheets()).find((s) => s.song_id === songId)
  if (existing) return existing.id
  const r = await api<{ text: string; title: string; artist: string; key: string }>(`/api/songs/${songId}/chordpro`)
  const s = await saveSheet({ id: newId(), title: r.title, artist: r.artist, key: r.key, text: r.text, song_id: songId, updated: 0 })
  return s.id
}

function LinkAudio({ onPick, onClose }: { onPick: (id: string) => void; onClose: () => void }) {
  const [songs, setSongs] = useState<SongRow[]>([])
  const [q, setQ] = useState('')
  useEffect(() => { listSongs().then((r) => setSongs(r.filter((x) => x.state === 'ready'))).catch(() => {}) }, [])
  return <div className="n-scrim" onClick={onClose}><div className="n-sheetbox" onClick={(e) => e.stopPropagation()}>
    <div className="grab" /><h3>{t('Link audio')}</h3>
    <p className="n-small n-muted" style={{ marginTop: 0 }}>{t('Pick the song this sheet belongs to. The sheet will follow the music while it plays.')}</p>
    <input className="n-input" placeholder={t('Search your songs')} value={q} onChange={(e) => setQ(e.target.value)} dir="auto" />
    <div className="ex-list" style={{ maxHeight: '50vh', overflow: 'auto' }}>{songs.filter((x) => !q || x.title.toLowerCase().includes(q.toLowerCase())).map((x) => <button key={x.id} className="ex-li2" onClick={() => onPick(x.id)}><b dir="auto">{x.title}</b><span>{x.artist}{x.key ? ` · ${x.key}` : ''}</span></button>)}</div>
  </div></div>
}
