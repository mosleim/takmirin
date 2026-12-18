// C.6 Surat masuk & disposisi.
import { expect, test } from '@playwright/test'
import { apiAs, loginPage, PNG_1PX, uniq, userIds, ymd } from '../support/helpers'

test('surat masuk dengan lampiran foto -> disposisi -> penerima menyelesaikan -> status surat selesai', async ({ page }) => {
  const sek = await apiAs('sekretaris')
  const ketua = await apiAs('ketua')
  const bend = await apiAs('bendahara')
  const ids = await userIds(sek)
  const subject = uniq('Surat masuk e2e')

  const letter = await sek.ok<any>(
    sek.post('/letters-in', { sender: 'Kelurahan Sukamaju', subject, letter_date: ymd(-1), received_date: ymd(), category: 'undangan', summary: 'Undangan rapat koordinasi' }),
  )
  expect(letter.status).toBe('baru')
  const att = await sek.ok<any>(sek.upload('POST', `/letters-in/${letter.id}/attachments`, { name: 'foto.png', mimeType: 'image/png', buffer: PNG_1PX }))
  expect(att).toBeTruthy()
  const withAtt = await sek.ok<any>(sek.get(`/letters-in/${letter.id}`))
  expect(withAtt.attachments).toHaveLength(1)

  const disp = await ketua.ok<any>(
    ketua.post(`/letters-in/${letter.id}/dispositions`, { to_user_id: ids.bendahara, instruction: 'Mohon hadiri dan laporkan hasilnya', priority: 'segera', due_date: ymd(3) }),
  )
  expect((await sek.ok<any>(sek.get(`/letters-in/${letter.id}`))).status).toBe('didisposisi')
  const mine = await bend.ok<any[]>(bend.get('/dispositions/mine'))
  expect(mine.some((d) => d.id === disp.id)).toBeTruthy()

  await bend.ok(bend.patch(`/dispositions/${disp.id}`, { status: 'dibaca' }))
  await bend.ok(bend.patch(`/dispositions/${disp.id}`, { status: 'selesai', note: 'Sudah dihadiri' }))
  expect((await sek.ok<any>(sek.get(`/letters-in/${letter.id}`))).status).toBe('selesai')

  await loginPage(page, 'sekretaris')
  await page.goto(`/surat/masuk/${letter.id}`)
  await expect(page.getByText(subject).first()).toBeVisible()
  await expect(page.getByText(/selesai/i).first()).toBeVisible()
  await Promise.all([sek.dispose(), ketua.dispose(), bend.dispose()])
})
