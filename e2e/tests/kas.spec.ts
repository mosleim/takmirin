// C.9 Kas & donatur.
import { expect, test } from '@playwright/test'
import { apiAs, loginPage, savePdf, uniq, ymd } from '../support/helpers'

test('kas: saldo berjalan; donasi anonim -> kas otomatis, kwitansi, privasi nama, laporan bulanan & publik', async ({ page }) => {
  const bend = await apiAs('bendahara')
  const ketua = await apiAs('ketua')
  const admin = await apiAs('admin')
  const sek = await apiAs('sekretaris')
  const bal = async () => (await bend.ok<any>(bend.get('/masjid/cash/summary'))).balance as number

  // pemasukan & pengeluaran manual
  const b0 = await bal()
  const tIn = await bend.ok<any>(bend.post('/masjid/cash/transactions', { occurred_on: ymd(), type: 'in', category: 'infaq_jumat', amount: 1_000_000, description: uniq('Infaq e2e') }))
  expect(await bal()).toBe(b0 + 1_000_000)
  const tOut = await bend.ok<any>(bend.post('/masjid/cash/transactions', { occurred_on: ymd(), type: 'out', category: 'listrik_air', amount: 250_000, description: uniq('Listrik e2e') }))
  expect(await bal()).toBe(b0 + 750_000)
  expect(tOut.balance_after).toBe(tIn.balance_after - 250_000)

  // donasi anonim
  const donorName = `Budi E2E ${Date.now().toString(36)}`
  const b1 = await bal()
  const don = await bend.ok<any>(
    bend.post('/masjid/donations', { donor_name: donorName, amount: 500_000, method: 'tunai', purpose: 'infaq', is_anonymous: true, received_on: ymd() }),
  )
  expect(don.status).toBe('received')
  expect(don.cash_transaction_id).toBeTruthy()
  expect(don.receipt_no).toBeTruthy()
  expect(await bal()).toBe(b1 + 500_000)

  // kwitansi PDF memakai nama asli
  const rc = await bend.get(`/masjid/donations/${don.id}/receipt`)
  expect(rc.ok()).toBeTruthy()
  expect(rc.headers()['content-type']).toContain('application/pdf')
  savePdf('kwitansi-donasi', await rc.body(), [donorName, don.receipt_no])

  // privasi: pengurus berhak melihat nama asli; sekretaris tidak punya akses donasi/kas sama sekali
  for (const [name, api] of [['bendahara', bend], ['ketua', ketua], ['admin', admin]] as const) {
    const d = await api.ok<any>(api.get(`/masjid/donations/${don.id}`))
    expect(d.donor_name, name).toBe(donorName)
  }
  expect((await sek.get(`/masjid/donations/${don.id}`)).status()).toBe(403)
  expect((await sek.get('/masjid/cash/summary')).status()).toBe(403)

  // laporan bulanan PDF: blok tanda tangan Ketua + Bendahara
  const month = ymd().slice(0, 7)
  const rep = await ketua.get('/masjid/cash/reports/pdf', { period: 'monthly', month })
  expect(rep.ok()).toBeTruthy()
  savePdf('laporan-kas-bulanan', await rep.body(), ['Ketua', 'Bendahara', 'Laporan'])

  // laporan publik: tanpa nama donatur
  const pub = await page.request.get('/api/v1/public/al-hikmah/masjid/cash', { params: { period: 'monthly', month } })
  expect(pub.ok()).toBeTruthy()
  const pubText = await pub.text()
  expect(pubText).not.toContain(donorName)
  expect(pubText).toContain('Hamba Allah')
  await page.goto('/p/al-hikmah/laporan-kas')
  await expect(page.getByText('Hamba Allah').first()).toBeVisible()
  await expect(page.locator('body')).not.toContainText(donorName)

  // UI Bendahara melihat donasi
  await loginPage(page, 'bendahara')
  await page.goto('/donasi')
  await expect(page.getByText(donorName).first()).toBeVisible()
  await Promise.all([bend.dispose(), ketua.dispose(), admin.dispose(), sek.dispose()])
})
