/** Unduh Blob sebagai berkas lewat tautan sementara. */
export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.rel = 'noopener'
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export type ShareResult = 'shared' | 'downloaded' | 'cancelled'

/**
 * Bagikan berkas lewat lembar bagikan perangkat (`navigator.share({files})`) bila didukung;
 * jika tidak (atau gagal selain dibatalkan pengguna) unduh biasa. Pembatalan pengguna tidak mengunduh.
 */
export async function shareFileOrDownload(blob: Blob, filename: string, mime: string): Promise<ShareResult> {
  const file = new File([blob], filename, { type: mime })
  if (typeof navigator.share === 'function' && typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: filename })
      return 'shared'
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return 'cancelled'
    }
  }
  downloadBlob(blob, filename)
  return 'downloaded'
}
