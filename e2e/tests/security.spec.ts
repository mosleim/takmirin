// C.10 Keamanan dasar.
import { expect, request, test } from '@playwright/test'
import { apiAs, BASE_URL, email, loginPage, ORG_B, PASSWORD, ymd } from '../support/helpers'

test('POST tanpa X-CSRF-Token atau dengan token salah -> 403', async () => {
  const sek = await apiAs('sekretaris')
  const body = { sender: 'X', subject: 'Y', letter_date: ymd(), received_date: ymd(), category: 'lainnya' }
  const none = await sek.ctx.post('/api/v1/letters-in', { data: body })
  expect(none.status()).toBe(403)
  const wrong = await sek.ctx.post('/api/v1/letters-in', { data: body, headers: { 'X-CSRF-Token': 'salah' } })
  expect(wrong.status()).toBe(403)
  const ok = await sek.post('/letters-in', body)
  expect(ok.status()).toBe(201)
  await sek.dispose()
})

test('refresh token lama dipakai ulang -> seluruh sesi keluarga dicabut', async () => {
  const ctx = await request.newContext({ baseURL: BASE_URL })
  const login = await ctx.post('/api/v1/auth/login', { data: { email: email('anggota'), password: PASSWORD } })
  expect(login.ok()).toBeTruthy()
  const cookie = async (name: string) => (await ctx.storageState()).cookies.find((c) => c.name === name)?.value ?? ''
  const csrf = await cookie('csrf_token')
  const old = await cookie('refresh_token')
  expect(old).toBeTruthy()

  const rot = await ctx.post('/api/v1/auth/refresh', { headers: { 'X-CSRF-Token': csrf } })
  expect(rot.status()).toBe(200)
  const fresh = await cookie('refresh_token')
  expect(fresh).not.toBe(old)

  // pemakaian ulang token lama (dari konteks lain)
  const thief = await request.newContext({ baseURL: BASE_URL, extraHTTPHeaders: { Cookie: `refresh_token=${old}; csrf_token=${csrf}`, 'X-CSRF-Token': csrf } })
  const replay = await thief.post('/api/v1/auth/refresh')
  expect(replay.status()).toBe(401)
  // token baru milik pengguna sah ikut tak berlaku (keluarga dicabut)
  const after = await ctx.post('/api/v1/auth/refresh', { headers: { 'X-CSRF-Token': await cookie('csrf_token') } })
  expect(after.status()).toBe(401)
  await Promise.all([ctx.dispose(), thief.dispose()])
})

test('isolasi lintas-org: data org lain -> 404', async () => {
  const sek = await apiAs('sekretaris')
  const admin = await apiAs('admin')
  for (const [name, api] of [['sekretaris', sek], ['admin', admin]] as const) {
    expect((await api.get(`/letters-in/${ORG_B.letterIn}`)).status(), `${name} get surat`).toBe(404)
    expect((await api.get(`/members/${ORG_B.member}`)).status(), `${name} get anggota`).toBe(404)
    expect((await api.patch(`/members/${ORG_B.member}`, { full_name: 'Dibajak' })).status(), `${name} patch`).toBe(404)
    expect((await api.del(`/letters-in/${ORG_B.letterIn}`)).status(), `${name} delete`).toBe(404)
  }
  const list = await sek.ok<any[]>(sek.get('/letters-in', { q: 'rahasia', limit: 100 }))
  expect(list.some((l) => l.id === ORG_B.letterIn)).toBe(false)
  await Promise.all([sek.dispose(), admin.dispose()])
})

test('cookie sesi: access_token & refresh_token httpOnly, csrf_token terbaca skrip', async ({ page }) => {
  await loginPage(page, 'ketua')
  await page.goto('/')
  const cookies = await page.context().cookies()
  const by = (n: string) => cookies.find((c) => c.name === n)
  expect(by('access_token')?.httpOnly).toBe(true)
  expect(by('refresh_token')?.httpOnly).toBe(true)
  expect(by('csrf_token')?.httpOnly).toBe(false)
  expect(by('access_token')?.sameSite).toBe('Lax')
  const visible = await page.evaluate(() => document.cookie)
  expect(visible).not.toContain('access_token')
  expect(visible).not.toContain('refresh_token')
  expect(visible).toContain('csrf_token')
})
