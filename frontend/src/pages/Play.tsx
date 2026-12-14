// Play tab: choose an instrument → choose a sound (with ▶ demos) → the instrument opens sideways (landscape).
import { useEffect, useMemo, useRef, useState } from 'react'
import { ScreenOrientation } from '@capacitor/screen-orientation'
import { getAnalysis, listSongs, SongRow } from '../api'
import { display, FLATS, noteName, parse, pitchClasses, SHARPS } from '../chords'
import { t } from '../i18n'
import { getSynth } from '../audio/synth'
import { audio, hitPad, padUrl, Pitched, preload } from '../audio/sampler'
import {
  DRUM_GROOVES, DRUM_KITS, drumPads, Groove, GUITAR_SOUNDS, GuitarKind, Pad, PERC_EXTRA, PERC_GROOVES, PERC_SETS, percPads, PIANO_SOUNDS,
  PlayInst, SoundOpt, CAJON_SETS, cajonPads, TABLA_EXTRA, TABLA_GROOVES, TABLA_SETS, tablaPads,
} from '../audio/sounds'
import { useVariants } from '../components/Shapes'
import { useSettings } from '../store'
import { useClick } from './Metronome'
import { isFlatKey } from './Sing'
import { I, InstIcon } from '../ui/icons'
import { GuitarBox } from '../ui/diagrams'
import type { WorkletSynthesizer } from 'spessasynth_lib'

const go = (h: string) => { location.hash = h }
const INSTS: { id: PlayInst; name: string; desc: string; icon: 'piano' | 'guitar' | 'drums' | 'percussion' | 'tabla' | 'cajon' }[] = [
  { id: 'piano', name: 'Piano', desc: 'Grand piano, all chords', icon: 'piano' },
  { id: 'guitar', name: 'Guitar', desc: 'Acoustic, electric and bass', icon: 'guitar' },
  { id: 'drums', name: 'Drums', desc: 'Room kit, 12 pads', icon: 'drums' },
  { id: 'percussion', name: 'Percussion', desc: 'Bongos and congas, or cajon', icon: 'percussion' },
  { id: 'cajon', name: 'Cajon', desc: 'Bass, slap and tone', icon: 'cajon' },
  { id: 'tabla', name: 'Tabla (Darbuka)', desc: 'Egyptian tabla, Arabic rhythms', icon: 'tabla' },
]

// ------------------------------------------------------------------ helpers
function guitarKindOf(id: string): GuitarKind {
  return (Object.keys(GUITAR_SOUNDS) as GuitarKind[]).find((k) => GUITAR_SOUNDS[k].some((o) => o.id === id)) || 'acoustic'
}
function soundsFor(inst: PlayInst, kind: GuitarKind): SoundOpt[] {
  if (inst === 'piano') return PIANO_SOUNDS
  if (inst === 'guitar') return GUITAR_SOUNDS[kind]
  if (inst === 'drums') return DRUM_KITS
  if (inst === 'percussion') return PERC_SETS
  if (inst === 'cajon') return CAJON_SETS
  return TABLA_SETS
}
const soundName = (inst: PlayInst, id: string) => [...PIANO_SOUNDS, ...GUITAR_SOUNDS.acoustic, ...GUITAR_SOUNDS.electric, ...GUITAR_SOUNDS.bass, ...DRUM_KITS, ...(inst === 'percussion' ? PERC_SETS : inst === 'cajon' ? CAJON_SETS : TABLA_SETS)].find((o) => o.id === id)?.name || id
function padsFor(inst: PlayInst, set: string): Pad[] {
  return inst === 'drums' ? drumPads(set) : inst === 'percussion' ? percPads(set) : inst === 'cajon' ? cajonPads(set) : tablaPads(set)
}
const groovesFor = (inst: PlayInst) => (inst === 'drums' ? DRUM_GROOVES : inst === 'percussion' || inst === 'cajon' ? PERC_GROOVES : TABLA_GROOVES)

const SOUND_ICON: Record<string, (p: any) => JSX.Element> = {
  piano: (p) => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinejoin="round" {...p}><rect x="3" y="5" width="18" height="14" rx="2" /><path d="M8 5v14M12 5v14M16 5v14" /><path d="M6.5 5v8M10.5 5v0M14 5v8M18 5v8" strokeWidth={3} /></svg>,
  keyboard: (p) => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9} {...p}><rect x="2.5" y="7" width="19" height="10" rx="2" /><path d="M6 11h.01M9 11h.01M12 11h.01M15 11h.01M18 11h.01M8 14h8" strokeLinecap="round" /></svg>,
  church: (p) => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinejoin="round" {...p}><path d="M12 2v5M10 4h4M5 21v-8l7-6 7 6v8z" /><path d="M10 21v-4h4v4" /></svg>,
  violin: (p) => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" {...p}><path d="M14 4l6 6M17 3l4 4" /><path d="M15 9l-5 5" /><path d="M9 10c-3 0-6 3-5 7 1 3 4 4 7 3 2-1 2-3 4-4 2-1 2-4-1-6-2-1-3 0-5 0z" /></svg>,
  users: (p) => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9} {...p}><circle cx="8" cy="8" r="3" /><circle cx="16" cy="8" r="3" /><circle cx="12" cy="15" r="3" /><path d="M3 21c1-3 3-4 5-4M21 21c-1-3-3-4-5-4" /></svg>,
  wave: (p) => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" {...p}><path d="M2 12c2-6 4-6 6 0s4 6 6 0 4-6 6 0" /></svg>,
  guitar: (p) => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" {...p}><path d="M14 10l6-6M18 2l4 4" /><path d="M11 9c-2-2-6-1-7 2-1 2 0 3-1 5s1 5 4 5 4-2 5-3 4-1 4-4c0-2-2-2-3-3s-1-1-2-2z" /><circle cx="9.5" cy="14.5" r="1.5" /></svg>,
  bass: (p) => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" {...p}><path d="M13 11l8-8M19 1l4 4" /><path d="M10 10c-2-2-5-1-6 1-1 1 0 3-1 4s0 5 3 6 5 0 6-2 3-2 3-4-1-2-2-3-1-1-3-2z" /></svg>,
  amp: (p) => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9} {...p}><rect x="3" y="4" width="18" height="16" rx="2" /><circle cx="12" cy="13" r="4" /><path d="M7 7h.01M10 7h.01" strokeLinecap="round" /></svg>,
  sparkles: (p) => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinejoin="round" {...p}><path d="M12 3l2 6 6 2-6 2-2 6-2-6-6-2 6-2z" /><path d="M19 3v4M17 5h4" strokeLinecap="round" /></svg>,
  music: (p) => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9} {...p}><path d="M9 18V5l11-2v13" /><circle cx="6" cy="18" r="3" /><circle cx="17" cy="16" r="3" /></svg>,
  home: (p) => <I.home {...p} />,
  bolt: (p) => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinejoin="round" {...p}><path d="M13 2L4 14h7l-1 8 9-12h-7z" /></svg>,
  cpu: (p) => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9} {...p}><rect x="6" y="6" width="12" height="12" rx="2" /><rect x="9.5" y="9.5" width="5" height="5" /><path d="M9 2v3M15 2v3M9 19v3M15 19v3M2 9h3M2 15h3M19 9h3M19 15h3" /></svg>,
  moon: (p) => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinejoin="round" {...p}><path d="M20 14A8 8 0 1 1 10 4a6 6 0 0 0 10 10z" /></svg>,
  brush: (p) => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" {...p}><path d="M14 4l6 6-8 8-6-6z" /><path d="M6 12c-2 0-3 2-3 4s-1 3-1 4c3 0 7 0 8-3" /></svg>,
  hand: (p) => <I.hand {...p} />,
  sliders: (p) => <I.mix {...p} />,
  drum: (p) => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinejoin="round" {...p}><ellipse cx="12" cy="6" rx="8" ry="3" /><path d="M4 6c0 5 4 8 6 9l-1 6h6l-1-6c2-1 6-4 6-9" /></svg>,
}

/** turn the phone sideways and hide the bottom bar while an instrument is open */
function useLandscape() {
  useEffect(() => {
    document.body.classList.add('n-hidenav', 'pl-land')
    ScreenOrientation.lock({ orientation: 'landscape' }).catch(() => {})
    return () => {
      document.body.classList.remove('n-hidenav', 'pl-land')
      ScreenOrientation.unlock().catch(() => {})
    }
  }, [])
}

/** schedule a groove on the audio clock; calls onStep for the lights */
function startGroove(pads: Pad[], groove: Groove, bpm: () => number, onStep?: (keys: string[]) => void, bars = 0) {
  const c = audio(), n = groove.steps.length, triplet = n === 12
  const byKey = (k: string) => pads.find((p) => p.key === k)
  preload(pads.map(padUrl))
  let step = 0, next = c.currentTime + 0.08
  const id = window.setInterval(() => {
    while (next < c.currentTime + 0.12) {
      if (bars && step >= n * bars) { clearInterval(id); return }
      const keys: string[] = []
      for (const raw of groove.steps[step % n]) {
        const soft = raw.startsWith('~'), k = soft ? raw.slice(1) : raw, p = byKey(k)
        if (!p) continue
        hitPad(p, (soft ? 0.45 : 0.95) * (step % (triplet ? 6 : 4) === 0 ? 1 : 0.85), next)
        keys.push(k)
      }
      if (onStep && keys.length) { const d = Math.max(0, (next - c.currentTime) * 1000); setTimeout(() => onStep(keys), d) }
      next += 60 / bpm() / (triplet ? 3 : 4); step++
    }
  }, 25)
  return () => clearInterval(id)
}

// ------------------------------------------------------------------ page router
export function PlayPage({ inst, sound }: { inst?: string; sound?: string }) {
  const known = INSTS.some((x) => x.id === inst)
  if (!inst || !known) return <PlayHome />
  const i = inst as PlayInst
  if (i === 'percussion' && !sound) return <PercChoice />
  const ok = soundsFor(i, guitarKindOf(sound || '')).some((o) => o.id === sound)
  if (!sound || !ok) return <OpenDefault inst={i} />
  if (i === 'piano') return <PianoPlay sound={sound} />
  if (i === 'guitar') return <GuitarPlay sound={sound} />
  return <PadsPlay key={i + sound} inst={i} set={sound} />
}

/** each instrument has one sound now: open it straight away (guitar remembers acoustic / electric / bass) */
function OpenDefault({ inst }: { inst: PlayInst }) {
  const s = useSettings()
  useEffect(() => {
    const saved = s.playSound?.guitar || ''
    const id = inst === 'piano' ? 'grand' : inst === 'drums' ? 'kit-room' : inst === 'percussion' ? 'real' : inst === 'cajon' ? 'CJ1' : inst === 'tabla' ? 'TB1'
      : ['S1', 'X2', 'F4'].includes(saved) ? saved : s.instrument === 'bass' ? 'F4' : 'S1'
    location.replace('#/play/' + inst + '/' + id)
  }, [inst])
  return null
}

/** Percussion asks first: bongos and congas, or cajon */
function PercChoice() {
  return (
    <div className="n-page pl-home">
      <div className="n-top"><button className="n-iconbtn" onClick={() => go('#/play')} aria-label={t('Back')}><I.back /></button><h1>{t('Percussion')}</h1></div>
      <p className="muted" style={{ margin: '0 0 12px' }}>{t('What do you want to play?')}</p>
      <div className="pl-cards">
        <button className="pl-card" onClick={() => go('#/play/percussion/real')}><InstIcon inst="percussion" size={64} /><span><b>{t('Bongos and congas')}</b><small>{t('With tambourine and shaker')}</small></span></button>
        <button className="pl-card" onClick={() => go('#/play/cajon/CJ1')}><InstIcon inst="cajon" size={64} /><span><b>{t('Cajon')}</b><small>{t('Bass, slap and tone')}</small></span></button>
      </div>
    </div>
  )
}

function PlayHome() {
  const fav = useSettings((s) => s.instrument)
  return (
    <div className="n-page pl-home">
      <div className="n-top"><h1>{t('Play')}</h1></div>
      <p className="muted" style={{ margin: '0 0 12px' }}>{t('Pick an instrument. It opens sideways so you have room to play.')}</p>
      <div className="pl-cards">
        {INSTS.filter((x) => x.id !== 'cajon').map((x) => (
          <button key={x.id} className={'pl-card' + (x.id === 'tabla' ? ' wide' : '')} onClick={() => go('#/play/' + x.id)}>
            <InstIcon inst={x.icon} size={x.id === 'tabla' ? 58 : 64} />
            <span><b>{t(x.name)}{(fav === x.id || (fav === 'bass' && x.id === 'guitar')) && <I.star className="pl-fav" />}</b><small>{t(x.desc)}</small></span>
          </button>
        ))}
      </div>
    </div>
  )
}

// ------------------------------------------------------------------ shared top bar pieces
function TopBack() { return <button className="pl-tb-back" aria-label={t('Back')} onClick={() => go(/^#\/play\/(percussion|cajon)\//.test(location.hash) ? '#/play/percussion' : '#/play')}><I.back /></button> }
function GuitarKindSwitch({ kind }: { kind: GuitarKind }) {
  const s = useSettings()
  return <select className="pl-sel" value={kind} aria-label={t('Guitar')} onChange={(e) => { const id = GUITAR_SOUNDS[e.target.value as GuitarKind][0].id; s.set({ playSound: { ...(s.playSound || {}), guitar: id } }); location.replace('#/play/guitar/' + id) }}>
    {(['acoustic', 'electric', 'bass'] as GuitarKind[]).map((k) => <option key={k} value={k}>{t(GUITAR_SOUNDS[k][0].name)}</option>)}
  </select>
}

/** Metronome inside an instrument: on / off and the speed (Dry wood click) */
function MetroCtl() {
  const [bpm, setBpm] = useState(() => { try { return JSON.parse(localStorage.getItem('chordlab.metronome') || '{}').bpm || 96 } catch { return 96 } })
  const [beat, setBeat] = useState(-1)
  const clk = useClick(setBeat)
  const set = (b: number) => { const v = Math.max(30, Math.min(300, b)); setBpm(v); clk.setBpm(v); try { localStorage.setItem('chordlab.metronome', JSON.stringify({ bpm: v })) } catch { /* private */ } }
  const taps = useRef<number[]>([])
  const tap = () => {
    const now = performance.now()
    if (taps.current.length && now - taps.current[taps.current.length - 1] > 2500) taps.current = []
    taps.current.push(now)
    if (taps.current.length >= 2) { const d = taps.current.slice(-6), gaps = d.slice(1).map((x, i) => x - d[i]); set(Math.round(60000 / (gaps.reduce((a, b) => a + b, 0) / gaps.length))) }
  }
  return <>
    <span className={'pl-metro' + (clk.on ? ' on' : '')}>
      <button className="mt" onClick={() => (clk.on ? clk.stop() : clk.start(bpm))} aria-label={clk.on ? t('Metronome on') : t('Metronome off')}><I.metronome /><i className={'pl-beat' + (beat === 0 ? ' acc' : beat > 0 ? ' on' : '')} /></button>
      <button onClick={() => set(bpm - 2)} aria-label="−">−</button><b>{bpm}</b><button onClick={() => set(bpm + 2)} aria-label="+">+</button>
      <button className="tap" onPointerDown={(e) => { e.preventDefault(); tap() }}>{t('Tap')}</button>
    </span>
  </>
}

// ------------------------------------------------------------------ keys and scales
const SCALES: { id: string; name: string; steps: number[]; q: string[] }[] = [
  { id: 'major', name: 'Major', steps: [0, 2, 4, 5, 7, 9, 11], q: ['', 'm', 'm', '', '', 'm', 'dim'] },
  { id: 'minor', name: 'Minor', steps: [0, 2, 3, 5, 7, 8, 10], q: ['m', 'dim', '', 'm', 'm', '', ''] },
  { id: 'nahawand', name: 'Nahawand', steps: [0, 2, 3, 5, 7, 8, 11], q: ['m', 'dim', 'aug', 'm', '', '', 'dim'] },
  { id: 'hijaz', name: 'Hijaz', steps: [0, 1, 4, 5, 7, 8, 10], q: ['', '', 'dim', 'm', 'dim', '', 'm'] },
  { id: 'kurd', name: 'Kurd', steps: [0, 1, 3, 5, 7, 8, 10], q: ['m', '', '', 'm', 'dim', '', 'm'] },
  { id: 'ajam', name: 'Ajam', steps: [0, 2, 4, 5, 7, 9, 11], q: ['', 'm', 'm', '', '', 'm', 'dim'] },
]
function scaleChords(root: number, scale: string, flats: boolean) {
  const sc = SCALES.find((x) => x.id === scale) || SCALES[0], names = flats ? FLATS : SHARPS
  return sc.steps.map((st, i) => names[(root + st) % 12] + sc.q[i])
}
const QUALITIES = ['', 'm', '7', 'maj7', 'm7', 'sus2', 'sus4', 'add9', 'dim', 'aug', '6', '9']
type Mode = 'chords' | 'scale' | 'build' | 'song'

function useSongChords(songId: string, onKey: (root: number, minor: boolean) => void) {
  const [songs, setSongs] = useState<SongRow[]>([])
  const [chords, setChords] = useState<string[]>([])
  useEffect(() => { listSongs().then((l) => setSongs(l.filter((x) => x.state === 'done' || x.state === 'ready'))).catch(() => {}) }, [])
  useEffect(() => {
    if (!songId) { setChords([]); return }
    getAnalysis(songId).then((a) => {
      const seen: string[] = []
      for (const c of a.chords || []) if (c.label !== 'N' && !seen.includes(c.label)) seen.push(c.label)
      setChords(seen.slice(0, 14)); if (a.key) onKey(a.key.root, a.key.mode === 'minor')
    }).catch(() => setChords([]))
  }, [songId])
  return { songs, chords }
}

function KeyControls({ root, setRoot, scale, setScale, flats, showScale = true }: { root: number; setRoot: (n: number) => void; scale: string; setScale: (s: string) => void; flats: boolean; showScale?: boolean }) {
  return <>
    <select className="pl-sel" value={root} onChange={(e) => setRoot(+e.target.value)} aria-label={t('Key')}>{(flats ? FLATS : SHARPS).map((n, i) => <option key={i} value={i}>{display(n, flats)}</option>)}</select>
    {showScale && <select className="pl-sel" value={scale} onChange={(e) => setScale(e.target.value)} aria-label={t('Scale')}>{SCALES.map((x) => <option key={x.id} value={x.id}>{t(x.name)}</option>)}</select>}
  </>
}

function ChordRow({ chords, active, onPick, flats }: { chords: string[]; active: string; onPick: (c: string) => void; flats: boolean }) {
  return <div className="pl-chords">{chords.map((c) => <button key={c} className={active === c ? 'on' : ''} onPointerDown={(e) => { e.preventDefault(); onPick(c) }}>{display(c, flats)}</button>)}</div>
}

// ------------------------------------------------------------------ piano
const BLACK = [1, 3, 6, 8, 10]
function fingers(n: number, k: number) { if (n >= 4) return [1, 2, 3, 5]; return k === 1 ? [1, 2, 5] : [1, 3, 5] }
function MiniKeys({ notes, fing }: { notes: number[]; fing: number[] }) {
  const lo = Math.floor(Math.min(...notes) / 12) * 12, keys = Array.from({ length: 24 }, (_, i) => lo + i)
  const whites = keys.filter((m) => !BLACK.includes(m % 12)), ww = 100 / whites.length
  return <div className="pl-mini">
    {whites.map((m, i) => { const k = notes.indexOf(m); return <i key={m} className={'w' + (k >= 0 ? ' on' : '')} style={{ left: `${i * ww}%`, width: `${ww}%` }}>{k >= 0 && <b>{fing[k]}</b>}</i> })}
    {keys.filter((m) => BLACK.includes(m % 12)).map((m) => { const i = whites.indexOf(m - 1), k = notes.indexOf(m); return <i key={m} className={'b' + (k >= 0 ? ' on' : '')} style={{ left: `${(i + 1) * ww - ww * 0.32}%`, width: `${ww * 0.64}%` }}>{k >= 0 && <b>{fing[k]}</b>}</i> })}
  </div>
}

function PianoPlay({ sound }: { sound: string }) {
  useLandscape()
  const st = useSettings()
  const [synth, setSynth] = useState<WorkletSynthesizer | null>(null)
  const [err, setErr] = useState('')
  const root = 0
  const scale = 'major'
  const [sustain, setSustain] = useState(false)
  const [tr, setTr] = useState(0) // transpose: the keys you press sound this many semitones higher / lower
  const [down, setDown] = useState<Set<number>>(new Set())
  const [oct, setOct] = useState(3)
  const flats = st.flatsOverride === 'flats'
  const prog = PIANO_SOUNDS.find((o) => o.id === sound)?.prog ?? 0
  useEffect(() => { getSynth().then(({ synth }) => { synth.programChange(0, prog); setSynth(synth) }).catch((e) => setErr(String(e?.message || e))) }, [prog])
  useEffect(() => { synth?.controllerChange(0, 64 as any, sustain ? 127 : 0) }, [sustain, synth])
  useEffect(() => () => { synth?.controllerChange(0, 64 as any, 0) }, [synth])
  const scalePcs = useMemo(() => { const sc = SCALES.find((x) => x.id === scale)!; return sc.steps.map((x) => (root + x) % 12) }, [root, scale])
  const trRef = useRef(tr); trRef.current = tr
  const on = (m: number, v = 96) => { synth?.noteOn(0, m + trRef.current, v); setDown((d) => new Set(d).add(m)) }
  const off = (m: number) => { synth?.noteOff(0, m + trRef.current); setDown((d) => { const n = new Set(d); n.delete(m); return n }) }

  // the big keyboard (two octaves), multi-touch with glissando
  const lo = 12 * (oct + 1), keys = Array.from({ length: 25 }, (_, i) => lo + i)
  const whites = keys.filter((m) => !BLACK.includes(m % 12)), ww = 100 / whites.length
  const ptr = useRef(new Map<number, number>())
  const at = (e: React.PointerEvent) => { const el = document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null; const m = el?.closest('[data-m]') as HTMLElement | null; return m ? +m.dataset.m! : null }
  const pd = (e: React.PointerEvent) => { e.preventDefault(); (e.target as HTMLElement).releasePointerCapture?.(e.pointerId); const m = at(e); if (m === null) return; ptr.current.set(e.pointerId, m); on(m) }
  const pm = (e: React.PointerEvent) => { if (!ptr.current.has(e.pointerId)) return; const m = at(e), p = ptr.current.get(e.pointerId)!; if (m === null || m === p) return; off(p); on(m); ptr.current.set(e.pointerId, m) }
  const pu = (e: React.PointerEvent) => { const m = ptr.current.get(e.pointerId); if (m !== undefined) off(m); ptr.current.delete(e.pointerId) }
  const hl = (m: number) => scalePcs.includes(m % 12)
  const isRoot = (m: number) => m % 12 === root
  const names = flats ? FLATS : SHARPS
  // the chords of the key (major, minor, dim…): tap one = play it and light its keys on the piano
  const chords = scaleChords(root, scale, flats)
  const [chord, setChord] = useState('')
  const voice = (c: string, base: number) => {
    const p = parse(c); if (p.root === null) return []
    const pcs = pitchClasses(p), r0 = base + ((p.root - base % 12 + 12) % 12)
    const ms: number[] = [r0]
    for (const pc of pcs.filter((x) => x !== p.root)) { let m = ms[ms.length - 1] + 1; while (m % 12 !== pc) m++; ms.push(m) }
    return ms
  }
  const chordKeys = useMemo(() => (chord ? voice(chord, lo) : []), [chord, lo])
  const [slide, setSlide] = useState('')
  const moveOct = (d: number) => { const n = Math.max(1, Math.min(6, oct + d)); if (n === oct) return; setSlide(d > 0 ? 'r' : 'l'); setOct(n) }
  const playChord = (c: string) => {
    const ms = voice(c, lo); if (!ms.length) return
    ms.forEach((m) => { synth?.noteOn(0, m + trRef.current, 92); window.setTimeout(() => synth?.noteOff(0, m + trRef.current), 1400) })
    setChord(c)
  }
  // plain white / black keys: only the chord you tapped and your fingers light up
  const keyCls = (m: number) => down.has(m) ? ' down' : chordKeys.includes(m) ? ' ch' : ''

  return (
    <div className="pl-stage">
      <div className="pl-tb">
        <TopBack />
        <span className={'pl-metro' + (tr ? ' on' : '')} title={t('Transpose')}><span className="lbl">{t('Transpose')}</span><button onClick={() => setTr(Math.max(-12, tr - 1))} aria-label="−">−</button><b>{tr > 0 ? '+' + tr : tr}</b><button onClick={() => setTr(Math.min(12, tr + 1))} aria-label="+">+</button></span>
        <button className={'pl-tog pl-pill' + (sustain ? ' on' : '')} onClick={() => setSustain(!sustain)}>{t('Sustain')}</button>
        <MetroCtl />
      </div>
      {err && <p className="err">{err}</p>}
      <div className="pl-mid">
        <div className="pl-left">
          <div className="pl-all">{(['m', ''] as const).map((q) => <div key={q} className={'pl-allrow' + (q ? ' mi' : ' ma')}>
            {names.map((n) => { const c = n + q; return <button key={c} className={(chord === c ? 'on' : '') + ''} onPointerDown={(e) => { e.preventDefault(); playChord(c) }}>{display(c, flats)}</button> })}
          </div>)}
            {tr !== 0 && <em className="pl-trnote">{t('Sounds in {k}', { k: display(names[(root + tr + 120) % 12], flats) })}</em>}</div>
        </div>
      </div>
      <div className="pl-kbwrap">
        <button className="pl-oct" disabled={oct <= 1} onClick={() => moveOct(-1)} aria-label={t('Lower')}>‹<small>C{oct - 1}</small></button>
        <div key={oct} className={'pl-kb' + (slide ? ' sl-' + slide : '')} onPointerDown={pd} onPointerMove={pm} onPointerUp={pu} onPointerCancel={pu} onPointerLeave={pu}>
          {whites.map((m, i) => <div key={m} data-m={m} className={'w' + keyCls(m)} style={{ left: `${i * ww}%`, width: `${ww}%` }}><span>{m % 12 === 0 ? noteName(m, flats) : noteName(m, flats).replace(/\d/, '')}</span></div>)}
          {keys.filter((m) => BLACK.includes(m % 12)).map((m) => { const i = whites.indexOf(m - 1); return <div key={m} data-m={m} className={'b' + keyCls(m)} style={{ left: `${(i + 1) * ww - ww * 0.3}%`, width: `${ww * 0.6}%` }} /> })}
        </div>
        <button className="pl-oct" disabled={oct >= 6} onClick={() => moveOct(1)} aria-label={t('Higher')}>›<small>C{oct + 1}</small></button>
      </div>
    </div>
  )
}

// ------------------------------------------------------------------ guitar / bass
const TUNE: Record<GuitarKind, number[]> = { acoustic: [40, 45, 50, 55, 59, 64], electric: [40, 45, 50, 55, 59, 64], bass: [28, 33, 38, 43] }
function GuitarPlay({ sound }: { sound: string }) {
  useLandscape()
  const st = useSettings()
  const kind = guitarKindOf(sound)
  const opt = GUITAR_SOUNDS[kind].find((o) => o.id === sound) || GUITAR_SOUNDS[kind][0]
  const [inst, setInst] = useState<Pitched | null>(null)
  const [mode, setMode] = useState<'chords' | 'scale' | 'song'>('chords')
  const [root, setRoot] = useState(7)
  const [scale, setScale] = useState('major')
  const [chord, setChord] = useState('')
  const [pos, setPos] = useState(0)
  const [capo, setCapo] = useState(0)
  const [songId, setSongId] = useState('')
  const [hit, setHit] = useState('')
  const bass = kind === 'bass', tune = TUNE[kind], FR = 13
  const flats = st.flatsOverride === 'flats' || (st.flatsOverride !== 'sharps' && isFlatKey(root, scale !== 'major' && scale !== 'ajam'))
  const { songs, chords: songChords } = useSongChords(songId, (r, m) => { setRoot(r); setScale(m ? 'minor' : 'major') })
  useEffect(() => { let live = true, p: Pitched | null = null; new Pitched(opt.base, opt.fx).load().then((x) => { p = x; if (live) setInst(x); else x.dispose() }); return () => { live = false; p?.dispose() } }, [opt.base, opt.fx])
  const chordList = mode === 'song' ? songChords : scaleChords(root, scale, flats)
  const cur = chord && chordList.includes(chord) ? chord : chordList[0] || ''
  const gv = useVariants(cur, bass ? 'bass' : 'guitar', bass ? 0 : capo).slice(0, 3)
  const shape = gv[Math.min(pos, gv.length - 1)]
  const chordPcs = useMemo(() => { const c = parse(cur); return c.root === null ? [] : pitchClasses(c) }, [cur])
  const scalePcs = useMemo(() => { const sc = SCALES.find((x) => x.id === scale)!; return sc.steps.map((x) => (root + x) % 12) }, [root, scale])
  const base = (s: number) => tune[s] + (bass ? 0 : capo)
  const playNote = (s: number, f: number, v = 100) => { inst?.play(base(s) + f, v, bass ? 1.6 : 2.6); setHit(`${s}:${f}`); window.setTimeout(() => setHit((h) => (h === `${s}:${f}` ? '' : h)), 140) }
  const shapeFret = (s: number): number | null => !shape ? null : shape.kind === 'guitar' ? shape.frets[s] : shape.kind === 'bass' && shape.string === s ? shape.fret : null
  const strum = (downward: boolean) => {
    if (!shape || bass) return
    const order = downward ? [0, 1, 2, 3, 4, 5] : [5, 4, 3, 2, 1, 0]
    order.forEach((s, k) => { const f = shapeFret(s); if (f !== null) window.setTimeout(() => playNote(s, f, downward ? 104 - k * 3 : 88), k * 16) })
  }
  const pickChord = (c: string) => { setChord(c); setPos(0) }
  useEffect(() => { if (!shape || !inst) return; if (bass && shape.kind === 'bass') playNote(shape.string, shape.fret); else strum(true) }, [cur, pos, inst])
  // swipe strum area
  const last = useRef<number | null>(null)
  const sIdx = (e: React.PointerEvent) => { const el = document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null; const d = el?.closest('[data-s]') as HTMLElement | null; return d ? +d.dataset.s! : null }
  const spd = (e: React.PointerEvent) => { e.preventDefault(); (e.target as HTMLElement).releasePointerCapture?.(e.pointerId); const s = sIdx(e); last.current = s; if (s !== null) { const f = shapeFret(s); if (f !== null) playNote(s, f) } }
  const spm = (e: React.PointerEvent) => { if (last.current === null) return; const s = sIdx(e); if (s === null || s === last.current) return; const dir = s > last.current ? 1 : -1; for (let i = last.current + dir; dir > 0 ? i <= s : i >= s; i += dir) { const f = shapeFret(i); if (f !== null) playNote(i, f, 92) } last.current = s }
  const strings = [...tune.keys()].reverse() // high string on top
  return (
    <div className="pl-stage">
      <div className="pl-tb">
        <TopBack /><GuitarKindSwitch kind={kind} />
        <select className="pl-sel" value={mode} aria-label={t('Mode')} onChange={(e) => setMode(e.target.value as any)}>{([['chords', 'Chords'], ['scale', 'Scale'], ['song', 'My song']] as const).map(([k, l]) => <option key={k} value={k}>{t(l)}</option>)}</select>
        {mode !== 'song' && <KeyControls root={root} setRoot={setRoot} scale={scale} setScale={setScale} flats={flats} />}
        {!bass && <select className="pl-sel" value={capo} onChange={(e) => setCapo(+e.target.value)} aria-label={t('Capo')}>{[0, 1, 2, 3, 4, 5, 6, 7].map((c) => <option key={c} value={c}>{c ? t('Capo {n}', { n: c }) : t('No capo')}</option>)}</select>}
        <MetroCtl />
      </div>
      <div className="pl-mid">
        <div className="pl-left">
          {mode === 'song' && <select className="pl-sel wide" value={songId} onChange={(e) => setSongId(e.target.value)}><option value="">{t('Choose a song…')}</option>{songs.map((x) => <option key={x.id} value={x.id}>{x.title}</option>)}</select>}
          {mode !== 'scale' ? <ChordRow chords={chordList} active={cur} onPick={pickChord} flats={flats} />
            : <div className="pl-scale">{scalePcs.map((pc, i) => <span key={i} className={i === 0 ? 'r' : ''}>{display((flats ? FLATS : SHARPS)[pc], flats)}</span>)}</div>}
        </div>
        {mode !== 'scale' && cur && <div className="pl-pos">
          <div className="pl-now">{display(cur, flats)}</div>
          {shape && <div className="pl-poscard on">{shape.kind === 'guitar' ? <GuitarBox frets={shape.frets} width={44} /> : shape.kind === 'bass' ? <span className="pl-bpos">{t('String {s}, fret {f}', { s: 4 - shape.string, f: shape.fret })}</span> : null}</div>}
        </div>}
      </div>
      <div className="pl-neckwrap">
        <div className={'pl-neck' + (bass ? ' bass' : '')}>
          {strings.map((s) => (
            <div key={s} className="pl-str">
              {Array.from({ length: FR }, (_, f) => {
                const pc = (base(s) + f) % 12, sf = shapeFret(s)
                const inShape = mode !== 'scale' && sf === f
                const tone = mode === 'scale' ? scalePcs.includes(pc) : chordPcs.includes(pc)
                const r = mode === 'scale' ? pc === root : parse(cur).root === pc
                return <button key={f} className={'pl-fret' + (f === 0 ? ' open' : '') + (inShape ? ' shape' : tone ? (r ? ' root' : ' tone') : '') + (hit === `${s}:${f}` ? ' hit' : '')}
                  onPointerDown={(e) => { e.preventDefault(); playNote(s, f) }}>{(inShape || tone || f === 0) && <span>{noteName(base(s) + f, flats).replace(/\d/, '')}</span>}</button>
              })}
            </div>
          ))}
          <div className="pl-marks">{Array.from({ length: FR }, (_, f) => <span key={f}>{f === 0 ? (capo && !bass ? t('Capo') : '') : [3, 5, 7, 9].includes(f) ? '•' : f === 12 ? '••' : ''}</span>)}</div>
        </div>
        {!bass && <div className="pl-strum" onPointerDown={spd} onPointerMove={spm} onPointerUp={() => { last.current = null }} onPointerCancel={() => { last.current = null }}>
          {strings.map((s) => <div key={s} data-s={s} className="pl-sline"><i style={{ height: 1 + (s < 3 ? 3 - s : 0) }} /></div>)}
          <div className="pl-strumbtns"><button onPointerDown={(e) => { e.preventDefault(); strum(true) }}>↓</button><button onPointerDown={(e) => { e.preventDefault(); strum(false) }}>↑</button></div>
        </div>}
      </div>
    </div>
  )
}

// ------------------------------------------------------------------ pads: drums, percussion, tabla
const LKEY = (inst: string, set: string) => `chordlab.pads.${inst}.${set}`
function loadLayout(inst: PlayInst, set: string): Pad[] {
  const def = padsFor(inst, set)
  // a saved order is used only if it holds exactly today's pads (new or removed pads → default order)
  try { const v = JSON.parse(localStorage.getItem(LKEY(inst, set)) || 'null'); if (Array.isArray(v) && v.length === def.length && def.every((d) => v.some((x: Pad) => x.key === d.key && x.file === d.file))) return v } catch { /* ignore */ }
  return def
}
function PadsPlay({ inst, set }: { inst: PlayInst; set: string }) {
  useLandscape()
  const [pads, setPads] = useState<Pad[]>(() => loadLayout(inst, set))
  const [lit, setLit] = useState<Set<string>>(new Set())
  const [groove, setGroove] = useState('')
  const [bpm, setBpm] = useState(inst === 'tabla' ? 100 : 92)
  const [sounds, setSounds] = useState(false) // ✎ mode: change what a pad plays
  const [drag, setDrag] = useState<{ from: number; over: number | null } | null>(null)
  const [edit, setEdit] = useState<number | null>(null)
  const bpmRef = useRef(bpm); bpmRef.current = bpm
  const padsRef = useRef(pads); padsRef.current = pads
  const grooves = groovesFor(inst)
  useEffect(() => { preload(pads.map(padUrl)) }, [])
  useEffect(() => { try { localStorage.setItem(LKEY(inst, set), JSON.stringify(pads)) } catch { /* private */ } }, [pads])
  const flash = (keys: string[]) => {
    setLit((l) => { const n = new Set(l); keys.forEach((k) => n.add(k)); return n })
    window.setTimeout(() => setLit((l) => { const n = new Set(l); keys.forEach((k) => n.delete(k)); return n }), 110)
  }
  useEffect(() => {
    if (!groove) return
    const g = grooves.find((x) => x.id === groove)!
    return startGroove(padsRef.current, g, () => bpmRef.current, flash)
  }, [groove, pads])
  // Change order: press a pad and drag it — it follows the finger and swaps with the pad it is dropped on.
  // Listens on the whole window, so it works with Android touch (no pointer-capture problems).
  const [locked, setLocked] = useState(true) // pads can only be moved after unlocking (no accidental moves while playing)
  const lockedRef = useRef(true); lockedRef.current = locked
  const [saved, setSaved] = useState(false)
  const ghostOn = useRef(false) // only one pad can be lifted at a time
  // how many fingers are on the screen: a pad only lifts when it is the only finger (playing with several never moves pads)
  const fingers = useRef(0)
  useEffect(() => {
    const d = () => { fingers.current++ }, u = () => { fingers.current = Math.max(0, fingers.current - 1) }
    window.addEventListener('pointerdown', d, true); window.addEventListener('pointerup', u, true); window.addEventListener('pointercancel', u, true)
    return () => { window.removeEventListener('pointerdown', d, true); window.removeEventListener('pointerup', u, true); window.removeEventListener('pointercancel', u, true) }
  }, [])
  const [ghost, setGhost] = useState<{ x: number; y: number; w: number; h: number; label: string } | null>(null)
  const padAt = (x: number, y: number) => { const el = document.elementFromPoint(x, y) as HTMLElement | null; const d = el?.closest('[data-i]') as HTMLElement | null; return d ? +d.dataset.i! : null }
  // lift a pad and follow the finger until it is dropped on another pad
  const startDrag = (i: number, r: DOMRect, x0: number, y0: number, px: number, py: number, pid: number) => {
    const dx = x0 - r.left, dy = y0 - r.top
    let over: number | null = padAt(px, py)
    ghostOn.current = true
    setDrag({ from: i, over }); setGhost({ x: px - dx, y: py - dy, w: r.width, h: r.height, label: padsRef.current[i].label })
    navigator.vibrate?.(20)
    const mv = (ev: PointerEvent) => { if (ev.pointerId !== pid) return; ev.preventDefault(); setGhost((g) => g && { ...g, x: ev.clientX - dx, y: ev.clientY - dy }); const o = padAt(ev.clientX, ev.clientY); if (o !== over) { over = o; setDrag({ from: i, over: o }) } }
    const end = (ev: PointerEvent) => {
      if (ev.pointerId !== pid) return
      window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', end); window.removeEventListener('pointercancel', end)
      if (over !== null && over !== i) setPads((ps) => { const n = [...ps];[n[i], n[over!]] = [n[over!], n[i]]; return n })
      setDrag(null); setGhost(null); ghostOn.current = false
    }
    window.addEventListener('pointermove', mv, { passive: false }); window.addEventListener('pointerup', end); window.addEventListener('pointercancel', end)
  }
  const down = (i: number, e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest('.pl-pen')) return
    e.preventDefault()
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect(), x0 = e.clientX, y0 = e.clientY
    const pid = e.pointerId
    if (sounds) { startDrag(i, r, x0, y0, x0, y0, pid); return } // Change order mode: drag straight away
    // play the sound now; if the finger stays down ~0.4 s, the pad lifts and can be dragged anywhere
    const p = pads[i]
    hitPad(p, 0.55 + 0.45 * (1 - Math.abs((y0 - r.top) / r.height - 0.5) * 2)); flash([p.key])
    let px = x0, py = y0
    const track = (ev: PointerEvent) => { if (ev.pointerId === pid) { px = ev.clientX; py = ev.clientY } }
    const cancel = (ev?: PointerEvent) => { if (ev && ev.pointerId !== pid) return; clearTimeout(timer); window.removeEventListener('pointermove', track); window.removeEventListener('pointerup', cancel); window.removeEventListener('pointercancel', cancel) }
    const timer = window.setTimeout(() => { if (lockedRef.current || ghostOn.current || fingers.current > 1) { cancel(); return } cancel(); startDrag(i, r, x0, y0, px, py, pid) }, 400)
    window.addEventListener('pointermove', track); window.addEventListener('pointerup', cancel); window.addEventListener('pointercancel', cancel)
  }
  const choices = useMemo(() => {
    const base = padsFor(inst, set), extra = inst === 'percussion' ? PERC_EXTRA : inst === 'tabla' ? TABLA_EXTRA : []
    const seen = new Set<string>(), out: Pad[] = []
    for (const p of [...base, ...extra]) { const id = p.set + '/' + p.file + '/' + (p.gain ?? 1); if (!seen.has(id)) { seen.add(id); out.push(p) } }
    return out
  }, [inst, set])
  const title = inst === 'drums' ? 'Drums · Room' : inst === 'percussion' ? 'Percussion' : 'Tabla'
  return (
    <div className="pl-stage">
      <div className="pl-tb">
        <TopBack /><MetroCtl />
<span className="n-grow" />
        <span className={'pl-lockhint' + (locked && !saved ? ' off' : '')}>{saved ? t('Positions saved') : locked ? t('Unlock to switch pad positions') : t('Hold a pad and drag it to switch')}</span>
        {locked
          ? <button className="pl-pill pl-lock" onClick={() => setLocked(false)} aria-label={t('Unlock to switch pad positions')}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></svg></button>
          : <button className="pl-pill pl-done" onClick={() => { setLocked(true); setSaved(true); window.setTimeout(() => setSaved(false), 1500) }}><I.check />{t('Done')}</button>}

      </div>
      <div className={'pl-pads' + (pads.length <= 6 ? ' c3' : '') + (sounds ? ' arr' : '') + (drag ? ' dragging' : '')}>
        {pads.map((p, i) => (
          <button key={i} data-i={i} className={'pl-pad' + (lit.has(p.key) ? ' lit' : '') + (drag?.from === i ? ' drag' : '') + (drag && drag.over === i && drag.from !== i ? ' tgt' : '')}
            onPointerDown={(e) => down(i, e)}>
            <b>{t(p.label)}</b>
          </button>
        ))}
      </div>
      {ghost && <div className="pl-ghost" style={{ left: ghost.x, top: ghost.y, width: ghost.w, height: ghost.h }}><b>{t(ghost.label)}</b></div>}
      {edit !== null && <div className="n-scrim" onClick={() => setEdit(null)}>
        <div className="n-sheetbox pl-sheet" onClick={(e) => e.stopPropagation()}>
          <div className="n-top"><h1 style={{ fontSize: 17 }}>{t('Change sound')} · {t(pads[edit].label)}</h1><button className="pl-tb-back" onClick={() => setEdit(null)} aria-label={t("Close")}><I.close /></button></div>
          {choices.map((c) => {
            const sel = pads[edit].set === c.set && pads[edit].file === c.file && (pads[edit].gain ?? 1) === (c.gain ?? 1)
            return <div key={c.set + c.file + (c.gain ?? 1)} className={'pl-opt sm' + (sel ? ' on' : '')} onClick={() => { const n = [...pads]; n[edit] = { ...c, key: pads[edit].key }; setPads(n); setEdit(null) }} role="button">
              <button className="pl-play" onClick={(e) => { e.stopPropagation(); hitPad(c) }} aria-label={t('Play')}><I.playf /></button>
              <span className="pl-tx"><b>{t(c.label)}</b></span>{sel && <I.check className="pl-ok" />}
            </div>
          })}
        </div>
      </div>}
    </div>
  )
}

export { soundName }
