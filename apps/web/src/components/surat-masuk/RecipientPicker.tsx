import { Check } from 'lucide-react'
import { useState } from 'react'
import { ErrorState } from '@/components/ui/ErrorState'
import { SearchInput } from '@/components/ui/SearchInput'
import { Skeleton } from '@/components/ui/Skeleton'
import { useSignerCandidates } from '@/hooks/useSignature'
import { cn } from '@/lib/cn'

const ROLE_LABEL: Record<string, string> = {
  super_admin: 'Admin',
  ketua: 'Ketua',
  sekretaris: 'Sekretaris',
  bendahara: 'Bendahara',
  anggota: 'Anggota',
}

export interface RecipientPickerProps {
  value: string
  onChange: (userId: string, name: string) => void
  selectedName?: string
  id?: string
  'aria-describedby'?: string
  'aria-invalid'?: boolean
  'aria-required'?: boolean
}

/** Cari penerima disposisi (pengurus aktif) lewat kolom cari; pilih dengan satu ketukan. */
export function RecipientPicker({
  value,
  onChange,
  selectedName,
  id,
  'aria-describedby': describedBy,
}: RecipientPickerProps) {
  const [q, setQ] = useState('')
  const query = useSignerCandidates({ q: q || undefined, limit: 20 })
  const items = query.data?.data ?? []

  return (
    <div id={id} aria-describedby={describedBy} className="space-y-2">
      <SearchInput
        value={q}
        onChange={setQ}
        placeholder="Cari nama pengurus"
        label="Cari penerima"
      />
      {value && selectedName && (
        <p className="text-sm text-muted">
          Penerima terpilih: <strong className="text-text">{selectedName}</strong>
        </p>
      )}
      {query.isLoading ? (
        <div aria-busy="true" aria-label="Memuat penerima" className="space-y-2">
          <Skeleton className="h-11 w-full" />
          <Skeleton className="h-11 w-full" />
        </div>
      ) : query.error ? (
        <ErrorState
          title="Penerima tidak dapat dimuat"
          error={query.error}
          onRetry={() => void query.refetch()}
        />
      ) : items.length === 0 ? (
        <p className="rounded-md border border-dashed border-border p-3 text-center text-sm text-muted">
          Tidak ada pengurus dengan nama itu.
        </p>
      ) : (
        <ul
          role="listbox"
          aria-label="Daftar penerima"
          className="max-h-52 divide-y divide-border overflow-y-auto rounded-md border border-border"
        >
          {items.map((u) => {
            const on = u.user_id === value
            return (
              <li key={u.user_id} role="option" aria-selected={on}>
                <button
                  type="button"
                  onClick={() => onChange(u.user_id, u.full_name)}
                  className={cn(
                    'flex min-h-(--size-btn) w-full items-center justify-between gap-3 px-3 py-2 text-left',
                    on ? 'bg-primary-soft' : 'hover:bg-primary-soft',
                  )}
                >
                  <span className="min-w-0">
                    <span className="block truncate font-semibold">{u.full_name}</span>
                    <span className="block text-xs text-muted">{ROLE_LABEL[u.role] ?? u.role}</span>
                  </span>
                  {on && <Check aria-hidden className="size-5 shrink-0 text-primary" />}
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
