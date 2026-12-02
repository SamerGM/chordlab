import { create } from 'zustand'

export type Level = 'advanced' | 'intermediate' | 'beginner'
export type SongView = 'bars' | 'sections' | 'sheet' | 'focus' | 'diagrams'
/** Chord complexity as shown to the user: Normal / Advanced / Complex (stored as the analysis simplification level). */
export const LEVELS: { id: Level; name: string; icon: string; demo: string[] }[] = [
  { id: 'beginner', name: 'Normal', icon: 'Am', demo: ['G', 'D', 'Em', 'C'] },
  { id: 'intermediate', name: 'Advanced', icon: 'Am7', demo: ['Gmaj7', 'D/F#', 'Em7', 'Cadd9'] },
  { id: 'advanced', name: 'Complex', icon: 'Am9', demo: ['G6/9', 'D/F#', 'Em9', 'Cmaj7#11'] },
]
export const levelName = (l: Level) => LEVELS.find((x) => x.id === l)?.name || 'Normal'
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
  set: (p: Partial<Omit<Settings, 'set'>>) => void
}

const KEY = 'chordlab.settings'
function load(): Partial<Settings> {
  try { return JSON.parse(localStorage.getItem(KEY) || '{}') } catch { return {} }
}

export const useSettings = create<Settings>((set, get) => ({
  token: '', chordColors: true, autoScroll: true, lang: (typeof navigator !== 'undefined' && navigator.language?.toLowerCase().startsWith('ar') ? 'ar' : 'en'), notation: 'letters', server: '', sheetTheme: 'dark', sheetFont: 22, instrument: 'guitar', tuning: 'standard', level: 'advanced', flatsOverride: 'auto', leftHanded: false, a4: 440, engine: 'auto', deviceLyrics: true, lyricsLanguage: 'auto',
  onboarded: false, role: 'musician', songView: '', rememberView: true, songViews: {}, diagramStrip: true, recentSearches: [], keepVideo: true, getLyrics: true,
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
