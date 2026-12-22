import { Check } from 'lucide-react'
import { useState } from 'react'
import { z } from 'zod'
import { FormField } from '@/components/form'
import { Avatar } from '@/components/ui/Avatar'
import { BottomSheet } from '@/components/ui/BottomSheet'
import { Button } from '@/components/ui/Button'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { DateInput } from '@/components/ui/DateInput'
import { Input } from '@/components/ui/Input'
import { SearchInput } from '@/components/ui/SearchInput'
import { Skeleton } from '@/components/ui/Skeleton'
import { applyApiErrors } from '@/form/applyApiErrors'
import { useZodForm } from '@/form/useZodForm'
import { useMembersList } from '@/hooks/useMembers'
import { useCreateAssignment, useDeleteAssignment, useUpdateAssignment } from '@/hooks/usePositions'
import { cn } from '@/lib/cn'
import { HolderEditRow } from './HolderEditRow'
import { HOLDER_NAME_REQUIRED, holderNameSchema, holderNoteSchema } from './holderSchema'
import { todayISO } from './memberSchema'
import type { Position, PositionHolder } from './types'

const schema = z
  .object({
    mode: z.enum(['member', 'external']),
    member_id: z.string(),
    holder_name: z.string(),
    note: holderNoteSchema,
    sort_order: z
      .string()
      .trim()
      .refine((v) => v === '' || (/^\d+$/.test(v) && Number(v) <= 100000), 'Isi angka bulat 0 sampai 100000'),
    start_date: z.string().min(1, 'Tanggal mulai wajib diisi'),
  })
  .superRefine((v, ctx) => {
    if (v.mode !== 'external') return
    const name = holderNameSchema.min(1, HOLDER_NAME_REQUIRED).safeParse(v.holder_name)
    if (!name.success)
      ctx.addIssue({ code: 'custom', path: ['holder_name'], message: name.error.issues[0].message })
  })

const FORM_ID = 'holder-add-form'
const MODES = [
  { value: 'member', label: 'Anggota' },
  { value: 'external', label: 'Jabatan luar' },
] as const

/** Tambah pemegang (anggota atau jabatan luar) dan kelola pemegang yang ada. */
export function PositionAssignSheet({
  open,
  onClose,
  position,
}: {
  open: boolean
  onClose: () => void
  position: Position | null
}) {
  const [q, setQ] = useState('')
  const [removing, setRemoving] = useState<PositionHolder | null>(null)
  const [moving, setMoving] = useState(false)
  const members = useMembersList(open ? { q: q || undefined, limit: 8, status: 'active', sort: 'full_name' } : undefined)
  const create = useCreateAssignment()
  const update = useUpdateAssignment()
  const remove = useDeleteAssignment()
  const form = useZodForm(schema, {
    defaultValues: { mode: 'member', member_id: '', holder_name: '', note: '', sort_order: '', start_date: todayISO() },
  })
  const { errors } = form.formState
  const [mode, memberId, holderName, start] = form.watch(['mode', 'member_id', 'holder_name', 'start_date'])
  const list = members.data?.data ?? []
  const holders = position?.holders ?? []
  const incomplete = !start || (mode === 'member' ? !memberId : !holderName.trim())

  const close = () => {
    setQ('')
    form.reset()
    onClose()
  }

  const onSubmit = form.handleSubmit(async (v) => {
    if (!position) return
    try {
      await create.mutateAsync({
        id: position.id,
        data: {
          ...(v.mode === 'member' ? { member_id: v.member_id } : { holder_name: v.holder_name.trim() }),
          ...(v.note ? { note: v.note } : {}),
          ...(v.sort_order ? { sort_order: Number(v.sort_order) } : {}),
          start_date: v.start_date,
        },
      })
      close()
    } catch (err) {
      // galat tanpa field (mis. 409) sudah ditampilkan sebagai toast oleh hook
      if ((err as { errors?: unknown[] }).errors?.length) applyApiErrors(form, err)
    }
  })

  /** Tukar dengan tetangga lalu tulis urutan 1..n pada baris yang berubah. */
  const move = async (index: number, dir: -1 | 1) => {
    const next = [...holders]
    ;[next[index], next[index + dir]] = [next[index + dir], next[index]]
    setMoving(true)
    try {
      for (const [i, h] of next.entries()) {
        if (h.sort_order !== i + 1)
          await update.mutateAsync({ id: h.assignment_id, data: { sort_order: i + 1 } })
      }
    } catch {
      // toast dari hook; urutan bisa dicoba lagi
    } finally {
      setMoving(false)
    }
  }

  return (
    <>
      <BottomSheet
        open={open && !removing}
        onClose={close}
        title="Pemegang jabatan"
        description={position?.title}
        footer={
          <>
            <Button type="submit" form={FORM_ID} size="lg" disabled={incomplete || moving} loading={create.isPending}>
              Tetapkan
            </Button>
            <Button variant="secondary" size="lg" onClick={close} disabled={create.isPending}>
              Tutup
            </Button>
          </>
        }
      >
        <div className="space-y-4 pb-2">
          {holders.length > 0 && (
            <section aria-label="Pemegang saat ini">
              <h3 className="mb-2 text-sm font-semibold">Pemegang saat ini</h3>
              <ul className="divide-y divide-border rounded-md border border-border">
                {holders.map((h, i) => (
                  <HolderEditRow
                    key={h.assignment_id}
                    holder={h}
                    isFirst={i === 0}
                    isLast={i === holders.length - 1}
                    moving={moving}
                    onMove={(dir) => void move(i, dir)}
                    onRemove={() => setRemoving(h)}
                  />
                ))}
              </ul>
            </section>
          )}

          <section aria-label="Tambah pemegang">
            <form id={FORM_ID} onSubmit={onSubmit} noValidate className="space-y-3">
              <h3 className="text-sm font-semibold">Tambah pemegang</h3>
              <div role="group" aria-label="Jenis pemegang" className="grid grid-cols-2 gap-2">
                {MODES.map((m) => (
                  <Button
                    key={m.value}
                    variant={mode === m.value ? 'primary' : 'secondary'}
                    aria-pressed={mode === m.value}
                    onClick={() => {
                      form.setValue('mode', m.value)
                      form.clearErrors()
                    }}
                  >
                    {m.label}
                  </Button>
                ))}
              </div>
              <p className="text-sm text-muted">
                Jabatan luar: tertulis di susunan tanpa membuat data anggota.
              </p>

              {mode === 'member' ? (
                <>
                  <SearchInput value={q} onChange={setQ} placeholder="Cari nama anggota" label="Cari anggota" />
                  {members.isLoading ? (
                    <div className="space-y-2" aria-busy="true">
                      <Skeleton className="h-12 w-full" />
                      <Skeleton className="h-12 w-full" />
                    </div>
                  ) : list.length === 0 ? (
                    <p className="py-2 text-sm text-muted">Anggota aktif tidak ditemukan.</p>
                  ) : (
                    <ul className="space-y-1" role="listbox" aria-label="Hasil pencarian anggota">
                      {list.map((m) => {
                        const selected = memberId === m.id
                        return (
                          <li key={m.id} role="option" aria-selected={selected}>
                            <button
                              type="button"
                              onClick={() => {
                                form.setValue('member_id', selected ? '' : m.id)
                                form.clearErrors('member_id')
                              }}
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
                  {errors.member_id && (
                    <p role="alert" className="text-sm font-medium text-danger-text">
                      {errors.member_id.message}
                    </p>
                  )}
                </>
              ) : (
                <FormField label="Nama atau jabatan" required error={errors.holder_name?.message}>
                  <Input autoComplete="off" {...form.register('holder_name')} />
                </FormField>
              )}

              <FormField label="Keterangan (opsional)" hint="mis. Ketua RW 04" error={errors.note?.message}>
                <Input autoComplete="off" {...form.register('note')} />
              </FormField>
              <FormField label="Urutan" hint="Kosongkan agar ditaruh paling akhir." error={errors.sort_order?.message}>
                <Input inputMode="numeric" autoComplete="off" {...form.register('sort_order')} />
              </FormField>
              <FormField label="Tanggal mulai menjabat" required error={errors.start_date?.message}>
                <DateInput {...form.register('start_date')} />
              </FormField>
            </form>
          </section>
        </div>
      </BottomSheet>

      <ConfirmDialog
        open={!!removing}
        title="Cabut dari jabatan?"
        description={`${removing?.full_name ?? ''} tidak lagi menjadi pemegang jabatan ${position?.title ?? ''}.${removing?.member_id ? ' Data anggota tetap ada.' : ''}`}
        confirmLabel="Ya, cabut"
        loading={remove.isPending}
        onCancel={() => setRemoving(null)}
        onConfirm={async () => {
          if (!removing) return
          await remove.mutateAsync({ id: removing.assignment_id })
          setRemoving(null)
          close()
        }}
      />
    </>
  )
}
