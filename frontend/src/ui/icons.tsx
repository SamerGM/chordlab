// Coloured instrument illustrations (agreed design) and line icons
import type { SVGProps } from 'react'

const RAW_guitar = `<svg viewBox="0 0 64 64" role="img" aria-label="Guitar"><rect x="27.5" y="2" width="9" height="11" rx="2.5" fill="#7A4A22"/><g fill="#E8E2D6"><circle cx="25.5" cy="5" r="1.8"/><circle cx="25.5" cy="10" r="1.8"/><circle cx="38.5" cy="5" r="1.8"/><circle cx="38.5" cy="10" r="1.8"/></g><rect x="29.5" y="12" width="5" height="26" fill="#B9844F"/><g stroke="#8A5C30" stroke-width="0.8"><path d="M29.5 17h5M29.5 22h5M29.5 27h5M29.5 32h5"/></g><path d="M32 30c-6.5 0-10 3.8-10 8.6 0 2.6 1.2 4.3 2.6 5.6-2.8 1.8-4.6 4.4-4.6 7.8 0 6.2 5.4 10 12 10s12-3.8 12-10c0-3.4-1.8-6-4.6-7.8 1.4-1.3 2.6-3 2.6-5.6 0-4.8-3.5-8.6-10-8.6z" fill="#F0A541"/><path d="M32 30c-6.5 0-10 3.8-10 8.6 0 2.6 1.2 4.3 2.6 5.6-2.8 1.8-4.6 4.4-4.6 7.8 0 6.2 5.4 10 12 10" fill="none" stroke="#C67C1E" stroke-width="1.5"/><circle cx="32" cy="43" r="4" fill="#3A2415"/><circle cx="32" cy="43" r="5.2" fill="none" stroke="#C67C1E" stroke-width="0.8"/><rect x="26.5" y="53" width="11" height="2.6" rx="1.2" fill="#3A2415"/><g stroke="#F6F1E6" stroke-width="0.5"><path d="M30.7 4v50M31.6 4v50M32.4 4v50M33.3 4v50"/></g></svg>`
const RAW_bass = `<svg viewBox="0 0 64 64" role="img" aria-label="Bass guitar"><path d="M29 2h6l1 10h-8z" fill="#2B2F3A"/><g fill="#C9CED8"><circle cx="26.5" cy="4" r="1.7"/><circle cx="26.5" cy="9" r="1.7"/><circle cx="37.5" cy="4" r="1.7"/><circle cx="37.5" cy="9" r="1.7"/></g><rect x="29.8" y="11" width="4.4" height="30" fill="#D8B07A"/><g fill="#F2E8D6"><circle cx="32" cy="18" r="0.8"/><circle cx="32" cy="24" r="0.8"/><circle cx="32" cy="30" r="0.8"/></g><path d="M25 38c-3-3-8-2-8 3 0 3 3 4 3 7s-3 4-3 7c0 5 6 8 15 8 9 0 13-4 13-9 0-4-3-5-3-8s4-4 2-8c-2-3-7-2-9 0z" fill="#D9473F"/><path d="M27 39c-2-1-5 0-5 3 0 2 2 3 2 6s-2 3-2 5c0 3 4 6 11 6 5 0 8-2 8-5" fill="none" stroke="#F3F0EA" stroke-width="2.4" stroke-linecap="round"/><rect x="28" y="45" width="8" height="3.4" rx="1.2" fill="#1B1E26"/><rect x="28" y="52" width="8" height="3" rx="1.2" fill="#1B1E26"/><g stroke="#E9EDF5" stroke-width="0.6"><path d="M30.8 4v54M31.6 4v54M32.4 4v54M33.2 4v54"/></g></svg>`
const RAW_piano = `<svg viewBox="0 0 64 64" role="img" aria-label="Piano"><rect x="4" y="14" width="56" height="38" rx="7" fill="#1C2233"/><rect x="4" y="14" width="56" height="10" rx="7" fill="#2E3650"/><circle cx="12" cy="19" r="2" fill="#6EE7B7"/><rect x="40" y="17.5" width="14" height="3" rx="1.5" fill="#4B5675"/><g fill="#F7F8FB"><rect x="8" y="26" width="6.2" height="22" rx="1.2"/><rect x="15" y="26" width="6.2" height="22" rx="1.2"/><rect x="22" y="26" width="6.2" height="22" rx="1.2"/><rect x="29" y="26" width="6.2" height="22" rx="1.2"/><rect x="36" y="26" width="6.2" height="22" rx="1.2"/><rect x="43" y="26" width="6.2" height="22" rx="1.2"/><rect x="50" y="26" width="6" height="22" rx="1.2"/></g><g fill="#111520"><rect x="12.4" y="26" width="4.2" height="13" rx="1"/><rect x="19.4" y="26" width="4.2" height="13" rx="1"/><rect x="33.4" y="26" width="4.2" height="13" rx="1"/><rect x="40.4" y="26" width="4.2" height="13" rx="1"/><rect x="47.4" y="26" width="4.2" height="13" rx="1"/></g></svg>`

export type Inst = 'guitar' | 'piano' | 'bass'
const RAW: Record<Inst, string> = { guitar: RAW_guitar, piano: RAW_piano, bass: RAW_bass }
export const INST_NAME: Record<Inst, string> = { guitar: 'Guitar', piano: 'Piano', bass: 'Bass' }

export function InstIcon({ inst, size = 40 }: { inst: Inst; size?: number }) {
  return <span style={{ width: size, height: size, display: 'inline-grid' }} dangerouslySetInnerHTML={{ __html: RAW[inst].replace('<svg ', `<svg width="${size}" height="${size}" `) }} />
}

type P = SVGProps<SVGSVGElement>
const S = (d: React.ReactNode) => (p: P) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" {...p}>{d}</svg>
)
export const I = {
  home: S(<><path d="M3 10.5 12 3l9 7.5" /><path d="M5 9.5V21h14V9.5" /><path d="M10 21v-6h4v6" /></>),
  live: S(<><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" /></>),
  library: S(<><path d="M4 4v16M8 4v16" /><rect x="12" y="4" width="4" height="16" rx="1" transform="rotate(-12 14 12)" /></>),
  play: S(<><rect x="3" y="6" width="18" height="12" rx="2" /><path d="M7 6v7M11 6v7M15 6v7M19 6v0" /></>),
  tools: S(<><path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.6 2.6-2.4-.6-.6-2.4z" /></>),
  settings: S(<><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" /></>),
  youtube: S(<><rect x="2.5" y="5.5" width="19" height="13" rx="4" /><path d="m10 9.2 5 2.8-5 2.8z" fill="currentColor" /></>),
  link: S(<><path d="M10 14a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1" /><path d="M14 10a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1" /></>),
  file: S(<><path d="M14 3H6v18h12V7z" /><path d="M14 3v4h4" /><path d="M10 17v-5l4-1v5" /><circle cx="9" cy="17" r="1.2" /><circle cx="13" cy="16" r="1.2" /></>),
  mic: S(<><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" /></>),
  sing: S(<><path d="M9 18V5l10-2v13" /><circle cx="6" cy="18" r="3" /><circle cx="16" cy="16" r="3" /></>),
  search: S(<><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></>),
  back: S(<path d="M15 18 9 12l6-6" />),
  close: S(<path d="M6 6l12 12M18 6 6 18" />),
  share: S(<><circle cx="18" cy="5" r="2.5" /><circle cx="6" cy="12" r="2.5" /><circle cx="18" cy="19" r="2.5" /><path d="m8.2 10.8 7.6-4.5M8.2 13.2l7.6 4.5" /></>),
  view: S(<><rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" /><rect x="3" y="14" width="7" height="7" rx="1.5" /><rect x="14" y="14" width="7" height="7" rx="1.5" /></>),
  playf: (p: P) => <svg viewBox="0 0 24 24" fill="currentColor" {...p}><path d="M7 4.5v15l13-7.5z" /></svg>,
  pausef: (p: P) => <svg viewBox="0 0 24 24" fill="currentColor" {...p}><rect x="6" y="4.5" width="4" height="15" rx="1" /><rect x="14" y="4.5" width="4" height="15" rx="1" /></svg>,
  key: S(<><path d="M9 18V5l10-2v13" /><circle cx="6" cy="18" r="3" /><path d="M16 9h6M19 6v6" /></>),
  tempo: S(<><path d="M8 21h8l-2-17h-4z" /><path d="M12 15l5-8" /></>),
  loop: S(<><path d="M17 2l3 3-3 3" /><path d="M4 11V9a4 4 0 0 1 4-4h12" /><path d="M7 22l-3-3 3-3" /><path d="M20 13v2a4 4 0 0 1-4 4H4" /></>),
  mix: S(<><path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6" /></>),
  edit: S(<><path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z" /></>),
  bars: S(<><rect x="3" y="5" width="18" height="14" rx="2" /><path d="M9 5v14M15 5v14" /></>),
  sections: S(<><rect x="3" y="3" width="18" height="7" rx="2" /><rect x="3" y="14" width="18" height="7" rx="2" /></>),
  sheet: S(<><path d="M4 6h4M11 6h3M4 10h16M4 16h5M12 16h3M4 20h16" /></>),
  focus: S(<><path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3" /><path d="M8 12h8" /></>),
  grid: S(<><rect x="4" y="3" width="16" height="18" rx="2" /><path d="M8 3v18M12 3v18M16 3v18M4 8h16M4 13h16" /></>),
  pdf: S(<><path d="M14 3H6v18h12V7z" /><path d="M14 3v4h4M9 13h6M9 17h4" /></>),
  whatsapp: S(<><path d="M3 21l1.6-4.7A8.5 8.5 0 1 1 8 19.6z" /><path d="M9 9.5c0 3 2.5 5.5 5.5 5.5l1-1.5-2-1-1 .8c-1-.4-1.8-1.2-2.2-2.2l.8-1-1-2z" /></>),
  mail: S(<><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m3 7 9 6 9-6" /></>),
  download: S(<><path d="M12 3v12M7 10l5 5 5-5M5 21h14" /></>),
  print: S(<><path d="M6 9V3h12v6" /><rect x="3" y="9" width="18" height="8" rx="2" /><path d="M6 14h12v7H6z" /></>),
  more: S(<><circle cx="5" cy="12" r="1.3" /><circle cx="12" cy="12" r="1.3" /><circle cx="19" cy="12" r="1.3" /></>),
  clock: S(<><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>),
  clip: S(<><rect x="6" y="4" width="12" height="17" rx="2" /><path d="M9 4V3h6v1" /></>),
  check: S(<path d="m5 12 5 5L20 7" />),
  undo: S(<><path d="M9 14 4 9l5-5" /><path d="M4 9h11a5 5 0 0 1 0 10h-3" /></>),
  hear: S(<><path d="M11 5 6 9H3v6h3l5 4z" /><path d="M15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14" /></>),
  star: (p: P) => <svg viewBox="0 0 24 24" fill="currentColor" {...p}><path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z" /></svg>,
  logo: (p: P) => <svg viewBox="0 0 24 24" fill="none" stroke="#1A1206" strokeWidth={2.2} strokeLinecap="round" {...p}><path d="M9 18V6l10-2v12" /><circle cx="6.5" cy="18" r="2.5" fill="#1A1206" /><circle cx="16.5" cy="16" r="2.5" fill="#1A1206" /></svg>,
}
