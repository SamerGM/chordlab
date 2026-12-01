import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import { alphaTab } from '@coderline/alphatab-vite'

const native = process.env.VITE_NATIVE === '1'  // Android build: no service worker

export default defineConfig({
  plugins: [
    react(),
    alphaTab(),  // sheet-music engine: copies fonts, soundfont, worker and worklet into the build
    !native && VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg'],
      manifest: {
        name: 'ChordLab', short_name: 'ChordLab', description: 'Chords, stems and practice tools for any song',
        theme_color: '#0f0f12', background_color: '#0f0f12', display: 'standalone', start_url: '/',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any maskable' },
        ],
      },
      workbox: { navigateFallbackDenylist: [/^\/api/], globPatterns: ['**/*.{js,mjs,css,html,svg,png,woff2}'], globIgnores: ['pyodide/**', 'ort/**', 'ort-tf/**', 'models/**', 'engine/**', 'pywheels/**'], maximumFileSizeToCacheInBytes: 8 * 1024 * 1024 },
    }),
  ],
  worker: { format: 'es' },
  server: { proxy: { '/api': 'http://127.0.0.1:8000' } },
})
