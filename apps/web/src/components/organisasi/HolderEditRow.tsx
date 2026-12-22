import { ArrowDown, ArrowUp, Pencil, Trash2 } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { useState } from 'react'
import { z } from 'zod'
import { FormField } from '@/components/form'
import { Avatar } from '@/components/ui/Avatar'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { applyApiErrors } from '@/form/applyApiErrors'
import { useZodForm } from '@/form/useZodForm'
import { useUpdateAssignment } from '@/hooks/usePositions'
import { cn } from '@/lib/cn'
import { formatDate } from '@/lib/format'
import { HOLDER_NAME_REQUIRED, holderNameSchema, holderNoteSchema } from './holderSchema'
import type { PositionHolder } from './types'

function IconAction({
  icon: Icon,
  label,
  onClick,
  disabled,
  danger,
}: {
  icon: LucideIcon
  label: string
  onClick: () => void
  disabled?: boolean
  danger?: boolean
}) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      disabled={disabled}
      className={cn(
        'grid size-11 place-items-center rounded-full disabled:opacity-40 disabled:hover:bg-transparent',
        danger ? 'text-danger-text hover:bg-danger-soft' : 'text-muted hover:bg-primary-soft',
      )}
    >
      <Icon aria-hidden className="size-5" />
    </button>
  )
}

function EditForm({ holder, onDone }: { holder: PositionHolder; onDone: () => void }) {
  const nameOnly = holder.member_id === null
  const update = useUpdateAssignment()
  const form = useZodForm(
    z.object({
      holder_name: nameOnly ? holderNameSchema.min(1, HOLDER_NAME_REQUIRED) : z.string(),
      note: holderNoteSchema,
    }),
    { defaultValues: { holder_name: nameOnly ? holder.full_name : '', note: holder.note } },
  )
  const { errors } = form.formState

  const onSubmit = form.handleSubmit(async ({ holder_name, note }) => {
    try {
      await update.mutateAsync({
        id: holder.assignment_id,
        data: { note, ...(nameOnly ? { holder_name } : {}) },
      })
      onDone()
    } catch (err) {
      // galat tanpa field sudah ditampilkan sebagai toast oleh hook
      if ((err as { errors?: unknown[] }).errors?.length) applyApiErrors(form, err)
    }
  })

  return (
    <form onSubmit={onSubmit} noValidate className="mt-2 space-y-3">
      {nameOnly && (
        <FormField label="Nama atau jabatan" required error={errors.holder_name?.message}>
          <Input autoComplete="off" {...form.register('holder_name')} />
        </FormField>
      )}
      <FormField label="Keterangan (opsional)" hint="mis. Ketua RW 04" error={errors.note?.message}>
        <Input autoComplete="off" {...form.register('note')} />
      </FormField>
      <div className="flex justify-end gap-2">
        <Button variant="secondary" onClick={onDone} disabled={update.isPending}>
          Batal
        </Button>
        <Button type="submit" loading={update.isPending}>
          Simpan
        </Button>
      </div>
    </form>
  )
}

/** Satu pemegang jabatan: tampil, ubah, naik, turun, cabut. */
export function HolderEditRow({
  holder,
  isFirst,
  isLast,
  moving,
  onMove,
  onRemove,
}: {
  holder: PositionHolder
  isFirst: boolean
  isLast: boolean
  /** Urutan sedang disimpan. */
  moving: boolean
  onMove: (dir: -1 | 1) => void
  onRemove: () => void
}) {
  const [editing, setEditing] = useState(false)
  const name = holder.full_name

  return (
    <li aria-label={name} className="px-3 py-2">
      <div className="flex items-start gap-3">
        <Avatar name={name} src={holder.photo_url} size="sm" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold break-words">{name}</p>
          {holder.note && <p className="text-sm break-words text-muted">{holder.note}</p>}
          <p className="text-xs text-muted">
            {holder.member_id === null && 'Jabatan luar · '}sejak {formatDate(holder.start_date)}
          </p>
        </div>
      </div>
      {editing ? (
        <EditForm holder={holder} onDone={() => setEditing(false)} />
      ) : (
        <div className="flex justify-end">
          <IconAction icon={ArrowUp} label={`Naikkan ${name}`} disabled={isFirst || moving} onClick={() => onMove(-1)} />
          <IconAction icon={ArrowDown} label={`Turunkan ${name}`} disabled={isLast || moving} onClick={() => onMove(1)} />
          <IconAction icon={Pencil} label={`Ubah ${name}`} disabled={moving} onClick={() => setEditing(true)} />
          <IconAction icon={Trash2} label={`Cabut ${name} dari jabatan`} disabled={moving} danger onClick={onRemove} />
        </div>
      )}
    </li>
  )
}
