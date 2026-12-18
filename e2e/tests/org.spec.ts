// C.7 Struktur & anggota: impor CSV (template -> pratinjau -> komit) dan bagan organisasi.
import { expect, test } from '@playwright/test'
import { apiAs, loginPage, uniq } from '../support/helpers'

test('impor CSV anggota: template -> pratinjau -> komit; bagan organisasi tampil', async ({ page }) => {
  const sek = await apiAs('sekretaris')
  const tpl = await sek.get('/members/import/template')
  expect(tpl.ok()).toBeTruthy()
  const header = (await tpl.text()).replace(/^﻿/, '').split('\n')[0].trim()
  expect(header.split(',')).toContain('nama_lengkap')

  const tag = uniq('Imp')
  const rows = [1, 2, 3].map((i) => `${tag} Anggota ${i},${tag}-${i},L,1990-01-0${i},0812000${i}${i}${i}${i}0,${tag}${i}@contoh.test,Jl. Uji ${i},2024-01-0${i},aktif`)
  const csv = Buffer.from([header, ...rows, `${tag} Rusak,,X,bukan-tanggal,,tidak-email,,,aktif`].join('\n'))
  const prev = await sek.ok<any>(sek.upload('POST', '/members/import/preview', { name: 'anggota.csv', mimeType: 'text/csv', buffer: csv }))
  expect(prev.total_rows).toBe(4)
  expect(prev.valid_rows).toBe(3)
  expect(prev.error_rows).toBe(1)
  // impor atomik: berkas dengan baris tidak valid tidak dapat dikomit
  const refused = await sek.post('/members/import/commit', { import_token: prev.import_token })
  expect(refused.status()).toBe(422)
  const clean = Buffer.from([header, ...rows].join('\n'))
  const prev2 = await sek.ok<any>(sek.upload('POST', '/members/import/preview', { name: 'anggota.csv', mimeType: 'text/csv', buffer: clean }))
  expect(prev2.error_rows).toBe(0)
  const res = await sek.ok<any>(sek.post('/members/import/commit', { import_token: prev2.import_token }))
  expect(res.created).toBe(3)
  const found = await sek.ok<any[]>(sek.get('/members', { q: tag }))
  expect(found).toHaveLength(3)

  const chart = await sek.ok<any>(sek.get('/org-chart'))
  expect(chart.period.is_active).toBe(true)
  const top: string = chart.positions[0].title
  await loginPage(page, 'sekretaris')
  await page.goto('/organisasi/struktur')
  await expect(page.getByText(top).first()).toBeVisible()
  await page.goto('/organisasi/anggota')
  await page.getByRole('searchbox').or(page.getByPlaceholder(/cari/i)).first().fill(tag)
  await expect(page.getByText(`${tag} Anggota 1`)).toBeVisible()
  await sek.dispose()
})
