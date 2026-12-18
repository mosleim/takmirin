import { FileText } from 'lucide-react'
import { useState } from 'react'
import { BottomSheet } from '@/components/ui/BottomSheet'
import { ErrorState } from '@/components/ui/ErrorState'
import { SearchInput } from '@/components/ui/SearchInput'
import { Skeleton } from '@/components/ui/Skeleton'
import { useLetterTemplates } from '@/hooks/useLetterTemplates'
import type { LetterTemplate } from './types'

/** Sheet pilih templat surat (hanya yang aktif). */
export function TemplatePickerSheet({
  open,
  onClose,
  onPick,
}: {
  open: boolean
  onClose: () => void
  onPick: (t: LetterTemplate) => void
}) {
  const [q, setQ] = useState('')
  const query = useLetterTemplates({ q: q || undefined, limit: 50, sort: 'name' })
  const items = (query.data?.data ?? []).filter((t) => t.is_active)

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title="Pilih templat surat"
      description="Isi templat disalin ke surat; Anda tetap bisa mengubahnya."
    >
      <div className="space-y-3 pb-2">
        <SearchInput value={q} onChange={setQ} placeholder="Cari templat" label="Cari templat" />
        {query.isLoading ? (
          <div aria-busy="true" aria-label="Memuat templat" className="space-y-2">
            <Skeleton className="h-14 w-full" />
            <Skeleton className="h-14 w-full" />
          </div>
        ) : query.error ? (
          <ErrorState
            title="Templat tidak dapat dimuat"
            error={query.error}
            onRetry={() => void query.refetch()}
          />
        ) : items.length === 0 ? (
          <p className="rounded-md border border-dashed border-border p-4 text-center text-sm text-muted">
            {q
              ? 'Tidak ada templat dengan nama itu.'
              : 'Belum ada templat aktif. Buat dari menu Templat di daftar surat keluar.'}
          </p>
        ) : (
          <ul
            aria-label="Daftar templat"
            className="divide-y divide-border rounded-md border border-border"
          >
            {items.map((t) => (
              <li key={t.id}>
                <button
                  type="button"
                  onClick={() => onPick(t)}
                  className="flex min-h-(--size-btn-lg) w-full items-center gap-3 px-3 py-2 text-left hover:bg-primary-soft"
                >
                  <FileText aria-hidden className="size-5 shrink-0 text-primary" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{t.name}</span>
                    <span className="block truncate text-sm text-muted">
                      Kode {t.code}
                      {t.subject_default ? ` · ${t.subject_default}` : ''}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </BottomSheet>
  )
}
