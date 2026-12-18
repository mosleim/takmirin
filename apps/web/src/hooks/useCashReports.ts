import { useMutation } from '@tanstack/react-query'
import { toast } from 'sonner'
import { ApiError } from '@/lib/api-mutator'
import { shareFileOrDownload } from '@/lib/download'
import { downloadCashReportPdf, useGetCashReport } from '@/lib/api-generated/kas/kas'
import type { DownloadCashReportPdfParams, GetCashReportParams } from '@/lib/api-generated/model'

const errMsg = (e: unknown) => (e instanceof ApiError && e.detail ? e.detail : 'Terjadi kesalahan')

/** Laporan kas harian/bulanan/Ramadan (izin kas:report). 404 bila Ramadan tahun itu belum diatur. */
export function useCashReport(params: GetCashReportParams, enabled = true) {
  return useGetCashReport(params, { query: { enabled, retry: false } })
}

/** Nama berkas sesuai server: `laporan-kas-{period}-{label}.pdf`. */
export function cashReportFilename(p: DownloadCashReportPdfParams): string {
  const label = p.period === 'daily' ? p.date : p.period === 'monthly' ? p.month : p.year
  return `laporan-kas-${p.period}-${label ?? 'terbaru'}.pdf`
}

/** Ambil PDF laporan sebagai Blob lalu bagikan (Web Share) atau unduh; galat -> toast ApiError.detail. */
export function useDownloadCashReportPdf() {
  return useMutation({
    mutationFn: async (params: DownloadCashReportPdfParams) => {
      const blob = await downloadCashReportPdf(params)
      return shareFileOrDownload(blob, cashReportFilename(params), 'application/pdf')
    },
    onError: (e) => toast.error(errMsg(e)),
  })
}
