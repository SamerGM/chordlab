// Export: real page preview (swipe, zoom, tap a chord to fix it), 12 layouts, convert options, every format.
// Every page header carries Key (with original / capo), Tempo (with %) and Time.
import * as alphaTab from '@coderline/alphatab'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Analysis, api, getAnalysis, getShapes, Seg, url } from '../api'
import { display, label as toLabel, safeParse, SHARPS } from '../chords'
import { anyFetch } from '../engine/client'
import { deliver } from '../export'
import { chordPro, deliverMany, openLyrics, PAGE, PageSize, pageImages, pagesToPDF, pagesToPNG, safeName, TextSong, toDocx, toPptx, worshipText } from '../exportFormats'
import { sectionName, t } from '../i18n'
import { buildScore, Instrument, NoteEv, ScoreInput } from '../score/build'
import { buildLines, buildMeasures, ChordNames, chordName, helperLine, isArabicSong, keyName, Line, LyricsMode, Measure, nashville, segsFor, shiftLabel, uniqueChords } from '../songModel'
import { Level, LEVELS, useFlats, useSettings } from '../store'
import { cachedTranslation, translateLines } from '../translate'
import { Stars } from '../ui/bits'
import { BassRoot, GuitarBox, OPEN_SHAPES, PianoKeys } from '../ui/diagrams'
import { I } from '../ui/icons'
import { allGuitarShapes, BassFret, bassPositions, GuitarShape, pickedIndex, PianoVoicing, pianoVoicings } from '../components/Shapes'
import { Sheet } from './Song2'

export type Layout = 'beatgrid' | 'sheet' | 'bars' | 'diagrams' | 'lead' | 'piano' | 'gtab' | 'btab' | 'lyrics' | 'nashville' | 'cheat' | 'stage'
type DInst = 'guitar' | 'piano' | 'bass' | 'none'
type Place = 'inline' | 'bottom' | 'row' | 'page'
const LAYOUTS: { id: Layout; name: string; desc: string; lyrics: boolean; place: boolean; notation?: boolean }[] = [
  { id: 'beatgrid', name: 'Beat grid', desc: '4 cells = 1 measure', lyrics: true, place: true },
  { id: 'sheet', name: 'Chord sheet', desc: 'Chords on the words', lyrics: true, place: true },
  { id: 'bars', name: 'Bars', desc: 'Big bars, 4 per row', lyrics: true, place: true },
  { id: 'diagrams', name: 'Diagrams', desc: 'Every change as a shape', lyrics: true, place: false },
  { id: 'lead', name: 'Lead sheet', desc: 'Melody + chords', lyrics: true, place: false, notation: true },
  { id: 'piano', name: 'Piano score', desc: 'Two hands from the chords', lyrics: true, place: false, notation: true },
  { id: 'gtab', name: 'Guitar tab', desc: 'Tab + chords', lyrics: true, place: false, notation: true },
  { id: 'btab', name: 'Bass tab', desc: 'Bass line in tab', lyrics: true, place: false, notation: true },
  { id: 'lyrics', name: 'Lyrics only', desc: 'Words by section', lyrics: false, place: false },
  { id: 'nashville', name: 'Nashville numbers', desc: 'Numbers, any key', lyrics: true, place: false },
  { id: 'cheat', name: 'Chord cheat sheet', desc: 'Shapes + song map', lyrics: false, place: false },
  { id: 'stage', name: 'Stage print', desc: 'Huge text for the stage', lyrics: true, place: true },
]

interface Opts {
  layout: Layout; lyrics: boolean; lmode: LyricsMode; names: ChordNames; dinst: DInst; place: Place
  page: PageSize; level: Level; transpose: number; capo: number; speed: number
}
interface Item { id: string; transpose: number; capo: number }
interface Doc {
  a: Analysis; i: number; segs: Seg[]; shift: number; transpose: number; capo: number; flats: boolean; rtl: boolean
  lines: Line[]; measures: Measure[]; uniq: string[]; trans: Map<number, string>
}

const INK = '#111', AMBER_INK = '#B45309'

export default function ExportPage({ songId, setlistId, query }: { songId?: string; setlistId?: string; query: URLSearchParams }) {
  const st = useSettings()
  const [items, setItems] = useState<Item[]>([])
  const [setName, setSetName] = useState('')
  const [as, setAs] = useState<Analysis[]>([])
  const [err, setErr] = useState('')
  const q = (k: string, d: string) => query.get(k) ?? d
  const [o, setO] = useState<Opts>(() => ({
    layout: (q('layout', localStorage.getItem('chordlab.exportLayout') || 'sheet')) as Layout,
    lyrics: st.lyricsOn !== false, lmode: st.arLyrics === 'ar+franco' ? 'franco' : st.arLyrics === 'ar+en' ? 'translation' : 'original',
    names: 'letters', dinst: (['guitar', 'piano', 'bass'].includes(q('inst', st.instrument)) ? q('inst', st.instrument) : 'guitar') as DInst,
    place: 'bottom', page: 'a4', level: q('level', st.level) as Level, transpose: +q('t', '0'), capo: +q('c', '0'), speed: +q('s', '1'),
  }))
  const set = (p: Partial<Opts>) => setO((x) => ({ ...x, ...p }))
  useEffect(() => { localStorage.setItem('chordlab.exportLayout', o.layout) }, [o.layout])
  const [zoom, setZoom] = useState(1)
  const [over, setOver] = useState<Record<number, Record<number, string>>>({})
  const [fix, setFix] = useState<{ song: number; seg: number; label: string } | null>(null)
  const [busy, setBusy] = useState('')
  const [trProg, setTrProg] = useState('')
  const [notation, setNotation] = useState<Record<number, { imgs: { src: string; h: number }[]; status: string }>>({})
  const [frets, setFrets] = useState<Record<string, (number | null)[]>>({})
  const [allFrets, setAllFrets] = useState<Record<string, (number | null)[][]>>({})
  const [panel, setPanel] = useState<'' | 'worship'>('')
  const pagesRef = useRef<HTMLDivElement>(null)

  // ---------- load ----------
  useEffect(() => {
    if (songId) setItems([{ id: songId, transpose: +q('t', '0'), capo: +q('c', '0') }])
    else if (setlistId) api<any>(`/api/setlists/${setlistId}`).then((s) => {
      setSetName(s.name)
      setItems(s.song_ids.map((id: string) => ({ id, transpose: s.settings?.[id]?.transpose ?? 0, capo: s.settings?.[id]?.capo ?? 0 })))
    }).catch((e) => setErr(e.message))
  }, [songId, setlistId])
  useEffect(() => { if (items.length) Promise.all(items.map((x) => getAnalysis(x.id))).then(setAs).catch((e) => setErr(e.message)) }, [items])
  const single = items.length === 1
  const flatsPref = useFlats(as[0]?.flats ?? false)

  // ---------- translations (cached per song) ----------
  const [trans, setTrans] = useState<Record<string, string[]>>({})
  useEffect(() => {
    if (o.lmode !== 'translation' || !o.lyrics) return
    as.forEach(async (a) => {
      const texts = (a.lyrics?.lines || []).map((l) => l.text)
      if (!texts.length || trans[a.id]) return
      const from = isArabicSong(a) ? 'ar' : 'en', to = from === 'ar' ? 'en' : 'ar'
      const hit = await cachedTranslation(a.id, texts.length, from, to)
      if (hit) { setTrans((x) => ({ ...x, [a.id]: hit })); return }
      try {
        setTrProg(t('Getting the translation pack…'))
        const r = await translateLines(a.id, texts, from, to, (p) => setTrProg(p.download !== undefined ? `${t('Downloading translation')} ${Math.round(p.download * 100)}%` : `${t('Translating')} ${Math.round((p.done || 0) * 100)}%`))
        setTrans((x) => ({ ...x, [a.id]: r }))
      } catch (e: any) { setErr(t('Translation failed: ') + e.message) } finally { setTrProg('') }
    })
  }, [o.lmode, o.lyrics, as])

  // ---------- documents ----------
  const docs: Doc[] = useMemo(() => as.map((a, i) => {
    const it = items[i] || { transpose: 0, capo: 0 }
    const transpose = single ? o.transpose : it.transpose
    const capo = single ? o.capo : it.capo
    const base = segsFor(a, o.level)
    const ov = over[i] || {}
    const segs = Object.keys(ov).length ? base.map((s, k) => (ov[k] ? { ...s, label: ov[k] } : s)) : base
    const shift = transpose - capo
    const tl = trans[a.id] || []
    const tmap = new Map<number, string>()
    ;(a.lyrics?.lines || []).forEach((l, k) => { if (tl[k]) tmap.set(Math.round(l.start * 100), tl[k]) })
    return { a, i, segs, shift, transpose, capo, flats: i === 0 ? flatsPref : a.flats, rtl: isArabicSong(a), lines: buildLines(a, segs), measures: buildMeasures(a, segs),
      uniq: uniqueChords(segs).map((l) => shiftLabel(l, shift)), trans: tmap }
  }), [as, items, o.level, o.transpose, o.capo, over, trans, flatsPref])

  // guitar shapes for every chord shown (capo-relative)
  const allUniq = useMemo(() => [...new Set(docs.flatMap((d) => d.uniq))], [docs])
  useEffect(() => {
    const need = allUniq.filter((l) => !(l in frets))
    if (!need.length) return
    Promise.all(need.map((l) => allGuitarShapes(l, st.tuning || 'standard').then((list) => [l, list] as const).catch(() => [l, [] as (number | null)[][]] as const)))
      .then((p) => { setAllFrets((f) => ({ ...f, ...Object.fromEntries(p) })); setFrets((f) => ({ ...f, ...Object.fromEntries(p.map(([l, list]) => [l, list[Math.min(pickedIndex(l, 'guitar'), Math.max(0, list.length - 1))] || OPEN_SHAPES[display(l)] || null])) })) })
  }, [allUniq.join('|')])

  const info = LAYOUTS.find((l) => l.id === o.layout)!
  const page = PAGE[o.page]
  const M = 44, contentW = page.w - M * 2, contentH = page.h - M * 2 - 34 /* footer */

  // ---------- notation layouts: alphaTab → canvas → page slices ----------
  useEffect(() => {
    if (!info.notation || !docs.length) return
    let dead = false
    ;(async () => {
      for (const d of docs) {
        if (dead) return
        setNotation((n) => ({ ...n, [d.i]: { imgs: [], status: t('Writing the notes…') } }))
        try {
          const imgs = await renderNotation(d, o, contentW, contentH - 150)
          if (!dead) setNotation((n) => ({ ...n, [d.i]: { imgs, status: '' } }))
        } catch (e: any) { if (!dead) setNotation((n) => ({ ...n, [d.i]: { imgs: [], status: t('Could not write the notes: ') + e.message } })) }
      }
    })()
    return () => { dead = true }
  }, [info.notation, o.layout, o.lyrics, o.names, docs, contentW])

  // ---------- blocks ----------
  const blocks: Block[] = useMemo(() => {
    const out: Block[] = []
    if (setlistId && docs.length) out.push({ k: 'cover', node: <SetlistCover name={setName} docs={docs} o={o} />, after: true })
    docs.forEach((d) => {
      const r = new Renderer(d, o, frets, contentW, (seg, label) => setFix({ song: d.i, seg, label }), allFrets)
      out.push({ k: `h${d.i}`, node: r.header(), before: d.i > 0 || !!setlistId, song: d.a.song.title })
      if (info.notation) {
        const n = notation[d.i]
        if (!n || !n.imgs.length) out.push({ k: `ns${d.i}`, node: <div className="ex-note">{n?.status || t('Writing the notes…')}</div> })
        else n.imgs.forEach((im, k) => out.push({ k: `n${d.i}-${k}`, node: <img src={im.src} style={{ width: contentW, height: im.h, display: 'block' }} alt="" /> }))
      } else out.push(...r.body())
    })
    return out
  }, [docs, o, frets, allFrets, notation, contentW, setName])

  const { pages, blocks: shownBlocks } = usePaginate(blocks, contentW, contentH)

  // ---------- export ----------
  const title = setlistId ? setName || 'Setlist' : as[0] ? `${as[0].song.title}${as[0].song.artist ? ' - ' + as[0].song.artist : ''}` : 'Chord Lab'
  const pageEls = () => Array.from(pagesRef.current?.querySelectorAll<HTMLElement>('.ex-page') || [])
  const run = (what: string, fn: () => Promise<void>) => async () => {
    setBusy(what); setErr('')
    try { await fn() } catch (e: any) { if (e?.name !== 'AbortError') setErr(e.message || String(e)) } finally { setBusy('') }
  }
  const textSongs = (): TextSong[] => docs.map((d) => {
    const nm = (l: string) => (o.layout === 'nashville' ? nashville(shiftLabel(l, d.shift), ((d.a.key?.root ?? 0) + d.transpose - d.capo + 120) % 12, d.flats) : chordName(shiftLabel(l, d.shift), d.flats, o.names))
    return { title: d.a.song.title, artist: d.a.song.artist, key: keyLine(d, true), tempo: tempoText(d.a, o.speed), time: timeSig(d.a), capo: d.capo, rtl: d.rtl,
      lines: d.lines, measures: d.measures, name: nm, helper: (ln) => (o.lyrics ? helperLine(ln.text || '', o.lmode, d.trans.get(Math.round(ln.start * 100))) : ''), section: sectionName }
  })
  const fmts: { id: string; label: string; icon: React.ReactNode; color: string; go: () => Promise<void>; show?: boolean }[] = [
    { id: 'pdf', label: 'PDF', icon: <I.sheet />, color: '#FCA5A5', go: () => pagesToPDF(pageEls(), o.page, title, (i) => setBusy(`${t('Page')} ${i + 1}`)) },
    { id: 'img', label: t('Image'), icon: <I.view />, color: '#7DD3FC', go: () => pagesToPNG(pageEls(), title, (i) => setBusy(`${t('Page')} ${i + 1}`)) },
    { id: 'docx', label: 'Word', icon: <I.sheet />, color: '#93C5FD', go: async () => {
      const mode = ['sheet', 'stage'].includes(o.layout) ? 'sheet' : o.layout === 'lyrics' ? 'lyrics' : ['beatgrid', 'bars', 'nashville'].includes(o.layout) ? 'grid' : 'images'
      const imgs = mode === 'images' ? await pageImages(pageEls()) : []
      const ts = textSongs()
      if (mode !== 'grid' && mode !== 'images' && !o.lyrics) ts.forEach((s) => (s.helper = () => ''))
      await deliver(`${safeName(title)}.docx`, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', await toDocx(ts, (mode === 'sheet' || mode === 'lyrics') && !docs.some((d) => d.lines.length) ? 'grid' : mode, o.page, imgs))
    } },
    { id: 'pptx', label: t('Slides'), icon: <I.focus />, color: '#FDBA74', go: async () => {
      const blob = await toPptx(textSongs(), o.layout !== 'lyrics', ['beatgrid', 'bars', 'nashville', 'cheat', 'diagrams'].includes(o.layout) || !o.lyrics)
      await deliver(`${safeName(title)}.pptx`, 'application/vnd.openxmlformats-officedocument.presentationml.presentation', blob)
    } },
    { id: 'cho', label: 'ChordPro', icon: <I.edit />, color: '#C4B5FD', go: async () => {
      const txt = textSongs().map((s) => chordPro(s, o.lyrics && o.layout !== 'beatgrid' && o.layout !== 'bars')).join('\n{new_song}\n')
      await deliver(`${safeName(title)}.cho`, 'text/plain', new Blob([txt], { type: 'text/plain;charset=utf-8' }))
    } },
    { id: 'xml', label: 'MusicXML', icon: <I.mix />, color: '#E9A8F2', show: single, go: async () => {
      const d = docs[0]
      const r = await anyFetch(url(`/api/songs/${d.a.id}/export/musicxml`, { source: d.a.stems?.includes('vocals') ? 'vocals' : 'mix' }))
      if (!r.ok) throw new Error(r.statusText)
      await deliver(`${safeName(title)}.musicxml`, 'application/vnd.recordare.musicxml+xml', new Blob([await r.arrayBuffer()]))
    } },
    { id: 'midi', label: 'MIDI', icon: <I.key />, color: '#FFB547', show: single, go: async () => {
      const d = docs[0]
      const r = await anyFetch(url(`/api/songs/${d.a.id}/export/midi`, { kind: 'chords', transpose: d.transpose }))
      if (!r.ok) throw new Error(r.statusText)
      await deliver(`${safeName(title)}.mid`, 'audio/midi', new Blob([await r.arrayBuffer()]))
    } },
    { id: 'worship', label: t('Worship apps'), icon: <I.library />, color: '#F9A8D4', go: async () => setPanel('worship') },
  ]
  const saveFixes = async () => {
    const d = docs[0]
    await api(`/api/songs/${d.a.id}/chords`, { method: 'PUT', body: JSON.stringify({ chords: d.segs.map(({ start, end, label }) => ({ start, end, label })), note: 'fixed in export preview' }) })
    setOver({}); setAs(await Promise.all(items.map((x) => getAnalysis(x.id))))
  }

  if (err && !as.length) return <div className="n-page"><div className="n-err">{err}</div></div>
  if (!as.length) return <div className="n-page n-muted">{t('Loading…')}</div>
  const scale = Math.min(1, (Math.min(window.innerWidth, 900) - 40) / page.w) * zoom
  const nFix = Object.values(over).reduce((n, x) => n + Object.keys(x).length, 0)
  const anyLyrics = docs.some((d) => d.lines.length)
  const arabic = docs.some((d) => d.rtl)

  return (
    <div className="ex-wrap">
      <div className="n-top"><button className="n-iconbtn" aria-label={t('Back')} onClick={() => history.back()}><I.back /></button><b className="n-grow">{t('Export')}{setlistId ? ` · ${setName}` : ''}</b>
        <span className="n-small n-muted">{pages.length} {t(pages.length === 1 ? 'page' : 'pages')}</span></div>

      <div className="ex-layouts">
        {LAYOUTS.map((l) => <button key={l.id} className={'ex-lay' + (o.layout === l.id ? ' on' : '')} onClick={() => set({ layout: l.id })}>
          <LayoutIcon id={l.id} /><b>{t(l.name)}</b><span>{t(l.desc)}</span></button>)}
      </div>

      <div className="ex-main">
        <div className="ex-preview">
          <div className="ex-zoom">
            <button onClick={() => setZoom((z) => Math.max(0.5, z - 0.25))}>−</button><span>{Math.round(zoom * 100)}%</span><button onClick={() => setZoom((z) => Math.min(2.5, z + 0.25))}>+</button>
            <span className="n-small n-muted n-grow">{t('Swipe through the pages · tap a chord to fix it')}</span>
            {nFix > 0 && <span className="ex-fixes">{nFix} {t('fixed')}{single && o.level === 'advanced' && <button className="n-btn" onClick={run('save', saveFixes)}>{t('Save to the song')}</button>}</span>}
          </div>
          {trProg && <div className="n-small n-muted" style={{ padding: '4px 12px' }}>{trProg}</div>}
          <div className="ex-pages" ref={pagesRef}>
            {pages.map((pg, pi) => (
              <div key={pi} className="ex-slot" style={{ width: page.w * scale, height: page.h * scale }}>
                <div className="ex-page" style={{ width: page.w, height: page.h, padding: M, transform: `scale(${scale})` }}>
                  {pg.song && pg.idx[0] !== undefined && !shownBlocks[pg.idx[0]]?.k.startsWith('h') && <div className="ex-run">{pg.song}</div>}
                  {pg.idx.map((bi) => <div key={shownBlocks[bi].k} className="ex-blk">{shownBlocks[bi].node}</div>)}
                  <div className="ex-foot"><span>{pg.song || title}</span><span>{pi + 1} / {pages.length}</span><span className="ex-brand"><PickMark /> Chord <b>Lab</b></span></div>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="ex-opts">
          {info.lyrics && anyLyrics && <Group title="Lyrics">
            <label className="n-toggle"><span className="n-grow">{t('Show the lyrics')}</span><button className={'n-switch' + (o.lyrics ? ' on' : '')} onClick={() => set({ lyrics: !o.lyrics })} /></label>
            {o.lyrics && <Seg2 v={o.lmode} set={(v) => set({ lmode: v as LyricsMode })} opts={arabic ? [['original', 'عربي'], ['franco', '+ Franco'], ['translation', '+ English']] : [['original', 'English'], ['franco', '+ عربي letters'], ['translation', '+ عربي']]} />}
          </Group>}
          {o.layout === 'lyrics' && anyLyrics && <Group title="Lyrics"><Seg2 v={o.lmode} set={(v) => set({ lmode: v as LyricsMode })} opts={arabic ? [['original', 'عربي'], ['franco', '+ Franco'], ['translation', '+ English']] : [['original', 'English'], ['franco', '+ عربي letters'], ['translation', '+ عربي']]} /></Group>}

          <Group title="Chords">
            <div className="ex-row"><span>{t('Level')}</span>
              <div className="n-seg">{LEVELS.map((l) => <button key={l.id} className={o.level === l.id ? 'on acc' : ''} onClick={() => set({ level: l.id })}><Stars n={l.stars} of={4} size={9} /> {t(l.name)}</button>)}</div></div>
            {single && <>
              <div className="ex-row"><span>{t('Key')}</span><Step v={o.transpose} set={(v) => set({ transpose: v })} min={-11} max={11} label={keyName(docs[0].a, o.transpose, docs[0].flats)} /></div>
              <div className="ex-row"><span>{t('Capo')}</span><Step v={o.capo} set={(v) => set({ capo: v })} min={0} max={9} label={o.capo ? `${t('Capo')} ${o.capo}` : t('No capo')} /></div>
              <div className="ex-row"><span>{t('Tempo')}</span><Step v={Math.round(o.speed * 100)} set={(v) => set({ speed: v / 100 })} min={50} max={150} step={5} label={`${tempoText(docs[0].a, o.speed)}`} /></div>
            </>}
            {o.layout !== 'nashville' && <div className="ex-row"><span>{t('Chord names')}</span><Seg2 v={o.names} set={(v) => set({ names: v as ChordNames })} opts={[['letters', 'C D E'], ['solfege', 'Do Re Mi'], ['arabic', 'دو ري مي']]} /></div>}
          </Group>

          {(info.place || o.layout === 'diagrams' || o.layout === 'cheat') && <Group title="Chord diagrams">
            <Seg2 v={o.dinst} set={(v) => set({ dinst: v as DInst })} opts={[['guitar', t('Guitar')], ['piano', t('Piano')], ['bass', t('Bass')], ...(info.place ? [['none', t('None')]] as [string, string][] : [])]} />
            {info.place && o.dinst !== 'none' && <Seg2 v={o.place} set={(v) => set({ place: v as Place })} opts={[['inline', t('Inline')], ['row', t('Under each row')], ['bottom', t('At the bottom')], ['page', t('Separate page')]]} />}
          </Group>}

          <Group title="Page"><Seg2 v={o.page} set={(v) => set({ page: v as PageSize })} opts={[['a4', 'A4'], ['letter', 'Letter']]} /></Group>

          <Group title="Send as">
            <div className="ex-fmts">
              {fmts.filter((f) => f.show !== false).map((f) => <button key={f.id} disabled={!!busy} onClick={run(f.id, f.go)}><span className="si" style={{ color: f.color }}>{f.icon}</span>{f.label}</button>)}
            </div>
            {busy && <p className="n-small n-muted" style={{ textAlign: 'center' }}>{t('Making the file…')} {busy}</p>}
            {err && <div className="n-err">{err}</div>}
          </Group>
        </div>
      </div>

      {panel === 'worship' && <Sheet title={t('Worship apps')} onClose={() => setPanel('')}>
        <p className="n-small n-muted">{t('Lyrics split into slides (2 lines each) by section. Key, tempo and time are kept where the app supports them.')}</p>
        <div className="ex-list">
          <button className="ex-li2" onClick={run('ol', async () => { const ts = textSongs(); await deliverMany(ts.map((s) => ({ name: `${safeName(s.title)}.xml`, mime: 'application/xml', blob: new Blob([openLyrics(s)], { type: 'application/xml' }) }))); setPanel('') })}>
            <b>OpenLyrics (.xml)</b><span>OpenLP · EasyWorship 7 · ProPresenter 7 · FreeWorship</span></button>
          <button className="ex-li2" onClick={run('txt', async () => { const ts = textSongs(); await deliverMany(ts.map((s) => ({ name: `${safeName(s.title)}.txt`, mime: 'text/plain', blob: new Blob(['﻿' + worshipText(s)], { type: 'text/plain;charset=utf-8' }) }))); setPanel('') })}>
            <b>{t('Slide text')} (.txt)</b><span>EasyWorship · ProPresenter 6/7 · ZionWorx — {t('import from text')}</span></button>
          <button className="ex-li2" onClick={run('cho2', async () => { const txt = textSongs().map((s) => chordPro(s, true)).join('\n{new_song}\n'); await deliver(`${safeName(title)}.cho`, 'text/plain', new Blob([txt])); setPanel('') })}>
            <b>ChordPro (.cho)</b><span>OnSong · SongbookPro · Planning Center · OpenLP</span></button>
        </div>
      </Sheet>}

      {fix && <FixChord cur={shiftLabel(fix.label, docs[fix.song]?.shift || 0)} flats={docs[fix.song]?.flats} names={o.names} onClose={() => setFix(null)} onPick={(shown) => {
        const d = docs[fix.song]
        const lab = shown === 'N' ? 'N' : shiftLabel(shown, -d.shift)
        setOver((x) => ({ ...x, [fix.song]: { ...(x[fix.song] || {}), [fix.seg]: lab } }))
        setFix(null)
      }} />}
    </div>
  )
}

// ------------------------------------------------------------------ pagination
interface Block { k: string; node: React.ReactNode; before?: boolean; after?: boolean; keep?: boolean; song?: string }
interface PageDef { idx: number[]; song: string }

function usePaginate(blocks: Block[], width: number, height: number): { pages: PageDef[]; blocks: Block[] } {
  const [res, setRes] = useState<{ pages: PageDef[]; blocks: Block[] }>({ pages: [], blocks: [] })
  const host = useRef<HTMLDivElement | null>(null)
  useLayoutEffect(() => {
    let dead = false
    const el = document.createElement('div')
    el.className = 'ex-measure'
    el.style.width = width + 'px'
    document.body.appendChild(el)
    host.current = el
    const measure = async () => {
      await document.fonts.ready
      if (dead) return
      const { createRoot } = await import('react-dom/client')
      const root = createRoot(el)
      const { flushSync } = await import('react-dom')
      flushSync(() => root.render(<>{blocks.map((b) => <div key={b.k} className="ex-blk">{b.node}</div>)}</>))
      // images inside blocks have explicit heights, so a single pass is enough
      const hs = Array.from(el.children).map((c) => (c as HTMLElement).getBoundingClientRect().height)
      root.unmount()
      const out: PageDef[] = []
      let cur: PageDef = { idx: [], song: '' }, used = 0, song = ''
      const push = () => { if (cur.idx.length) out.push(cur); cur = { idx: [], song }; used = 0 }
      blocks.forEach((b, i) => {
        if (b.song) song = b.song
        if (b.before && cur.idx.length) push()
        let need = hs[i]
        if (b.keep && i + 1 < blocks.length) need += hs[i + 1]
        if (used + need > height - (cur.idx.length || !song ? 0 : 22) && cur.idx.length) push()
        if (!cur.idx.length) cur.song = song
        cur.idx.push(i); used += hs[i]
        if (b.after) push()
      })
      push()
      if (!dead) setRes({ pages: out.length ? out : [{ idx: [], song: '' }], blocks })
    }
    measure()
    return () => { dead = true; el.remove() }
  }, [blocks, width, height])
  return res
}

// ------------------------------------------------------------------ helpers
function tempoText(a: Analysis, speed: number) {
  const bpm = Math.round((a.beats?.bpm || 0) * speed)
  return `${bpm || '–'} BPM${Math.abs(speed - 1) > 0.001 ? ` (${Math.round(speed * 100)}%)` : ' (100%)'}`
}
function timeSig(a: Analysis) {
  const bpb = a.beats?.beats_per_bar
  const ts = a.beats?.time_signature || ''
  return bpb ? `${bpb}/${ts.split('/')[1] || 4}` : ts || '4/4'
}
function keyLine(d: Doc, plain = false) {
  const k = keyName(d.a, d.transpose, d.flats)
  const orig = keyName(d.a, 0, d.a.flats)
  const parts: string[] = []
  if (d.transpose) parts.push(`${plain ? 'original' : t('original')} ${orig}`)
  if (d.capo) {
    const shapes = d.a.key ? display(toLabel({ root: (((d.a.key.root + d.transpose - d.capo) % 12) + 12) % 12, quality: d.a.key.mode === 'major' ? 'maj' : 'min', bass: null }), d.flats) : ''
    parts.push(`${plain ? 'capo' : t('Capo')} ${d.capo}${shapes ? ` — ${plain ? 'play' : t('play')} ${shapes} ${plain ? 'shapes' : t('shapes')}` : ''}`)
  }
  return parts.length ? `${k} (${parts.join(' · ')})` : k
}

class Renderer {
  constructor(public d: Doc, public o: Opts, public frets: Record<string, (number | null)[]>, public w: number, public onFix: (seg: number, label: string) => void, public allFrets: Record<string, (number | null)[][]> = {}) {}
  big = this.o.layout === 'stage'
  key0 = ((this.d.a.key?.root ?? 0) + this.d.transpose - this.d.capo + 120) % 12
  name = (l: string) => {
    const s = shiftLabel(l, this.d.shift)
    return this.o.layout === 'nashville' ? nashville(s, this.key0, this.d.flats) : chordName(s, this.d.flats, this.o.names)
  }
  C = (l: string, seg: number, cls = '') => l ? <b className={'ex-c ' + cls} onClick={() => this.onFix(seg, l)}><bdi>{this.name(l)}</bdi></b> : null
  dia = (l: string, size: number) => {
    const s = shiftLabel(l, this.d.shift)
    if (this.o.dinst === 'none') return null
    return <div className="ex-dia" key={l + size}>
      <b><bdi>{chordName(s, this.d.flats, this.o.names)}</bdi></b>
      {this.o.dinst === 'guitar' ? (this.frets[s] ? <GuitarShape frets={this.frets[s]} width={size} color="#D97706" line="#777" ink="#222" /> : <div style={{ height: size * 1.25 }} />)
        : this.o.dinst === 'piano' ? (() => { const vs = pianoVoicings(s); const v = vs[Math.min(pickedIndex(s, 'piano'), vs.length - 1)]; return v ? <PianoVoicing notes={v.notes} width={size * 1.6} flats={this.d.flats} dark={false} /> : null })()
          : (() => { const vs = bassPositions(s); const v = vs[Math.min(pickedIndex(s, 'bass'), vs.length - 1)]; return v ? <BassFret string={v.string} fret={v.fret} width={size * 1.6} flats={this.d.flats} /> : null })()}
    </div>
  }
  helper(ln: Line) {
    if (!this.o.lyrics && this.o.layout !== 'lyrics') return null
    const h = helperLine(ln.text || ln.words.map((w) => w.word).join(' '), this.o.lmode, this.d.trans.get(Math.round(ln.start * 100)))
    return h ? <div className="ex-help" dir="auto" style={{ textAlign: this.d.rtl ? 'right' : 'left' }}>{h}</div> : null
  }
  sec = (n?: string) => (n ? <div className="ex-sec" dir={this.d.rtl ? 'rtl' : 'ltr'}>{sectionName(n)}</div> : null)

  header() {
    const a = this.d.a
    return <div className="ex-head" dir="ltr">
      <div className="ex-title"><div><h1 dir="auto">{a.song.title}</h1>{a.song.artist && <div className="ex-artist" dir="auto">{a.song.artist}</div>}</div>
        <div className="ex-lvl"><Stars n={LEVELS.find((l) => l.id === this.o.level)?.stars || 3} of={4} size={11} on="#B45309" off="#ddd" /><span>{t(LEVELS.find((l) => l.id === this.o.level)?.name || '')}</span></div></div>
      <div className="ex-meta">
        <span><i>{t('Key')}</i><b>{keyLine(this.d)}</b></span>
        <span><i>{t('Tempo')}</i><b>{tempoText(a, this.o.speed)}</b></span>
        <span><i>{t('Time')}</i><b>{timeSig(a)}</b></span>
        {this.o.layout === 'nashville' && <span><i>1 =</i><b>{display(toLabel({ root: this.key0, quality: 'maj', bass: null }), this.d.flats)}</b></span>}
      </div>
    </div>
  }

  /** chords used, in order, for "bottom" / "separate page" placement */
  chordsBlock(k: string, before = false): Block {
    return { k, before, node: <div><div className="ex-sec">{t('Chords in this song')}</div><div className="ex-dias">{this.d.uniq.map((l) => this.dia(shiftLabel(l, -this.d.shift), 70))}</div></div> }
  }

  body(): Block[] {
    const o = this.o, d = this.d, out: Block[] = []
    const L = o.layout
    const seen = new Set<string>()
    const rowDias = (labels: string[]) => {
      const fresh = labels.filter((l) => l && !seen.has(l))
      fresh.forEach((l) => seen.add(l))
      return fresh.length ? <div className="ex-dias small">{fresh.map((l) => this.dia(l, 44))}</div> : null
    }
    const inline = (l: string) => { if (!l || seen.has(l) || o.place !== 'inline' || o.dinst === 'none') return null; seen.add(l); return <div className="ex-inl">{this.dia(l, 30)}</div> }

    if ((L === 'sheet' || L === 'stage' || L === 'lyrics') && d.lines.length) {
      d.lines.forEach((ln, li) => {
        const parts: React.ReactNode[] = []
        if (ln.section) parts.push(<div key="s">{this.sec(ln.section)}</div>)
        if (ln.inst) {
          if (L !== 'lyrics') parts.push(<div key="i" className="ex-inst" dir={d.rtl ? 'rtl' : 'ltr'}>{ln.inst.map((c, k) => <span key={k}>{inline(c.label)}{this.C(c.label, c.segIdx)}</span>)}</div>)
        } else if (L === 'lyrics') {
          parts.push(<div key="l" className="ex-lyr" dir="auto">{ln.text || ln.words.map((w) => w.word).join(' ')}</div>)
        } else {
          parts.push(<div key="l" className={'ex-line' + (this.big ? ' big' : '')} dir={d.rtl ? 'rtl' : 'ltr'}>
            {ln.words.map((w, k) => <span key={k} className="ex-w">{w.chord ? <>{inline(w.chord)}{this.C(w.chord, w.segIdx)}</> : <b className="ex-c">&nbsp;</b>}<span>{o.lyrics ? w.word : ' '.repeat(Math.max(2, Math.ceil(w.word.length / 2)))}</span></span>)}
          </div>)
        }
        if (!ln.inst) parts.push(<div key="h">{this.helper(ln)}</div>)
        if (o.place === 'row' && L !== 'lyrics' && o.dinst !== 'none') parts.push(<div key="d">{rowDias(ln.inst ? ln.inst.map((c) => c.label) : ln.words.map((w) => w.chord || ''))}</div>)
        out.push({ k: `l${d.i}-${li}`, node: <>{parts}</>, keep: !!ln.section && !ln.words.length && !ln.inst })
      })
    } else if (L === 'sheet' || L === 'stage' || L === 'lyrics' || L === 'beatgrid' || L === 'bars' || L === 'nashville') {
      // measure-based layouts (also the fallback when a song has no lyrics)
      const rows: Measure[][] = []
      const per = L === 'stage' ? 2 : 4
      d.measures.forEach((m) => { if (!rows.length || rows[rows.length - 1].length >= per || (m.section && rows[rows.length - 1].length)) rows.push([]); rows[rows.length - 1].push(m) })
      const grid = L === 'beatgrid'
      rows.forEach((row, ri) => {
        const parts: React.ReactNode[] = []
        if (row[0].section) parts.push(<div key="s">{this.sec(row[0].section)}</div>)
        parts.push(<div key="r" className={grid ? 'ex-grid' : 'ex-bars' + (L === 'stage' ? ' big' : '')} dir={d.rtl ? 'rtl' : 'ltr'}>
          {row.map((m, k) => grid
            ? <div key={k} className="m">{m.cells.map((c, j) => <div key={j} className="c">{inline(c.label)}{this.C(c.label, c.segIdx)}</div>)}</div>
            : <div key={k} className="b">{m.cells.filter((c) => c.label).length ? m.cells.filter((c) => c.label).map((c, j) => <span key={j}>{inline(c.label)}{this.C(c.label, c.segIdx)}</span>) : <span className="ex-sim">%</span>}</div>)}
          {Array.from({ length: per - row.length }).map((_, k) => <div key={'e' + k} className={grid ? 'm empty' : 'b empty'} />)}
        </div>)
        if (o.lyrics && row.some((m) => m.words.length)) parts.push(<div key="w" className="ex-mw" dir={d.rtl ? 'rtl' : 'ltr'}>{row.map((m, k) => <span key={k} dir="auto">{m.words.join(' ')}</span>)}{Array.from({ length: per - row.length }).map((_, k) => <span key={'e' + k} />)}</div>)
        if (o.place === 'row' && o.dinst !== 'none' && L !== 'nashville') parts.push(<div key="d">{rowDias(row.flatMap((m) => m.cells.map((c) => c.label)))}</div>)
        out.push({ k: `r${d.i}-${ri}`, node: <>{parts}</> })
      })
    } else if (L === 'diagrams') {
      const secs: { name?: string; items: { l: string; seg: number; words: string }[] }[] = []
      let last = ''
      d.measures.forEach((m) => {
        if (m.section || !secs.length) secs.push({ name: m.section, items: [] })
        m.cells.forEach((c) => { if (c.label && c.label !== last) { last = c.label; secs[secs.length - 1].items.push({ l: c.label, seg: c.segIdx, words: '' }) } })
        const cur = secs[secs.length - 1].items
        if (cur.length && m.words.length) cur[cur.length - 1].words = (cur[cur.length - 1].words + ' ' + m.words.join(' ')).trim()
      })
      secs.forEach((s, si) => {
        for (let k = 0; k < s.items.length; k += 6) {
          out.push({ k: `d${d.i}-${si}-${k}`, node: <>{k === 0 && this.sec(s.name)}<div className="ex-dseq" dir={d.rtl ? 'rtl' : 'ltr'}>{s.items.slice(k, k + 6).map((it, j) =>
            <div key={j} onClick={() => this.onFix(it.seg, it.l)}>{this.dia(it.l, 64) || this.C(it.l, it.seg)}{o.lyrics && it.words && <span dir="auto">{it.words.split(' ').slice(0, 8).join(' ')}</span>}</div>)}</div></> })
        }
      })
    } else if (L === 'cheat') {
      out.push({ k: `cs${d.i}`, node: <div className="ex-sec">{t('Every shape of every chord')}</div> })
      d.uniq.forEach((s0, ci) => {
        const name = chordName(s0, d.flats, o.names)
        const items: React.ReactNode[] = o.dinst === 'piano' ? pianoVoicings(s0).map((v, k) => <div key={k} className="ex-dia"><PianoVoicing notes={v.notes} width={120} flats={d.flats} dark={false} /><span className="ex-vn">{t(v.name)}</span></div>)
          : o.dinst === 'bass' ? bassPositions(s0).map((v, k) => <div key={k} className="ex-dia"><BassFret string={v.string} fret={v.fret} width={100} flats={d.flats} /><span className="ex-vn">{v.name}</span></div>)
            : (this.allFrets[s0] || []).slice(0, 6).map((fr, k) => <div key={k} className="ex-dia"><GuitarShape frets={fr} width={64} color="#D97706" line="#777" ink="#222" /></div>)
        out.push({ k: `cv${d.i}-${ci}`, node: <div className="ex-cheatrow"><b className="ex-c" dir="ltr">{name}</b><div className="ex-dias">{items}</div></div> })
      })
      const map: { name: string; prog: string }[] = []
      d.measures.forEach((m) => {
        if (m.section || !map.length) map.push({ name: m.section ? sectionName(m.section) : t('Intro'), prog: '' })
        const cs = m.cells.filter((c) => c.label).map((c) => this.name(c.label)).join(' ')
        map[map.length - 1].prog += `| ${cs || '%'} `
      })
      const prev = new Map<string, string>()
      out.push({ k: `m${d.i}`, node: <div><div className="ex-sec">{t('Song map')}</div><table className="ex-map" dir={d.rtl ? 'rtl' : 'ltr'}><tbody>{map.map((m, k) => {
        const same = [...prev.entries()].find(([, p]) => p === m.prog)
        prev.set(m.name + k, m.prog)
        return <tr key={k}><th>{m.name}</th><td dir="ltr">{same && k ? <i>{t('same as')} {same[0].replace(/\d+$/, '')}</i> : m.prog + '|'}</td></tr>
      })}</tbody></table></div> })
    }
    if (L !== 'diagrams' && L !== 'cheat' && L !== 'lyrics' && L !== 'nashville' && o.dinst !== 'none' && (o.place === 'bottom' || o.place === 'page')) out.push(this.chordsBlock(`cb${d.i}`, o.place === 'page'))
    return out
  }
}

function SetlistCover({ name, docs, o }: { name: string; docs: Doc[]; o: Opts }) {
  return <div className="ex-cover">
    <div className="ex-brand big"><PickMark size={34} /> Chord <b>Lab</b></div>
    <h1>{name}</h1>
    <table><thead><tr><th>#</th><th>{t('Song')}</th><th>{t('Key')}</th><th>{t('Tempo')}</th><th>{t('Time')}</th></tr></thead>
      <tbody>{docs.map((d, i) => <tr key={i}><td>{i + 1}</td><td dir="auto">{d.a.song.title}</td><td>{keyLine(d)}</td><td>{tempoText(d.a, o.speed)}</td><td>{timeSig(d.a)}</td></tr>)}</tbody></table>
  </div>
}

// ------------------------------------------------------------------ notation (alphaTab html5 → canvases → slices)
async function renderNotation(d: Doc, o: Opts, width: number, firstH: number): Promise<{ src: string; h: number }[]> {
  const a = d.a
  if (!a.beats?.beats?.length) throw new Error(t('no beat grid'))
  const inst: Instrument = o.layout === 'lead' ? 'vocals' : o.layout === 'piano' ? 'piano' : o.layout === 'gtab' ? 'acoustic' : 'bass'
  const parts: Partial<Record<Instrument, NoteEv[]>> = {}
  if (o.layout === 'lead') {
    try { const r = await api<{ notes: NoteEv[] }>(`/api/songs/${a.id}/notes/vocals`); parts.vocals = r.notes.map((x) => ({ ...x, pitch: x.pitch + d.transpose })) } catch { /* simple melody from chords */ }
  }
  const chords = d.segs.map((s) => ({ start: s.start, end: s.end, label: s.label === 'N' ? 'N' : chordName(shiftLabel(s.label, d.shift), d.flats, 'letters') }))
  const host = document.createElement('div')
  host.style.cssText = `position:fixed;left:-20000px;top:0;width:${width}px;background:#fff`
  document.body.appendChild(host)
  try {
    const at = new alphaTab.AlphaTabApi(host, {
      core: { fontDirectory: '/font/', useWorkers: false, engine: 'html5', enableLazyLoading: false },
      display: { layoutMode: alphaTab.LayoutMode.Page, scale: 0.9, staveProfile: alphaTab.StaveProfile.Default },
      player: { enablePlayer: false },
    } as any)
    try { (at.settings.notation as any).elements.set(alphaTab.NotationElement.ScoreTitle, false); (at.settings.notation as any).elements.set(alphaTab.NotationElement.ScoreArtist, false) } catch { /* older alphaTab */ }
    const inp: ScoreInput = {
      title: a.song.title, artist: a.song.artist, beats: a.beats.beats, positions: a.beats.positions, bpm: a.beats.bpm * o.speed,
      beatsPerBar: a.beats.beats_per_bar || 4, chords, keyRoot: ((a.key?.root ?? 0) + d.transpose + 120) % 12, keyMinor: a.key?.mode === 'minor', flats: d.flats,
      sections: (a.sections || []).map((s) => ({ start: s.start, name: sectionName(s.name) })),
      words: o.lyrics ? (a.lyrics?.lines || []).flatMap((l) => l.words.map((w) => ({ start: w.start, word: w.word }))) : null,
      parts, guitarShapes: {},
    }
    const sc = buildScore(inp, { type: o.layout === 'lead' ? 'lead' : 'part', instrument: inst, source: parts.vocals ? 'recorded' : 'arranged', words: o.lyrics,
      notation: o.layout === 'piano' ? 'score' : 'both', level: 'medium' }, at.settings)
    await new Promise<void>((res, rej) => {
      const to = setTimeout(() => rej(new Error('timeout')), 60000)
      at.postRenderFinished.on(() => { clearTimeout(to); res() })
      at.error.on((e: any) => { clearTimeout(to); rej(new Error(e?.message || 'render error')) })
      at.renderScore(sc)
    })
    await new Promise((r) => setTimeout(r, 50))
    const hr = host.getBoundingClientRect()
    const cs = Array.from(host.querySelectorAll('canvas')).map((c) => ({ c, r: c.getBoundingClientRect() })).filter((x) => x.r.width > 0)
    const H = Math.ceil(Math.max(...cs.map((x) => x.r.bottom - hr.top), 10))
    const R = 2
    const big = document.createElement('canvas')
    big.width = width * R; big.height = H * R
    const g = big.getContext('2d')!
    g.fillStyle = '#fff'; g.fillRect(0, 0, big.width, big.height)
    cs.forEach(({ c, r }) => g.drawImage(c, (r.left - hr.left) * R, (r.top - hr.top) * R, r.width * R, r.height * R))
    const breaks = [...new Set(cs.map(({ r }) => Math.round(r.bottom - hr.top)))].sort((x, y) => x - y)
    at.destroy()
    // slice at system bottoms
    const out: { src: string; h: number }[] = []
    let y = 0, first = true
    while (y < H - 2) {
      const lim = first ? firstH : firstH + 150
      let end = Math.min(H, y + lim)
      if (end < H) { const cand = breaks.filter((b) => b > y + 40 && b <= end); if (cand.length) end = cand[cand.length - 1] + 2 }
      const sl = document.createElement('canvas')
      sl.width = big.width; sl.height = (end - y) * R
      sl.getContext('2d')!.drawImage(big, 0, y * R, big.width, (end - y) * R, 0, 0, big.width, (end - y) * R)
      out.push({ src: sl.toDataURL('image/png'), h: end - y })
      y = end; first = false
    }
    return out
  } finally { host.remove() }
}

// ------------------------------------------------------------------ small UI
function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return <div className="ex-group"><div className="n-h2">{t(title)}</div>{children}</div>
}
function Seg2({ v, set, opts }: { v: string; set: (v: string) => void; opts: [string, string][] }) {
  return <div className="n-seg ex-seg">{opts.map(([k, l]) => <button key={k} className={v === k ? 'on acc' : ''} onClick={() => set(k)}>{l}</button>)}</div>
}
function Step({ v, set, min, max, step = 1, label }: { v: number; set: (v: number) => void; min: number; max: number; step?: number; label: string }) {
  return <div className="ex-step"><button onClick={() => set(Math.max(min, v - step))}>−</button><span>{label}</span><button onClick={() => set(Math.min(max, v + step))}>+</button></div>
}
function PickMark({ size = 12 }: { size?: number }) {
  return <svg width={size} height={size * 1.15} viewBox="0 0 40 46"><path d="M20 45C9 36 1 24 1 12 1 5 9 1 20 1s19 4 19 11c0 12-8 24-19 33z" fill="#FFB547" /><circle cx="14" cy="15" r="3" fill="#1A1206" /><circle cx="22" cy="21" r="3" fill="#1A1206" /><circle cx="27" cy="13" r="3" fill="#1A1206" /></svg>
}

function LayoutIcon({ id }: { id: Layout }) {
  const s = { stroke: 'currentColor', fill: 'none', strokeWidth: 1.4 } as const
  const box = (k: number) => <rect key={k} x={2 + k * 9} y={5} width={8} height={8} {...s} />
  const m: Record<Layout, React.ReactNode> = {
    beatgrid: <>{[0, 1, 2, 3].map(box)}<line x1={2} y1={17} x2={38} y2={17} {...s} /><line x1={2} y1={21} x2={30} y2={21} {...s} /></>,
    sheet: <><text x={3} y={9} fontSize={7} fill="currentColor" fontWeight={800}>D</text><text x={22} y={9} fontSize={7} fill="currentColor" fontWeight={800}>A</text><line x1={2} y1={13} x2={38} y2={13} {...s} /><text x={3} y={20} fontSize={7} fill="currentColor" fontWeight={800}>G</text><line x1={2} y1={24} x2={32} y2={24} {...s} /></>,
    bars: <><rect x={2} y={4} width={17} height={9} {...s} /><rect x={21} y={4} width={17} height={9} {...s} /><rect x={2} y={15} width={17} height={9} {...s} /><rect x={21} y={15} width={17} height={9} {...s} /></>,
    diagrams: <>{[0, 1, 2].map((k) => <g key={k}><rect x={3 + k * 12} y={7} width={9} height={14} {...s} /><circle cx={7 + k * 12} cy={12 + (k % 2) * 4} r={1.6} fill="currentColor" /></g>)}</>,
    lead: <>{[8, 11, 14, 17, 20].map((y) => <line key={y} x1={2} y1={y} x2={38} y2={y} {...s} strokeWidth={0.8} />)}<circle cx={10} cy={14} r={2} fill="currentColor" /><circle cx={22} cy={11} r={2} fill="currentColor" /><circle cx={32} cy={17} r={2} fill="currentColor" /></>,
    piano: <>{[0, 1, 2, 3, 4, 5].map((k) => <rect key={k} x={3 + k * 6} y={5} width={5.5} height={18} {...s} />)}{[0, 1, 3, 4].map((k) => <rect key={'b' + k} x={7 + k * 6} y={5} width={3} height={10} fill="currentColor" />)}</>,
    gtab: <>{[6, 10, 14, 18, 22].map((y) => <line key={y} x1={2} y1={y} x2={38} y2={y} {...s} strokeWidth={0.8} />)}<text x={8} y={12} fontSize={6} fill="currentColor">3</text><text x={20} y={20} fontSize={6} fill="currentColor">2</text><text x={30} y={16} fontSize={6} fill="currentColor">0</text></>,
    btab: <>{[8, 13, 18, 23].map((y) => <line key={y} x1={2} y1={y} x2={38} y2={y} {...s} strokeWidth={1.1} />)}<text x={10} y={16} fontSize={6} fill="currentColor">5</text><text x={26} y={21} fontSize={6} fill="currentColor">3</text></>,
    lyrics: <>{[7, 12, 17, 22].map((y, k) => <line key={y} x1={2} y1={y} x2={k % 2 ? 30 : 38} y2={y} {...s} />)}</>,
    nashville: <><text x={2} y={12} fontSize={8} fill="currentColor" fontWeight={800}>1</text><text x={12} y={12} fontSize={8} fill="currentColor" fontWeight={800}>4</text><text x={22} y={12} fontSize={8} fill="currentColor" fontWeight={800}>6-</text><text x={2} y={23} fontSize={8} fill="currentColor" fontWeight={800}>5</text></>,
    cheat: <><rect x={2} y={4} width={8} height={10} {...s} /><rect x={12} y={4} width={8} height={10} {...s} /><rect x={22} y={4} width={8} height={10} {...s} /><line x1={2} y1={19} x2={38} y2={19} {...s} /><line x1={2} y1={23} x2={30} y2={23} {...s} /></>,
    stage: <><text x={2} y={20} fontSize={17} fill="currentColor" fontWeight={900}>Aa</text></>,
  }
  return <svg width={40} height={28} viewBox="0 0 40 28" className="ex-li">{m[id]}</svg>
}

const ROOT_NAMES: Record<ChordNames, string[]> = {
  letters: SHARPS,
  solfege: ['Do', 'Do#', 'Re', 'Re#', 'Mi', 'Fa', 'Fa#', 'Sol', 'Sol#', 'La', 'La#', 'Si'],
  arabic: ['دو', 'دو#', 'ري', 'ري#', 'مي', 'فا', 'فا#', 'صول', 'صول#', 'لا', 'لا#', 'سي'],
}
const QUALS: [string, string][] = [['maj', ''], ['min', 'm'], ['7', '7'], ['min7', 'm7'], ['maj7', 'maj7'], ['sus4', 'sus4'], ['sus2', 'sus2'], ['add9', 'add9'], ['maj6', '6'], ['dim', 'dim'], ['aug', 'aug']]

function FixChord({ cur, flats = false, names, onPick, onClose }: { cur: string; flats?: boolean; names: ChordNames; onPick: (l: string) => void; onClose: () => void }) {
  const c = safeParse(cur)
  const [root, setRoot] = useState(c?.root ?? 0)
  const [q, setQ] = useState(c?.quality || 'maj')
  const [bass, setBass] = useState<number | null>(c?.bass ?? null)
  const lab = toLabel({ root, quality: q, bass })
  return <Sheet title={t('Fix this chord')} onClose={onClose}>
    <div className="ex-fixnow"><span className="n-muted">{chordName(cur, flats, names)}</span> → <b>{chordName(lab, flats, names)}</b></div>
    <div className="ex-roots">{ROOT_NAMES[names].map((n, i) => <button key={i} className={root === i ? 'on' : ''} onClick={() => setRoot(i)}>{names === 'letters' && flats ? display(toLabel({ root: i, quality: 'maj', bass: null }), true) : n}</button>)}</div>
    <div className="ex-roots q">{QUALS.map(([k, s]) => <button key={k} className={q === k ? 'on' : ''} onClick={() => setQ(k)}>{s || t('major')}</button>)}</div>
    <div className="ex-row"><span>{t('Bass note')}</span><select value={bass ?? ''} onChange={(e) => setBass(e.target.value === '' ? null : +e.target.value)}><option value="">{t('Root')}</option>{SHARPS.map((n, i) => <option key={i} value={i}>/{n}</option>)}</select></div>
    <div className="foot" style={{ display: 'flex', gap: 8, marginTop: 12 }}>
      <button className="n-btn" onClick={() => onPick('N')}>{t('No chord')}</button>
      <button className="primary n-btn n-grow" onClick={() => onPick(lab)}>{t('Use')} {chordName(lab, flats, names)}</button>
    </div>
  </Sheet>
}


