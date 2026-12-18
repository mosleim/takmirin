import { Users } from 'lucide-react'
import { useEffect } from 'react'
import { EmptyState } from '@/components/ui/EmptyState'
import { ErrorState } from '@/components/ui/ErrorState'
import { Skeleton } from '@/components/ui/Skeleton'
import './print.css'
import type { ScheduleRecapItem } from './types'

export interface RecapTableProps {
  items: ScheduleRecapItem[]
  isLoading?: boolean
  error?: unknown
  onRetry?: () => void
}

const rowKey = (r: ScheduleRecapItem) => r.member_id ?? `luar:${r.name}`

/** Rekap jumlah tugas imam/khatib per orang (tabel di semua lebar layar; ramah cetak). */
export function RecapTable({ items, isLoading, error, onRetry }: RecapTableProps) {
  // stylesheet cetak menyembunyikan cangkang aplikasi hanya selama rekap tampil
  useEffect(() => {
    document.body.classList.add('print-rekap')
    return () => document.body.classList.remove('print-rekap')
  }, [])

  if (isLoading) {
    return (
      <div aria-busy="true" aria-label="Memuat rekap" className="space-y-2">
        {Array.from({ length: 5 }, (_, i) => (
          <Skeleton key={i} className="h-12 w-full" />
        ))}
      </div>
    )
  }
  if (error) return <ErrorState title="Rekap tidak dapat dimuat" error={error} onRetry={onRetry} />
  if (items.length === 0) {
    return (
      <EmptyState icon={Users} title="Belum ada tugas bulan ini" description="Rekap muncul setelah ada jadwal imam atau khatib di bulan ini." />
    )
  }
  const sum = (f: (r: ScheduleRecapItem) => number) => items.reduce((n, r) => n + f(r), 0)
  const th = 'px-3 py-3 font-semibold'
  const num = 'px-3 py-3 text-right tabular'
  return (
    <div className="overflow-hidden rounded-lg border border-border bg-surface shadow-sm">
      <table className="w-full text-left text-sm">
        <caption className="sr-only">Rekap jumlah tugas imam dan khatib per petugas</caption>
        <thead className="border-b border-border bg-bg text-xs text-muted uppercase">
          <tr>
            <th scope="col" className={th}>
              Nama
            </th>
            <th scope="col" className={`${th} text-right`}>
              Imam
            </th>
            <th scope="col" className={`${th} text-right`}>
              Khatib
            </th>
            <th scope="col" className={`${th} text-right`}>
              Total
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {items.map((r) => (
            <tr key={rowKey(r)} className="min-h-12">
              <th scope="row" className="min-w-0 px-3 py-3 text-base font-semibold break-words">
                {r.name}
              </th>
              <td className={num}>{r.imam_count}</td>
              <td className={num}>{r.khatib_count}</td>
              <td className={`${num} font-bold text-primary`}>{r.total}</td>
            </tr>
          ))}
        </tbody>
        <tfoot className="border-t border-border bg-bg font-bold">
          <tr>
            <th scope="row" className="px-3 py-3 text-left">
              Jumlah
            </th>
            <td className={num}>{sum((r) => r.imam_count)}</td>
            <td className={num}>{sum((r) => r.khatib_count)}</td>
            <td className={num}>{sum((r) => r.total)}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  )
}
