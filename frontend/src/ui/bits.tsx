import { t } from '../i18n'
// Small shared UI pieces for the v2 design: stars for chord level, countdown ring, Franco (Arabizi) conversion.

export function Stars({ n, of = 4, size = 12, on = '#FFB547', off = '#2E3854' }: { n: number; of?: number; size?: number; on?: string; off?: string }) {
  return (
    <span style={{ display: 'inline-flex', gap: 2, verticalAlign: -1 }} aria-label={`${n} of ${of} stars`}>
      {Array.from({ length: of }).map((_, i) => (
        <svg key={i} width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
          <path d="m12 2.5 2.9 5.9 6.5.9-4.7 4.6 1.1 6.5L12 17.3l-5.8 3.1 1.1-6.5L2.6 9.3l6.5-.9z" fill={i < n ? on : off} />
        </svg>
      ))}
    </span>
  )
}

/** Draining ring with the number of beats (or seconds) left on the current chord. */
export function Ring({ left, total, color = '#FFB547', size = 34, label }: { left: number; total: number; color?: string; size?: number; label?: string }) {
  const r = size / 2 - 3, L = 2 * Math.PI * r, f = total > 0 ? Math.max(0, Math.min(1, left / total)) : 0
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} style={{ flex: 'none' }} aria-label={`${label ?? left} left`}>
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#26304A" strokeWidth={3} />
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={3} strokeLinecap="round"
        strokeDasharray={`${L * f} ${L}`} transform={`rotate(-90 ${size / 2} ${size / 2})`} />
      <text x={size / 2} y={size / 2 + (size > 40 ? 6 : 4.2)} textAnchor="middle" fontSize={size > 40 ? 18 : size > 26 ? 12 : 9} fontWeight={800} fill="#E8ECF5" fontFamily="Inter">{label ?? left}</text>
    </svg>
  )
}

// ---------------- Franco (Arabizi) ----------------
// Agreed mapping: ع=3, خ=5, ح=7, ء/أ/إ/ؤ/ئ=2, ق=q, ط=6, غ=3', ش=sh, ص=s, ض=d, ظ=z, ث=th, ذ=z.
const CONS: Record<string, string> = {
  'ب': 'b', 'ت': 't', 'ث': 'th', 'ج': 'g', 'ح': '7', 'خ': '5', 'د': 'd', 'ذ': 'z', 'ر': 'r', 'ز': 'z', 'س': 's', 'ش': 'sh',
  'ص': 's', 'ض': 'd', 'ط': '6', 'ظ': 'z', 'ع': '3', 'غ': "3'", 'ف': 'f', 'ق': 'q', 'ك': 'k', 'ل': 'l', 'م': 'm', 'ن': 'n',
  'ه': 'h', 'ء': '2', 'ؤ': '2', 'ئ': '2', 'پ': 'p', 'ڤ': 'v', 'گ': 'g',
}
const FATHA = 'َ', DAMMA = 'ُ', KASRA = 'ِ', SUKUN = 'ْ', SHADDA = 'ّ'
const TANWEEN: Record<string, string> = { 'ً': 'an', 'ٌ': 'un', 'ٍ': 'in' }

const LONG_NEXT = new Set(['ا', 'ى', 'ة', 'و', 'ي'])
const HARAKA = /[\u064B-\u0652]/

function francoWord(w: string): string {
  if (w === 'الله' || w === 'لله') return w === 'الله' ? 'allah' : 'lillah'
  const voweled = HARAKA.test(w)
  type U = { t: 'c' | 'v'; s: string }
  const u: U[] = []
  const ch = [...w]
  const lastV = () => u.length > 0 && u[u.length - 1].t === 'v'
  for (let i = 0; i < ch.length; i++) {
    const c = ch[i], next = ch[i + 1], end = i === ch.length - 1
    if (c === FATHA) { u.push({ t: 'v', s: 'a' }); continue }
    if (c === DAMMA) { if (!end) u.push({ t: 'v', s: 'u' }); continue }
    if (c === KASRA) { if (!end) u.push({ t: 'v', s: 'i' }); continue }
    if (c === SUKUN || c === '\u0640') continue
    if (c === SHADDA) {
      let k = u.length - 1; while (k >= 0 && u[k].t === 'v') k--
      if (k >= 0) u.splice(k + 1, 0, { t: 'c', s: u[k].s })
      continue
    }
    if (TANWEEN[c]) { u.push({ t: 'v', s: TANWEEN[c] }); continue }
    if (c === 'ا' || c === 'ى' || c === 'آ') { if (!(lastV() && u[u.length - 1].s === 'a')) u.push({ t: 'v', s: 'a' }); continue }
    if (c === 'أ' || c === 'إ') { if (i === 0) u.push({ t: 'v', s: c === 'إ' ? 'e' : 'a' }); else u.push({ t: 'c', s: '2' }); continue }
    if (c === 'ة') { u.push({ t: 'v', s: 'a' }); continue }
    if (c === 'و' || c === 'ي') {
      const cons = c === 'و' ? 'w' : 'y', vow = c === 'و' ? 'ou' : 'i'
      if (i === 0 || (next && LONG_NEXT.has(next) && next !== c) || (next && HARAKA.test(next) && next !== SUKUN && next !== SHADDA) || lastV()) u.push({ t: 'c', s: cons })
      else u.push({ t: 'v', s: vow })
      continue
    }
    const m = CONS[c]
    u.push(m ? { t: 'c', s: m } : { t: 'v', s: c })
  }
  // add a light "a" to break consonant clusters at the start (always) and the end (when no vowels are written)
  const out: U[] = []
  u.forEach((x, k) => {
    out.push(x)
    const nx = u[k + 1]
    if (x.t === 'c' && nx && nx.t === 'c' && x.s !== nx.s && (k === 0 || (!voweled && k + 1 === u.length - 1))) out.push({ t: 'v', s: 'a' })
  })
  return out.map((x) => x.s).join('')
}

/** Arabic → Franco (Arabizi). Approximate when short vowels aren't written; users can edit any line. */
export function franco(text: string): string {
  return text
    .split(/(\s+)/)
    .map((tok) => {
      if (/^\s+$/.test(tok)) return tok
      let w = tok, pre = ''
      // conjunction و + word → wa-
      if (/^و[^او]/.test(w) && [...w].filter((c) => !HARAKA.test(c)).length > 3 && !/^(وا|وي)/.test(w)) { pre = 'wa-'; w = w.slice(1).replace(/^[\u064B-\u0652]+/, '') }
      // definite article: ال → el-
      if (/^(و|ف|ب|ل|ك)?ال/.test(w) && w.length > 3) {
        const m = w.match(/^(و|ف|ب|ل|ك)?ال/)!
        pre = (m[1] ? francoWord(m[1]) + (m[1] === 'و' ? 'a' : 'i') + '-' : '') + 'el-'
        w = w.slice(m[0].length)
      }
      return (pre + francoWord(w)).replace(/^wa-a/, 'wa-a').replace(/-2a/, '-a')
    })
    .join('')
}

export const isArabic = (s: string) => /[؀-ۿ]/.test(s)

/** Centered Cancel / Confirm pop-up. */
export function Confirm({ icon, tone = '', title, text, onYes, onNo }: { icon?: any; tone?: string; title: string; text: string; onYes: () => void; onNo: () => void }) {
  return <div className="n-scrim n-confirm-wrap" onClick={onNo}><div className="n-confirm" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
    {icon && <div className={'n-confirm-ic ' + tone}>{icon}</div>}
    <h3>{title}</h3>
    <p>{text}</p>
    <div className="n-confirm-btns"><button onClick={onNo}>{t('Cancel')}</button><button className="primary" onClick={onYes}>{t('Confirm')}</button></div>
  </div></div>
}
const YtMark = () => <svg viewBox="0 0 28 20" width="34" height="24" aria-hidden="true"><rect width="28" height="20" rx="5.5" fill="#FF0033" /><path d="M11.2 5.8 18.6 10l-7.4 4.2z" fill="#fff" /></svg>
/** Asks before turning the video on: it takes room at the top of the song screen. */
export function ConfirmVideo({ onYes, onNo }: { onYes: () => void; onNo: () => void }) {
  return <Confirm icon={<YtMark />} title={t('Show the video?')} text={t('The video takes space at the top of the song screen, so the chords and buttons get smaller. It also needs internet.')} onYes={onYes} onNo={onNo} />
}
