/** Batas poster di server (3 MB). */
export const POSTER_MAX_BYTES = 3 * 1024 * 1024

/**
 * Foto kamera sering lebih dari 3 MB. Bila melebihi batas, perkecil lewat kanvas (sisi terpanjang <= 1280 px, JPEG).
 * Mengembalikan null bila tidak bisa diperkecil di bawah batas.
 */
export async function fitPoster(file: File): Promise<File | null> {
  if (file.size <= POSTER_MAX_BYTES) return file
  try {
    const bmp = await createImageBitmap(file)
    const scale = Math.min(1, 1280 / Math.max(bmp.width, bmp.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(bmp.width * scale)
    canvas.height = Math.round(bmp.height * scale)
    const ctx = canvas.getContext('2d')
    if (!ctx) return null
    ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height)
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', 0.85))
    if (!blob || blob.size > POSTER_MAX_BYTES) return null
    return new File([blob], file.name.replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' })
  } catch {
    return null
  }
}
