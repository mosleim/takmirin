import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  plugins: [react(), tailwindcss()],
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
})
