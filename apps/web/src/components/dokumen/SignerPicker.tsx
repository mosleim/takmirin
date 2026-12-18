import { ArrowDown, ArrowUp, Check, Plus, X } from 'lucide-react'
import { useState } from 'react'
import { ErrorState } from '@/components/ui/ErrorState'
import { SearchInput } from '@/components/ui/SearchInput'
import { Skeleton } from '@/components/ui/Skeleton'
import { useSignerCandidates } from '@/hooks/useSignature'
import { cn } from '@/lib/cn'
import { ROLE_LABEL } from './labels'

export interface PickedSigner {
  userId: string
  name: string
  hasSignature?: boolean
}

const iconBtn =
  'grid size-11 shrink-0 place-items-center rounded-full text-muted hover:bg-primary-soft hover:text-primary disabled:opacity-30 disabled:hover:bg-transparent'

/**
 * Pilih penandatangan dari kandidat dan urutkan dengan tombol naik/turun (tanpa drag, ramah sentuh).
 * Urutan di daftar = langkah TTD berjenjang.
 */
export function SignerPicker({
  value,
  onChange,
  disabled,
}: {
  value: PickedSigner[]
  onChange: (next: PickedSigner[]) => void
  disabled?: boolean
}) {
  const [q, setQ] = useState('')
  const query = useSignerCandidates({ q: q || undefined, limit: 20 })
  const items = query.data?.data ?? []
  const picked = new Set(value.map((p) => p.userId))

  const move = (i: number, d: -1 | 1) => {
    const next = [...value]
    ;[next[i], next[i + d]] = [next[i + d], next[i]]
    onChange(next)
  }

  return (
    <div className="space-y-4">
      <div>
        <h3 className="mb-2 text-sm font-semibold">Urutan penandatangan ({value.length})</h3>
        {value.length === 0 ? (
          <p className="rounded-md border border-dashed border-border p-3 text-center text-sm text-muted">
            Belum ada penandatangan. Pilih dari daftar di bawah.
          </p>
        ) : (
          <ol aria-label="Urutan penandatangan terpilih" className="space-y-2">
            {value.map((p, i) => (
              <li
                key={p.userId}
                className="flex items-center gap-1 rounded-md border border-border bg-surface py-1 pr-1 pl-3"
              >
                <span className="grid size-7 shrink-0 place-items-center rounded-full bg-primary-soft text-sm font-bold text-primary tabular">
                  {i + 1}
                </span>
                <span className="mx-2 min-w-0 flex-1">
                  <span className="block truncate font-semibold">{p.name}</span>
                  {p.hasSignature === false && (
                    <span className="block text-xs text-warning-text">Belum mengunggah tanda tangan</span>
                  )}
                </span>
                <button
                  type="button"
                  className={iconBtn}
                  disabled={disabled || i === 0}
                  aria-label={`Naikkan ${p.name}`}
                  onClick={() => move(i, -1)}
                >
                  <ArrowUp aria-hidden className="size-5" />
                </button>
                <button
                  type="button"
                  className={iconBtn}
                  disabled={disabled || i === value.length - 1}
                  aria-label={`Turunkan ${p.name}`}
                  onClick={() => move(i, 1)}
                >
                  <ArrowDown aria-hidden className="size-5" />
                </button>
                <button
                  type="button"
                  className={`${iconBtn} hover:text-danger-text`}
                  disabled={disabled}
                  aria-label={`Hapus ${p.name}`}
                  onClick={() => onChange(value.filter((_, j) => j !== i))}
                >
                  <X aria-hidden className="size-5" />
                </button>
              </li>
            ))}
          </ol>
        )}
      </div>

      <div className="space-y-2">
        <h3 className="text-sm font-semibold">Tambah penandatangan</h3>
        <SearchInput value={q} onChange={setQ} placeholder="Cari nama pengurus" label="Cari penandatangan" />
        {query.isLoading ? (
          <div aria-busy="true" aria-label="Memuat kandidat" className="space-y-2">
            <Skeleton className="h-11 w-full" />
            <Skeleton className="h-11 w-full" />
          </div>
        ) : query.error ? (
          <ErrorState
            title="Kandidat tidak dapat dimuat"
            error={query.error}
            onRetry={() => void query.refetch()}
          />
        ) : items.length === 0 ? (
          <p className="rounded-md border border-dashed border-border p-3 text-center text-sm text-muted">
            Tidak ada pengurus dengan nama itu.
          </p>
        ) : (
          <ul
            aria-label="Daftar kandidat penandatangan"
            className="max-h-60 divide-y divide-border overflow-y-auto rounded-md border border-border"
          >
            {items.map((u) => {
              const on = picked.has(u.user_id)
              return (
                <li key={u.user_id}>
                  <button
                    type="button"
                    disabled={disabled || on}
                    onClick={() =>
                      onChange([
                        ...value,
                        { userId: u.user_id, name: u.full_name, hasSignature: u.has_signature },
                      ])
                    }
                    className={cn(
                      'flex min-h-(--size-btn) w-full items-center justify-between gap-3 px-3 py-2 text-left',
                      on ? 'bg-primary-soft' : 'hover:bg-primary-soft',
                    )}
                  >
                    <span className="min-w-0">
                      <span className="block truncate font-semibold">{u.full_name}</span>
                      <span className="block text-xs text-muted">
                        {ROLE_LABEL[u.role] ?? u.role}
                        {!u.has_signature && ' · belum ada tanda tangan'}
                      </span>
                    </span>
                    {on ? (
                      <Check aria-label="Sudah dipilih" className="size-5 shrink-0 text-primary" />
                    ) : (
                      <Plus aria-hidden className="size-5 shrink-0 text-primary" />
                    )}
                  </button>
                </li>
              )
            })}
          </ul>
        )}
      </div>
    </div>
  )
}
