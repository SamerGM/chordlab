// Find the right lyrics for a song. Order: My lyrics library → YouTube (uploader's captions, description)
// → St-Takla → Taranim Arabia → Hymnary.org → (English: LRCLIB) → what the AI heard.
// Every candidate is scored against the words actually sung, so the app can show "% match".
// The phone fetches pages itself (no CORS there); the desktop / web app goes through the local server.
import { Analysis, api, isNative } from './api'
import { onDevice } from './engine/client'

export type SourceId = 'library' | 'youtube' | 'captions' | 'sttakla' | 'taranim' | 'hymnary' | 'lrclib' | 'ai' | 'paste'
export const SOURCE_NAME: Record<SourceId, string> = {
  library: 'My lyrics library', youtube: 'YouTube description', captions: 'YouTube captions', sttakla: 'St-Takla', taranim: 'Taranim Arabia',
  hymnary: 'Hymnary.org', lrclib: 'LRCLIB', ai: 'What the AI heard', paste: 'Pasted',
}
export interface Candidate { source: SourceId; title: string; url: string; text: string; matched?: number; coverage?: number }

async function native() {
  const { registerPlugin } = await import('@capacitor/core')
  return registerPlugin<{
    httpGet(o: { url: string }): Promise<{ status: number; body: string; url: string }>
    info(o: { url: string }): Promise<{ title: string; channel: string; description: string; subtitles: { lang: string; auto: boolean; format: string; url: string }[] }>
  }>('LinkImport')
}

export async function httpGet(url: string): Promise<{ status: number; body: string; url: string }> {
  if (isNative()) return (await native()).httpGet({ url })
  return api(`/api/fetch?url=${encodeURIComponent(url)}`)
}

const decode = (s: string) => s.replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n)).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCharCode(parseInt(n, 16)))
  .replace(/&nbsp;/g, ' ').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')

/** HTML → text lines (block tags become line breaks). */
export function htmlLines(html: string): string[] {
  const body = html.replace(/<script[\s\S]*?<\/script>/gi, '').replace(/<style[\s\S]*?<\/style>/gi, '').replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<(br|\/p|\/div|\/li|\/h\d|\/tr|p|div|li|tr|h\d)\b[^>]*>/gi, '\n').replace(/<[^>]+>/g, '')
  return decode(body).split('\n').map((l) => l.replace(/\s+/g, ' ').trim())
}

const AR = /[؀-ۿ]/
const JUNK = /(copyright|©|جميع الحقوق|share|facebook|twitter|whatsapp|تحميل|download|subscribe|اشترك|cookie|login|تسجيل|search|بحث|الرئيسية|home|menu|القائمة|next|previous|السابق|التالي|http)/i

/** The longest block of short lyric-like lines (blank lines allowed inside) in the language wanted. */
export function extractLyrics(lines: string[], arabic: boolean): string {
  const ok = (l: string) => l.length >= 2 && l.length <= 90 && !JUNK.test(l) && (arabic ? AR.test(l) : /[a-z]/i.test(l) && !AR.test(l))
  let best: string[] = [], cur: string[] = [], blanks = 0
  const close = () => { while (cur.length && !cur[cur.length - 1]) cur.pop(); if (cur.filter(Boolean).length > best.filter(Boolean).length) best = cur; cur = []; blanks = 0 }
  for (const l of lines) {
    if (!l) { if (cur.length && ++blanks <= 2) cur.push(''); else if (cur.length) close(); continue }
    if (ok(l)) { cur.push(l); blanks = 0 } else if (/^(\(|\[)?\s*(قرار|القرار|كورال|ردة|verse|chorus|refrain|\d+\s*[-.)])/i.test(l) && cur.length) cur.push(l)
    else close()
  }
  close()
  const out = best.filter((l, i) => l || (i && best[i - 1]))
  return out.filter(Boolean).length >= 3 ? out.join('\n').trim() : ''
}

/** Search a site through DuckDuckGo's HTML page (fallback: Bing); returns result URLs on that site. */
async function siteSearch(site: string, q: string, path = ''): Promise<string[]> {
  const ddg = (async () => {
    const r = await withTimeout(httpGet(`https://html.duckduckgo.com/html/?q=${encodeURIComponent(`site:${site} ${q}`)}`), 5000)
    const out: string[] = []
    for (const m of r.body.matchAll(/uddg=([^&"]+)/g)) { const u = decodeURIComponent(m[1]); if (u.includes(site) && u.includes(path) && !out.includes(u)) out.push(u) }
    if (!out.length) throw new Error('none')
    return out
  })()
  const bing = (async () => {
    const r = await withTimeout(httpGet(`https://www.bing.com/search?q=${encodeURIComponent(`site:${site} ${q}`)}`), 5000)
    const out: string[] = []
    for (const m of r.body.matchAll(/<h2[^>]*><a[^>]+href="(https?:\/\/[^"]+)"/g)) { const u = decode(m[1]); if (u.includes(site) && u.includes(path) && !out.includes(u)) out.push(u) }
    if (!out.length) throw new Error('none')
    return out
  })()
  // whichever search engine answers first with results wins
  try { return (await (Promise as any).any([ddg, bing])).slice(0, 3) } catch { return [] }
}

async function fromPages(source: SourceId, urls: string[], arabic: boolean, pick?: (lines: string[]) => string): Promise<Candidate[]> {
  const got = await Promise.all(urls.slice(0, 2).map(async (u) => {
    try {
      const r = await withTimeout(httpGet(u), 6000)
      if (r.status >= 400 || !r.body) return null
      const lines = htmlLines(r.body)
      const text = (pick && pick(lines)) || extractLyrics(lines, arabic)
      const title = decode((r.body.match(/<title>([^<]*)<\/title>/i) || [])[1] || '').trim()
      return text ? { source, title, url: u, text } as Candidate : null
    } catch { return null }
  }))
  return got.filter((x): x is Candidate => !!x)
}

export function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return Promise.race([p, new Promise<T>((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))])
}

/** Clean a video title into a lyrics search query. */
export function searchQuery(title: string, firstLine = ''): string {
  let t = title.replace(/\(.*?\)|\[.*?\]|【.*?】/g, ' ').replace(/[|｜\-–—_:]+.*$/, (m) => (m.length < title.length / 2 ? '' : m))
  t = t.replace(/\b(official|video|lyrics?|audio|hd|4k|live|cover|music|clip|new)\b/gi, ' ').replace(/(ترنيمة|ترنيمه|ترانيم|كلمات|فيديو|كليب|جديد|حصري)/g, ' ')
  t = t.replace(/\s+/g, ' ').trim()
  return t.length >= 4 ? t : firstLine.split(/\s+/).slice(0, 6).join(' ')
}

type Run = { at: number; list: Candidate[]; done: SourceId[]; promise: Promise<Candidate[]>; subs: Set<(l: Candidate[], d: SourceId[]) => void> }
const runs = new Map<string, Run>()

/**
 * Search every source at the same time. Results arrive through onUpdate as soon as each source answers
 * (already scored against the singing); slow sources are cut off after a few seconds. Results are kept
 * for the session, so opening Find lyrics again is instant.
 */
export function findLyrics(a: Analysis, onStep?: (s: SourceId) => void, onUpdate?: (list: Candidate[], done: SourceId[]) => void): Promise<Candidate[]> {
  const cur = runs.get(a.id)
  if (cur && Date.now() - cur.at < 30 * 60_000) {
    // already searching (or searched): join it — no second round of requests
    if (onUpdate) { cur.subs.add(onUpdate); onUpdate(cur.list, cur.done); cur.promise.finally(() => cur.subs.delete(onUpdate)) }
    return cur.promise
  }
  const run: Run = { at: Date.now(), list: [], done: [], promise: null as any, subs: new Set(onUpdate ? [onUpdate] : []) }
  runs.set(a.id, run)
  run.promise = searchAll(a, onStep, (l, d) => { run.list = l; run.done = d; run.subs.forEach((f) => f(l, d)) }).catch((e) => { runs.delete(a.id); throw e })
  return run.promise
}

async function searchAll(a: Analysis, onStep?: (s: SourceId) => void, onUpdate?: (list: Candidate[], done: SourceId[]) => void): Promise<Candidate[]> {
  const heardText = (a.lyrics?.lines || []).map((l) => l.text).join('\n')
  const arabic = AR.test(heardText || a.song.title)
  const firstLine = a.lyrics?.lines?.[0]?.text || ''
  const q = searchQuery(a.song.title, firstLine)
  const qLine = firstLine.split(/\s+/).slice(0, 6).join(' ')
  const all: Candidate[] = heardText ? [{ source: 'ai', title: '', url: '', text: heardText, matched: 1, coverage: 1 }] : []
  const done: SourceId[] = []
  const emit = () => onUpdate?.(all.filter((c) => c.source !== 'youtube' || (c.matched ?? 0) >= 0.8), [...done])
  const score = async (list: Candidate[]) => {
    if (!list.length) return
    try {
      const sc = await api<{ matched: number; coverage: number }[]>(`/api/songs/${a.id}/lyrics/score`, { method: 'POST', body: JSON.stringify({ texts: list.map((c) => c.text) }) })
      list.forEach((c, i) => { c.matched = sc[i]?.matched; c.coverage = sc[i]?.coverage })
    } catch { /* unscored */ }
  }
  const sources: [SourceId, () => Promise<Candidate[]>][] = [
    ['library', async () => {
      const hits = await api<{ title: string; text: string; source: string }[]>(`/api/lyrics_library?limit=3&q=${encodeURIComponent(q + ' ' + qLine)}`)
      return hits.map((h) => ({ source: 'library' as const, title: h.title, url: '', text: h.text }))
    }],
  ]
  const link = a.song.source_ref || ''
  if (link.startsWith('http') && /youtu/.test(link)) sources.push(['captions', async () => {
    let subs: { lang: string; text: string }[] = [], desc = ''
    if (isNative()) {
      const info = await (await native()).info({ url: link })
      desc = info.description || ''
      subs = (await Promise.all(info.subtitles.filter((x) => !x.auto).slice(0, 3).map(async (st) => { try { return { lang: st.lang, text: vttText((await withTimeout(httpGet(st.url), 5000)).body) } } catch { return null } }))).filter((x): x is { lang: string; text: string } => !!x)
    } else if (!onDevice()) {
      const r = await api<{ description: string; subtitles: { lang: string; text: string }[] }>(`/api/songs/${a.id}/lyrics/youtube`)
      desc = r.description; subs = r.subtitles
    }
    const out: Candidate[] = subs.filter((x) => x.text.split('\n').length >= 3).map((x) => ({ source: 'captions' as const, title: `${x.lang}`, url: link, text: x.text }))
    const d = extractLyrics(desc.split('\n').map((l) => l.trim()), arabic)
    if (d) out.push({ source: 'youtube', title: '', url: link, text: d })
    return out
  }])
  if (arabic) {
    sources.push(['sttakla', async () => fromPages('sttakla', await siteSearch('st-takla.org', q || qLine), true)])
    sources.push(['taranim', async () => fromPages('taranim', await siteSearch('taranimarabia.org', q || qLine, '/song/'), true)])
  }
  sources.push(['hymnary', async () => {
    const r = await withTimeout(httpGet(`https://hymnary.org/search?qu=${encodeURIComponent((qLine || q) + ' in:texts')}`), 5000)
    const urls = [...new Set([...r.body.matchAll(/href="(\/text\/[^"#?]+)"/g)].map((m) => 'https://hymnary.org' + m[1]))]
    return fromPages('hymnary', urls, arabic, (lines) => {
      const i = lines.findIndex((l) => /^Representative Text/i.test(l))
      if (i < 0) return ''
      const j = lines.findIndex((l, k) => k > i && /^(Source:|Text Information|Notes:)/i.test(l))
      return lines.slice(i + 1, j > 0 ? j : i + 80).join('\n').replace(/\n{3,}/g, '\n\n').trim()
    })
  }])
  if (!arabic) sources.push(['lrclib', async () => {
    const r = await withTimeout(httpGet(`https://lrclib.net/api/search?q=${encodeURIComponent(q)}`), 5000)
    const js = JSON.parse(r.body || '[]') as { trackName: string; artistName: string; plainLyrics: string | null; id: number }[]
    return js.filter((x) => x.plainLyrics).slice(0, 3).map((x) => ({ source: 'lrclib' as const, title: `${x.trackName} — ${x.artistName}`, url: `https://lrclib.net/api/get/${x.id}`, text: x.plainLyrics! }))
  }])
  emit()
  await Promise.all(sources.map(async ([id, fn]) => {
    onStep?.(id)
    try {
      const got = await withTimeout(fn(), id === 'library' ? 3000 : 9000)
      await score(got)
      all.splice(all.length - (heardText ? 1 : 0), 0, ...got) // keep "what the AI heard" last
    } catch { /* source slow or offline */ }
    done.push(id)
    emit()
  }))
  return all.filter((c) => c.source !== 'youtube' || (c.matched ?? 0) >= 0.8)
}

/** Start searching in the background (e.g. while the user is still on the Check screen). */
export function prefetchLyrics(a: Analysis) { findLyrics(a).catch(() => {}) }

/** Forget results after the lyrics changed. */
export function clearLyricsSearch(id: string) { runs.delete(id) }

export function vttText(vtt: string): string {
  const out: string[] = []
  for (const raw of vtt.replace(/\r/g, '').split('\n')) {
    const s = raw.replace(/<[^>]+>/g, '').trim()
    if (!s || s === 'WEBVTT' || s.includes('-->') || /^\d+$/.test(s) || /^(Kind|Language|NOTE|STYLE):?/.test(s)) continue
    if (out[out.length - 1] !== s) out.push(decode(s))
  }
  return out.join('\n')
}

/** Combined score shown to the user: how much of the text is sung × how much of the singing it covers. */
export function matchPct(c: Candidate): number {
  if (c.source === 'ai') return 100
  const m = c.matched ?? 0, cov = c.coverage ?? m
  return Math.round(100 * Math.sqrt(m * Math.max(cov, 0.01)))
}

export function tier(p: number): { label: string; color: string } {
  if (p >= 80) return { label: 'Strong match', color: '#FFB547' }
  if (p >= 50) return { label: 'Partial match', color: '#FDBA74' }
  return { label: 'Weak match', color: '#8A94AD' }
}

/** Shared text / links coming from other apps (Android "Share to Chord Lab"). */
export interface SharedItem { kind: 'text' | 'file'; text?: string; subject?: string; path?: string; name?: string; mime?: string; at: number }
export async function listenShares(cb: (s: SharedItem) => void) {
  if (!isNative()) return
  const { registerPlugin } = await import('@capacitor/core')
  const P = registerPlugin<any>('ShareIn')
  const r = await P.getPending().catch(() => ({}))
  if (r?.item) cb(r.item)
  P.addListener('shared', (it: SharedItem) => { P.getPending().catch(() => {}); cb(it) })
}
