import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

const src = (p: string) => fileURLToPath(new URL(`./src/${p}`, import.meta.url))

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      // modul virtual vite-plugin-pwa tidak ada di vitest; tes menimpanya dengan vi.mock
      'virtual:pwa-register/react': src('test/pwa-register-stub.ts'),
      '@': src(''),
    },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setup.ts'],
    css: false,
    // Akar flaky: testTimeout bawaan 5 dtk sama dengan asyncUtilTimeout (setup.ts), jadi di bawah beban (impor lazy rute +
    // 8 worker jsdom) waitFor tak sempat gagal sendiri dan tes habis waktu. Beri ruang jauh lebih longgar.
    testTimeout: 30_000,
    hookTimeout: 30_000,
  },
})
