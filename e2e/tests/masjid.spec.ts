// C.8 Modul masjid: matikan/nyalakan modul, jadwal (bentrok, ganti petugas), kajian (absensi).
import { expect, test } from '@playwright/test'
import { apiAs, loginPage, uniq, ymd } from '../support/helpers'

test.describe.configure({ mode: 'serial' })

test('modul masjid OFF: menu Jadwal hilang, endpoint 404 MODULE_DISABLED; ON: kembali', async ({ page }) => {
  const admin = await apiAs('admin')
  const bend = await apiAs('bendahara')
  const sidebar = page.locator('nav[aria-label="Menu samping"]')
  try {
    await loginPage(page, 'admin')
    await page.goto('/')
    await expect(sidebar.getByRole('link', { name: 'Jadwal', exact: true })).toBeVisible()
    await expect(sidebar.getByRole('link', { name: 'Kas', exact: true })).toBeVisible()

    await admin.ok(admin.put('/organization/modules/masjid', { enabled: false }))
    await page.goto('/')
    await expect(sidebar.getByRole('link', { name: 'Beranda', exact: true })).toBeVisible()
    await expect(sidebar.getByRole('link', { name: 'Jadwal', exact: true })).toHaveCount(0)
    await expect(sidebar.getByRole('link', { name: 'Kas', exact: true })).toHaveCount(0)
    const off = await bend.get('/masjid/cash/summary')
    expect(off.status()).toBe(404)
    expect((await off.json()).code).toBe('MODULE_DISABLED')
    await page.goto('/jadwal')
    await expect(page).toHaveURL(/\/404$/)
  } finally {
    await admin.ok(admin.put('/organization/modules/masjid', { enabled: true }))
  }
  await page.goto('/')
  await expect(sidebar.getByRole('link', { name: 'Jadwal', exact: true })).toBeVisible()
  expect((await bend.get('/masjid/cash/summary')).status()).toBe(200)
  await Promise.all([admin.dispose(), bend.dispose()])
})

test('jadwal: bentrok ditolak, ganti petugas tercatat', async () => {
  const sek = await apiAs('sekretaris')
  const members = (await sek.ok<any[]>(sek.get('/members', { limit: 50, status: 'active' }))).filter((m) => m.full_name)
  expect(members.length).toBeGreaterThanOrEqual(3)
  const [a, b, c] = members
  const day = ymd(1000 + Math.floor(Math.random() * 2000)) // jauh ke depan agar tak bertabrakan dengan seed
  const slot = (prayer: string, h: number, kind = 'imam', extra: object = {}) => ({
    starts_at: `${day}T${String(h).padStart(2, '0')}:00:00+07:00`,
    ends_at: `${day}T${String(h).padStart(2, '0')}:45:00+07:00`,
    kind,
    prayer,
    ...extra,
  })
  const first = await sek.ok<any>(sek.post('/masjid/schedules', slot('dzuhur', 12, 'imam', { member_id: a.id })))
  const dup = await sek.post('/masjid/schedules', slot('dzuhur', 12, 'imam', { member_id: b.id }))
  expect(dup.status()).toBe(409)
  expect((await dup.json()).code).toBe('SCHEDULE_CONFLICT')
  // petugas sama pada rentang beririsan -> bentrok
  const overlap = await sek.post('/masjid/schedules', { ...slot('ashar', 12, 'khatib', { member_id: a.id }), starts_at: `${day}T12:15:00+07:00`, ends_at: `${day}T13:00:00+07:00` })
  expect(overlap.status()).toBe(409)

  const swapped = await sek.ok<any>(sek.post(`/masjid/schedules/${first.id}/swap`, { new_member_id: c.id, reason: 'Petugas berhalangan (uji e2e)' }))
  expect(swapped.member_id).toBe(c.id)
  expect((await sek.ok<any>(sek.get(`/masjid/schedules/${first.id}`))).member_id).toBe(c.id)
  await sek.dispose()
})

test('kajian: absensi hanya setelah mulai; status menjadi selesai', async () => {
  const sek = await apiAs('sekretaris')
  const title = uniq('Kajian e2e')
  const past = await sek.ok<any>(sek.post('/masjid/kajian', { title, speaker_name: 'Ustaz Uji', starts_at: new Date(Date.now() - 3 * 3600_000).toISOString() }))
  const future = await sek.ok<any>(sek.post('/masjid/kajian', { title: `${title} depan`, speaker_name: 'Ustaz Uji', starts_at: new Date(Date.now() + 48 * 3600_000).toISOString() }))
  const early = await sek.put(`/masjid/kajian/${future.id}/attendance`, { attendance_count: 5 })
  expect(early.status()).toBe(409)
  const done = await sek.ok<any>(sek.put(`/masjid/kajian/${past.id}/attendance`, { attendance_count: 42, attendance_notes: 'Ramai' }))
  expect(done.status).toBe('done')
  expect(done.attendance_count).toBe(42)
  await sek.dispose()
})
