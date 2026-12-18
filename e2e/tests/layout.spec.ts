// C.2 Layout mobile/desktop: tanpa scroll horizontal, navigasi sesuai viewport, aksi utama form di 1/3 bawah.
import { expect, test, type Page } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { apiAs, loginPage, ROLES, type Role } from '../support/helpers'
import { can, ROUTES } from '../support/rbac'

const slug = (p: string) => (p === '/' ? 'home' : p.replace(/^\/+/, '').replace(/[^a-zA-Z0-9]+/g, '-'))

async function settle(page: Page) {
  await page.waitForLoadState('networkidle')
  await expect(page.locator('main').first()).toBeVisible()
}

async function noOverflow(page: Page, label: string) {
  const m = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth }))
  expect(m.sw, `${label}: scrollWidth ${m.sw} > innerWidth ${m.iw}`).toBeLessThanOrEqual(m.iw)
}

for (const role of ROLES) {
  test(`tanpa scroll horizontal + navigasi sesuai viewport: ${role}`, async ({ page, isMobile }, info) => {
    test.setTimeout(240_000)
    mkdirSync('e2e/artifacts/layout', { recursive: true })
    await loginPage(page, role as Role)
    const admin = await apiAs('admin')
    const first = async (path: string) => (await admin.ok<{ id: string }[]>(admin.get(path, { limit: 1 })))[0]?.id
    const dynamic = [
      { path: `/surat/masuk/${await first('/letters-in')}`, perm: 'letters_in:read' },
      { path: `/surat/keluar/${await first('/letters-out')}`, perm: 'letters_out:read' },
      { path: `/dokumen/${await first('/documents')}`, perm: 'documents:read' },
      { path: `/jadwal/kajian/${await first('/masjid/kajian')}`, perm: 'kajian:read' },
      { path: `/organisasi/anggota/${await first('/members')}`, perm: 'members:read' },
    ]
    await admin.dispose()
    for (const r of [...ROUTES, ...dynamic]) {
      if (r.perm && !can(role as Role, r.perm)) continue
      await page.goto(r.path)
      await settle(page)
      await expect(page, r.path).not.toHaveURL(/\/(403|404|login)/)
      await noOverflow(page, `${role} ${r.path}`)
      if (isMobile) {
        await expect(page.locator('nav[aria-label="Navigasi utama"]'), r.path).toBeVisible()
        await expect(page.locator('nav[aria-label="Menu samping"]')).toBeHidden()
      } else {
        await expect(page.locator('nav[aria-label="Menu samping"]'), r.path).toBeVisible()
        await expect(page.locator('nav[aria-label="Navigasi utama"]')).toBeHidden()
      }
      if (role === 'admin') await page.screenshot({ path: `e2e/artifacts/layout/${info.project.name}-${slug(r.path)}.png` })
    }
  })
}

test('mobile: tombol aksi utama form berada di sepertiga bawah layar', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'hanya mobile')
  await loginPage(page, 'admin')
  for (const path of ['/surat/masuk/baru', '/surat/keluar/baru', '/dokumen/baru']) {
    await page.goto(path)
    await settle(page)
    const bar = page.locator('div.sticky').filter({ has: page.locator('button') }).last()
    await expect(bar, path).toBeVisible()
    const box = await bar.boundingBox()
    const h = page.viewportSize()!.height
    expect(box, path).not.toBeNull()
    expect(box!.y, `${path}: bilah aksi mulai di y=${box!.y}, layar ${h}`).toBeGreaterThanOrEqual((h * 2) / 3 - 20)
  }
})
