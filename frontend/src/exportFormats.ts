// File formats for the export screen. Page-based formats (PDF, images) rasterise the exact preview pages,
// so Arabic shaping and right-to-left layout come out exactly as shown. Text formats are built from the
// same song model, so they carry the same chords, key, tempo and time.
import { toCanvas } from 'html-to-image'
import { isNative } from './api'
import { deliver } from './export'
import type { Line, Measure } from './songModel'

export const PAGE = { a4: { w: 794, h: 1123, pt: 'a4' }, letter: { w: 816, h: 1056, pt: 'letter' } } as const
export type PageSize = keyof typeof PAGE

export const safeName = (s: string) => s.replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'chord-sheet'

export async function rasterise(el: HTMLElement, ratio = 2): Promise<HTMLCanvasElement> {
  await document.fonts.ready
  return toCanvas(el, { pixelRatio: ratio, backgroundColor: '#ffffff', cacheBust: true, style: { transform: 'none', margin: '0' } })
}

export async function pagesToPDF(pages: HTMLElement[], size: PageSize, name: string, onStep?: (i: number) => void) {
  const { jsPDF } = await import('jspdf')
  const pdf = new jsPDF({ unit: 'pt', format: PAGE[size].pt })
  const pw = pdf.internal.pageSize.getWidth(), ph = pdf.internal.pageSize.getHeight()
  for (let i = 0; i < pages.length; i++) {
    onStep?.(i)
    const c = await rasterise(pages[i])
    if (i) pdf.addPage()
    pdf.addImage(c.toDataURL('image/jpeg', 0.92), 'JPEG', 0, 0, pw, ph)
  }
  await deliver(`${safeName(name)}.pdf`, 'application/pdf', pdf.output('blob'))
}

export async function pageImages(pages: HTMLElement[], onStep?: (i: number) => void): Promise<HTMLCanvasElement[]> {
  const out: HTMLCanvasElement[] = []
  for (let i = 0; i < pages.length; i++) { onStep?.(i); out.push(await rasterise(pages[i])) }
  return out
}

const toBlob = (c: HTMLCanvasElement, type = 'image/png') => new Promise<Blob>((res) => c.toBlob((b) => res(b!), type, 0.92))

/** Several files at once: one share sheet on the phone, one download each on the computer. */
export async function deliverMany(files: { name: string; mime: string; blob: Blob }[]) {
  if (files.length === 1) return deliver(files[0].name, files[0].mime, files[0].blob)
  if (isNative()) {
    const { Filesystem, Directory } = await import('@capacitor/filesystem')
    const { Share } = await import('@capacitor/share')
    const uris: string[] = []
    for (const f of files) {
      const b64: string = await new Promise((res) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1]); r.readAsDataURL(f.blob) })
      uris.push((await Filesystem.writeFile({ path: f.name, data: b64, directory: Directory.Cache })).uri)
    }
    await Share.share({ title: files[0].name, files: uris })
    return
  }
  for (const f of files) {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(f.blob); a.download = f.name; a.click()
    await new Promise((r) => setTimeout(r, 350))
  }
}

export async function pagesToPNG(pages: HTMLElement[], name: string, onStep?: (i: number) => void) {
  const cs = await pageImages(pages, onStep)
  const files = await Promise.all(cs.map(async (c, i) => ({ name: `${safeName(name)}${cs.length > 1 ? ` - ${i + 1}` : ''}.png`, mime: 'image/png', blob: await toBlob(c) })))
  await deliverMany(files)
}

// ------------------------------------------------------------------ text model shared by Word / Slides / ChordPro
export interface TextSong {
  title: string; artist: string; key: string; tempo: string; time: string; capo: number
  rtl: boolean
  lines: Line[]
  measures: Measure[]
  name: (l: string) => string // chord label -> printed name
  helper: (line: Line) => string // Franco / translation line under a lyric line ('' = none)
  section: (n: string) => string
}

function headerText(s: TextSong) {
  return `Key: ${s.key}   ·   Tempo: ${s.tempo}   ·   Time: ${s.time}`
}

// ------------------------------------------------------------------ ChordPro
export function chordPro(s: TextSong, withLyrics: boolean): string {
  const out = [`{title: ${s.title}}`]
  if (s.artist) out.push(`{artist: ${s.artist}}`)
  out.push(`{key: ${s.key.split(" (")[0].replace(" major", "").replace(" minor", "m")}}`, `{tempo: ${s.tempo.replace(/\D.*$/, "")}}`, `{time: ${s.time}}`)
  if (s.capo) out.push(`{capo: ${s.capo}}`)
  out.push('')
  if (withLyrics && s.lines.length) {
    let env = ''
    const close = () => { if (env) out.push(`{end_of_${env}}`, ''); env = '' }
    for (const ln of s.lines) {
      if (ln.section) {
        close()
        const n = ln.section.toLowerCase()
        env = /chorus/.test(n) ? 'chorus' : /bridge/.test(n) ? 'bridge' : /verse/.test(n) ? 'verse' : ''
        out.push(env ? `{start_of_${env}: ${s.section(ln.section)}}` : `{comment: ${s.section(ln.section)}}`)
      }
      if (ln.inst) { out.push(ln.inst.map((c) => `[${s.name(c.label)}]`).join(' ')); continue }
      out.push(ln.words.map((w) => (w.chord ? `[${s.name(w.chord)}]` : '') + w.word).join(' '))
      const h = s.helper(ln)
      if (h) out.push(`{comment_italic: ${h}}`)
    }
    close()
  } else {
    let row: string[] = []
    s.measures.forEach((m, i) => {
      if (m.section) { if (row.length) out.push('| ' + row.join(' | ') + ' |'); row = []; out.push(`{comment: ${s.section(m.section)}}`) }
      row.push(m.cells.map((c) => (c.label ? `[${s.name(c.label)}]` : '.')).join(' '))
      if (row.length === 4 || i === s.measures.length - 1) { out.push('| ' + row.join(' | ') + ' |'); row = [] }
    })
  }
  return out.join('\n') + '\n'
}

// ------------------------------------------------------------------ worship apps
function slides(s: TextSong, perSlide = 2): { name: string; lines: string[] }[] {
  const out: { name: string; lines: string[] }[] = []
  let cur = null as { name: string; lines: string[] } | null
  let n = 0
  for (const ln of s.lines) {
    if (ln.inst || !ln.words.length) continue
    if (ln.section || !cur || cur.lines.length >= perSlide) {
      const prevName: string = cur ? cur.name : `Verse ${++n}`
      cur = { name: ln.section ? s.section(ln.section) : prevName, lines: [] }
      out.push(cur)
    }
    cur.lines.push(ln.text || ln.words.map((w) => w.word).join(' '))
  }
  return out
}

const esc = (x: string) => x.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

/** OpenLyrics 0.9 XML — imported by OpenLP, EasyWorship 7, ProPresenter 7 (via import), FreeWorship… */
export function openLyrics(s: TextSong): string {
  const sl = slides(s)
  const tag = (name: string, i: number) => {
    const n = name.toLowerCase()
    return (/chorus/.test(n) ? 'c' : /bridge/.test(n) ? 'b' : /pre/.test(n) ? 'p' : /intro/.test(n) ? 'i' : /outro|ending/.test(n) ? 'e' : 'v') + (i + 1)
  }
  return `<?xml version="1.0" encoding="UTF-8"?>
<song xmlns="http://openlyrics.info/namespace/2009/song" version="0.9" createdIn="Chord Lab">
  <properties>
    <titles><title>${esc(s.title)}</title></titles>
    ${s.artist ? `<authors><author>${esc(s.artist)}</author></authors>` : ''}
    <key>${esc(s.key)}</key>
    <tempo type="bpm">${esc(s.tempo.replace(/\D.*$/, ''))}</tempo>
    <timeSignature>${esc(s.time)}</timeSignature>
  </properties>
  <lyrics>
${sl.map((v, i) => `    <verse name="${tag(v.name, i)}"${s.rtl ? ' lang="ar"' : ''}><lines>${v.lines.map(esc).join('<br/>')}</lines></verse>`).join('\n')}
  </lyrics>
</song>
`
}

/** Plain text, one blank line between slides — the "import from text" format of EasyWorship / ProPresenter / ZionWorx. */
export function worshipText(s: TextSong): string {
  return [s.title, ...slides(s).flatMap((v) => ['', v.name, ...v.lines])].join('\r\n') + '\r\n'
}

// ------------------------------------------------------------------ Word
export async function toDocx(songs: TextSong[], mode: 'sheet' | 'lyrics' | 'grid' | 'images', size: PageSize, images: HTMLCanvasElement[] = []): Promise<Blob> {
  const d = await import('docx')
  const { Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell, WidthType, AlignmentType, ImageRun, BorderStyle, PageBreak } = d
  const children: any[] = []
  const pageW = size === 'a4' ? 11906 : 12240, pageH = size === 'a4' ? 16838 : 15840
  if (mode === 'images') {
    for (const c of images) {
      const data = new Uint8Array(await (await toBlob(c)).arrayBuffer())
      const w = 600, h = Math.round((c.height / c.width) * w)
      children.push(new Paragraph({ children: [new ImageRun({ type: 'png', data, transformation: { width: w, height: h } } as any)] }))
    }
  } else {
    songs.forEach((s, si) => {
      if (si) children.push(new Paragraph({ children: [new PageBreak()] }))
      const P = (runs: any[], extra: any = {}) => new Paragraph({ bidirectional: s.rtl, alignment: s.rtl ? AlignmentType.RIGHT : AlignmentType.LEFT, children: runs, ...extra })
      const R = (text: string, o: any = {}) => new TextRun({ text, rightToLeft: s.rtl, font: s.rtl ? 'Arial' : 'Calibri', ...o })
      children.push(P([R(s.title, { bold: true, size: 40 })]))
      if (s.artist) children.push(P([R(s.artist, { color: '666666', size: 22 })]))
      children.push(P([R(headerText(s) + (s.capo ? `   ·   Capo ${s.capo}` : ''), { color: '7A4A00', size: 20, bold: true })], { spacing: { after: 240 } }))
      if (mode === 'grid') {
        let rows: Measure[][] = [], cur: Measure[] = []
        s.measures.forEach((m) => { if ((m.section && cur.length) || cur.length === 4) { rows.push(cur); cur = [] } cur.push(m) })
        if (cur.length) rows.push(cur)
        const border = { style: BorderStyle.SINGLE, size: 12, color: '111111' }
        rows.forEach((row) => {
          if (row[0].section) children.push(P([R(s.section(row[0].section), { bold: true, color: '0D1220', size: 22 })], { spacing: { before: 160 } }))
          const cells = (fn: (m: Measure) => string, o: any) => row.map((m) => new TableCell({ width: { size: 25, type: WidthType.PERCENTAGE }, borders: { top: border, bottom: border, left: border, right: border },
            children: [P([R(fn(m), o)])] }))
          const trs = [new TableRow({ children: cells((m) => m.cells.map((c) => (c.label ? s.name(c.label) : '·')).join('   '), { bold: true, size: 24 }) })]
          if (row.some((m) => m.words.length)) trs.push(new TableRow({ children: cells((m) => m.words.join(' '), { size: 18, color: '444444' }) }))
          children.push(new Table({ rows: trs, width: { size: 100, type: WidthType.PERCENTAGE }, visuallyRightToLeft: s.rtl } as any))
        })
      } else {
        for (const ln of s.lines) {
          if (ln.section) children.push(P([R(s.section(ln.section), { bold: true, color: '0D1220', size: 22 })], { spacing: { before: 200 } }))
          if (ln.inst) { if (mode === 'sheet') children.push(P([R(ln.inst.map((c) => s.name(c.label)).join('  |  '), { bold: true, color: 'B45309', size: 22 })])); continue }
          const runs: any[] = []
          ln.words.forEach((w, i) => {
            if (mode === 'sheet' && w.chord) runs.push(R(s.name(w.chord), { bold: true, color: 'B45309', superScript: true, size: 26 }))
            runs.push(R(w.word + (i < ln.words.length - 1 ? ' ' : ''), { size: 26 }))
          })
          children.push(P(runs, { spacing: { after: 60 } }))
          const h = s.helper(ln)
          if (h) children.push(P([new TextRun({ text: h, italics: true, color: '777777', size: 20 })], { bidirectional: false, alignment: s.rtl ? AlignmentType.RIGHT : AlignmentType.LEFT }))
        }
      }
    })
  }
  const doc = new Document({ creator: 'Chord Lab', title: songs[0]?.title || 'Chord Lab',
    sections: [{ properties: { page: { size: { width: pageW, height: pageH }, margin: { top: 900, bottom: 900, left: 900, right: 900 } } }, children }] })
  return Packer.toBlob(doc)
}

// ------------------------------------------------------------------ Slides
export async function toPptx(songs: TextSong[], withChords: boolean, chordsOnly: boolean): Promise<Blob> {
  const { default: PptxGenJS } = await import('pptxgenjs')
  const p = new PptxGenJS()
  p.layout = 'LAYOUT_16x9'
  p.title = songs[0]?.title || 'Chord Lab'
  for (const s of songs) {
    const face = s.rtl ? 'Arial' : 'Calibri'
    const t = p.addSlide(); t.background = { color: '0D1220' }
    t.addText(s.title, { x: 0.5, y: 1.6, w: 9, h: 1, fontSize: 40, bold: true, color: 'FFFFFF', align: 'center', fontFace: face, rtlMode: s.rtl })
    if (s.artist) t.addText(s.artist, { x: 0.5, y: 2.6, w: 9, h: 0.5, fontSize: 20, color: '8A94AD', align: 'center', fontFace: face })
    t.addText(headerText(s) + (s.capo ? `  ·  Capo ${s.capo}` : ''), { x: 0.5, y: 3.4, w: 9, h: 0.5, fontSize: 16, color: 'FFB547', align: 'center', fontFace: 'Calibri' })
    if (chordsOnly || !s.lines.length) {
      const rows: string[] = []
      let row: string[] = []
      s.measures.forEach((m, i) => { row.push(m.cells.filter((c) => c.label).map((c) => s.name(c.label)).join(' ') || '%'); if (row.length === 4 || i === s.measures.length - 1) { rows.push('|  ' + row.join('  |  ') + '  |'); row = [] } })
      for (let i = 0; i < rows.length; i += 5) {
        const sl = p.addSlide(); sl.background = { color: '0D1220' }
        sl.addText(rows.slice(i, i + 5).join('\n'), { x: 0.4, y: 0.4, w: 9.2, h: 4.8, fontSize: 28, bold: true, color: 'FFB547', align: 'center', valign: 'middle', fontFace: 'Calibri', rtlMode: s.rtl })
      }
      continue
    }
    let buf: Line[] = [], name = ''
    const flush = () => {
      if (!buf.length) return
      const sl = p.addSlide(); sl.background = { color: '0D1220' }
      if (name) sl.addText(name, { x: 0.4, y: 0.2, w: 9.2, h: 0.4, fontSize: 14, color: '8A94AD', align: s.rtl ? 'right' : 'left', fontFace: face })
      const runs: any[] = []
      buf.forEach((ln, k) => {
        ln.words.forEach((w, i) => {
          if (withChords && w.chord) runs.push({ text: s.name(w.chord) + ' ', options: { color: 'FFB547', bold: true, fontSize: 20, superscript: true } })
          runs.push({ text: w.word + (i < ln.words.length - 1 ? ' ' : ''), options: { color: 'FFFFFF', fontSize: 34 } })
        })
        const h = s.helper(ln)
        if (h) runs.push({ text: '', options: { breakLine: true } }, { text: h, options: { color: '8A94AD', fontSize: 18, italic: true } })
        if (k < buf.length - 1) runs.push({ text: '', options: { breakLine: true } })
      })
      sl.addText(runs, { x: 0.4, y: 0.8, w: 9.2, h: 4.4, align: 'center', valign: 'middle', fontFace: face, rtlMode: s.rtl, lineSpacingMultiple: 1.3 })
      buf = []
    }
    for (const ln of s.lines) {
      if (ln.inst || !ln.words.length) continue
      if (ln.section) { flush(); name = s.section(ln.section) }
      buf.push(ln)
      if (buf.length >= 2) flush()
    }
    flush()
  }
  return (await p.write({ outputType: 'blob' })) as Blob
}
