// On-device lyric translation (Marian opus-mt, ~80 MB per direction, downloaded once and cached by the browser).
const BASE = (self as any).location.origin
const pipes: Record<string, any> = {}

self.onmessage = async (e: MessageEvent) => {
  const { id, texts, from, to } = e.data as { id: number; texts: string[]; from: 'ar' | 'en'; to: 'ar' | 'en' }
  try {
    const tf = await import('@huggingface/transformers')
    tf.env.allowRemoteModels = true
    tf.env.allowLocalModels = false
    ;(tf.env.backends.onnx as any).wasm.wasmPaths = `${BASE}/ort-tf/`
    ;(tf.env.backends.onnx as any).wasm.numThreads = 1
    const model = `Xenova/opus-mt-${from}-${to}`
    pipes[model] ||= await tf.pipeline('translation', model, {
      dtype: 'q8' as any, device: 'wasm',
      progress_callback: (p: any) => { if (p.status === 'progress') (self as any).postMessage({ id, progress: p.progress / 100, file: p.file }) },
    })
    const out: string[] = []
    for (let i = 0; i < texts.length; i++) {
      const s = texts[i].trim()
      if (!s) { out.push(''); continue }
      const r: any = await pipes[model](s, { max_new_tokens: 96 })
      out.push((Array.isArray(r) ? r[0]?.translation_text : r?.translation_text) || '')
      ;(self as any).postMessage({ id, done: (i + 1) / texts.length })
    }
    ;(self as any).postMessage({ id, result: out })
  } catch (err: any) {
    ;(self as any).postMessage({ id, error: err?.message || String(err) })
  }
}
