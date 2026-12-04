// GarageBand-style touch instruments: piano keyboard, acoustic & electric guitar (chord strips + strummable strings),
// bass fretboard and drum pads, all multi-touch and played through the General-MIDI synth.
import { useEffect, useMemo, useRef, useState } from 'react'
import { getAnalysis, listSongs, SongRow } from '../api'
import { display, noteName, parse, pitchClasses, SHARPS, FLATS } from '../chords'
import { t } from '../i18n'
import { DRUM_CH, getSynth, GM, pluck, voicing } from '../audio/synth'
import { ShapesChart, useShapePick, useVariants } from '../components/Shapes'
import { useSettings } from '../store'
import { isFlatKey } from './Sing'
import { I, InstIcon } from '../ui/icons'
import { GuitarBox, OPEN_SHAPES, PianoKeys } from '../ui/diagrams'
import type { WorkletSynthesizer } from 'spessasynth_lib'

type Inst = 'piano' | 'acoustic' | 'electric' | 'bass' | 'drums'
const INSTS: [Inst, string][] = [['acoustic', 'Guitar'], ['piano', 'Piano'], ['bass', 'Bass'], ['drums', 'Drums']]
const SOLF = ['Do', 'Do#', 'Re', 'Mib', 'Mi', 'Fa', 'Fa#', 'Sol', 'Lab', 'La', 'Sib', 'Si']
const GUITAR = [40, 45, 50, 55, 59, 64]
const BASS = [28, 33, 38, 43]
const MAJOR = ['', 'm', 'm', '', '', 'm', 'dim'], MINOR = ['m', 'dim', '', 'm', 'm', '', '']
const STEPS_MAJ = [0, 2, 4, 5, 7, 9, 11], STEPS_MIN = [0, 2, 3, 5, 7, 8, 10]

function diatonic(root: number, minor: boolean, flats: boolean) {
  const steps = minor ? STEPS_MIN : STEPS_MAJ, q = minor ? MINOR : MAJOR
  const names = flats ? FLATS : SHARPS
  const out = steps.map((s, i) => names[(root + s) % 12] + q[i])
  // add the dominant 7th (and major V in minor) — the chords singers reach for most
  out.push(names[(root + 7) % 12] + '7')
  return out
}

function useSynth() {
  const [s, setS] = useState<WorkletSynthesizer | null>(null)
  const [err, setErr] = useState('')
  const start = () => getSynth().then(({ synth }) => setS(synth)).catch((e) => setErr(String(e?.message || e)))
  return { synth: s, start, err }
}

export function InstrumentsPage() {
  const s = useSettings()
  const fav: Inst = s.instrument === 'piano' ? 'piano' : s.instrument === 'bass' ? 'bass' : 'acoustic'
  const [inst, setInst] = useState<Inst>(fav)
  const [keyRoot, setKeyRoot] = useState(0)
  const [minor, setMinor] = useState(false)
  const [songs, setSongs] = useState<SongRow[]>([])
  const [songId, setSongId] = useState('')
  const [songChords, setSongChords] = useState<string[] | null>(null)
  const { synth, start, err } = useSynth()
  const flats = s.flatsOverride === 'flats' || (s.flatsOverride !== 'sharps' && isFlatKey(keyRoot, minor))

  useEffect(() => { listSongs().then(setSongs).catch(() => {}) }, [])
  useEffect(() => {
    if (!songId) { setSongChords(null); return }
    getAnalysis(songId).then((a) => {
      const seen: string[] = []
      for (const c of a.chords || []) if (c.label !== 'N' && !seen.includes(c.label)) seen.push(c.label)
      setSongChords(seen.slice(0, 12))
      if (a.key) { setKeyRoot(a.key.root); setMinor(a.key.mode === 'minor') }
    }).catch(() => setSongChords(null))
  }, [songId])
  const chords = useMemo(() => songChords || diatonic(keyRoot, minor, flats), [songChords, keyRoot, minor, flats])

  return (
    <div className="instruments n-page">
      <div className="n-top"><h1>{t('Play')}</h1></div>
      <div className="n-seg" style={{ marginBottom: 10 }}>{INSTS.map(([k, l]) => <button key={k} className={(inst === k || (k === 'acoustic' && inst === 'electric')) ? 'on acc' : ''} onClick={() => setInst(k)}>{t(l)}{k === fav && <I.star style={{ width: 10, height: 10, marginInlineStart: 3 }} />}</button>)}</div>
      <div className="row wrap">
        {inst !== 'drums' && <>
          {(inst === 'acoustic' || inst === 'electric') && <div className="n-seg"><button className={inst === 'acoustic' ? 'on' : ''} onClick={() => setInst('acoustic')}>{t('Acoustic')}</button><button className={inst === 'electric' ? 'on' : ''} onClick={() => setInst('electric')}>{t('Electric')}</button></div>}
          <label>{t('Chords from')} <select value={songId} onChange={(e) => setSongId(e.target.value)}>
            <option value="">{t('Key')}…</option>
            {songs.filter((x) => x.state === 'done' || x.state === 'ready').map((x) => <option key={x.id} value={x.id}>{x.title}</option>)}
          </select></label>
          {!songId && <>
            <select value={keyRoot} onChange={(e) => setKeyRoot(+e.target.value)}>{(flats ? FLATS : SHARPS).map((n, i) => <option key={i} value={i}>{display(n, flats)}</option>)}</select>
            <div className="seg"><button className={!minor ? 'on' : ''} onClick={() => setMinor(false)}>{t('Major')}</button><button className={minor ? 'on' : ''} onClick={() => setMinor(true)}>{t('Minor')}</button></div>
          </>}
        </>}
      </div>
      {!synth ? (
        <div className="card center tap-start">
          <button className="primary big" onClick={start}>▶ {t('Tap to start the instruments')}</button>
          <p className="muted small">{t('Loads the instrument sounds once (a few seconds). Use headphones for the lowest latency.')}</p>
          {err && <p className="err">{err}</p>}
        </div>
      ) : (
        <>
          {inst === 'piano' && <Piano synth={synth} chords={chords} flats={flats} />}
          {(inst === 'acoustic' || inst === 'electric') && <Guitar key={inst} synth={synth} chords={chords} electric={inst === 'electric'} flats={flats} />}
          {inst === 'bass' && <Bass synth={synth} chords={chords} flats={flats} />}
          {inst === 'drums' && <Drums synth={synth} />}
        </>
      )}
    </div>
  )
}

// ------------------------------------------------------------------ chord strip
function ChordStrip({ chords, active, onPick, flats }: { chords: string[]; active: string; onPick: (c: string) => void; flats: boolean }) {
  return <div className="n-cstrip">{chords.map((c) => {
    const p = parse(c)
    return <button key={c} className={active === c ? 'on' : ''} onPointerDown={(e) => { e.preventDefault(); onPick(c) }}>
      <b>{display(c, flats)}</b><small>{p.root !== null ? SOLF[p.root] : ''}</small></button>
  })}</div>
}

// ------------------------------------------------------------------ piano
const KEYMAP = 'awsedftgyhujkolp;'.split('')
function Piano({ synth, chords, flats }: { synth: WorkletSynthesizer; chords: string[]; flats: boolean }) {
  const [oct, setOct] = useState(4)
  const [prog, setProg] = useState(GM.piano)
  const [down, setDown] = useState<Set<number>>(new Set())
  const [chord, setChord] = useState(chords[0] || '')
  const pointers = useRef(new Map<number, number>())
  const lo = 12 * (oct + 1) // C of the selected octave
  const span = window.innerWidth < 700 ? 12 : 17
  useEffect(() => { synth.programChange(0, prog) }, [prog])
  const on = (m: number) => { synth.noteOn(0, m, 100); setDown((d) => new Set(d).add(m)) }
  const off = (m: number) => { synth.noteOff(0, m); setDown((d) => { const n = new Set(d); n.delete(m); return n }) }
  useEffect(() => {
    const held = new Set<string>()
    const kd = (e: KeyboardEvent) => { const i = KEYMAP.indexOf(e.key); if (i < 0 || held.has(e.key) || (e.target as HTMLElement).tagName === 'INPUT') return; held.add(e.key); on(lo + i) }
    const ku = (e: KeyboardEvent) => { const i = KEYMAP.indexOf(e.key); if (i < 0) return; held.delete(e.key); off(lo + i) }
    addEventListener('keydown', kd); addEventListener('keyup', ku)
    return () => { removeEventListener('keydown', kd); removeEventListener('keyup', ku) }
  }, [lo])
  const keys = Array.from({ length: span }, (_, i) => lo + i)
  const whites = keys.filter((m) => ![1, 3, 6, 8, 10].includes(m % 12))
  const ww = 100 / whites.length
  const noteAt = (e: React.PointerEvent) => { const el = document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null; const m = el?.dataset.midi; return m ? +m : null }
  const pd = (e: React.PointerEvent) => { e.preventDefault(); (e.target as HTMLElement).releasePointerCapture?.(e.pointerId); const m = noteAt(e); if (m === null) return; pointers.current.set(e.pointerId, m); on(m) }
  const pm = (e: React.PointerEvent) => { if (!pointers.current.has(e.pointerId)) return; const m = noteAt(e), prev = pointers.current.get(e.pointerId)!; if (m === null || m === prev) return; off(prev); on(m); pointers.current.set(e.pointerId, m) }
  const pu = (e: React.PointerEvent) => { const m = pointers.current.get(e.pointerId); if (m !== undefined) off(m); pointers.current.delete(e.pointerId) }
  const pianoVs = useVariants(chord, 'piano')
  const [pPick] = useShapePick(chord, 'piano')
  const voiceNotes = (c: string, v?: number[]) => {
    const ch = parse(c)
    if (ch.root === null) return [] as number[]
    if (v && v.length) { const sh = 12 * (oct - 3); return v.map((n) => n + sh) } // chosen inversion, moved to the selected octave
    const base = 12 * (oct + 1) + ch.root
    return pitchClasses(ch).map((pc) => base + ((pc - ch.root! + 12) % 12))
  }
  const playChord = (c: string, v?: number[]) => {
    setChord(c)
    const ch = parse(c)
    if (ch.root === null) return
    const notes = voiceNotes(c, v ?? (c === chord ? (pianoVs[Math.min(pPick, pianoVs.length - 1)] as any)?.notes : undefined))
    const bass = (ch.bass ?? ch.root) + 12 * oct
    ;[bass, ...notes].forEach((n, k) => setTimeout(() => pluck(synth, 0, n, k ? 84 : 92, 2600), k * 8))
    setDown(new Set(notes))
  }
  useEffect(() => { if (chord && pianoVs.length) { const v = pianoVs[Math.min(pPick, pianoVs.length - 1)]; setDown(new Set(voiceNotes(chord, (v as any).notes))) } }, [pPick, chord, pianoVs.length])
  return (
    <div className="card">
      <div className="row wrap">
        <button onClick={() => setOct(Math.max(1, oct - 1))}>◀ {t('Octave')}</button><b>C{oct}</b><button onClick={() => setOct(Math.min(6, oct + 1))}>{t('Octave')} ▶</button>
        <select value={prog} onChange={(e) => setProg(+e.target.value)}>
          <option value={GM.piano}>{t('Grand piano')}</option><option value={GM.epiano}>{t('Electric piano')}</option><option value={GM.organ}>{t('Organ')}</option><option value={GM.strings}>{t('Strings')}</option><option value={GM.pad}>{t('Pad')}</option>
        </select>
        <span className="muted small">{t('Computer keys: A W S E D F T G Y H U J K')}</span>
      </div>
      <ChordStrip chords={chords} active={chord} onPick={playChord} flats={flats} />
      {chord && <div style={{ margin: '8px 0' }}><ShapesChart chords={[chord]} inst="piano" flats={flats} /><button className="n-btn" style={{ marginTop: 6 }} onClick={() => playChord(chord)}>▶ {t('Play this voicing')}</button></div>}
      <div className="touch-piano" onPointerDown={pd} onPointerMove={pm} onPointerUp={pu} onPointerCancel={pu} onPointerLeave={pu}>
        {whites.map((m, i) => <div key={m} data-midi={m} className={'tw' + (down.has(m) ? ' down' : '')} style={{ left: `${i * ww}%`, width: `${ww}%` }}>{(down.has(m) || m % 12 === 0) && <span>{noteName(m, flats).replace(down.has(m) ? /\d/ : /$^/, '')}</span>}</div>)}
        {keys.filter((m) => [1, 3, 6, 8, 10].includes(m % 12)).map((m) => {
          const i = whites.indexOf(m - 1)
          return <div key={m} data-midi={m} className={'tb' + (down.has(m) ? ' down' : '')} style={{ left: `${(i + 1) * ww - ww * 0.3}%`, width: `${ww * 0.6}%` }} />
        })}
      </div>
    </div>
  )
}

// ------------------------------------------------------------------ guitar
function Guitar({ synth, chords, electric, flats }: { synth: WorkletSynthesizer; chords: string[]; electric: boolean; flats: boolean }) {
  const [chord, setChord] = useState(chords[0] || 'C')
  const [tone, setTone] = useState(electric ? GM.overdrive : GM.acoustic)
  const [power, setPower] = useState(false)
  const [mute, setMute] = useState(false)
  const [hit, setHit] = useState<number | null>(null)
  const lastString = useRef(new Map<number, number>())
  const ch = 1
  useEffect(() => { synth.programChange(ch, tone) }, [tone])
  useEffect(() => { if (!chords.includes(chord)) setChord(chords[0]) }, [chords])
  const gVs = useVariants(chord, 'guitar')
  const [gPick] = useShapePick(chord, 'guitar')
  const frets = useMemo(() => {
    const c = parse(chord)
    if (c.root === null) return GUITAR.map(() => null)
    if (power) { const r = GUITAR.findIndex((o) => [0, 1, 2, 3, 4, 5, 6, 7].some((f) => (o + f) % 12 === c.root) ); const f0 = [...Array(12).keys()].find((f) => (GUITAR[r] + f) % 12 === c.root)!; return GUITAR.map((_, i) => (i === r ? f0 : i === r + 1 || i === r + 2 ? f0 + 2 : null)) }
    const v = gVs[Math.min(gPick, gVs.length - 1)]
    if (v && v.kind === 'guitar') return v.frets
    return voicing(pitchClasses(c), c.bass ?? c.root, GUITAR)
  }, [chord, power, gVs, gPick])
  const pitch = (i: number) => (frets[i] === null ? null : GUITAR[i] + (frets[i] as number))
  const ring = mute ? 160 : electric ? 2200 : 2600
  const playString = (i: number, vel = 96) => { const p = pitch(i); if (p === null) return; pluck(synth, ch, p, vel, ring); setHit(i); setTimeout(() => setHit(null), 120) }
  const strum = (down: boolean) => {
    const order = down ? [0, 1, 2, 3, 4, 5] : [5, 4, 3, 2, 1, 0]
    order.forEach((i, k) => setTimeout(() => playString(i, down ? 100 - k * 3 : 85), k * 14))
  }
  const stringAt = (e: React.PointerEvent) => { const el = document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null; const s = el?.closest('[data-str]') as HTMLElement | null; return s ? +s.dataset.str! : null }
  const pd = (e: React.PointerEvent) => { e.preventDefault(); (e.target as HTMLElement).releasePointerCapture?.(e.pointerId); const s = stringAt(e); if (s === null) return; lastString.current.set(e.pointerId, s); playString(s) }
  const pm = (e: React.PointerEvent) => { if (!lastString.current.has(e.pointerId)) return; const s = stringAt(e), prev = lastString.current.get(e.pointerId)!; if (s === null || s === prev) return; const dir = s > prev ? 1 : -1; for (let i = prev + dir; dir > 0 ? i <= s : i >= s; i += dir) playString(i, 92); lastString.current.set(e.pointerId, s) }
  const pu = (e: React.PointerEvent) => { lastString.current.delete(e.pointerId) }
  return (
    <div className="card">
      <div className="row wrap">
        <select value={tone} onChange={(e) => setTone(+e.target.value)}>
          {electric ? <><option value={GM.clean}>{t('Clean')}</option><option value={GM.overdrive}>{t('Overdrive')}</option><option value={GM.distortion}>{t('Distortion')}</option><option value={GM.muted}>{t('Muted')}</option></>
            : <><option value={GM.acoustic}>{t('Steel strings')}</option><option value={GM.nylon}>{t('Nylon strings')}</option></>}
        </select>
        {electric && <label className="chk"><input type="checkbox" checked={power} onChange={(e) => setPower(e.target.checked)} /> {t('Power chords')}</label>}
        <label className="chk"><input type="checkbox" checked={mute} onChange={(e) => setMute(e.target.checked)} /> {t('Palm mute')}</label>
        <span className="muted small">{t('Pick a chord, then swipe across the strings or tap one string')}</span>
      </div>
      <ChordStrip chords={chords} active={chord} onPick={(c) => setChord(c)} flats={flats} />
      {!power && <div style={{ margin: '8px 0' }}><ShapesChart chords={[chord]} inst="guitar" flats={flats} /></div>}
      <div className="strum-area">
        <div className="strings" onPointerDown={pd} onPointerMove={pm} onPointerUp={pu} onPointerCancel={pu} onPointerLeave={pu}>
          {[5, 4, 3, 2, 1, 0].map((i) => (
            <div key={i} data-str={i} className={'gstr' + (hit === i ? ' hit' : '') + (frets[i] === null ? ' x' : '')}>
              <span className="gnote">{frets[i] === null ? '×' : noteName(pitch(i)!, flats).replace(/\d/, '')}</span>
              <i style={{ height: 1 + (i < 3 ? (3 - i) : 0) }} />
              <span className="gfret">{frets[i] === null ? '' : frets[i] === 0 ? '○' : frets[i]}</span>
            </div>
          ))}
        </div>
        <div className="strum-btns">
          <button onPointerDown={(e) => { e.preventDefault(); strum(true) }}>↓ {t('Strum')}</button>
          <button onPointerDown={(e) => { e.preventDefault(); strum(false) }}>↑ {t('Strum')}</button>
        </div>
      </div>
    </div>
  )
}

// ------------------------------------------------------------------ bass
function Bass({ synth, chords, flats }: { synth: WorkletSynthesizer; chords: string[]; flats: boolean }) {
  const [chord, setChord] = useState(chords[0] || 'C')
  const [tone, setTone] = useState(GM.bassFinger)
  const [hit, setHit] = useState('')
  const ch = 2, FRETS = 13
  useEffect(() => { synth.programChange(ch, tone) }, [tone])
  const c = parse(chord)
  const bVs = useVariants(chord, 'bass')
  const [bPick] = useShapePick(chord, 'bass')
  const bSel = bVs[Math.min(bPick, bVs.length - 1)]
  const tones = c.root === null ? [] : pitchClasses(c)
  const play = (s: number, f: number) => { pluck(synth, ch, BASS[s] + f, 105, 1400); setHit(`${s}:${f}`); setTimeout(() => setHit(''), 150) }
  return (
    <div className="card">
      <div className="row wrap">
        <select value={tone} onChange={(e) => setTone(+e.target.value)}><option value={GM.bassFinger}>{t('Finger bass')}</option><option value={GM.bassPick}>{t('Pick bass')}</option><option value={36}>{t('Slap bass')}</option><option value={38}>{t('Synth bass')}</option></select>
        <span className="muted small">{t('Highlighted = notes of the chosen chord (root in orange)')}</span>
      </div>
      <ChordStrip chords={chords} active={chord} onPick={(x) => { setChord(x); const p = parse(x); if (p.root !== null) { const v = bVs[Math.min(bPick, bVs.length - 1)]; if (v && v.kind === 'bass' && x === chord) play(v.string, v.fret); else play(0, (p.root - 4 + 12) % 12) } }} flats={flats} />
      <div style={{ margin: '8px 0' }}><ShapesChart chords={[chord]} inst="bass" flats={flats} /></div>
      <div className="bass-board">
        {[3, 2, 1, 0].map((s) => (
          <div key={s} className="brow">
            {Array.from({ length: FRETS }, (_, f) => {
              const pc = (BASS[s] + f) % 12
              const cls = c.root === pc ? ' root' : tones.includes(pc) ? ' tone' : ''
              const chosen = bSel && bSel.kind === 'bass' && bSel.string === s && bSel.fret === f
              return <button key={f} className={'bfret' + cls + (chosen ? ' chosen' : '') + (hit === `${s}:${f}` ? ' hit' : '') + (f === 0 ? ' open' : '')} onPointerDown={(e) => { e.preventDefault(); play(s, f) }}>{noteName(BASS[s] + f, flats).replace(/\d/, '')}</button>
            })}
          </div>
        ))}
        <div className="brow marks">{Array.from({ length: FRETS }, (_, f) => <span key={f}>{[3, 5, 7, 9].includes(f) ? '•' : f === 12 ? '••' : ''}</span>)}</div>
      </div>
    </div>
  )
}

// ------------------------------------------------------------------ drums
const PADS: [number, string, string][] = [[49, 'Crash', 'q'], [51, 'Ride', 'w'], [46, 'Open hat', 'e'], [42, 'Closed hat', 'r'],
  [50, 'High tom', 'a'], [47, 'Mid tom', 's'], [45, 'Floor tom', 'd'], [39, 'Clap', 'f'], [36, 'Kick', ' '], [38, 'Snare', 'j'], [37, 'Rim', 'k'], [54, 'Tambourine', 'l']]
const GROOVES: Record<string, number[][]> = {
  // 16 steps: [kick, snare, hat]
  Rock: [[36, 42], [42], [42], [42], [38, 42], [42], [36, 42], [42], [36, 42], [42], [42], [42], [38, 42], [42], [42], [42]],
  Pop: [[36, 42], [], [42], [36], [38, 42], [], [42], [], [36, 42], [], [36, 42], [], [38, 42], [], [42], [42]],
  Maqsoum: [[36], [], [38], [], [], [], [38], [], [36], [], [38], [], [], [], [], []],
  Ballad: [[36, 42], [], [42], [], [37, 42], [], [42], [], [36, 42], [], [42], [36], [37, 42], [], [42], []],
}
function Drums({ synth }: { synth: WorkletSynthesizer }) {
  const [lit, setLit] = useState<number | null>(null)
  const [groove, setGroove] = useState('')
  const [bpm, setBpm] = useState(96)
  const step = useRef(0)
  const hitPad = (n: number, vel = 110) => { synth.noteOn(DRUM_CH, n, vel); setTimeout(() => synth.noteOff(DRUM_CH, n), 300); setLit(n); setTimeout(() => setLit((l) => (l === n ? null : l)), 120) }
  useEffect(() => {
    const kd = (e: KeyboardEvent) => { if (e.repeat || (e.target as HTMLElement).tagName === 'INPUT') return; const p = PADS.find((x) => x[2] === e.key); if (p) { e.preventDefault(); hitPad(p[0]) } }
    addEventListener('keydown', kd); return () => removeEventListener('keydown', kd)
  }, [])
  useEffect(() => {
    if (!groove) return
    step.current = 0
    const id = setInterval(() => { for (const n of GROOVES[groove][step.current % 16]) { synth.noteOn(DRUM_CH, n, n === 42 ? 70 : 100); setTimeout(() => synth.noteOff(DRUM_CH, n), 200) } step.current++ }, 60000 / bpm / 4)
    return () => clearInterval(id)
  }, [groove, bpm])
  return (
    <div className="card">
      <div className="row wrap">
        <label>{t('Groove')} <select value={groove} onChange={(e) => setGroove(e.target.value)}><option value="">{t('Off')}</option>{Object.keys(GROOVES).map((g) => <option key={g} value={g}>{t(g)}</option>)}</select></label>
        <label>BPM <input type="number" min={50} max={220} value={bpm} onChange={(e) => setBpm(+e.target.value || 96)} style={{ width: 70 }} /></label>
        <span className="muted small">{t('Play over the groove, or use the keys Q W E R / A S D F / Space J K L')}</span>
      </div>
      <div className="drum-pads">
        {PADS.map(([n, name, k]) => (
          <button key={n} className={'pad pad-' + n + (lit === n ? ' lit' : '')} onPointerDown={(e) => { e.preventDefault(); const r = (e.currentTarget as HTMLElement).getBoundingClientRect(); const v = Math.round(70 + 57 * (1 - Math.abs((e.clientY - r.top) / r.height - 0.5) * 2)); hitPad(n, v) }}>
            <b>{t(name)}</b><small>{k === ' ' ? 'Space' : k.toUpperCase()}</small>
          </button>
        ))}
      </div>
    </div>
  )
}
