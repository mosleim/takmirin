// Tipe domain kas, diturunkan dari hook (komponen tidak boleh mengimpor api-generated).
import type { useCashSummary, useCashTransactions } from '@/hooks/useCash'
import type { useCashReport } from '@/hooks/useCashReports'
import type { usePublicCash } from '@/hooks/usePublicCash'

export type CashTransaction = NonNullable<ReturnType<typeof useCashTransactions>['data']>['data'][number]
export type CashSummary = NonNullable<ReturnType<typeof useCashSummary>['data']>['data']
export type CashReport = NonNullable<ReturnType<typeof useCashReport>['data']>['data']
export type PublicCashReport = NonNullable<ReturnType<typeof usePublicCash>['data']>['data']
export type PublicCashTransaction = PublicCashReport['transactions'][number]
export type CashType = CashTransaction['type']
export type CashCategory = CashTransaction['category']
export type CashPeriod = CashReport['period']
export type CashCategoryTotal = CashReport['by_category'][number]

/** Baris buku kas: transaksi internal (dengan saldo) atau publik (tanpa id/saldo/lampiran). */
export type LedgerItem = PublicCashTransaction &
  Partial<Pick<CashTransaction, 'id' | 'balance_after' | 'source' | 'attachment_url'>>
