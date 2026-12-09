// What each Play instrument can sound like (the "Choose a sound" step) and the default pad layouts.
import type { Fx } from './sampler'

export type PlayInst = 'piano' | 'guitar' | 'drums' | 'percussion' | 'tabla'
export type GuitarKind = 'acoustic' | 'electric' | 'bass'
export type SoundOpt = { id: string; name: string; desc: string; icon: string; isNew?: boolean }

/** piano sounds come from the General-MIDI sound bank (program numbers) */
export const PIANO_SOUNDS: (SoundOpt & { prog: number })[] = [
  { id: 'grand', name: 'Grand piano', desc: 'Warm concert piano', icon: 'piano', prog: 0 },
  { id: 'bright', name: 'Bright piano', desc: 'Clear, cuts through a band', icon: 'piano', prog: 1 },
  { id: 'epiano', name: 'Electric piano', desc: 'Soft, round Rhodes sound', icon: 'keyboard', prog: 4 },
  { id: 'organ', name: 'Organ', desc: 'Classic drawbar organ', icon: 'church', prog: 16 },
  { id: 'church', name: 'Church organ', desc: 'Big pipe organ', icon: 'church', prog: 19, isNew: true },
  { id: 'strings', name: 'Strings', desc: 'Smooth string section', icon: 'violin', prog: 48 },
  { id: 'choir', name: 'Choir', desc: '"Aah" voices', icon: 'users', prog: 52, isNew: true },
  { id: 'pad', name: 'Warm pad', desc: 'Soft background pad', icon: 'wave', prog: 89 },
]

export const GUITAR_SOUNDS: Record<GuitarKind, (SoundOpt & { base: string; fx: Fx })[]> = {
  acoustic: [
    { id: 'S1', name: 'Steel string', desc: 'Warm, natural acoustic', icon: 'guitar', base: 'S1', fx: 'none' },
    { id: 'S2', name: 'Steel string (bright)', desc: 'Crisp and clear for strumming', icon: 'guitar', base: 'S2', fx: 'none' },
    { id: 'N4', name: 'Nylon (classical)', desc: 'Real classical guitar recording', icon: 'guitar', base: 'N4', fx: 'none' },
  ],
  electric: [
    { id: 'X2', name: 'Clean amp', desc: 'Real archtop guitar through a clean amp', icon: 'amp', base: 'shiny', fx: 'clean' },
    { id: 'X4', name: 'Ambient worship', desc: 'Delay and a big reverb', icon: 'sparkles', base: 'jazz', fx: 'ambient' },
    { id: 'X6', name: 'Chorus clean', desc: 'Shimmering chorus with reverb', icon: 'wave', base: 'clean', fx: 'chorus' },
  ],
  bass: [
    { id: 'F4', name: 'Finger bass', desc: 'Real bass recording, warm and round', icon: 'bass', base: 'F4', fx: 'none' },
    { id: 'P1', name: 'Pick bass', desc: 'Punchy, defined notes', icon: 'bass', base: 'P1', fx: 'none' },
    { id: 'L1', name: 'Slap bass', desc: 'Funky, bright attack', icon: 'bass', base: 'L1', fx: 'none' },
  ],
}

export const DRUM_KITS: SoundOpt[] = [
  { id: 'kit-standard', name: 'Standard', desc: 'All-round kit for most songs', icon: 'music' },
  { id: 'kit-room', name: 'Room', desc: 'Live, natural room sound', icon: 'home' },
  { id: 'kit-power', name: 'Power', desc: 'Big, punchy rock kit', icon: 'bolt' },
  { id: 'kit-electronic', name: 'Electronic', desc: 'Synth drums for modern pop', icon: 'cpu' },
  { id: 'kit-tr808', name: '808', desc: 'Deep modern worship beats', icon: 'wave' },
  { id: 'kit-jazz', name: 'Jazz', desc: 'Light, open and airy', icon: 'moon' },
  { id: 'kit-brush', name: 'Brushes', desc: 'Soft brushes for ballads', icon: 'brush' },
]
export const PERC_SETS: SoundOpt[] = [
  { id: 'real', name: 'Real instruments', desc: 'Recorded bongos, shaker, tambourine', icon: 'hand' },
  { id: 'studio', name: 'Studio', desc: 'Clean, punchy studio sounds', icon: 'sliders' },
]
export const TABLA_SETS: SoundOpt[] = [
  { id: 'DF1', name: 'Tabla + daf (zaffa)', desc: 'Egyptian tabla with a group of dafs', icon: 'drum' },
  { id: 'DF3', name: 'Tabla + bendir', desc: 'Egyptian tabla with a light bendir', icon: 'drum' },
]

/** a pad: a slot key (used by grooves), its label and the sample it plays */
export type Pad = { key: string; label: string; set: string; file: string; gain?: number }
const P = (key: string, label: string, set: string, file: string, gain?: number): Pad => ({ key, label, set, file, gain })

export function drumPads(kit: string): Pad[] {
  const k = (key: string, label: string) => P(key, label, kit, key)
  return [k('crash', 'Crash'), k('hatc', 'Hi-hat'), k('hato', 'Open hat'), k('ride', 'Ride'), k('tomh', 'High tom'), k('tomm', 'Mid tom'),
    k('kick', 'Kick'), k('snare', 'Snare'), k('rim', 'Rim'), k('clap', 'Clap'), k('tamb', 'Tambourine'), k('toml', 'Floor tom')]
}
export function percPads(set: string): Pad[] {
  const r = set !== 'studio'
  return [
    r ? P('bh', 'Bongo high', 'BG1', 'high-open') : P('bh', 'Bongo high', 'BG3', 'high'),
    r ? P('bhm', 'Bongo high muted', 'BG1', 'high-muted') : P('bhm', 'Bongo high muted', 'BG3', 'high', 0.6),
    r ? P('bl', 'Bongo low', 'BG1', 'low-open') : P('bl', 'Bongo low', 'BG3', 'low'),
    r ? P('blm', 'Bongo low muted', 'BG1', 'low-muted') : P('blm', 'Bongo low muted', 'BG3', 'low', 0.6),
    P('broll', 'Bongo roll', 'BG1', 'high-roll'),
    r ? P('clap', 'Claps', 'HC1', 'clap') : P('clap', 'Claps', 'HC3', 'clap'),
    r ? P('tamb', 'Tambourine', 'TM1', 'hit') : P('tamb', 'Tambourine', 'TM3', 'hit'),
    r ? P('shk', 'Shaker', 'SH1', 'down', 0.8) : P('shk', 'Shaker', 'SH3', 'shake', 0.7),
    r ? P('clv', 'Claves', 'CL1', 'hit') : P('clv', 'Claves', 'CL3', 'hit'),
    r ? P('cow', 'Cowbell', 'CW1', 'open') : P('cow', 'Cowbell', 'CW3', 'hit'),
    r ? P('ago', 'Agogo', 'AG1', 'high') : P('ago', 'Agogo', 'AG2', 'high'),
    r ? P('tri', 'Triangle', 'TR1', 'open', 0.9) : P('tri', 'Triangle', 'TR3', 'open', 0.9),
  ]
}
/** extra sounds a percussion pad can be changed to (✎ in Arrange) */
export const PERC_EXTRA: Pad[] = [
  P('x', 'Bongo low roll', 'BG1', 'low-roll'), P('x', 'Tambourine shake', 'TM1', 'shake'), P('x', 'Tambourine roll', 'TM1', 'roll'),
  P('x', 'Shaker up', 'SH1', 'up', 0.55), P('x', 'Shaker accent', 'SH1', 'accent', 0.8), P('x', 'Cowbell muted', 'CW1', 'muted'),
  P('x', 'Agogo low', 'AG1', 'low'), P('x', 'Triangle muted', 'TR1', 'muted', 0.9), P('x', 'Triangle roll', 'TR1', 'roll', 0.9),
  P('x', 'Sleigh bells', 'SL1', 'hit'), P('x', 'Sleigh bells shake', 'SL1', 'shake'), P('x', 'Sleigh bells (studio)', 'SL2', 'hit'),
  P('x', 'Vibraslap', 'VS1', 'hit', 0.9), P('x', 'Vibraslap (studio)', 'VS2', 'hit', 0.9),
]
export function tablaPads(daf: string): Pad[] {
  const t = (key: string, label: string, file: string, g?: number) => P(key, label, 'TB1', file, g)
  const row1 = [t('D', 'Doum', 'doum'), t('T', 'Tek', 'tek'), t('K', 'Ka', 'ka'), t('F', 'Flam', 'flam'), t('R', 'Roll', 'roll'), t('T2', 'Tek 2', 'tek-2')]
  const row2 = daf === 'DF1'
    ? [t('Tm', 'Tek muted', 'tek-muted'), t('Km', 'Ka muted', 'ka-muted'), P('dD', 'Daf doum', 'DF1', 'doum'), P('dT', 'Daf tek', 'DF1', 'tek'), P('dS', 'Daf shake', 'DF1', 'shake-jingles'), t('Ds', 'Doum soft', 'doum', 0.5)]
    : [t('Tm', 'Tek muted', 'tek-muted'), t('Km', 'Ka muted', 'ka-muted'), P('dD', 'Bendir doum', 'DF3', 'doum'), P('dT', 'Bendir tek', 'DF3', 'tek'), P('dK', 'Bendir ka', 'DF3', 'ka-snare'), P('dS', 'Bendir jingle', 'DF3', 'jingle')]
  return [...row1, ...row2]
}
export const TABLA_EXTRA: Pad[] = [P('x', 'Daf doum', 'DF1', 'doum'), P('x', 'Daf tek', 'DF1', 'tek'), P('x', 'Daf shake', 'DF1', 'shake-jingles'),
  P('x', 'Bendir doum', 'DF3', 'doum'), P('x', 'Bendir tek', 'DF3', 'tek'), P('x', 'Bendir tek 2', 'DF3', 'tek-2'), P('x', 'Bendir ka', 'DF3', 'ka-snare'), P('x', 'Bendir jingle', 'DF3', 'jingle')]

/** grooves: 16 (or 12) steps, each step = pad keys (lower-case first letter "~" = soft) */
export type Groove = { id: string; name: string; steps: string[][] }
const g = (id: string, name: string, s: string): Groove => ({ id, name, steps: s.split('|').map((x) => (x ? x.split(' ') : [])) })
export const DRUM_GROOVES: Groove[] = [
  g('pop', 'Pop', 'kick hatc|~hatc|hatc|~hatc|snare hatc|~hatc|hatc|kick ~hatc|kick hatc|~hatc|hatc|~hatc|snare hatc|~hatc|hatc|hato'),
  g('rock', 'Rock', 'kick hatc crash|hatc|hatc|hatc|snare hatc|hatc|kick hatc|hatc|kick hatc|hatc|kick hatc|hatc|snare hatc|hatc|hatc|hatc'),
  g('ballad', 'Ballad', 'kick ride||ride||rim ride||ride|kick|kick ride||ride||rim ride||ride|'),
  g('six8', '6/8', 'kick hatc|~hatc|~hatc|snare hatc|~hatc|~hatc|kick hatc|~hatc|kick ~hatc|snare hatc|~hatc|tomm'),
  g('maqsoum', 'Maqsoum', 'kick||snare||||snare||kick||snare||||tamb|'),
  g('saidi', 'Saidi', 'kick||snare||||kick||kick||snare||||tamb|'),
]
export const PERC_GROOVES: Groove[] = [
  g('worship', 'Worship', 'bl shk|~shk|shk|~shk|tamb shk|~shk|bh shk|~shk|bl shk|~shk|shk|bhm ~shk|tamb shk|~shk|shk|~shk'),
  g('latin', 'Latin', 'clv bh cow|bhm|bh|clv bhm cow|bl|clv bhm|bh cow|bhm|bh|bhm cow|clv bl|bhm|clv bh cow|bhm|bl|bl'),
  g('bolero', 'Bolero', 'bl shk|shk|bhm shk|shk|bh shk clv|shk|bhm shk|shk|bl shk|shk|bhm shk|bl|bh shk clv|shk|bhm shk|bh'),
  g('six8', '6/8', 'bl shk|~shk|~shk|tamb shk|~shk|~shk|bh shk tri|~shk|~shk|tamb shk|~shk|bhm'),
  g('clap', 'Clapping song', 'bl tamb|~shk|shk|~shk|clap tamb|~shk|bh shk|~shk|bl tamb|~shk|bl shk|~shk|clap tamb|~shk|shk|clap'),
]
export const TABLA_GROOVES: Groove[] = [
  g('maqsoum', 'Maqsoum', 'D dD|~K|T|~K|~K|~K|T dT|~K|D dD|~K|T|~K|~K|~K|T dT|~K'),
  g('saidi', 'Saidi', 'D dD|~K|T|~K|~K|~K|D|~K|D dD|~K|T dT|~K|~K|~K|~K|~K'),
  g('baladi', 'Baladi', 'D dD|~K|D|~K|T dT|~K|~K|~K|D dD|~K|T|~K|~K|~K|T dT|~K'),
  g('malfuf', 'Malfuf', 'D dD|||T dT|||T|~K|D dD|||T dT|||T|~K'),
  g('ayoub', 'Ayoub', 'D dD|~K|K|D|T dT|~K|~K|~K|D dD|~K|K|D|T dT|~K|~K|~K'),
  g('wahda', 'Wahda', 'D dD|~K|~K|~K|~K|~K|~K|~K|T dT|~K|~K|~K|~K|~K|~K|~K'),
  g('zaffa', 'Zaffa', 'D dD|~K|T|dS|D dD|~K|T dT|~K|D dD|~K|T|dS|T dT|~K|R|~K'),
]
