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
  return (
    <div className="pad">
      <div className="toolbar">
        <button className="primary" onClick={() => create()}>{t("+ New sheet")}</button>
        <button onClick={() => setPaste('')}>{t("Import lyrics / sheet")}</button>
        <input className="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("Search sheets")} />
        <span className="muted small">{shown.length} {t('sheets')} · {t('saved on this device')}{rows.length ? '، ' + t('synced to your server when online') : ''}</span>
      </div>
      {paste !== null && (
        <div className="card import-card">
          <div className="toolbar">
            <b>{t("Import")}</b>
            <button onClick={() => fileRef.current?.click()}>{t("Open text file…")}</button>
            <input ref={fileRef} type="file" hidden accept=".txt,.text,.chopro,.cho,.crd,.pro,.chordpro,.md,text/plain"
              onChange={(e) => { const f = e.target.files?.[0]; if (f) readFile(f); e.target.value = '' }} />
            <span className="muted small">{t("or paste below: plain lyrics, ChordPro (")}<code>{t("[C]word")}</code>), or "chords line above lyrics line". Arabic works.</span>
          </div>
          <textarea className="paste" value={paste} onChange={(e) => setPaste(e.target.value)} rows={12} dir="auto"
            placeholder={'[العدد]\nيسوع فادي حياتي\nيسوع يا من فيكَ نجاتي'} />
          <div className="toolbar">
            <label>{t("Chords from")} <select value={songId} onChange={(e) => setSongId(e.target.value)}>
              <option value="">{t("— none: I'll add chords myself —")}</option>
              {songs.map((s) => <option key={s.id} value={s.id}>🎵 {s.title}{s.key ? ` (${s.key})` : ''}</option>)}
            </select></label>
            {songId
              ? <button className="primary" disabled={!paste.trim() || busy} onClick={() => createWithSongChords(paste)}>{busy ? t('Placing chords…') : t("Put the song's chords on my lyrics")}</button>
              : <button className="primary" disabled={!paste.trim()} onClick={() => create(paste)}>{t("Create sheet")}</button>}
            <button onClick={() => { setPaste(null); setMsg('') }}>{t("Cancel")}</button>
          </div>
          <div className="muted small">
            {songId
              ? t('Your words and line breaks are kept exactly. The app matches them to the sung words it heard, then puts each detected chord on the word it lands on. Section lines like [Chorus] or [العدد] are kept.')
              : t('Pick an analysed song to place its detected chords automatically, or create the sheet and tap words to add chords.')}
          </div>
          {msg && <div className="err">{msg}</div>}
        </div>
      )}
      <div className="songlist">
        {shown.map((r) => (
          <div key={r.id} className="songrow">
            <div className="meta" onClick={() => go(`#/sheet/${r.id}`)}>
              <div className="title" dir="auto">{r.title}</div>
              <div className="muted small" dir="auto">{r.artist} {r.key ? '· ' + t('Key') + ' ' + display(r.key) : ''} {r.song_id ? '· ' + t('chords from audio') : ''}</div>
            </div>
            <button onClick={async () => { if (confirm(`Delete "${r.title}"?`)) { await deleteSheet(r.id); load() } }}>🗑</button>
          </div>
        ))}
        {!shown.length && <div className="muted pad">{t("No chord sheets yet. Create one, import lyrics, or open an analysed song and tap \"Chord sheet\".")}</div>}
      </div>
    </div>
  )
}

function firstLine(text: string) {
  return text.split('\n').map((l) => l.replace(/\[[^\]]*\]/g, '').trim()).find((l) => l && !/^[{[(]/.test(l))?.slice(0, 60) || ''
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
    <div className={`sheet-page theme-${sheetTheme}`}>
      <header className="sheet-head">
        <button className="icon" onClick={() => go('#/sheets')} aria-label="Back">‹</button>
        <h2 dir="auto">{sheet.title}</h2>
        <div className="share-wrap">
          <button className="icon" onClick={() => setMenu(!menu)} aria-label="Share / export">{busy ? '…' : '⤴'}</button>
          {menu && (
            <div className="menu">
              <button onClick={() => doExport('pdf')}>{t("PDF (A4)")}</button>
              <button onClick={() => doExport('png')}>{t("Image (PNG)")}</button>
              <button onClick={() => doExport('text')}>{t("ChordPro text")}</button>
            </div>
          )}
        </div>
      </header>

      <div className="sheet-tools">
        <div className="grp">
          <button className="sq" onClick={() => setSemis(semis - 1)} aria-label="Transpose down">−</button>
          <button className="sq key" title={semis ? `${semis > 0 ? '+' : ''}${semis} semitones — tap to reset` : 'Key'} onClick={() => setSemis(0)}>
            {shownKey ? keyName(shownKey.root, shownKey.minor, flats) : '?'}
          </button>
          <button className="sq" onClick={() => setSemis(semis + 1)} aria-label="Transpose up">+</button>
          {semis !== 0 && <button className="small" onClick={applyTranspose} title={t("Rewrite the sheet in this key")}>{t("Save key")}</button>}
        </div>
        <div className="grp seg">
          {(['simple', 'medium', 'hard'] as Level[]).map((l) => <button key={l} className={level === l ? 'on' : ''} onClick={() => setLevel(l)}>{t(LEVEL_LABEL[l])}</button>)}
        </div>
        <div className="grp">
          <button className="sq" onClick={() => set({ sheetFont: Math.max(14, sheetFont - 2) })} aria-label="Smaller">A−</button>
          <button className="sq" onClick={() => set({ sheetFont: Math.min(40, sheetFont + 2) })} aria-label="Larger">A+</button>
          <button className={`sq${diagrams ? ' on' : ''}`} onClick={() => setDiagrams(!diagrams)} title={t("Chord diagrams")}>▦</button>
          <button className="sq" onClick={() => set({ sheetTheme: sheetTheme === 'dark' ? 'light' : 'dark' })} title={t("Dark / light")}>◐</button>
          <button className={`sq${edit ? ' on' : ''}`} onClick={() => { if (!edit) { setSemis(0); setLevel('hard') } setEdit(!edit); setPick(null); setRaw(false) }} title={t("Edit")}>✎</button>
        </div>
      </div>

      {placement && (
        <div className="placement">
          {placement.startsWith('aligned')
            ? <>{t('Chords placed from the audio:')} {placement.split('=')[1]}% {t('of your words matched the sung lyrics. Tap ✎ and any word to fix a chord.')}</>
            : <>{t('Chords placed by estimate (no lyrics transcription available yet). Check them: tap ✎ and any word to move a chord.')}</>}
          <button className="x" onClick={() => setPlacement('')}>✕</button>
        </div>
      )}
      {edit && (
        <div className="edit-bar">
          <label className="chk"><input type="checkbox" checked={raw} onChange={(e) => setRaw(e.target.checked)} /> {t("Edit as text (ChordPro)")}</label>
          {!raw && <span className="muted small">{t("Tap a word to add or change its chord.")}</span>}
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
    <div className="toolbar">
      <label>{t("Title")} <input dir="auto" value={title} onChange={(e) => setTitle(e.target.value)} onBlur={commit} /></label>
      <label>{t("Artist")} <input dir="auto" value={artist} onChange={(e) => setArtist(e.target.value)} onBlur={commit} /></label>
      <label>{t("Key")} <input value={key} placeholder={t("auto")} onChange={(e) => setKey(e.target.value)} onBlur={commit} style={{ width: 70 }} /></label>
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
