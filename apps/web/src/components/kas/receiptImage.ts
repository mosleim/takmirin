/** Batas lampiran nota di server (5 MB). */
export const RECEIPT_MAX_BYTES = 5 * 1024 * 1024

/**
 * Foto kamera sering > 5 MB. Bila melebihi batas, perkecil lewat kanvas (sisi terpanjang <= 1600 px, JPEG).
 * PDF tidak diubah. Mengembalikan null bila tidak bisa dibuat di bawah batas.
 */
export async function fitReceipt(file: File): Promise<File | null> {
  if (file.size <= RECEIPT_MAX_BYTES) return file
  if (!file.type.startsWith('image/')) return null
  try {
    const bmp = await createImageBitmap(file)
    const scale = Math.min(1, 1600 / Math.max(bmp.width, bmp.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(bmp.width * scale)
    canvas.height = Math.round(bmp.height * scale)
    const ctx = canvas.getContext('2d')
    if (!ctx) return null
    ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height)
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', 0.85))
    if (!blob || blob.size > RECEIPT_MAX_BYTES) return null
    return new File([blob], file.name.replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' })
  } catch {
    return null
  }
}
