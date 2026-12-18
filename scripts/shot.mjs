// Bidikan layar untuk bukti visual tugas -ui. Dijalankan di service `e2e` (lihat `make shot`).
// Env: SHOT_ID, SHOT_PATHS=/a,/b, SHOT_ROLE=admin, SHOT_VIEWPORTS=360x640,1280x800, SHOT_THEMES=light,dark, BASE_URL.
import { chromium } from 'playwright-core'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'

const env = (k, d) => (process.env[k] && process.env[k].trim() !== '' ? process.env[k].trim() : d)
const id = env('SHOT_ID')
const paths = env('SHOT_PATHS', '').split(',').map((s) => s.trim()).filter(Boolean)
const role = env('SHOT_ROLE', 'admin')
const viewports = env('SHOT_VIEWPORTS', '360x640,1280x800').split(',').map((v) => {
  const [w, h] = v.split('x').map(Number)
  return { w, h, label: v }
})
const themes = env('SHOT_THEMES', 'light,dark').split(',')
const baseURL = env('BASE_URL', 'http://web:5173')

if (!id || paths.length === 0) {
  console.error('SHOT_ID dan SHOT_PATHS wajib diisi')
  process.exit(2)
}

const outDir = join('design', 'screens', id)
mkdirSync(outDir, { recursive: true })

const isPublic = (p) => p === '/login' || p.startsWith('/p/') || p.startsWith('/verifikasi/')
const slug = (p) => (p === '/' ? 'home' : p.replace(/^\/+|\/+$/g, '').replace(/[^a-zA-Z0-9]+/g, '-'))

async function waitReady(timeoutMs = 120000) {
  const t0 = Date.now()
  for (;;) {
    try {
      const res = await fetch(baseURL)
      if (res.ok) return
    } catch {
      /* belum siap */
    }
    if (Date.now() - t0 > timeoutMs) throw new Error(`web tidak siap di ${baseURL}`)
    await new Promise((r) => setTimeout(r, 1500))
  }
}

async function login(page) {
  await page.goto(`${baseURL}/login`, { waitUntil: 'networkidle' })
  await page.getByLabel(/email/i).fill(`${role}@alhikmah.test`)
  await page.getByLabel(/sandi|password|kata sandi/i).first().fill('Password123!')
  await page.getByRole('button', { name: /masuk|login/i }).click()
  await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 15000 })
}

await waitReady()
const browser = await chromium.launch({ args: ['--no-sandbox'] })
let overflow = false

try {
  for (const theme of themes) {
    for (const vp of viewports) {
      const ctx = await browser.newContext({
        viewport: { width: vp.w, height: vp.h },
        colorScheme: theme,
        baseURL,
      })
      const page = await ctx.newPage()
      let loggedIn = false
      for (const p of paths) {
        if (!isPublic(p) && !loggedIn) {
          await login(page)
          loggedIn = true
        }
        await page.goto(`${baseURL}${p}`, { waitUntil: 'networkidle' })
        const file = join(outDir, `${slug(p)}-${vp.label}-${theme}.png`)
        await page.screenshot({ path: file, fullPage: true })
        const m = await page.evaluate(() => ({
          sw: document.documentElement.scrollWidth,
          iw: window.innerWidth,
        }))
        if (m.sw > m.iw) {
          console.log(`OVERFLOW ${p} ${vp.label} ${m.sw}>${m.iw}`)
          overflow = true
        }
        console.log(`ok ${file}`)
      }
      await ctx.close()
    }
  }
} finally {
  await browser.close()
}
process.exit(overflow ? 1 : 0)
