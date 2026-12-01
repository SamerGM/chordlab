// Client-side export of a rendered chord sheet: the browser already shapes Arabic and lays out RTL
// correctly, so we rasterise the DOM (html-to-image) and wrap it in PDF pages (jsPDF).
import { toCanvas } from 'html-to-image'
import { isNative } from './api'

async function render(el: HTMLElement, bg: string, pixelRatio = 2): Promise<HTMLCanvasElement> {
  await document.fonts.ready
  return toCanvas(el, { pixelRatio, backgroundColor: bg, cacheBust: true, style: { margin: '0' } })
}

function b64(dataUrl: string) { return dataUrl.split(',')[1] }

export async function deliver(name: string, mime: string, data: Blob | string) {
  const blob = typeof data === 'string' ? await (await fetch(data)).blob() : data
  if (isNative()) {
    // Android app: write to cache and open the system share sheet (WhatsApp, Drive, Files, print…)
    const { Filesystem, Directory } = await import('@capacitor/filesystem')
    const { Share } = await import('@capacitor/share')
    const reader = new FileReader()
    const base64: string = await new Promise((res) => { reader.onload = () => res(b64(String(reader.result))); reader.readAsDataURL(blob) })
    const w = await Filesystem.writeFile({ path: name, data: base64, directory: Directory.Cache })
    await Share.share({ title: name, files: [w.uri] })
    return
  }
  const file = new File([blob], name, { type: mime })
  const nav = navigator as Navigator & { canShare?: (d: any) => boolean }
  if (nav.canShare?.({ files: [file] }) && /Android|iPhone|iPad/i.test(navigator.userAgent)) {
    try { await nav.share({ files: [file], title: name }); return } catch { /* cancelled -> fall back to download */ }
  }
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 5000)
}

const safe = (s: string) => s.replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'chord-sheet'

export async function exportPNG(el: HTMLElement, title: string, bg: string) {
  const c = await render(el, bg)
  await deliver(`${safe(title)}.png`, 'image/png', c.toDataURL('image/png'))
}

/** A4 PDF: the sheet is rendered once, then sliced into pages at line boundaries. */
export async function exportPDF(src: HTMLElement, title: string, bg: string) {
  const { jsPDF } = await import('jspdf')
  // Lay the sheet out at a fixed print width (independent of the phone screen) so A4 pages hold
  // a sensible amount of text, then rasterise that clone.
  const holder = document.createElement('div')
  holder.style.cssText = 'position:fixed;left:-10000px;top:0;width:720px;'
  const el = src.cloneNode(true) as HTMLElement
  el.style.width = '720px'
  el.style.fontSize = '20px'
  holder.appendChild(el)
  src.parentElement!.appendChild(holder)
  try { await pdfFromElement(el, title, bg, jsPDF) } finally { holder.remove() }
}

async function pdfFromElement(el: HTMLElement, title: string, bg: string, jsPDF: typeof import('jspdf').jsPDF) {
  const c = await render(el, bg)
  const pdf = new jsPDF({ unit: 'pt', format: 'a4' })
  const pw = pdf.internal.pageSize.getWidth(), ph = pdf.internal.pageSize.getHeight()
  const margin = 24
  const scale = (pw - margin * 2) / c.width
  const pageH = Math.floor((ph - margin * 2) / scale)
  // break points: bottoms of rendered lines (data-line elements), in canvas pixels
  const top = el.getBoundingClientRect().top
  const ratio = c.width / el.getBoundingClientRect().width
  const breaks = Array.from(el.querySelectorAll<HTMLElement>('[data-line]')).map((n) => (n.getBoundingClientRect().bottom - top) * ratio)
  let y = 0
  let first = true
  while (y < c.height - 2) {
    let end = Math.min(c.height, y + pageH)
    if (end < c.height) {
      const cand = breaks.filter((b) => b > y + pageH * 0.5 && b <= end)
      if (cand.length) end = Math.ceil(cand[cand.length - 1]) + 4
    }
    const slice = document.createElement('canvas')
    slice.width = c.width
    slice.height = end - y
    const ctx = slice.getContext('2d')!
    ctx.fillStyle = bg
    ctx.fillRect(0, 0, slice.width, slice.height)
    ctx.drawImage(c, 0, y, c.width, end - y, 0, 0, c.width, end - y)
    if (!first) pdf.addPage()
    pdf.setFillColor(bg)
    pdf.rect(0, 0, pw, ph, 'F')
    pdf.addImage(slice.toDataURL('image/jpeg', 0.92), 'JPEG', margin, margin, pw - margin * 2, (end - y) * scale)
    first = false
    y = end
  }
  await deliver(`${safe(title)}.pdf`, 'application/pdf', pdf.output('blob'))
}

export async function exportText(text: string, title: string) {
  await deliver(`${safe(title)}.chopro`, 'text/plain', new Blob([text], { type: 'text/plain;charset=utf-8' }))
}
