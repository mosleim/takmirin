import { Check, X } from 'lucide-react'
import { useState } from 'react'
import { FormField } from '@/components/form'
import { Avatar } from '@/components/ui/Avatar'
import { Input } from '@/components/ui/Input'
import { SearchInput } from '@/components/ui/SearchInput'
import { Skeleton } from '@/components/ui/Skeleton'
import { useMembersList } from '@/hooks/useMembers'
import { cn } from '@/lib/cn'
import type { Assignee } from './types'

export type AssigneeMode = 'member' | 'external'

export interface AssigneePickerProps {
  mode: AssigneeMode
  onModeChange: (mode: AssigneeMode) => void
  /** Anggota terpilih (mode `member`). */
  member: Assignee | null
  onMemberChange: (member: Assignee | null) => void
  /** Nama petugas luar (mode `external`). */
  externalName: string
  onExternalNameChange: (name: string) => void
  error?: string
}

const MODES: { value: AssigneeMode; label: string }[] = [
  { value: 'member', label: 'Anggota' },
  { value: 'external', label: 'Nama luar' },
]

/** Pilih petugas: cari anggota aktif atau ketik nama petugas dari luar (mis. ustaz tamu). */
export function AssigneePicker({
  mode,
  onModeChange,
  member,
  onMemberChange,
  externalName,
  onExternalNameChange,
  error,
}: AssigneePickerProps) {
  const [q, setQ] = useState('')
  const members = useMembersList(mode === 'member' ? { q: q || undefined, limit: 6, status: 'active', sort: 'full_name' } : undefined)
  const list = members.data?.data ?? []

  return (
    <fieldset className="space-y-3">
      <legend className="mb-1.5 text-sm font-semibold">
        Petugas<span aria-hidden className="ml-0.5 text-danger-text">*</span>
      </legend>
      <div role="radiogroup" aria-label="Jenis petugas" className="grid grid-cols-2 gap-1 rounded-md bg-border/50 p-1">
        {MODES.map((m) => (
          <button
            key={m.value}
            type="button"
            role="radio"
            aria-checked={mode === m.value}
            onClick={() => onModeChange(m.value)}
            className={cn(
              'min-h-(--size-btn) rounded-sm text-base font-semibold transition-colors',
              mode === m.value ? 'bg-surface text-primary shadow-sm' : 'text-muted hover:text-text',
            )}
          >
            {m.label}
          </button>
        ))}
      </div>

      {mode === 'external' ? (
        <FormField label="Nama petugas" error={error} hint="Untuk petugas yang bukan anggota terdaftar.">
          <Input
            autoComplete="off"
            maxLength={200}
            value={externalName}
            onChange={(e) => onExternalNameChange(e.target.value)}
            placeholder="Contoh: Ustaz Ahmad Fauzi"
          />
        </FormField>
      ) : (
        <div className="space-y-2">
          {member && (
            <div className="flex items-center gap-3 rounded-md border border-primary bg-primary-soft px-3 py-2">
              <Avatar name={member.name} size="sm" />
              <span className="min-w-0 flex-1 truncate text-base font-semibold">{member.name}</span>
              <button
                type="button"
                aria-label={`Lepas ${member.name}`}
                onClick={() => onMemberChange(null)}
                className="grid size-11 place-items-center rounded-full text-muted hover:bg-surface"
              >
                <X aria-hidden className="size-5" />
              </button>
            </div>
          )}
          <SearchInput value={q} onChange={setQ} placeholder="Cari nama anggota" label="Cari anggota" />
          {members.isLoading ? (
            <div className="space-y-2" aria-busy="true" aria-label="Memuat anggota">
              <Skeleton className="h-14 w-full" />
              <Skeleton className="h-14 w-full" />
            </div>
          ) : members.error ? (
            <p role="alert" className="text-sm text-danger-text">
              Daftar anggota tidak dapat dimuat. Gunakan tab "Nama luar" atau coba lagi nanti.
            </p>
          ) : list.length === 0 ? (
            <p className="py-2 text-sm text-muted">Anggota aktif tidak ditemukan.</p>
          ) : (
            <ul role="listbox" aria-label="Hasil pencarian anggota" className="space-y-1">
              {list.map((m) => {
                const selected = member?.memberId === m.id
                return (
                  <li key={m.id} role="option" aria-selected={selected}>
                    <button
                      type="button"
                      onClick={() => onMemberChange(selected ? null : { memberId: m.id, name: m.full_name })}
                      className={cn(
                        'flex min-h-14 w-full items-center gap-3 rounded-md border px-3 text-left transition-colors',
                        selected ? 'border-primary bg-primary-soft' : 'border-border hover:bg-primary-soft',
                      )}
                    >
                      <Avatar name={m.full_name} src={m.photo_url} size="sm" />
                      <span className="min-w-0 flex-1 truncate text-base font-semibold">{m.full_name}</span>
                      {selected && <Check aria-hidden className="size-5 text-primary" />}
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
          {error && (
            <p role="alert" className="text-sm font-medium text-danger-text">
              {error}
            </p>
          )}
        </div>
      )}
    </fieldset>
  )
}
