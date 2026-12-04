// "Sheet music" tab: printable lead sheets, instrument parts (notation / tab / drums), slash chord charts,
// full scores, chord diagram posters and key charts. Notation is rendered and played by alphaTab.
import * as alphaTab from '@coderline/alphatab'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Analysis, api, getShapes, Seg } from '../api'
import { t } from '../i18n'
import { buildScore, Instrument, Level, NoteEv, ScoreInput, SheetType, Source } from '../score/build'
import { useSettings } from '../store'
import { ChordDiagramsPage, KeyChartPage } from './ChordCharts'

type Mode = SheetType | 'diagrams' | 'keychart'
const MODES: [Mode, string][] = [['lead', 'Lead sheet'], ['part', 'Instrument part'], ['chart', 'Chord chart'], ['full', 'Full score'], ['diagrams', 'Chord diagrams'], ['keychart', 'Key chart']]
const PARTS: [Instrument, string][] = [['piano', 'Piano'], ['acoustic', 'Acoustic guitar'], ['electric', 'Electric guitar'], ['bass', 'Bass guitar'], ['drums', 'Drums'], ['vocals', 'Melody']]

function printElement(el: HTMLElement | null) {
  if (!el) return
  el.classList.add('print-target')
  document.body.classList.add('printing')
  const done = () => { el.classList.remove('print-target'); document.body.classList.remove('printing'); window.removeEventListener('afterprint', done) }
  window.addEventListener('afterprint', done)
  window.print()
  setTimeout(done, 2000)
}

function download(name: string, data: Uint8Array, mime: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([data as BlobPart], { type: mime }))
  a.download = name
  a.click()
}

export function SheetMusic({ a, segs, view, flats, transpose }: { a: Analysis; segs: Seg[]; view: (l: string) => string; flats: boolean; transpose: number }) {
  const [mode, setMode] = useState<Mode>('lead')
  const [inst, setInst] = useState<Instrument>('piano')
  const [source, setSource] = useState<Source>('arranged')
  const [words, setWords] = useState(true)
  const [notation, setNotation] = useState<'score' | 'tab' | 'both'>('both')
  const [level, setLevel] = useState<Level>('medium')
  const [diagInst, setDiagInst] = useState('guitar')
  const [invs, setInvs] = useState(false)
  const [allKeys, setAllKeys] = useState(false)
  const [pianoColor, setPianoColor] = useState('#f5e35a')
  const [parts, setParts] = useState<Record<string, { available: boolean; source: string | null }>>({})
  const [notes, setNotes] = useState<Partial<Record<Instrument, NoteEv[]>>>({})
  const [shapes, setShapes] = useState<Record<string, (number | null)[]>>({})
  const [status, setStatus] = useState('')
  const [playing, setPlaying] = useState(false)
  const host = useRef<HTMLDivElement>(null)
  const page = useRef<HTMLDivElement>(null)
  const apiRef = useRef<alphaTab.AlphaTabApi | null>(null)
  const scoreRef = useRef<alphaTab.model.Score | null>(null)
  const lang = useSettings((s) => s.lang)

  const chords = useMemo(() => segs.map((s) => ({ start: s.start, end: s.end, label: view(s.label) })), [segs, view])
  const uniq = useMemo(() => [...new Set(chords.map((c) => c.label).filter((l) => l !== 'N'))], [chords])
  const keyRoot = ((a.key?.root ?? 0) + transpose + 120) % 12
  const keyMinor = a.key?.mode === 'minor'

  useEffect(() => { api(`/api/songs/${a.id}/parts`).then(setParts).catch(() => setParts({})) }, [a.id])
  // guitar shapes for chord diagrams above the staff
  useEffect(() => {
    Promise.all(uniq.map((c) => getShapes(c, 'guitar', 'standard').then((r) => [c, r.shapes[0]?.frets || null] as const).catch(() => [c, null] as const)))
      .then((p) => setShapes(Object.fromEntries(p.filter(([, f]) => f)) as Record<string, (number | null)[]>))
  }, [uniq.join('|')])
  // recorded notes for the parts we need
  const needed: Instrument[] = mode === 'lead' ? ['vocals'] : mode === 'part' ? [inst] : mode === 'full' ? ['vocals', 'piano', 'acoustic', 'bass', 'drums'] : []
  useEffect(() => {
    if (source !== 'recorded' && mode !== 'lead') return
    for (const p of needed) {
      if (notes[p] || !parts[p]?.available) continue
      api<{ notes: NoteEv[] }>(`/api/songs/${a.id}/notes/${p}`).then((r) => setNotes((n) => ({ ...n, [p]: r.notes.map((x) => ({ ...x, pitch: p === 'drums' ? x.pitch : x.pitch + transpose })) }))).catch(() => {})
    }
  }, [mode, inst, source, parts, transpose])
  useEffect(() => setNotes({}), [transpose])

  const isScore = mode === 'lead' || mode === 'part' || mode === 'chart' || mode === 'full'
  // create alphaTab once
  useEffect(() => {
    if (!isScore || !host.current || apiRef.current) return
    const at = new alphaTab.AlphaTabApi(host.current, {
      core: { fontDirectory: '/font/', useWorkers: true },
      display: { layoutMode: alphaTab.LayoutMode.Page, scale: 0.95, staveProfile: alphaTab.StaveProfile.Default },
      player: { enablePlayer: true, enableCursor: true, enableUserInteraction: true, soundFont: '/soundfont/GeneralUser-GS.sf2', scrollElement: document.scrollingElement as HTMLElement },
    } as any)
    at.playerStateChanged.on((e) => setPlaying(e.state === alphaTab.synth.PlayerState.Playing))
    at.renderFinished.on(() => setStatus(''))
    at.error.on((e) => setStatus('Render error: ' + (e as any)?.message))
    apiRef.current = at
    return () => { at.destroy(); apiRef.current = null }
  }, [isScore])

  // (re)build the score whenever options change
  useEffect(() => {
    const at = apiRef.current
    if (!isScore || !at || !a.beats?.beats?.length) return
    const lyr = a.lyrics?.lines.flatMap((l) => l.words.map((w) => ({ start: w.start, word: w.word }))) || null
    const inp: ScoreInput = {
      title: a.song.title, artist: a.song.artist, beats: a.beats.beats, positions: a.beats.positions, bpm: a.beats.bpm,
      beatsPerBar: a.beats.beats_per_bar || 4, chords, keyRoot, keyMinor, flats,
      sections: (a.sections || []).map((s) => ({ start: s.start, name: s.name })), words: lyr, parts: notes, guitarShapes: shapes,
    }
    try {
      setStatus(t('Rendering…'))
      const sc = buildScore(inp, { type: mode as SheetType, instrument: inst, source, words, notation, level }, at.settings)
      scoreRef.current = sc
      at.renderScore(sc)
    } catch (e: any) { setStatus('Could not build the sheet: ' + e.message) }
  }, [isScore, mode, inst, source, words, notation, level, chords, notes, shapes, keyRoot, flats, lang])

  const partInfo = (p: Instrument) => parts[p]
  const recAvailable = mode === 'lead' ? partInfo('vocals')?.available : mode === 'part' ? partInfo(inst)?.available : true
  const exportGp = () => {
    if (!scoreRef.current || !apiRef.current) return
    const data = new alphaTab.exporter.Gp7Exporter().export(scoreRef.current, apiRef.current.settings)
    download(`${a.song.title}.gp`, data, 'application/octet-stream')
  }
  return (
    <div className="sheetmusic">
      <div className="seg sm-modes">{MODES.map(([m, l]) => <button key={m} className={mode === m ? 'on' : ''} onClick={() => setMode(m)}>{t(l)}</button>)}</div>
      <div className="toolbar">
        {mode === 'part' && <label>{t('Instrument')} <select value={inst} onChange={(e) => setInst(e.target.value as Instrument)}>{PARTS.map(([p, l]) => <option key={p} value={p}>{t(l)}</option>)}</select></label>}
        {(mode === 'part' || mode === 'full') && (
          <div className="seg">
            <button className={source === 'arranged' ? 'on' : ''} onClick={() => setSource('arranged')} title={t('Clean part written from the chords')}>{t('Arranged')}</button>
            <button className={source === 'recorded' ? 'on' : ''} onClick={() => setSource('recorded')} title={t('Notes transcribed from the recording')}>{t('As recorded')}</button>
          </div>
        )}
        {(mode === 'part' || mode === 'full') && source === 'arranged' && (
          <label>{t('Level')} <select value={level} onChange={(e) => setLevel(e.target.value as Level)}><option value="simple">{t('Simple')}</option><option value="medium">{t('Medium')}</option><option value="hard">{t('Hard')}</option></select></label>
        )}
        {mode === 'part' && ['acoustic', 'electric', 'bass'].includes(inst) && (
          <label>{t('Show')} <select value={notation} onChange={(e) => setNotation(e.target.value as any)}><option value="both">{t('Notes + tab')}</option><option value="score">{t('Notes only')}</option><option value="tab">{t('Tab only')}</option></select></label>
        )}
        {isScore && mode !== 'full' && <label className="chk"><input type="checkbox" checked={words} onChange={(e) => setWords(e.target.checked)} /> {t('With words')}</label>}
        {mode === 'diagrams' && <>
          <label>{t('Instrument')} <select value={diagInst} onChange={(e) => setDiagInst(e.target.value)}>
            {[['guitar', 'Guitar'], ['piano', 'Piano'], ['ukulele', 'Ukulele'], ['bass', 'Bass guitar'], ['mandolin', 'Mandolin']].map(([v, l]) => <option key={v} value={v}>{t(l)}</option>)}</select></label>
          {diagInst === 'piano' && <>
            <label className="chk"><input type="checkbox" checked={invs} onChange={(e) => setInvs(e.target.checked)} /> {t('Show inversions')}</label>
            <label>{t('Key color')} <select value={pianoColor} onChange={(e) => setPianoColor(e.target.value)}><option value="#f5e35a">{t('Yellow')}</option><option value="#e5403a">{t('Red')}</option><option value="#4ea1ff">{t('Blue')}</option></select></label>
          </>}
        </>}
        {mode === 'keychart' && <label className="chk"><input type="checkbox" checked={allKeys} onChange={(e) => setAllKeys(e.target.checked)} /> {t('All keys')}</label>}
        <span className="spacer" />
        {isScore && <button className="primary" onClick={() => apiRef.current?.playPause()}>{playing ? '❚❚' : '▶'} {t('Play sheet')}</button>}
        <button onClick={() => (isScore ? apiRef.current?.print() : printElement(page.current))}>🖨 {t('Print / PDF')}</button>
        {isScore && <button onClick={() => apiRef.current?.downloadMidi()}>MIDI</button>}
        {isScore && <button onClick={exportGp} title={t('Opens in Guitar Pro, MuseScore, TuxGuitar')}>Guitar Pro</button>}
      </div>
      {(mode === 'part' || mode === 'full' || mode === 'lead') && source === 'recorded' && !recAvailable && mode !== 'lead' &&
        <div className="placement">{t('No transcription of this instrument yet — run "Separate stems" (and "Advanced stems" for guitar/piano). Showing the arranged part meanwhile.')}</div>}
      {mode === 'lead' && !partInfo('vocals')?.available && <div className="placement">{t('No melody transcribed yet — the lead sheet shows the chords with a simple melody line until stems are separated.')}</div>}
      {status && <div className="muted small">{status}</div>}
      {isScore && <div className="at-wrap"><div ref={host} className="at-host" /></div>}
      {mode === 'diagrams' && <div ref={page}><ChordDiagramsPage title={a.song.title} chords={uniq} instrument={diagInst} flats={flats} withInversions={invs} pianoColor={pianoColor} /></div>}
      {mode === 'keychart' && <div ref={page}><KeyChartPage title={a.song.title} keyRoot={keyRoot} minor={keyMinor} used={new Set(uniq.map((l) => l.split('/')[0]))} allKeys={allKeys} flats={flats} /></div>}
    </div>
  )
}
