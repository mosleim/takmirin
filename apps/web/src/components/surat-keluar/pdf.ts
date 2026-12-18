import { downloadBlob } from '@/lib/download'

/** Nama berkas aman dari nomor surat (mis. 001/UM/AHK/XII/2026 -> surat-001-UM-AHK-XII-2026.pdf). */
export function pdfFilename(numberText: string | null, id: string): string {
  const base = (numberText ?? id).replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
  return `surat-${base || id}.pdf`
}

/**
 * Buka jendela kosong SEKARANG (saat klik, agar tidak diblokir pop-up), lalu isi dengan PDF setelah siap.
 * Mengembalikan fungsi `show(blob)` (blob null = gagal, jendela ditutup). Bila pop-up diblokir, PDF diunduh.
 */
export function openPdfWindow(filename: string) {
  const w = window.open('', '_blank')
  if (w) {
    try {
      w.document.title = 'Menyiapkan PDF'
      w.document.body.textContent = 'Menyiapkan PDF, mohon tunggu...'
    } catch {
      /* jendela lintas-origin: abaikan */
    }
  }
  return (blob: Blob | null) => {
    if (!blob) {
      w?.close()
      return
    }
    if (w) {
      const url = URL.createObjectURL(blob)
      w.location.href = url
      // URL dilepas setelah penampil sempat memuat berkas
      setTimeout(() => URL.revokeObjectURL(url), 60_000)
    } else downloadBlob(blob, filename)
  }
}
