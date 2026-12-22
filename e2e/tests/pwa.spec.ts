// C.3 PWA: dijalankan terhadap build produksi (support/pwa-server.mjs, http://localhost:4180) karena
// service worker tidak dibuat oleh Vite dev server.
import { expect, test, type Page } from '@playwright/test'
import { email, PASSWORD } from '../support/helpers'

const ORIGIN = 'http://localhost:4180'
test.use({ baseURL: ORIGIN })
test.describe.configure({ mode: 'serial' })

async function setVersion(v: 1 | 2) {
  const r = await fetch(`${ORIGIN}/__e2e/version?v=${v}`, { method: 'POST' })
  expect(r.status).toBe(204)
}

async function login(page: Page, role = 'sekretaris') {
  const r = await page.context().request.post('/api/v1/auth/login', { data: { email: email(role as never), password: PASSWORD } })
  expect(r.ok()).toBeTruthy()
}

async function swReady(page: Page) {
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true))
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller), { timeout: 20_000 }).toBeTruthy()
}

async function setOffline(on: boolean) {
  const r = await fetch(`${ORIGIN}/__e2e/offline?on=${on ? 1 : 0}`, { method: 'POST' })
  expect(r.status).toBe(204)
}

test.beforeEach(async () => {
  await setOffline(false)
  await setVersion(1)
})
test.afterEach(async () => setOffline(false))

test('manifest lengkap dan service worker siap', async ({ page }) => {
  const res = await page.request.get('/manifest.webmanifest')
  expect(res.ok()).toBeTruthy()
  const m = await res.json()
  expect(m.name).toBeTruthy()
  expect(m.display).toBe('standalone')
  expect(m.start_url).toBe('/')
  const sizes = (m.icons as { sizes: string }[]).map((i) => i.sizes)
  expect(sizes).toContain('192x192')
  expect(sizes).toContain('512x512')
  const sw = await page.request.get('/sw.js')
  expect(sw.headers()['cache-control']).toContain('no-cache')

  await login(page)
  await page.goto('/')
  await expect(page.locator('main').first()).toBeVisible()
  await swReady(page)
  const link = await page.locator('link[rel="manifest"]').getAttribute('href')
  expect(link).toBe('/manifest.webmanifest')
})

test('offline: halaman publik tampil dari cache, rute baru -> offline.html', async ({ page }) => {
  await login(page)
  await page.goto('/')
  await swReady(page)
  // buka halaman publik saat online agar datanya masuk cache `api-public`
  await page.goto('/p/al-hikmah')
  await expect(page.getByText('Al-Hikmah').first()).toBeVisible()
  await page.waitForLoadState('networkidle')
  await expect.poll(() => page.evaluate(async () => (await caches.keys()).includes('api-public'))).toBeTruthy()

  await setOffline(true)
  await page.goto('/p/al-hikmah')
  await expect(page.getByText('Al-Hikmah').first()).toBeVisible()
  await expect(page.locator('body')).not.toContainText('Anda sedang offline')
  // alamat pendek organisasi bawaan memakai cangkang yang sama
  await page.goto('/struktur')
  await expect(page.locator('body')).not.toContainText('Anda sedang offline')

  await page.goto('/lainnya').catch(() => undefined)
  await expect(page).toHaveTitle(/Offline/i)
  await setOffline(false)
})

test('prompt pembaruan: toast muncul tanpa reload otomatis; Perbarui memuat versi baru', async ({ page }) => {
  await login(page)
  await page.goto('/')
  await expect(page.locator('main').first()).toBeVisible()
  await swReady(page)
  // sesi kedua: halaman sudah dikendalikan SW (kondisi nyata pemakai yang membuka ulang aplikasi)
  await page.reload()
  await expect(page.locator('main').first()).toBeVisible()
  await swReady(page)
  expect(await page.locator('meta[name="e2e-build"]').getAttribute('content')).toBe('v1')
  await page.evaluate(() => ((window as unknown as { __e2eMarker: number }).__e2eMarker = 42))

  await setVersion(2)
  await page.evaluate(async () => {
    const reg = await navigator.serviceWorker.getRegistration()
    await reg!.update()
  })
  await expect(page.getByText('Versi baru tersedia')).toBeVisible({ timeout: 20_000 })
  // belum ada reload otomatis: penanda memori & versi dokumen masih lama
  await page.waitForTimeout(1500)
  expect(await page.evaluate(() => (window as unknown as { __e2eMarker?: number }).__e2eMarker)).toBe(42)
  expect(await page.locator('meta[name="e2e-build"]').getAttribute('content')).toBe('v1')

  await page.getByRole('button', { name: 'Perbarui' }).click()
  await expect(page.locator('meta[name="e2e-build"]')).toHaveAttribute('content', 'v2', { timeout: 30_000 })
  expect(await page.evaluate(() => (window as unknown as { __e2eMarker?: number }).__e2eMarker)).toBeUndefined()
})

test('data sensitif tidak masuk Cache Storage; logout menghapus cache runtime', async ({ page }) => {
  await login(page, 'admin')
  await page.goto('/')
  await swReady(page)
  for (const p of ['/surat/masuk', '/organisasi/anggota', '/dokumen', '/kas', '/jadwal', '/jadwal/kajian']) {
    await page.goto(p)
    await page.waitForLoadState('networkidle')
  }
  await page.goto('/p/al-hikmah')
  await page.waitForLoadState('networkidle')
  const scan = () =>
    page.evaluate(async () => {
      const out: { cache: string; url: string }[] = []
      for (const k of await caches.keys()) {
        for (const req of await (await caches.open(k)).keys()) out.push({ cache: k, url: new URL(req.url).pathname })
      }
      return out
    })
  const entries = await scan()
  const bad = entries.filter((e) => /^\/api\/v1\/(letters-in|letters-out|members|documents|masjid\/cash|masjid\/donors|masjid\/donations)/.test(e.url))
  expect(bad).toEqual([])
  expect(entries.some((e) => e.cache === 'api-public')).toBeTruthy()

  await page.goto('/')
  await page.getByRole('button', { name: 'Menu profil' }).click()
  await page.getByRole('menuitem', { name: 'Keluar' }).click()
  await expect(page).toHaveURL(/\/login/)
  // halaman login meminta slug organisasi bawaan (data publik), jadi hanya entri itu yang boleh terisi lagi
  await expect
    .poll(async () =>
      (await scan()).filter((e) => !e.cache.startsWith('workbox-precache') && e.url !== '/api/v1/public/default-site'),
    )
    .toEqual([])
  const keys = await page.evaluate(() => caches.keys())
  expect(keys.every((k) => k.startsWith('workbox-precache') || k === 'api-public')).toBeTruthy()
})
