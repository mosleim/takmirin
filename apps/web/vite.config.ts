import { fileURLToPath } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

const proxyTarget = process.env.VITE_API_PROXY ?? 'http://api:8080'
const THEME_COLOR = '#065f46'

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.ts',
      registerType: 'prompt',
      injectRegister: false,
      injectManifest: { globPatterns: ['**/*.{js,css,html,ico,png,svg,webmanifest,woff2}'] },
      manifest: {
        name: 'Takmirin',
        short_name: 'Takmirin',
        description: 'Manajemen organisasi dan masjid',
        lang: 'id',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#ffffff',
        theme_color: THEME_COLOR,
        icons: [
          { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/icons/icon-512-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
        shortcuts: [
          { name: 'Surat', url: '/surat', icons: [{ src: '/icons/icon-192.png', sizes: '192x192' }] },
          { name: 'Dokumen', url: '/dokumen', icons: [{ src: '/icons/icon-192.png', sizes: '192x192' }] },
        ],
      },
    }),
  ],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  server: {
    host: true,
    port: 5173,
    allowedHosts: true,
    watch: { usePolling: true },
    // Host asli diteruskan ke api: mode banyak domain (BASE_DOMAIN) menentukan organisasi darinya.
    proxy: { '/api': { target: proxyTarget, changeOrigin: false } },
  },
})
