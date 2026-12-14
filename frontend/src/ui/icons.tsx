// Coloured instrument illustrations (agreed design) and line icons
import type { SVGProps } from 'react'

const RAW_guitar = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 96"><rect x="27" y="0" width="10" height="12" rx="3" fill="#6B4423"/><g fill="#D9D9D9"><circle cx="25" cy="3" r="2"/><circle cx="25" cy="8" r="2"/><circle cx="39" cy="3" r="2"/><circle cx="39" cy="8" r="2"/></g><rect x="28.5" y="11" width="7" height="34" fill="#3B2614"/><g stroke="#C9CED8" stroke-width=".8"><path d="M28.5 17h7M28.5 23h7M28.5 29h7M28.5 35h7M28.5 41h7"/></g><ellipse cx="32" cy="50" rx="15" ry="13" fill="#FFB547"/><ellipse cx="32" cy="74" rx="21" ry="19" fill="#FFB547"/><rect x="17" y="54" width="30" height="14" fill="#FFB547"/><circle cx="32" cy="58" r="7" fill="#1A1206"/><circle cx="32" cy="58" r="8.5" fill="none" stroke="#B87A1E" stroke-width="1.2"/><rect x="24" y="79" width="16" height="4" rx="2" fill="#6B4423"/><g stroke="#F4F1EA" stroke-width=".6"><path d="M30.5 12v69M31.5 12v69M32.5 12v69M33.5 12v69"/></g></svg>`
const RAW_piano = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 84 74"><rect x="2" y="4" width="80" height="12" rx="4" fill="#3A2C12"/><rect x="2" y="14" width="80" height="56" rx="6" fill="#F4F1EA"/><g stroke="#9AA0AC" stroke-width="1.2"><path d="M13.5 14v56M25 14v56M36.5 14v56M48 14v56M59.5 14v56M71 14v56"/></g><rect x="25" y="14" width="11.5" height="56" fill="#FFB547"/><rect x="48" y="14" width="11.5" height="56" fill="#FFB547"/><rect x="2" y="14" width="11.5" height="56" fill="#FFB547"/><g fill="#1A1F2E"><rect x="9.5" y="14" width="7.5" height="32" rx="1.5"/><rect x="21" y="14" width="7.5" height="32" rx="1.5"/><rect x="44" y="14" width="7.5" height="32" rx="1.5"/><rect x="55.5" y="14" width="7.5" height="32" rx="1.5"/><rect x="67" y="14" width="7.5" height="32" rx="1.5"/></g></svg>`
const RAW_bass = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 108"><path d="M29.5 14 27 3c-.4-2 1-3.2 2.8-3l6.4.8c1.8.3 2.8 2 2.2 3.6L35 14z" fill="#6B4423"/><g fill="#C9CED8"><rect x="22" y="2" width="5" height="2.4" rx="1"/><rect x="22" y="5.6" width="5" height="2.4" rx="1"/><rect x="22" y="9.2" width="5" height="2.4" rx="1"/><rect x="22.6" y="12.6" width="5" height="2.4" rx="1"/></g><rect x="28.6" y="13" width="6.8" height="50" fill="#3B2614"/><g stroke="#9AA0AC" stroke-width=".7"><path d="M28.6 19h6.8M28.6 24.6h6.8M28.6 29.8h6.8M28.6 34.6h6.8M28.6 39h6.8M28.6 43h6.8M28.6 46.8h6.8M28.6 50.2h6.8M28.6 53.4h6.8"/></g><path d="M28 60c-2-6-5-14-9-15-4-1-6 5-5 11 1 6-2 10-4 16-3 8-2 20 6 28 6 6 14 7 20 6 10-1 18-8 19-18 1-8-3-14-5-18-2-4 0-10-2-16-1-4-4-5-6-2-2 3-4 7-6 8z" fill="#FFB547"/><path d="M24 60c-4 2-6 10-4 16l6 14c4 2 8 2 10-2l4-18c2-6 0-10-4-10z" fill="#F4F1EA"/><rect x="25" y="70" width="8" height="4.2" rx="1.6" fill="#15181F"/><rect x="31" y="76.5" width="8" height="4.2" rx="1.6" fill="#15181F"/><rect x="25.5" y="93" width="13" height="4.5" rx="1" fill="#B8BEC9"/><g fill="#15181F"><circle cx="47" cy="86" r="2.4"/><circle cx="44.5" cy="93" r="2.4"/></g><g stroke="#F4F1EA" stroke-width=".7"><path d="M30.3 6v90M31.4 6v90M32.6 6v90M33.7 6v90"/></g></svg>`

const RAW_drums = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 80"><g stroke="#9AA0AC" stroke-width="1.6" fill="none"><path d="M14 20v52M10 72h8M86 14v58M80 72l6-6 6 6M70 30v12"/></g><ellipse cx="14" cy="20" rx="12" ry="2.6" fill="#E0B54A"/><ellipse cx="14" cy="24" rx="10" ry="2.2" fill="#C99B30"/><ellipse cx="86" cy="13" rx="14" ry="3" fill="#E0B54A"/><rect x="62" y="30" width="18" height="12" rx="2" fill="#F4F1EA"/><ellipse cx="71" cy="30" rx="9" ry="2.6" fill="#FFFFFF"/><rect x="62" y="35" width="18" height="2.4" fill="#FFB547"/><rect x="38" y="20" width="22" height="14" rx="2" fill="#FFB547"/><ellipse cx="49" cy="20" rx="11" ry="3" fill="#F4F1EA"/><circle cx="46" cy="54" r="22" fill="#FFB547"/><circle cx="46" cy="54" r="17" fill="#1A1206"/><circle cx="46" cy="54" r="17" fill="none" stroke="#B87A1E" stroke-width="1.4"/><text x="46" y="58" text-anchor="middle" font-family="sans-serif" font-size="9" font-weight="700" fill="#FFB547">CL</text><rect x="16" y="46" width="18" height="12" rx="2" fill="#F4F1EA"/><ellipse cx="25" cy="46" rx="9" ry="2.6" fill="#FFFFFF"/><rect x="16" y="51" width="18" height="2.4" fill="#FFB547"/><g stroke="#9AA0AC" stroke-width="1.6"><path d="M20 58l-4 14M30 58l4 14M66 42l-3 30M76 42l3 30"/></g></svg>`
const RAW_perc = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 90 92"><g stroke="#9AA0AC" stroke-width="2" fill="none" stroke-linecap="round"><path d="M22 66l-10 24M30 66v24M60 66v24M70 66l8 24M18 64h56M30 78h30"/></g><path d="M16 14c-2 10-2 30 2 50h20c4-20 4-40 2-50z" fill="#FFB547"/><path d="M18 20h20M17 40h22M18 58h20" stroke="#B87A1E" stroke-width="2"/><g fill="#C9CED8"><rect x="15" y="12" width="3" height="10" rx="1"/><rect x="26.5" y="11" width="3" height="10" rx="1"/><rect x="38" y="12" width="3" height="10" rx="1"/></g><ellipse cx="28" cy="13" rx="13" ry="3.6" fill="#F4F1EA"/><path d="M50 8c-2 10-2 34 2 56h22c4-22 4-46 2-56z" fill="#E89B2A"/><path d="M51 16h24M51 38h25M52 58h22" stroke="#B87A1E" stroke-width="2"/><g fill="#C9CED8"><rect x="49" y="6" width="3" height="10" rx="1"/><rect x="61.5" y="5" width="3" height="10" rx="1"/><rect x="74" y="6" width="3" height="10" rx="1"/></g><ellipse cx="63" cy="7" rx="14" ry="3.8" fill="#F4F1EA"/></svg>`
const RAW_tabla = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 90 92"><path d="M20 34c0 14 10 24 20 30l-6 22h22l-6-22c10-6 20-16 20-30z" fill="#FFB547"/><path d="M22 44c4 10 12 16 23 18 11-2 19-8 23-18" stroke="#B87A1E" stroke-width="2" fill="none"/><path d="M26 40l4 4 4-4 4 4 4-4 4 4 4-4 4 4 4-4 4 4 4-4 4 4" stroke="#1A1206" stroke-width="1.6" fill="none"/><path d="M34 86h22" stroke="#B87A1E" stroke-width="3"/><ellipse cx="45" cy="34" rx="25" ry="6" fill="#F4F1EA"/><ellipse cx="45" cy="34" rx="25" ry="6" fill="none" stroke="#B87A1E" stroke-width="1.6"/><g fill="#E8C9A0" stroke="#8C6A45" stroke-width="1"><path d="M10 26c4-6 10-8 16-7l6 2c2 1 2 3 0 4l-5 0 7 3c2 1 1 4-1 4l-8-2c-4 3-10 3-14 0z"/><path d="M80 22c-3-7-9-10-15-10l-7 1c-2 1-2 3 0 4h5l-7 3c-2 1-1 4 1 4l8-2c4 3 10 4 14 1z"/></g><g stroke="#FFB547" stroke-width="1.6" stroke-linecap="round"><path d="M33 16l2 4M38 13l1 4M58 6l-1 4M64 4l-2 4"/></g></svg>`
export type Inst = 'guitar' | 'piano' | 'bass' | 'drums' | 'percussion' | 'tabla' | 'cajon'
const RAW_cajon = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 70 92"><path d="M12 6h46l4 78H8z" fill="#FFB547"/><path d="M12 6h46l1 10H11z" fill="#E89B2A"/><path d="M8 84h54v4H8z" fill="#B87A1E"/><circle cx="35" cy="58" r="10" fill="#1A1206"/><circle cx="35" cy="58" r="11.5" fill="none" stroke="#B87A1E" stroke-width="1.6"/><g fill="#6B4423"><circle cx="15" cy="12" r="1.4"/><circle cx="55" cy="12" r="1.4"/><circle cx="12" cy="80" r="1.4"/><circle cx="58" cy="80" r="1.4"/></g><path d="M24 26c6 4 16 4 22 0" stroke="#B87A1E" stroke-width="1.6" fill="none"/></svg>`
const RAW: Record<Inst, string> = { guitar: RAW_guitar, piano: RAW_piano, bass: RAW_bass, drums: RAW_drums, percussion: RAW_perc, tabla: RAW_tabla, cajon: RAW_cajon }
export const INST_NAME: Record<Inst, string> = { guitar: 'Guitar', piano: 'Piano', bass: 'Bass', drums: 'Drums', percussion: 'Percussion', tabla: 'Tabla', cajon: 'Cajon' }

export function InstIcon({ inst, size = 40 }: { inst: Inst; size?: number }) {
  return <span style={{ width: size, height: size, display: 'inline-grid', placeItems: 'center' }} dangerouslySetInnerHTML={{ __html: RAW[inst].replace('<svg ', `<svg width="${size}" height="${size}" `) }} />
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
  tuner: S(<><path d="M4 16a8 8 0 0 1 16 0" /><path d="M12 16l4-5" /><path d="M4 20h16" /><path d="M12 8v1.5M7.5 10l1 1M16.5 10l-1 1" /></>),
  metronome: S(<><path d="M7 21h10l-3.5-17h-3z" /><path d="M12 15l5-8" /><path d="M8.5 15h7" /></>),
  pin: S(<><path d="M9 4h6l-1 6 3 3H7l3-3z" /><path d="M12 13v7" /></>),
  hand: S(<><path d="M8 13V5.5a1.5 1.5 0 0 1 3 0V12" /><path d="M11 11.5V4a1.5 1.5 0 0 1 3 0v7.5" /><path d="M14 11.5V6a1.5 1.5 0 0 1 3 0v8a6 6 0 0 1-6 6h-1a6 6 0 0 1-5-2.7L3.3 14a1.6 1.6 0 0 1 2.6-1.8L8 14" /></>),
  check: S(<path d="m5 12 5 5L20 7" />),
  undo: S(<><path d="M9 14 4 9l5-5" /><path d="M4 9h11a5 5 0 0 1 0 10h-3" /></>),
  hear: S(<><path d="M11 5 6 9H3v6h3l5 4z" /><path d="M15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14" /></>),
  star: (p: P) => <svg viewBox="0 0 24 24" fill="currentColor" {...p}><path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z" /></svg>,
  logo: (p: P) => <svg viewBox="0 0 52 56" {...p}><path d="M26 54C14 44 4 30 4 16 4 7 14 2 26 2s22 5 22 14c0 14-10 28-22 38z" fill="#1A1206" /><g stroke="#FFB547" strokeWidth={1.6}><path d="M15 14h22M15 22h22M15 30h22M17 10v26M23 10v26M29 10v26M35 10v26" /></g><g fill="#FFB547"><circle cx="23" cy="18" r="3" /><circle cx="29" cy="26" r="3" /><circle cx="35" cy="26" r="3" /></g></svg>,
}
