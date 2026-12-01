import { create } from 'zustand'

export type Level = 'advanced' | 'intermediate' | 'beginner'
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
  set: (p: Partial<Omit<Settings, 'set'>>) => void
}

const KEY = 'chordlab.settings'
function load(): Partial<Settings> {
  try { return JSON.parse(localStorage.getItem(KEY) || '{}') } catch { return {} }
}

export const useSettings = create<Settings>((set, get) => ({
  token: '', chordColors: true, autoScroll: true, lang: (typeof navigator !== 'undefined' && navigator.language?.toLowerCase().startsWith('ar') ? 'ar' : 'en'), notation: 'letters', server: '', sheetTheme: 'dark', sheetFont: 22, instrument: 'guitar', tuning: 'standard', level: 'advanced', flatsOverride: 'auto', leftHanded: false, a4: 440, engine: 'auto', deviceLyrics: true, lyricsLanguage: 'auto',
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
