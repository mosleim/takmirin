// Tambahan: unggah dokumen nyata (PDF & DOCX dengan Content-Type asli bagian multipart) dan alur TTD dokumen unggahan.
import { expect, test } from '@playwright/test'
import { crc32 } from 'node:zlib'
import { readFileSync } from 'node:fs'
import { apiAs, uniq, userIds } from '../support/helpers'

/** DOCX minimal valid (zip tanpa kompresi) agar tak butuh pustaka zip. */
function minimalDocx(): Buffer {
  const files: [string, string][] = [
    ['[Content_Types].xml', '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/></Types>'],
    ['word/document.xml', '<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Uji e2e</w:t></w:r></w:p></w:body></w:document>'],
  ]
  const parts: Buffer[] = []
  const central: Buffer[] = []
  let offset = 0
  for (const [name, text] of files) {
    const n = Buffer.from(name)
    const data = Buffer.from(text)
    const crc = crc32(data)
    const lh = Buffer.alloc(30)
    lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt32LE(crc, 14)
    lh.writeUInt32LE(data.length, 18); lh.writeUInt32LE(data.length, 22); lh.writeUInt16LE(n.length, 26)
    parts.push(lh, n, data)
    const ch = Buffer.alloc(46)
    ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt32LE(crc, 16)
    ch.writeUInt32LE(data.length, 20); ch.writeUInt32LE(data.length, 24); ch.writeUInt16LE(n.length, 28); ch.writeUInt32LE(offset, 42)
    central.push(ch, n)
    offset += 30 + n.length + data.length
  }
  const cd = Buffer.concat(central)
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10)
  end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16)
  return Buffer.concat([...parts, cd, end])
}

const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'

test('unggah DOCX dengan Content-Type aslinya diterima (bukan hanya octet-stream)', async () => {
  const sek = await apiAs('sekretaris')
  const docx = minimalDocx()
  for (const mimeType of [DOCX, 'application/octet-stream']) {
    const d = await sek.ok<any>(sek.upload('POST', '/documents', { name: 'uji.docx', mimeType, buffer: docx }, { title: uniq('Docx'), category: 'umum' }))
    expect(d.kind).toBe('upload')
    const f = await sek.get(`/documents/${d.id}/file`)
    expect(f.ok()).toBeTruthy()
    expect((await f.body()).length).toBe(docx.length)
  }
  await sek.dispose()
})

test('dokumen PDF unggahan: atur penandatangan -> mulai TTD -> TTD berurutan -> sah', async ({ page }) => {
  const sek = await apiAs('sekretaris')
  const ketua = await apiAs('ketua')
  const bend = await apiAs('bendahara')
  const ids = await userIds(sek)
  const pdf = readFileSync('docs/samples/kwitansi-donasi.pdf')
  const d = await sek.ok<any>(sek.upload('POST', '/documents', { name: 'sk.pdf', mimeType: 'application/pdf', buffer: pdf }, { title: uniq('SK e2e'), category: 'keputusan' }))
  await sek.ok(sek.put(`/documents/${d.id}/signers`, { signer_user_ids: [ids.ketua, ids.bendahara] }))
  await sek.ok(sek.post(`/documents/${d.id}/start-signing`))
  await ketua.ok(ketua.post(`/documents/${d.id}/sign`))
  await bend.ok(bend.post(`/documents/${d.id}/sign`))
  const done = await sek.ok<any>(sek.get(`/documents/${d.id}`))
  expect(done.status).toBe('signed')
  const r = await page.request.get(`/api/v1/public/verify/${done.verify_code}`)
  expect((await r.json()).data.valid).toBe(true)
  await Promise.all([sek.dispose(), ketua.dispose(), bend.dispose()])
})
