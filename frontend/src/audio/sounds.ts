// What each Play instrument can sound like (the "Choose a sound" step) and the default pad layouts.
import type { Fx } from './sampler'

export type PlayInst = 'piano' | 'guitar' | 'drums' | 'percussion' | 'tabla' | 'cajon'
export type GuitarKind = 'acoustic' | 'electric' | 'bass'
export type SoundOpt = { id: string; name: string; desc: string; icon: string; isNew?: boolean }

/** piano sounds come from the General-MIDI sound bank (program numbers) */
export const PIANO_SOUNDS: (SoundOpt & { prog: number })[] = [
  { id: 'grand', name: 'Grand piano', desc: 'Warm concert piano', icon: 'piano', prog: 0 },
]

/** one sound for each guitar type */
export const GUITAR_SOUNDS: Record<GuitarKind, (SoundOpt & { base: string; fx: Fx })[]> = {
  acoustic: [{ id: 'S1', name: 'Acoustic', desc: 'Warm, natural steel-string acoustic', icon: 'guitar', base: 'S1', fx: 'none' }],
  electric: [{ id: 'X2', name: 'Electric', desc: 'Real archtop guitar through a clean amp', icon: 'amp', base: 'shiny', fx: 'clean' }],
  bass: [{ id: 'F4', name: 'Bass', desc: 'Real finger bass, warm and round', icon: 'bass', base: 'F4', fx: 'none' }],
}

export const DRUM_KITS: SoundOpt[] = [{ id: 'kit-room', name: 'Room', desc: 'Live, natural room sound', icon: 'home' }]
export const PERC_SETS: SoundOpt[] = [{ id: 'real', name: 'Real instruments', desc: 'Recorded bongos, shaker, tambourine', icon: 'hand' }]
export const CAJON_SETS: SoundOpt[] = [{ id: 'CJ1', name: 'Cajon', desc: 'Real cajon recording', icon: 'drum' }]
export const TABLA_SETS: SoundOpt[] = [{ id: 'TB1', name: 'Egyptian tabla', desc: 'Real Egyptian tabla recording', icon: 'drum' }]

/** a pad: a slot key (used by grooves), its label and the sample it plays */
export type Pad = { key: string; label: string; set: string; file: string; gain?: number }
const P = (key: string, label: string, set: string, file: string, gain?: number): Pad => ({ key, label, set, file, gain })

export function drumPads(kit: string): Pad[] {
  const k = (key: string, label: string) => P(key, label, kit, key)
  // picked by ear (Dec 2026): splash as 2nd crash, 4 toms, Power-kit side stick as the rim; no clap or tambourine
  return [k('crash', 'Crash'), k('hatc', 'Hi-hat'), k('ride', 'Ride'), k('rim2', 'Rim'), k('crash2', 'Splash'), k('hato', 'Open hat'),
    k('kick', 'Kick'), k('snare', 'Snare'), k('tomh', 'Tom 1'), k('tomhm', 'Tom 2'), k('tomm', 'Tom 3'), k('toml', 'Tom 4')]
}
/** percussion (Dec 2026): congas, bongos, tambourine and shaker — real recordings (VCSL, CC0). Cajon has its own instrument. */
export function percPads(_set = 'real'): Pad[] {
  return [
    P('bh', 'Bongo high', 'BG1', 'high-open'), P('bhm', 'Bongo high muted', 'BG1', 'high-muted'), P('bl', 'Bongo low', 'BG1', 'low-open'), P('blm', 'Bongo low muted', 'BG1', 'low-muted'),
    P('tambo', 'Tambourine open', 'TM4', 'open'), P('tambc', 'Tambourine closed', 'TM4', 'closed'),
    P('cgh', 'Conga high', 'CG2', 'high', 0.85), P('cghm', 'Conga high muted', 'CG2', 'high-muted', 0.85), P('cgl', 'Conga low', 'CG2', 'low', 0.85), P('cglm', 'Conga low muted', 'CG2', 'low-muted', 0.85),
    P('shko', 'Shaker open', 'SH4', 'open', 0.8), P('shkc', 'Shaker closed', 'SH4', 'closed', 0.8),
  ]
}
/** cajon: 6 big pads — bass, slap and tone, loud and soft */
export function cajonPads(_set = 'CJ1'): Pad[] {
  return [P('cjb', 'Bass', 'CJ1', 'bass'), P('cjs', 'Slap', 'CJ1', 'slap'), P('cjt', 'Tone', 'CJ1', 'tone'),
    P('cjbs', 'Bass soft', 'CJ1', 'bass-soft'), P('cjss', 'Slap soft', 'CJ1', 'slap-soft'), P('cjts', 'Tone soft', 'CJ1', 'tone-soft')]
}
/** extra sounds a percussion pad can be changed to (✎ in Arrange) */
export const PERC_EXTRA: Pad[] = [
  P('x', 'Bongo low roll', 'BG1', 'low-roll'), P('x', 'Tambourine shake', 'TM1', 'shake'), P('x', 'Tambourine roll', 'TM1', 'roll'),
  P('x', 'Shaker up', 'SH1', 'up', 0.55), P('x', 'Shaker accent', 'SH1', 'accent', 0.8), P('x', 'Cowbell muted', 'CW1', 'muted'),
  P('x', 'Agogo low', 'AG1', 'low'), P('x', 'Triangle muted', 'TR1', 'muted', 0.9), P('x', 'Triangle roll', 'TR1', 'roll', 0.9),
  P('x', 'Sleigh bells', 'SL1', 'hit'), P('x', 'Sleigh bells shake', 'SL1', 'shake'),
  P('x', 'Vibraslap', 'VS1', 'hit', 0.9),
]
/** tabla only (TB1): 12 pads from the real Egyptian tabla recording */
export function tablaPads(_set = 'TB1'): Pad[] {
  const t = (key: string, label: string, file: string, g?: number) => P(key, label, 'TB1', file, g)
  return [t('D', 'Doum', 'doum'), t('T', 'Tek', 'tek'), t('K', 'Ka', 'ka'), t('F', 'Flam', 'flam'), t('R', 'Roll', 'roll'), t('T2', 'Tek 2', 'tek-2'),
    t('Tm', 'Tek muted', 'tek-muted'), t('Km', 'Ka muted', 'ka-muted'), t('Ds', 'Doum soft', 'doum', 0.5), t('Ts', 'Tek soft', 'tek', 0.5), t('Ks', 'Ka soft', 'ka', 0.5), t('Rs', 'Roll soft', 'roll', 0.5)]
}
export const TABLA_EXTRA: Pad[] = []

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
  g('maqsoum', 'Maqsoum', 'D|~K|T|~K|~K|~K|T|~K|D|~K|T|~K|~K|~K|T|~K'),
  g('saidi', 'Saidi', 'D|~K|T|~K|~K|~K|D|~K|D|~K|T|~K|~K|~K|~K|~K'),
  g('baladi', 'Baladi', 'D|~K|D|~K|T|~K|~K|~K|D|~K|T|~K|~K|~K|T|~K'),
  g('malfuf', 'Malfuf', 'D|||T|||T|~K|D|||T|||T|~K'),
  g('ayoub', 'Ayoub', 'D|~K|K|D|T|~K|~K|~K|D|~K|K|D|T|~K|~K|~K'),
  g('wahda', 'Wahda', 'D|~K|~K|~K|~K|~K|~K|~K|T|~K|~K|~K|~K|~K|~K|~K'),
  g('zaffa', 'Zaffa', 'D|~K|T|Ts|D|~K|T|~K|D|~K|T|Ts|T|~K|R|~K'),
]
