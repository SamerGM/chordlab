import { create } from 'zustand'

export type Level = 'advanced' | 'intermediate' | 'beginner'
export type SongView = 'bars' | 'sheet' | 'focus' | 'diagrams' | 'beatgrid'
export type ArLyrics = 'ar' | 'ar+franco' | 'ar+en'
export type EnLyrics = 'en' | 'en+arletters' | 'en+ar'
/** Chord complexity as shown to the user: Normal / Advanced / Complex (stored as the analysis simplification level). */
export const LEVELS: { id: Level; name: string; stars: number; desc: string; demo: string[] }[] = [
  { id: 'beginner', name: 'Simple', stars: 2, desc: 'Major and minor chords only. Easiest to play.', demo: ['G', 'D', 'Em', 'C'] },
  { id: 'intermediate', name: 'Intermediate', stars: 3, desc: 'Adds 7ths, sus and bass notes like D/F#.', demo: ['Gmaj7', 'D/F#', 'Em7', 'Cadd9'] },
  { id: 'advanced', name: 'Pro', stars: 4, desc: 'Every chord exactly as played in the song.', demo: ['G6/9', 'D/F#', 'Em9', 'Cmaj7#11'] },
]
export const levelName = (l: Level) => LEVELS.find((x) => x.id === l)?.name || 'Simple'
export const levelStars = (l: Level) => LEVELS.find((x) => x.id === l)?.stars || 2
export interface Settings {
  token: string
  chordColors: boolean
  autoScroll: boolean
  lang: 'en' | 'ar'
  notation: 'letters' | 'solfege' | 'solfege_ar'
  server: string
  sheetTheme: 'dark' | 'light'
  sheetFont: number
  instrument: string
  tuning: string
  level: Level
  flatsOverride: 'auto' | 'sharps' | 'flats'
  leftHanded: boolean
  a4: number
  engine: 'auto' | 'device' | 'server'
  deviceLyrics: boolean
  lyricsLanguage: 'auto' | 'ar' | 'en'
  // first-launch choices (asked once, changeable in Settings)
  onboarded: boolean
  role: 'singer' | 'musician'
  songView: SongView | ''
  rememberView: boolean
  songViews: Record<string, SongView>
  diagramStrip: boolean
  recentSearches: string[]
  keepVideo: boolean
  getLyrics: boolean
  split: 'off' | 'quick' | 'full'
  shapePick: Record<string, number>
  /** per song: show the YouTube video on the song screen (off unless turned on) */
  videoOn: Record<string, boolean>
  /** Play tab: last chosen sound per instrument, and whether to skip the sound step */
  playSound: Record<string, string>
  playAlways: Record<string, boolean>
  listenInst: string
  /** chord shapes: easiest first, or the alternative (barre / 1st inversion / nearest root) */
  shapeStyle: 'easy' | 'alt'
  /** v2 setup done (song view etc. asked once, also for existing users) */
  setup2: boolean
  arLyrics: ArLyrics
  enLyrics: EnLyrics
  lyricsOn: boolean
  countdown: 'beats' | 'seconds'
  opened: Record<string, number>
  pinned: string[]
  set: (p: Partial<Omit<Settings, 'set'>>) => void
}

const KEY = 'chordlab.settings'
function load(): Partial<Settings> {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || '{}')
    // v2: ask which view for every new song (an older "remember" choice no longer skips it)
    if (!v.askView2) { v.rememberView = false; v.askView2 = true }
    // v16: lyrics always show in the song's own language, chord colours always on
    v.arLyrics = 'ar'; v.enLyrics = 'en'; v.chordColors = true; v.role = 'musician'
    return v
  } catch { return {} }
}

export const useSettings = create<Settings>((set, get) => ({
  token: '', chordColors: true, autoScroll: true, lang: (typeof navigator !== 'undefined' && navigator.language?.toLowerCase().startsWith('ar') ? 'ar' : 'en'), notation: 'letters', server: '', sheetTheme: 'dark', sheetFont: 22, instrument: 'guitar', tuning: 'standard', level: 'advanced', flatsOverride: 'auto', leftHanded: false, a4: 440, engine: 'auto', deviceLyrics: true, lyricsLanguage: 'auto',
  onboarded: false, role: 'musician', songView: '', rememberView: false, songViews: {}, diagramStrip: true, recentSearches: [], keepVideo: true, getLyrics: true, split: 'off', arLyrics: 'ar', enLyrics: 'en', lyricsOn: true, countdown: 'beats', opened: {}, pinned: [], shapePick: {}, videoOn: {}, playSound: {}, playAlways: {}, listenInst: '', shapeStyle: 'easy', setup2: false,
  ...load(),
  set: (p) => {
    set(p)
    const { set: _s, ...rest } = { ...get(), ...p }
    try { localStorage.setItem(KEY, JSON.stringify(rest)) } catch { /* private mode */ }
  },
}))

export function useFlats(keyFlats: boolean) {
  const o = useSettings((s) => s.flatsOverride)
  return o === 'auto' ? keyFlats : o === 'flats'
}
