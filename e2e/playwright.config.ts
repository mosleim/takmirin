// Suite E2E Takmirin (14-qa). Dijalankan oleh `make e2e` di service `e2e` terhadap stack compose
// (web:5173 -> proxy api:8080) dan server PWA statis (build produksi, port 4180).
import { defineConfig } from '@playwright/test'

const baseURL = process.env.BASE_URL ?? 'http://web:5173'

export default defineConfig({
  testDir: './tests',
  globalSetup: './support/global-setup.ts',
  outputDir: './test-results',
  timeout: 90_000,
  expect: { timeout: 10_000 },
  // Suite mengubah state bersama (modul, nomor surat, kas): serial, tanpa paralel antar berkas.
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list'], ['json', { outputFile: 'test-results/report.json' }]],
  use: {
    baseURL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    ignoreHTTPSErrors: true,
  },
  webServer: {
    command: 'node support/pwa-server.mjs',
    port: 4180,
    reuseExistingServer: false,
    timeout: 30_000,
    env: { PWA_PORT: '4180', API_ORIGIN: process.env.API_ORIGIN ?? 'http://api:8080' },
  },
  projects: [
    {
      name: 'mobile',
      testMatch: /(auth|layout)\.spec\.ts/,
      use: {
        browserName: 'chromium',
        viewport: { width: 360, height: 640 },
        isMobile: true,
        hasTouch: true,
        deviceScaleFactor: 2,
      },
    },
    {
      name: 'desktop',
      use: { browserName: 'chromium', viewport: { width: 1280, height: 800 } },
    },
  ],
})
