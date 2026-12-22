// C.1 Auth & RBAC UI.
import { expect, test, type Page } from '@playwright/test'
import { email, loginPage, PASSWORD, ROLES, type Role } from '../support/helpers'
import { can, ROUTES, visibleFor } from '../support/rbac'

async function labels(page: Page, scope: string) {
  const items = await page.locator(`${scope} a`).allInnerTexts()
  return items.map((t) => t.replace(/\s+\d+$/, '').trim()).filter(Boolean)
}

test('login lewat formulir, kata sandi salah ditolak', async ({ page }) => {
  await page.goto('/login')
  await page.getByLabel('Email').fill(email('ketua'))
  await page.getByLabel('Kata sandi', { exact: true }).fill('SalahTotal999')
  await page.getByRole('button', { name: 'Masuk' }).click()
  await expect(page).toHaveURL(/\/login/)
  await page.getByLabel('Kata sandi', { exact: true }).fill(PASSWORD)
  await page.getByRole('button', { name: 'Masuk' }).click()
  await expect(page).not.toHaveURL(/\/login/)
  const me = await page.context().request.get('/api/v1/auth/me')
  expect((await me.json()).data.user.role).toBe('ketua')
})

for (const role of ROLES) {
  test(`menu terlihat sesuai matriks: ${role}`, async ({ page, isMobile }) => {
    await loginPage(page, role as Role)
    await page.goto('/')
    if (isMobile) {
      await expect(page.locator('nav[aria-label="Navigasi utama"] a').first()).toBeVisible()
      const nav = await labels(page, 'nav[aria-label="Navigasi utama"]')
      expect(nav.sort()).toEqual(visibleFor(role as Role, 'bottom').sort())
      await page.goto('/lainnya')
      await expect(page.getByRole('heading', { name: 'Lainnya' }).first()).toBeVisible()
      await expect(page.locator('main a').first()).toBeVisible()
      const more = await labels(page, 'main')
      // kartu profil (tautan /profil menampilkan nama) tidak dihitung; sisanya persis sama dengan matriks
      const expected = visibleFor(role as Role, 'more').filter((l) => l !== 'Profil')
      expect(more.filter((l) => expected.includes(l)).sort()).toEqual(expected.sort())
      const forbidden = visibleFor('admin', 'more').filter((l) => !visibleFor(role as Role, 'more').includes(l))
      for (const l of forbidden) expect(more).not.toContain(l)
    } else {
      await expect(page.locator('nav[aria-label="Menu samping"]')).toBeVisible()
      const side = await labels(page, 'nav[aria-label="Menu samping"]')
      expect(side.sort()).toEqual(visibleFor(role as Role, 'sidebar').sort())
    }
  })
}

for (const role of ROLES) {
  test(`URL terlarang tampil 403, URL berhak terbuka: ${role}`, async ({ page }) => {
    await loginPage(page, role as Role)
    for (const r of ROUTES) {
      await page.goto(r.path)
      if (r.perm && !can(role as Role, r.perm)) {
        await expect(page, r.path).toHaveURL(/\/403$/)
        await expect(page.getByRole('heading', { name: 'Akses ditolak' })).toBeVisible()
      } else {
        await expect(page, r.path).not.toHaveURL(/\/(403|404|login)/)
      }
    }
  })
}

test('/ tanpa sesi = beranda publik; dengan sesi = dashboard, juga setelah access token kedaluwarsa', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('link', { name: 'Masuk pengurus' })).toBeVisible()
  expect(new URL(page.url()).pathname).toBe('/')
  await page.getByRole('link', { name: 'Masuk pengurus' }).click()
  await expect(page).toHaveURL(/\/login$/)

  await loginPage(page, 'sekretaris')
  await page.goto('/')
  await expect(page.getByRole('region', { name: 'Sapaan' })).toBeVisible()
  await page.context().clearCookies({ name: 'access_token' })
  await page.goto('/')
  await expect(page.getByRole('region', { name: 'Sapaan' })).toBeVisible()
})

test('logout mengakhiri sesi dan kembali ke /login', async ({ page, isMobile }) => {
  await loginPage(page, 'sekretaris')
  await page.goto('/')
  if (isMobile) {
    await page.goto('/lainnya')
    await page.getByRole('button', { name: /keluar/i }).first().click()
  } else {
    await page.getByRole('button', { name: 'Menu profil' }).click()
    await page.getByRole('menuitem', { name: 'Keluar' }).click()
  }
  await expect(page).toHaveURL(/\/login/)
  const me = await page.context().request.get('/api/v1/auth/me')
  expect(me.status()).toBe(401)
  const cookies = await page.context().cookies()
  expect(cookies.find((c) => c.name === 'access_token')).toBeUndefined()
  await page.goto('/dokumen')
  await expect(page).toHaveURL(/\/login\?next=%2Fdokumen/)
})

test('alamat pendek: publik tanpa sesi, layar pengurus di /jadwal bila sudah masuk', async ({ page }) => {
  for (const path of ['/struktur', '/kajian', '/laporan-kas', '/jadwal']) {
    await page.goto(path)
    await expect(page.getByRole('link', { name: 'Masuk pengurus' }), path).toBeVisible()
    expect(new URL(page.url()).pathname).toBe(path)
  }
  await page.goto('/kas')
  await expect(page).toHaveURL(/\/login\?next=%2Fkas/)
  await page.getByRole('link', { name: 'Lihat website publik' }).click()
  await expect(page.getByRole('link', { name: 'Masuk pengurus' })).toBeVisible()
  expect(new URL(page.url()).pathname).toBe('/')

  await loginPage(page, 'sekretaris')
  await page.goto('/jadwal')
  await expect(page.locator('a[href="/lainnya"]').first()).toBeAttached()
  await expect(page.getByRole('link', { name: 'Masuk pengurus' })).toHaveCount(0)
  await page.goto('/struktur')
  await expect(page.getByRole('heading', { level: 1, name: 'Struktur pengurus' })).toBeVisible()
})
