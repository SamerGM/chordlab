/// <reference lib="webworker" />
// On-device engine: the ChordLab backend (FastAPI + pipeline) inside Pyodide, plus the AI models in onnxruntime-web.
// Every request the UI would send to a server is answered here instead.
import * as ort from 'onnxruntime-web/wasm'
import { guessLanguage, splitQuiet, wordsToLines } from './lyricsUtil'

type Msg = { id: number; op: string; [k: string]: any }
const post = (m: any, t?: Transferable[]) => (self as any).postMessage(m, t || [])
const status = (text: string, frac?: number) => post({ op: 'status', text, frac })

let py: any = null
let mobile: any = null
let booting: Promise<void> | null = null
let btc: ort.InferenceSession | null = null
let nmp: ort.InferenceSession | null = null
let syncTimer: any = 0
const BASE = (self as any).location.origin

async function boot() {
  if (booting) return booting
  booting = (async () => {
    status('Starting engine…', 0.05)
    const { loadPyodide } = await import(/* @vite-ignore */ `${BASE}/pyodide/pyodide.mjs`)
    py = await loadPyodide({ indexURL: `${BASE}/pyodide/`, stdout: () => {}, stderr: (s: string) => console.debug('[py]', s) })
    status('Loading Python packages…', 0.25)
    await py.loadPackage(['numpy', 'scipy', 'pydantic', 'sqlalchemy', 'sqlite3', 'anyio', 'micropip', 'pillow', 'charset-normalizer', 'pyyaml', 'regex'], { messageCallback: () => {} })
    status('Installing ChordLab…', 0.6)
    const wheels: string[] = await (await fetch(`${BASE}/pywheels/index.json`)).json()
    py.FS.mkdirTree('/wheels')
    await Promise.all(wheels.map(async (w) => py.FS.writeFile('/wheels/' + w, new Uint8Array(await (await fetch(`${BASE}/pywheels/${w}`)).arrayBuffer()))))
    await py.runPythonAsync(`import micropip, glob\nawait micropip.install(['emfs:' + w for w in sorted(glob.glob('/wheels/*.whl'))], deps=False)`)
    py.unpackArchive(new Uint8Array(await (await fetch(`${BASE}/engine/chordlab.zip`)).arrayBuffer()), 'zip', { extractDir: '/app' })
    // persistent storage for songs + database
    py.FS.mkdirTree('/data')
    py.FS.mount(py.FS.filesystems.IDBFS, {}, '/data')
    await syncfs(true)
    const meta = await (await fetch(`${BASE}/engine/btc_meta.json`)).json()
    py.runPython(`import os, sys\nsys.path.insert(0, '/app')\nos.environ['CHORDLAB_DATA'] = '/data'\nos.environ['CHORDLAB_MODELS'] = '/data/models'`)
    mobile = py.pyimport('chordlab.mobile')
    mobile.init(meta.mean, meta.std)
    ort.env.wasm.wasmPaths = `${BASE}/ort/`
    ort.env.wasm.numThreads = (self as any).crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 2) : 1
    status('Engine ready', 1)
  })()
  booting.catch(() => { booting = null })
  return booting
}

function syncfs(populate: boolean) {
  return new Promise<void>((res, rej) => py.FS.syncfs(populate, (e: any) => (e ? rej(e) : res())))
}
function persistSoon() {
  clearTimeout(syncTimer)
  syncTimer = setTimeout(() => syncfs(false).catch((e) => console.warn('save failed', e)), 400)
}

async function session(name: 'btc' | 'nmp') {
  if (name === 'btc') return (btc ||= await ort.InferenceSession.create(`${BASE}/engine/btc.onnx`, { executionProviders: ['wasm'] }))
  return (nmp ||= await ort.InferenceSession.create(`${BASE}/engine/nmp.onnx`, { executionProviders: ['wasm'] }))
}

const bytesOf = (p: any): Uint8Array => { const v = p.toJs(); p.destroy?.(); return v }

async function request(m: Msg) {
  await boot()
  const res = await mobile.request(m.method, m.path, m.query || '', py.toPy(m.headers || {}), m.body ? new Uint8Array(m.body) : null)
  const [st, hdrs, body] = res.toJs({ dict_converter: Object.fromEntries })
  res.destroy()
  const buf = (body as Uint8Array).slice().buffer
  if (m.method !== 'GET') persistSoon()
  return { result: { status: st, headers: hdrs, body: buf }, transfer: [buf] }
}

// ------------------------------------------------------------------ analysis job
const queue: (() => Promise<void>)[] = []
let running = false
function enqueue(job: () => Promise<void>) {
  queue.push(job)
  if (!running) (async () => { running = true; while (queue.length) { try { await queue.shift()!() } catch (e) { console.error(e) } } running = false })()
}

async function chordsAndNotes(id: string) {
  mobile.set_progress(id, 'chords', 0.1)
  const prep = mobile.prepare(id)
  const [fb, n] = prep.toJs(); prep.destroy()
  const feats = new Float32Array((fb as Uint8Array).slice().buffer)
  const s = await session('btc')
  const T = 108, chunks = Math.ceil(n / T)
  const probs = new Float32Array(chunks * T * 170)
  for (let c = 0; c < chunks; c++) {
    const x = new Float32Array(T * 144)
    x.set(feats.subarray(c * T * 144, Math.min(n, (c + 1) * T) * 144))
    const out = await s.run({ x: new ort.Tensor('float32', x, [1, T, 144]) })
    probs.set(out.p.data as Float32Array, c * T * 170)
    if (c % 4 === 0) mobile.set_progress(id, 'chords', 0.1 + 0.25 * (c / chunks))
  }
  mobile.save_probs(id, new Uint8Array(probs.buffer), n)
  mobile.set_progress(id, 'notes', 0.35)
  const w = mobile.bp_windows(id)
  const [wb, nw] = w.toJs(); w.destroy()
  const wins = new Float32Array((wb as Uint8Array).slice().buffer)
  const ns = await session('nmp')
  const L = 43844
  const note = new Float32Array(nw * 172 * 88), onset = new Float32Array(nw * 172 * 88), contour = new Float32Array(nw * 172 * 264)
  for (let i = 0; i < nw; i++) {
    const out = await ns.run({ 'serving_default_input_2:0': new ort.Tensor('float32', wins.subarray(i * L, (i + 1) * L), [1, L, 1]) })
    note.set(out['StatefulPartitionedCall:1'].data as Float32Array, i * 172 * 88)
    onset.set(out['StatefulPartitionedCall:2'].data as Float32Array, i * 172 * 88)
    contour.set(out['StatefulPartitionedCall:0'].data as Float32Array, i * 172 * 264)
    if (i % 10 === 0) mobile.set_progress(id, 'notes', 0.35 + 0.3 * (i / nw))
  }
  mobile.save_bp(id, new Uint8Array(note.buffer), new Uint8Array(onset.buffer), new Uint8Array(contour.buffer), nw)
}

function writeSource(id: string, name: string, bytes: ArrayBuffer, pcm: Float32Array) {
  const ext = (name.match(/\.[a-z0-9]{2,5}$/i)?.[0] || '.m4a').toLowerCase()
  py.FS.writeFile(`/data/songs/${id}/source${ext}`, new Uint8Array(bytes))
  mobile.save_pcm(id, pcm)
}

async function importSong(m: Msg) {
  await boot()
  const id: string = mobile.create_song(m.title || m.name.replace(/\.[^.]+$/, ''), m.artist || '', m.sourceType || 'file', m.sourceRef || m.name)
  writeSource(id, m.name, m.bytes, m.pcm)
  persistSoon()
  enqueue(async () => {
    try {
      await chordsAndNotes(id)
      mobile.set_progress(id, 'analysing', 0.7)
      mobile.analyze(id)
      await syncfs(false)
      if (m.lyrics) await lyricsJob(id, m.pcm, m.language)
    } catch (e: any) {
      mobile.set_error(id, String(e?.message || e))
    }
    await syncfs(false)
  })
  return { result: { id } }
}

async function voice(m: Msg) {
  await boot()
  const id: string = mobile.create_song(m.title || 'My melody', '', 'voice', 'sing')
  writeSource(id, 'voice.webm', m.bytes, m.pcm)
  enqueue(async () => {
    try {
      const w = mobile.bp_windows(id); const [wb, nw] = w.toJs(); w.destroy()
      const wins = new Float32Array((wb as Uint8Array).slice().buffer)
      const ns = await session('nmp')
      const L = 43844
      const note = new Float32Array(nw * 172 * 88), onset = new Float32Array(nw * 172 * 88), contour = new Float32Array(nw * 172 * 264)
      for (let i = 0; i < nw; i++) {
        const out = await ns.run({ 'serving_default_input_2:0': new ort.Tensor('float32', wins.subarray(i * L, (i + 1) * L), [1, L, 1]) })
        note.set(out['StatefulPartitionedCall:1'].data as Float32Array, i * 172 * 88)
        onset.set(out['StatefulPartitionedCall:2'].data as Float32Array, i * 172 * 88)
        contour.set(out['StatefulPartitionedCall:0'].data as Float32Array, i * 172 * 264)
      }
      mobile.save_bp(id, new Uint8Array(note.buffer), new Uint8Array(onset.buffer), new Uint8Array(contour.buffer), nw)
      mobile.voice(id, m.bpm, m.beatsPerBar, m.offset, m.chordsPerBar)
    } catch (e: any) { mobile.set_error(id, String(e?.message || e)) }
    await syncfs(false)
  })
  return { result: { id } }
}

// ------------------------------------------------------------------ lyrics (Whisper small, transformers.js)
let asr: any = null
async function lyricsJob(id: string, pcm22: Float32Array | null, language?: string) {
  mobile.set_progress(id, 'lyrics', 0.92)
  if (!pcm22) {
    const p = py.runPython(`import numpy as np; from chordlab import config; np.load(config.song_dir(${JSON.stringify(id)}) / 'pcm.npy').astype('float32').tobytes()`)
    pcm22 = new Float32Array(bytesOf(p).slice().buffer)
  }
  const tf = await import('@huggingface/transformers')
  tf.env.allowRemoteModels = false
  tf.env.allowLocalModels = true
  tf.env.localModelPath = `${BASE}/models/`
  ;(tf.env.backends.onnx as any).wasm.wasmPaths = `${BASE}/ort-tf/`
  ;(tf.env.backends.onnx as any).wasm.numThreads = 1
  asr ||= await tf.pipeline('automatic-speech-recognition', 'whisper-small_timestamped', { dtype: { encoder_model: 'q8', decoder_model_merged: 'q8' } as any, device: 'wasm' })
  const pcm16 = resample(pcm22, 22050, 16000)
  // our own ~28 s windows cut at quiet points (the library's chunk_length_s mode breaks word timestamps)
  const chunks: { text: string; timestamp: [number, number] }[] = []
  let fullText = ''
  const opts: any = { return_timestamps: 'word', task: 'transcribe', no_repeat_ngram_size: 4, repetition_penalty: 1.1, ...(language && language !== 'auto' ? { language } : {}) }
  const wins = splitQuiet(pcm16, 16000, 28, 4)
  for (let i = 0; i < wins.length; i++) {
    const [a, b] = wins[i]
    mobile.set_progress(id, `lyrics ${i + 1}/${wins.length}`, 0.9 + 0.09 * (i / wins.length))
    const out: any = await asr(pcm16.subarray(a, b), opts)
    fullText += ' ' + (out.text || '')
    for (const c of out.chunks || []) {
      const t0 = c.timestamp[0] ?? 0, t1 = c.timestamp[1] ?? t0
      chunks.push({ text: c.text, timestamp: [a / 16000 + t0, a / 16000 + Math.min(t1, (b - a) / 16000)] })
    }
  }
  const data = wordsToLines(chunks, language && language !== 'auto' ? language : guessLanguage(fullText))
  mobile.save_lyrics(id, JSON.stringify(data))
  mobile.set_progress(id, 'all done', 1)
  py.runPython(`from chordlab import db; db.update_song(${JSON.stringify(id)}, state='ready', progress=1.0, stage='all done')`)
}

function resample(x: Float32Array, from: number, to: number) {
  const n = Math.floor(x.length * to / from), out = new Float32Array(n), r = from / to
  for (let i = 0; i < n; i++) { const p = i * r, j = Math.floor(p), f = p - j; out[i] = x[j] * (1 - f) + (x[j + 1] ?? x[j]) * f }
  return out
}
async function rerun(m: Msg) {
  await boot()
  if (m.stages.includes('lyrics')) {
    enqueue(async () => { try { await lyricsJob(m.songId, null, m.language) } catch (e: any) { py.runPython(`from chordlab import db; db.update_song(${JSON.stringify(m.songId)}, stage='lyrics failed: ' + ${JSON.stringify(String(e?.message || e).slice(0, 200))})`) } await syncfs(false) })
    return { result: { queued: ['lyrics'] } }
  }
  const other = m.stages.filter((s: string) => s !== 'lyrics')
  if (other.some((s: string) => /stems/.test(s))) throw new Error('Stem separation needs the laptop engine — connect your phone to ChordLab Desktop in Settings.')
  enqueue(async () => { mobile.set_progress(m.songId, 'analysing', 0.5); py.runPython(`from chordlab.analysis import pipeline; pipeline.run(${JSON.stringify(m.songId)}, ${JSON.stringify(other)})`); mobile.set_progress(m.songId, 'done', 1); py.runPython(`from chordlab import db; db.update_song(${JSON.stringify(m.songId)}, state='ready')`); await syncfs(false) })
  return { result: { queued: other } }
}

const OPS: Record<string, (m: Msg) => Promise<{ result: any; transfer?: Transferable[] }>> = {
  boot: async () => { await boot(); return { result: true } }, request, importSong, voice, rerun,
}

self.onmessage = async (e: MessageEvent<Msg>) => {
  const m = e.data
  try {
    const { result, transfer } = await OPS[m.op](m)
    post({ id: m.id, ok: true, result }, transfer)
  } catch (err: any) {
    post({ id: m.id, ok: false, error: String(err?.message || err) })
  }
}
