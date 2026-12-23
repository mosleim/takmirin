import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'
import { loadEnv } from 'vite'
import { defineConfig } from 'vitest/config'

// Tanpa ini build jadi tetapi formulir pendaftaran tidak bisa dipakai dengan benar.
const REQUIRED = ['VITE_BASE_DOMAIN']

export default defineConfig(({ command, mode }) => {
  if (command === 'build') {
    const env = loadEnv(mode, fileURLToPath(new URL('.', import.meta.url)), 'VITE_')
    for (const name of REQUIRED) {
      if (!env[name]?.trim()) throw new Error(`${name} wajib diisi untuk build (lihat apps/landing/README.md)`)
    }
  }
  return {
    plugins: [react(), tailwindcss()],
    // Dev: /api diteruskan ke API, seperti routing di produksi.
    server: { proxy: { '/api': process.env.VITE_API_PROXY || 'http://localhost:8080' } },
    test: {
      environment: 'jsdom',
      globals: true,
      css: false,
      setupFiles: ['./src/test-setup.ts'],
      // Nilai tes tetap, agar .env milik pemasang tidak memengaruhi hasil.
      env: {
        VITE_API_BASE: 'https://api.example.test',
        VITE_BASE_DOMAIN: 'example.test',
        VITE_TURNSTILE_SITE_KEY: '',
        VITE_REPO_URL: '',
      },
    },
  }
})
