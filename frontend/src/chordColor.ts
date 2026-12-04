// Color per chord (Chordify style): the same chord always gets the same color, everywhere in the app.
// Hue follows the root around the circle of fifths, so related chords (C, G, F) sit next to each other
// on the color wheel; minor/diminished chords use a softer, cooler variant of their root's hue.
import type { CSSProperties } from 'react'
import { safeParse } from './chords'
import { useSettings } from './store'

// One colour per root, with no greens (agreed design): G blue, A orange, B amber, C lilac, D near-white, E pink…
const ROOT_HUE: { h: number; s: number }[] = [
  { h: 262, s: 85 }, // C  lilac
  { h: 300, s: 65 }, // C# magenta
  { h: 220, s: 12 }, // D  white
  { h: 335, s: 75 }, // Eb rose
  { h: 290, s: 70 }, // E  pink
  { h: 12, s: 85 },  // F  coral
  { h: 350, s: 75 }, // F# red-rose
  { h: 200, s: 90 }, // G  blue
  { h: 190, s: 60 }, // Ab cyan
  { h: 25, s: 95 },  // A  orange
  { h: 240, s: 70 }, // Bb indigo
  { h: 40, s: 100 }, // B  amber
]

export function chordHue(label: string): { h: number; s: number } | null {
  const c = safeParse(label)
  if (!c || c.root === null) return null
  return ROOT_HUE[c.root]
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
