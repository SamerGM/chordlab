// Import lyrics from worship presentation software into "My lyrics library".
//  EasyWorship 6 / 7     Songs.db + SongWords.db (SQLite, words in RTF)
//  EasyWorship 2007 / 09 Songs.DB + Songs.MB (Paradox table + memo file, words in RTF)
//  ProPresenter 6        .pro6 (XML, RTF/plain text base64 per slide)      ProPresenter 7  .pro (protobuf, RTF inside)
//  ZionWorx              .csv (after exporting the database)
//  OpenLyrics .xml · ChordPro .cho/.chopro · CCLI SongSelect .usr / .txt · plain .txt · Word .docx
import { readLyricsFile } from './pages/LyricsCheck'

export interface LibItem { title: string; artist: string; text: string; source: string; copyright?: string; key?: string }
export interface ImportResult { items: LibItem[]; notes: string[] }

// ------------------------------------------------------------------ RTF → text
const CHARSET_CP: Record<number, string> = { 0: 'windows-1252', 161: 'windows-1253', 162: 'windows-1254', 177: 'windows-1255', 178: 'windows-1256', 186: 'windows-1257', 204: 'windows-1251', 238: 'windows-1250' }
const SKIP = new Set(['fonttbl', 'colortbl', 'stylesheet', 'info', 'pict', 'header', 'footer', 'listtable', 'listoverridetable', 'rsidtbl', 'generator', 'themedata', 'colorschememapping', 'latentstyles', 'datastore', 'xmlnstbl', 'mmathPr'])

export function rtfToText(rtf: string): string {
  if (!rtf.startsWith('{\\rtf')) return rtf
  // font → codepage from the font table (\f1\fcharset178 ...)
  const fontCp: Record<string, string> = {}
  for (const m of rtf.matchAll(/\\f(\d+)[^;{}]*?\\fcharset(\d+)/g)) fontCp[m[1]] = CHARSET_CP[+m[2]] || 'windows-1252'
  const ansi = (rtf.match(/\\ansicpg(\d+)/) || [])[1]
  const baseCp = ansi ? `windows-${ansi}` : 'windows-1252'
  const out: string[] = []
  const stack: { skip: boolean; uc: number; cp: string }[] = []
  let st = { skip: false, uc: 1, cp: baseCp }
  let bytes: number[] = []
  let bytesCp = baseCp
  const flush = () => { if (bytes.length) { try { out.push(new TextDecoder(bytesCp).decode(new Uint8Array(bytes))) } catch { out.push(String.fromCharCode(...bytes)) } bytes = [] } }
  let i = 0, skipChars = 0
  while (i < rtf.length) {
    const c = rtf[i]
    if (c === '{') { flush(); stack.push(st); st = { ...st }; i++; if (rtf.startsWith('\\*', i)) st.skip = true; continue }
    if (c === '}') { flush(); st = stack.pop() || st; i++; continue }
    if (c === '\\') {
      const n = rtf[i + 1]
      if (n === "'") {
        const h = parseInt(rtf.substr(i + 2, 2), 16)
        i += 4
        if (skipChars > 0) { skipChars--; continue }
        if (!st.skip) { if (bytesCp !== st.cp) { flush(); bytesCp = st.cp } bytes.push(h) }
        continue
      }
      if (n === '\\' || n === '{' || n === '}') { flush(); if (!st.skip) out.push(n); i += 2; continue }
      if (n === '~') { flush(); if (!st.skip) out.push(' '); i += 2; continue }
      if (n === '\n' || n === '\r') { flush(); if (!st.skip) out.push('\n'); i += 2; continue }
      const m = /^\\([a-zA-Z]+)(-?\d+)? ?/.exec(rtf.slice(i, i + 40))
      if (!m) { i += 2; continue }
      i += m[0].length
      const word = m[1], arg = m[2] !== undefined ? +m[2] : null
      if (SKIP.has(word)) { st.skip = true; continue }
      if (st.skip) continue
      switch (word) {
        case 'par': case 'line': case 'sect': case 'page': flush(); out.push('\n'); break
        case 'tab': flush(); out.push('\t'); break
        case 'uc': st.uc = arg ?? 1; break
        case 'u': flush(); out.push(String.fromCharCode(arg! < 0 ? arg! + 65536 : arg!)); skipChars = st.uc; break
        case 'f': if (arg !== null && fontCp[String(arg)]) st.cp = fontCp[String(arg)]; break
        case 'emdash': flush(); out.push('—'); break
        case 'endash': flush(); out.push('–'); break
        case 'lquote': case 'rquote': flush(); out.push("'"); break
        case 'ldblquote': case 'rdblquote': flush(); out.push('"'); break
        case 'bullet': flush(); out.push('•'); break
      }
      continue
    }
    if (c === '\r' || c === '\n') { i++; continue }
    if (skipChars > 0) { skipChars--; i++; continue }
    if (!st.skip) { flush(); out.push(c) }
    i++
  }
  flush()
  return out.join('').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim()
}

// ------------------------------------------------------------------ EasyWorship 6 / 7 (SQLite)
async function sqlite() {
  const initSqlJs = (await import('sql.js')).default
  const wasm = (await import('sql.js/dist/sql-wasm.wasm?url')).default
  return initSqlJs({ locateFile: () => wasm })
}

async function easyWorship6(songsDb: File, wordsDb: File): Promise<LibItem[]> {
  const SQL = await sqlite()
  const songs = new SQL.Database(new Uint8Array(await songsDb.arrayBuffer()))
  const words = new SQL.Database(new Uint8Array(await wordsDb.arrayBuffer()))
  const cols = (db: any, table: string) => (db.exec(`PRAGMA table_info(${table})`)[0]?.values || []).map((r: any[]) => String(r[1]))
  const sc = cols(songs, 'song')
  const pick = (...names: string[]) => names.find((n) => sc.includes(n))
  const q = `SELECT rowid, ${pick('title') || "''"}, ${pick('author') || "''"}, ${pick('copyright') || "''"} FROM song`
  const out: LibItem[] = []
  const res = songs.exec(q)[0]?.values || []
  const stmt = words.prepare('SELECT words FROM word WHERE song_id = ?')
  for (const [id, title, author, copyright] of res as any[]) {
    stmt.bind([id])
    const w = stmt.step() ? String(stmt.get()[0] || '') : ''
    stmt.reset()
    const text = rtfToText(w)
    if (text.trim()) out.push({ title: String(title || 'Untitled'), artist: String(author || ''), copyright: String(copyright || ''), text, source: 'easyworship' })
  }
  stmt.free(); songs.close(); words.close()
  return out
}

// ------------------------------------------------------------------ EasyWorship 2007 / 2009 (Paradox .DB + .MB memo)
async function easyWorship2007(dbFile: File, mbFile: File): Promise<LibItem[]> {
  const db = new DataView(await dbFile.arrayBuffer())
  const mb = new DataView(await mbFile.arrayBuffer())
  const u8 = new Uint8Array(db.buffer)
  const recordSize = db.getInt16(0, true), headerSize = db.getInt16(2, true), blockSize = db.getInt8(5)
  const firstBlock = db.getInt16(14, true), numFields = db.getInt16(33, true)
  if (headerSize !== 0x800 || blockSize < 1 || blockSize > 4) throw new Error('Songs.DB is not an EasyWorship 2007/2009 database')
  const fields: { type: number; size: number; name: string }[] = []
  for (let k = 0; k < numFields; k++) fields.push({ type: u8[120 + k * 2], size: u8[121 + k * 2], name: '' })
  const namesAt = 120 + numFields * 2 + 4 + numFields * 4 + 261
  const names = new TextDecoder('latin1').decode(u8.slice(namesAt, headerSize)).split('\0')
  fields.forEach((f, k) => (f.name = names[k] || ''))
  const cp = 'windows-1252'
  const str = (b: Uint8Array) => new TextDecoder(cp).decode(b.slice(0, b.indexOf(0) >= 0 ? b.indexOf(0) : b.length))
  const memo = (b: Uint8Array): string => {
    // last 10 bytes: sub_block (int8), block_start (int16), pad, blob_size (int32), little endian
    const v = new DataView(b.buffer, b.byteOffset + b.length - 10, 10)
    const sub = v.getInt8(0), blockStart = v.getInt16(1, true), size = v.getInt32(4, true)
    if (size <= 0) return ''
    let pos = blockStart * 256
    if (pos >= mb.byteLength) return ''
    const type = mb.getInt8(pos)
    if (type === 2) pos += 9
    else if (type === 3) { if (sub < 0 || sub > 63) return ''; const sbs = mb.getUint8(pos + 11 + 5 * sub); pos = blockStart * 256 + sbs * 16 }
    else return ''
    return new TextDecoder(cp).decode(new Uint8Array(mb.buffer, pos, Math.min(size, mb.byteLength - pos)))
  }
  const out: LibItem[] = []
  let block = firstBlock, guard = 0
  while (block && guard++ < 100000) {
    const base = headerSize + (block - 1) * 1024 * blockSize
    if (base + 6 > db.byteLength) break
    const next = db.getInt16(base, true), recCount = Math.floor(db.getInt16(base + 4, true) / recordSize) + 1
    for (let r = 0; r < recCount; r++) {
      let off = base + 6 + r * recordSize
      const rec: Record<string, string> = {}
      for (const f of fields) {
        const b = u8.slice(off, off + f.size)
        off += f.size
        if (f.type === 1) rec[f.name] = str(b)
        else if (f.type === 0x0c || f.type === 0x0d) rec[f.name] = memo(b)
      }
      const words = rtfToText(rec['Words'] || '')
      if (words.trim()) out.push({ title: rec['Title'] || 'Untitled', artist: rec['Author'] || '', copyright: rec['Copyright'] || '', text: words, source: 'easyworship' })
    }
    block = next
  }
  return out
}

// ------------------------------------------------------------------ ProPresenter
const b64 = (s: string) => { try { const bin = atob(s); return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0))) } catch { return '' } }

function proPresenter6(xml: string, name: string): LibItem | null {
  const doc = new DOMParser().parseFromString(xml, 'application/xml')
  const root = doc.documentElement
  const title = root.getAttribute('CCLISongTitle') || name
  const artist = root.getAttribute('CCLIArtistCredits') || root.getAttribute('CCLIAuthor') || ''
  const parts: string[] = []
  const groups = Array.from(doc.querySelectorAll('RVSlideGrouping'))
  const blocks = groups.length ? groups : [root]
  for (const g of blocks) {
    const gname = g.getAttribute('name')
    const slides: string[] = []
    for (const el of Array.from(g.querySelectorAll('RVTextElement'))) {
      const plain = el.getAttribute('PlainText'), rtfA = el.getAttribute('RTFData')
      const child = el.querySelector('NSString[rvXMLIvarName="PlainText"], NSString[rvXMLIvarName="RTFData"]')
      let txt = plain ? b64(plain) : rtfA ? rtfToText(b64(rtfA)) : ''
      if (!txt && child?.textContent) { const v = b64(child.textContent); txt = v.startsWith('{\\rtf') ? rtfToText(v) : v }
      if (txt.trim()) slides.push(txt.trim())
    }
    if (slides.length) parts.push((gname ? `[${gname}]\n` : '') + slides.join('\n'))
  }
  const text = parts.join('\n\n')
  return text ? { title, artist, text, source: 'propresenter' } : null
}

function proPresenter7(buf: ArrayBuffer, name: string): LibItem | null {
  // protobuf: every text box carries an RTF document; pull each {\rtf1 …} out by brace matching, in order
  const s = new TextDecoder('latin1').decode(new Uint8Array(buf))
  const slides: string[] = []
  let i = s.indexOf('{\\rtf1')
  while (i >= 0) {
    let depth = 0, j = i
    for (; j < s.length; j++) { if (s[j] === '\\') { j++; continue } if (s[j] === '{') depth++; else if (s[j] === '}' && --depth === 0) break }
    const t = rtfToText(s.slice(i, j + 1)).trim()
    if (t && slides[slides.length - 1] !== t) slides.push(t)
    i = s.indexOf('{\\rtf1', j)
  }
  return slides.length ? { title: name, artist: '', text: slides.join('\n\n'), source: 'propresenter' } : null
}

// ------------------------------------------------------------------ ZionWorx / generic CSV
function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = [], cur = '', q = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++ } else q = false } else cur += c; continue }
    if (c === '"') q = true
    else if (c === ',') { row.push(cur); cur = '' }
    else if (c === '\n') { row.push(cur.replace(/\r$/, '')); rows.push(row); row = []; cur = '' }
    else cur += c
  }
  if (cur || row.length) { row.push(cur); rows.push(row) }
  return rows.filter((r) => r.some((x) => x.trim()))
}

function zionWorx(text: string): LibItem[] {
  const rows = parseCsv(text)
  if (!rows.length) return []
  const head = rows[0].map((h) => h.trim().toLowerCase())
  const hasHead = head.some((h) => /title|lyrics|words/.test(h))
  // ZionWorx export order: SongNum, Title1, Title2, Lyrics, Writer, Copyright, Keywords, DefaultStyle
  const idx = hasHead
    ? { title: head.findIndex((h) => /^title1?$|title/.test(h)), lyrics: head.findIndex((h) => /lyrics|words/.test(h)), writer: head.findIndex((h) => /writer|author|artist/.test(h)), copy: head.findIndex((h) => /copyright/.test(h)) }
    : { title: 1, lyrics: 3, writer: 4, copy: 5 }
  return rows.slice(hasHead ? 1 : 0).map((r) => ({
    title: (r[idx.title] || 'Untitled').trim(), artist: (r[idx.writer] || '').trim(), copyright: (r[idx.copy] || '').trim(),
    text: (r[idx.lyrics] || '').replace(/\r/g, '').trim(), source: 'zionworx',
  })).filter((x) => x.text)
}

// ------------------------------------------------------------------ CCLI SongSelect
function ccliUsr(text: string): LibItem | null {
  const get = (k: string) => (text.match(new RegExp(`^${k}=(.*)$`, 'm')) || [])[1] || ''
  const fields = get('Fields').split('/t'), words = get('Words').split('/t')
  if (!words.join('').trim()) return null
  const body = words.map((w, k) => `${fields[k] ? `[${fields[k]}]\n` : ''}${w.split('/n').join('\n')}`).join('\n\n')
  return { title: get('Title'), artist: get('Author').replace(/\|/g, ', '), copyright: get('Copyright'), key: get('Keys'), text: body, source: 'ccli' }
}

function ccliText(text: string, name: string): LibItem {
  const lines = text.replace(/\r/g, '').split('\n')
  const footer = lines.findIndex((l) => /^(CCLI Song|CCLI License|©|Copyright|For use solely)/i.test(l.trim()))
  const body = (footer > 0 ? lines.slice(0, footer) : lines)
  const title = body.find((l) => l.trim())?.trim() || name
  const isCcli = footer > 0
  const rest = isCcli ? body.slice(body.indexOf(body.find((l) => l.trim())!) + 1) : body
  const artist = isCcli ? (lines.slice(footer).find((l) => !/^(CCLI|©|Copyright|For use)/i.test(l.trim()) && l.trim()) || '').trim() : ''
  return { title: isCcli ? title : name, artist, text: rest.join('\n').replace(/^\n+/, '').replace(/\n{3,}/g, '\n\n').trim(), source: isCcli ? 'ccli' : 'file' }
}

// ------------------------------------------------------------------ entry point
const base = (n: string) => n.replace(/\.[^.]+$/, '')
const isBinary = (b: Uint8Array) => b.slice(0, 2000).some((x) => x === 0)

export async function importWorshipFiles(files: File[]): Promise<ImportResult> {
  const items: LibItem[] = [], notes: string[] = []
  const byName = (re: RegExp) => files.find((f) => re.test(f.name))
  const used = new Set<File>()
  // EasyWorship 6/7 pair
  const s6 = byName(/^songs\.db$/i), w6 = byName(/^songwords\.db$/i)
  if (s6 && w6) {
    try { const r = await easyWorship6(s6, w6); items.push(...r); notes.push(`EasyWorship: ${r.length} songs`) } catch (e: any) { notes.push(`EasyWorship: ${e.message}`) }
    used.add(s6); used.add(w6)
  } else if (w6 || (s6 && !byName(/^songs\.mb$/i))) {
    // Songs.DB alone could be EW 2007 — check the header
    const f = (s6 || w6)!
    const head = new Uint8Array(await f.slice(0, 16).arrayBuffer())
    if (new TextDecoder().decode(head).startsWith('SQLite format')) { notes.push(t2('EasyWorship 6/7: pick both Songs.db and SongWords.db')); used.add(f) }
  }
  const s7 = byName(/^songs\.db$/i), mb = byName(/^songs\.mb$/i)
  if (s7 && mb && !used.has(s7)) {
    try { const r = await easyWorship2007(s7, mb); items.push(...r); notes.push(`EasyWorship 2007/2009: ${r.length} songs`) } catch (e: any) { notes.push(`EasyWorship 2007/2009: ${e.message}`) }
    used.add(s7); used.add(mb)
  } else if (mb && !used.has(mb)) { notes.push(t2('EasyWorship 2007/2009: pick both Songs.DB and Songs.MB')); used.add(mb) }

  for (const f of files) {
    if (used.has(f)) continue
    const ext = (f.name.split('.').pop() || '').toLowerCase()
    try {
      if (ext === 'pro6' || ext === 'pro5' || ext === 'pro4') { const it = proPresenter6(await f.text(), base(f.name)); if (it) items.push(it); continue }
      if (ext === 'pro') {
        const buf = await f.arrayBuffer()
        if (isBinary(new Uint8Array(buf))) { const it = proPresenter7(buf, base(f.name)); if (it) items.push(it); continue }
      }
      if (ext === 'csv') { const r = zionWorx(await f.text()); items.push(...r); notes.push(`${f.name}: ${r.length} songs`); continue }
      if (ext === 'usr') { const it = ccliUsr(await f.text()); if (it) items.push(it); continue }
      if (ext === 'txt') { const tx = await f.text(); const it = ccliText(tx, base(f.name)); if (it.text) items.push(it); continue }
      if (['xml', 'cho', 'chopro', 'chordpro', 'crd', 'pro', 'docx'].includes(ext)) {
        const r = await readLyricsFile(f)
        if (r.text.trim()) items.push({ title: r.title, artist: '', text: r.text, source: ext === 'xml' ? 'openlyrics' : ext === 'docx' ? 'word' : 'chordpro' })
        continue
      }
      notes.push(`${f.name}: ${t2('not a lyrics file')}`)
    } catch (e: any) { notes.push(`${f.name}: ${e.message}`) }
  }
  return { items, notes }
}
const t2 = (s: string) => s

export const IMPORT_ACCEPT = '.db,.mb,.pro,.pro6,.pro5,.pro4,.csv,.xml,.cho,.chopro,.chordpro,.crd,.usr,.txt,.docx'
