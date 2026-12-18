const MAX_BYTES = 1024 * 1024

export const LOGO_MAX_BYTES = MAX_BYTES

/**
 * Foto kamera sering > 1 MiB (batas logo). Bila berkas melebihi batas, perkecil lewat kanvas (sisi terpanjang
 * <= 800 px, JPEG). Mengembalikan null bila tidak bisa diperkecil di bawah batas.
 */
export async function fitImage(file: File): Promise<File | null> {
  if (file.size <= MAX_BYTES) return file
  try {
    const bmp = await createImageBitmap(file)
    const scale = Math.min(1, 800 / Math.max(bmp.width, bmp.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(bmp.width * scale)
    canvas.height = Math.round(bmp.height * scale)
    const ctx = canvas.getContext('2d')
    if (!ctx) return null
    ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height)
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', 0.85))
    if (!blob || blob.size > MAX_BYTES) return null
    return new File([blob], file.name.replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' })
  } catch {
    return null
  }
}
