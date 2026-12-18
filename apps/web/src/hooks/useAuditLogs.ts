import { keepPreviousData } from '@tanstack/react-query'
import { useListAuditLogs } from '@/lib/api-generated/audit/audit'
import type { ListAuditLogsParams } from '@/lib/api-generated/model'

/** Log audit (izin audit:read). Filter kosong tidak dikirim. */
export function useAuditLogs(params?: ListAuditLogsParams) {
  return useListAuditLogs(params, { query: { retry: false, placeholderData: keepPreviousData } })
}
