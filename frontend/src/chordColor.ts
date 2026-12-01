// Color per chord (Chordify style): the same chord always gets the same color, everywhere in the app.
// Hue follows the root around the circle of fifths, so related chords (C, G, F) sit next to each other
// on the color wheel; minor/diminished chords use a softer, cooler variant of their root's hue.
import type { CSSProperties } from 'react'
import { safeParse } from './chords'
import { useSettings } from './store'

const FIFTHS = [0, 7, 2, 9, 4, 11, 6, 1, 8, 3, 10, 5] // C G D A E B F# C# G# D# A# F

export function chordHue(label: string): { h: number; s: number } | null {
  const c = safeParse(label)
  if (!c || c.root === null) return null
  const h = (FIFTHS.indexOf(c.root) * 30 + 20) % 360
  const minor = c.quality.startsWith('min') || c.quality.includes('dim')
  return { h: minor ? (h + 12) % 360 : h, s: minor ? 50 : 78 }
}

/** Inline CSS variables consumed by the .cc classes; empty when chord colors are switched off. */
export function ccStyle(label: string): CSSProperties {
  if (!useSettings.getState().chordColors) return {}
  const hue = chordHue(label)
  return hue ? ({ '--h': hue.h, '--s': `${hue.s}%` } as CSSProperties) : {}
}

export function ccClass(label: string, extra = ''): string {
  return (useSettings.getState().chordColors && chordHue(label) ? 'cc ' : '') + extra
}
