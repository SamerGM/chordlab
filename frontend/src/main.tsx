import { anyFetch, DEVICE_SCHEME } from './engine/client'
import { deliver } from './export'
import { createRoot } from 'react-dom/client'
import App from './App'
import '@fontsource/noto-sans-arabic/400.css'
import '@fontsource/noto-sans-arabic/700.css'
import '@fontsource/inter/400.css'
import '@fontsource/inter/600.css'
import '@fontsource/inter/700.css'
import '@fontsource/inter/800.css'
import './styles.css'
import './theme.css'

// Links to files produced by the on-device engine (exports, MIDI, PDF…) are fetched from it and handed to the
// system share sheet / downloads instead of being navigated to.
document.addEventListener('click', async (e) => {
  const a = (e.target as HTMLElement)?.closest?.('a') as HTMLAnchorElement | null
  const href = a?.getAttribute('href') || ''
  if (!href.startsWith(DEVICE_SCHEME)) return
  e.preventDefault()
  try {
    const r = await anyFetch(href)
    if (!r.ok) throw new Error((await r.json().catch(() => ({})))?.detail || r.statusText)
    const cd = r.headers.get('content-disposition') || ''
    const name = decodeURIComponent((/filename\*?=(?:UTF-8'')?"?([^";]+)/i.exec(cd)?.[1]) || href.split('?')[0].split('/').pop() || 'chordlab')
    const blob = await r.blob()
    const type = r.headers.get('content-type') || ''
    if (a?.target === '_blank' && type.startsWith('text/')) { const w = window.open(); w?.document.write('<pre>' + (await blob.text()).replace(/</g, '&lt;') + '</pre>'); return }
    await deliver(name, type, blob)
  } catch (err: any) { alert(err.message || String(err)) }
})

createRoot(document.getElementById('root')!).render(<App />)
