// C.4 Alur surat keluar end-to-end + C.5 penomoran paralel.
import { expect, test } from '@playwright/test'
import { apiAs, loginPage, savePdf, uniq, userIds, ymd, type Api } from '../support/helpers'

test.describe.configure({ mode: 'serial' })

let sek: Api, ketua: Api, bend: Api
test.beforeAll(async () => {
  sek = await apiAs('sekretaris')
  ketua = await apiAs('ketua')
  bend = await apiAs('bendahara')
})
test.afterAll(async () => {
  await Promise.all([sek.dispose(), ketua.dispose(), bend.dispose()])
})

async function newLetter(subject: string, signerIds: string[]) {
  const tpls = await sek.ok<{ id: string; code: string }[]>(sek.get('/letter-templates'))
  const t = tpls.find((x) => x.code === 'UND') ?? tpls[0]
  return sek.ok<any>(
    sek.post('/letters-out', {
      code: t.code,
      template_id: t.id,
      recipient: 'Bapak Ketua RW 05',
      subject,
      body_html: '<p>Kepada Yth. {{penerima}}</p><p>Nomor surat: {{nomor}}.</p><p>Isi surat uji e2e.</p>',
      letter_date: ymd(),
      signer_ids: signerIds,
    }),
  )
}

test('buat dari template -> ajukan -> ketua setujui (UI) -> TTD berurutan -> Terbit -> PDF -> verifikasi publik', async ({ page }) => {
  const ids = await userIds(sek)
  const subject = uniq('Undangan e2e')
  const letter = await newLetter(subject, [ids.ketua, ids.bendahara])
  expect(letter.status).toBe('draft')
  expect(letter.number_text).toBeNull()
  await sek.ok(sek.post(`/letters-out/${letter.id}/submit`))

  // Ketua menyetujui lewat UI: nomor muncul sesuai format {NOMOR:3}/{KODE}/{ORG}/{BULAN_ROMAWI}/{TAHUN}
  await loginPage(page, 'ketua')
  await page.goto(`/surat/keluar/${letter.id}`)
  await page.getByRole('button', { name: /Setujui & beri nomor/ }).click()
  await page.getByRole('button', { name: 'Ya, setujui' }).click()
  const num = page.getByTestId('letter-number')
  await expect(num).toHaveText(/^\d{3}\/UND\/[A-Z0-9.-]+\/[IVX]+\/\d{4}$/, { timeout: 60_000 })

  let cur = await sek.ok<any>(sek.get(`/letters-out/${letter.id}`))
  expect(cur.status).toBe('signing')
  expect(cur.number_text).toBe(await num.innerText())
  expect(cur.document_id).toBeTruthy()
  const doc = cur.document_id as string

  // giliran: bendahara tidak boleh mendahului ketua
  const early = await bend.post(`/documents/${doc}/sign`)
  expect(early.status()).toBeGreaterThanOrEqual(400)
  await ketua.ok(ketua.post(`/documents/${doc}/sign`))
  cur = await sek.ok<any>(sek.get(`/letters-out/${letter.id}`))
  expect(cur.status).toBe('signing')
  await bend.ok(bend.post(`/documents/${doc}/sign`))
  cur = await sek.ok<any>(sek.get(`/letters-out/${letter.id}`))
  expect(cur.status).toBe('published')

  const pdf = await sek.get(`/letters-out/${letter.id}/pdf`)
  expect(pdf.ok()).toBeTruthy()
  expect(pdf.headers()['content-type']).toContain('application/pdf')
  savePdf('surat-keluar-terbit', await pdf.body(), [cur.number_text, 'Kepada Yth.'])

  const d = await sek.ok<any>(sek.get(`/documents/${doc}`))
  expect(d.status).toBe('signed')
  expect(d.verify_code).toBeTruthy()
  await page.context().clearCookies()
  await page.goto(`/verifikasi/${d.verify_code}`)
  await expect(page.getByRole('heading', { name: 'Dokumen sah' })).toBeVisible()
  await expect(page.getByText(subject).first()).toBeVisible()

  const anon = await page.request.get(`/api/v1/public/verify/${d.verify_code}`)
  expect((await anon.json()).data.valid).toBe(true)
  const unknown = `${d.verify_code.slice(0, -1)}${d.verify_code.endsWith('A') ? 'B' : 'A'}`
  expect((await page.request.get(`/api/v1/public/verify/${unknown}`)).status()).toBe(404)
})

test('penomoran paralel: 30 surat disetujui bersamaan -> nomor unik dan kontigu', async () => {
  test.setTimeout(240_000)
  const ids = await userIds(sek)
  const letters = await Promise.all(
    Array.from({ length: 30 }, (_, i) => newLetter(uniq(`Paralel ${i}`), [ids.ketua])),
  )
  for (const l of letters) await sek.ok(sek.post(`/letters-out/${l.id}/submit`))
  const results = await Promise.all(
    letters.map(async (l) => {
      const r = await ketua.post(`/letters-out/${l.id}/approve`)
      return { status: r.status(), body: await r.text() }
    }),
  )
  const failed = results.filter((r) => r.status !== 200)
  expect(failed, JSON.stringify(failed.slice(0, 3))).toEqual([])
  const seqs = results.map((r) => JSON.parse(r.body).data.number_seq as number).sort((a, b) => a - b)
  expect(new Set(seqs).size).toBe(30)
  expect(seqs[29] - seqs[0]).toBe(29)
  const texts = results.map((r) => JSON.parse(r.body).data.number_text as string)
  expect(new Set(texts).size).toBe(30)
})
