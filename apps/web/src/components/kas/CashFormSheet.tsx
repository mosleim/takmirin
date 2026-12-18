import { Camera, Paperclip, Trash2, X } from 'lucide-react'
import { useEffect, useId, useState } from 'react'
import { Controller } from 'react-hook-form'
import { FormField } from '@/components/form'
import { BottomSheet } from '@/components/ui/BottomSheet'
import { Button } from '@/components/ui/Button'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { DateInput } from '@/components/ui/DateInput'
import { MoneyInput } from '@/components/ui/MoneyInput'
import { Textarea } from '@/components/ui/Textarea'
import { applyApiErrors } from '@/form/applyApiErrors'
import { useZodForm } from '@/form/useZodForm'
import { useCashMutations } from '@/hooks/useCash'
import { useUploadCashAttachment } from '@/hooks/useCashAttachment'
import { cn } from '@/lib/cn'
import { formatBytes } from '@/lib/format'
import { cashSchema } from './cashSchema'
import type { CashFormValues } from './cashSchema'
import { CATEGORIES_BY_TYPE, CATEGORY_LABEL, TYPE_LABEL } from './labels'
import { fitReceipt, RECEIPT_MAX_BYTES } from './receiptImage'
import type { CashCategory, CashTransaction, CashType } from './types'

const FORM_ID = 'cash-form'
const ACCEPT = 'image/jpeg,image/png,image/webp,application/pdf'

function initial(tx: CashTransaction | null | undefined, today: string): CashFormValues {
  if (tx) return { amount: tx.amount, category: tx.category, occurred_on: tx.occurred_on, description: tx.description ?? '' }
  return { amount: null as unknown as number, category: '', occurred_on: today, description: '' }
}

export interface CashFormSheetProps {
  open: boolean
  onClose: () => void
  /** Jenis transaksi baru (dari tombol "+ Pemasukan" / "− Pengeluaran"); diabaikan saat mengubah. */
  type: CashType
  /** Transaksi manual yang diubah; kosong = transaksi baru. */
  tx?: CashTransaction | null
  today: string
}

/** Sheet catat/ubah transaksi kas: jumlah besar, kategori chips, tanggal, deskripsi, foto nota (kamera). */
export function CashFormSheet({ open, onClose, type, tx, today }: CashFormSheetProps) {
  const { create, update, remove } = useCashMutations()
  const upload = useUploadCashAttachment()
  const form = useZodForm(cashSchema, { defaultValues: initial(tx, today) })
  const { errors } = form.formState
  const kind: CashType = tx?.type ?? type
  const [file, setFile] = useState<File | null>(null)
  const [fileError, setFileError] = useState<string | null>(null)
  const [preview, setPreview] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const camId = useId()
  const fileId = useId()
  const pending = create.isPending || update.isPending || upload.isPending

  useEffect(() => {
    if (open) {
      form.reset(initial(tx, today))
      setFile(null)
      setFileError(null)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, tx?.id, today, type])

  useEffect(() => {
    if (!file || !file.type.startsWith('image/') || typeof URL.createObjectURL !== 'function') {
      setPreview(null)
      return
    }
    const url = URL.createObjectURL(file)
    setPreview(url)
    return () => URL.revokeObjectURL(url)
  }, [file])

  const pick = async (picked: File | undefined) => {
    if (!picked) return
    setFileError(null)
    const fitted = await fitReceipt(picked)
    if (!fitted) return setFileError(`Berkas terlalu besar (maks. ${formatBytes(RECEIPT_MAX_BYTES)}). Pilih berkas yang lebih kecil.`)
    setFile(fitted)
  }

  const onSubmit = form.handleSubmit(async (v) => {
    try {
      let attachment: string | undefined
      if (file) attachment = (await upload.mutateAsync({ data: { file, purpose: 'cash_attachment' } })).data.id
      const body = {
        type: kind,
        category: v.category as CashCategory,
        amount: v.amount,
        occurred_on: v.occurred_on,
        description: v.description,
        ...(attachment ? { attachment_file_id: attachment } : {}),
      }
      if (tx) await update.mutateAsync({ id: tx.id, data: body })
      else await create.mutateAsync({ data: body })
      onClose()
    } catch (err) {
      if (!upload.isError) applyApiErrors(form, err)
    }
  })

  const doDelete = async () => {
    if (!tx) return
    try {
      await remove.mutateAsync({ id: tx.id })
      setConfirmDelete(false)
      onClose()
    } catch {
      /* toast oleh hook */
    }
  }

  const pickBtn =
    'inline-flex min-h-(--size-btn) flex-1 cursor-pointer items-center justify-center gap-2 rounded-md border border-border bg-surface px-3 text-base font-semibold hover:bg-primary-soft focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-primary'
  const isIn = kind === 'in'

  return (
    <>
      <BottomSheet
        open={open}
        onClose={onClose}
        title={tx ? `Ubah ${TYPE_LABEL[kind].toLowerCase()}` : isIn ? 'Catat pemasukan' : 'Catat pengeluaran'}
        footer={
          <>
            <Button type="submit" form={FORM_ID} size="lg" loading={pending}>
              {tx ? 'Simpan perubahan' : isIn ? 'Simpan pemasukan' : 'Simpan pengeluaran'}
            </Button>
            {tx && (
              <Button variant="secondary" size="lg" onClick={() => setConfirmDelete(true)} disabled={pending}>
                <Trash2 aria-hidden className="size-5" />
                Hapus transaksi
              </Button>
            )}
            <Button variant="ghost" size="lg" onClick={onClose} disabled={pending}>
              Batal
            </Button>
          </>
        }
      >
        <form id={FORM_ID} onSubmit={onSubmit} noValidate className="space-y-4 pb-2">
          <FormField label="Jumlah" required error={errors.amount?.message}>
            {(a11y) => (
              <Controller
                control={form.control}
                name="amount"
                render={({ field }) => (
                  <MoneyInput
                    {...a11y}
                    autoFocus={!tx}
                    value={field.value ?? null}
                    onChange={(v) => field.onChange(v ?? undefined)}
                    onBlur={field.onBlur}
                    placeholder="0"
                    className="min-h-14 text-2xl font-bold"
                  />
                )}
              />
            )}
          </FormField>

          <FormField label="Kategori" required error={errors.category?.message}>
            {(a11y) => (
              <Controller
                control={form.control}
                name="category"
                render={({ field }) => (
                  <div
                    id={a11y.id}
                    role="radiogroup"
                    aria-label="Kategori"
                    aria-invalid={a11y['aria-invalid']}
                    className="flex flex-wrap gap-2"
                  >
                    {CATEGORIES_BY_TYPE[kind].map((c) => {
                      const active = field.value === c
                      return (
                        <button
                          key={c}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          onClick={() => field.onChange(c)}
                          className={cn(
                            'min-h-(--size-btn) rounded-full border px-4 text-sm font-semibold transition-colors',
                            active ? 'border-primary bg-primary text-on-primary' : 'border-border bg-surface text-muted hover:bg-primary-soft',
                          )}
                        >
                          {CATEGORY_LABEL[c]}
                        </button>
                      )
                    })}
                  </div>
                )}
              />
            )}
          </FormField>

          <FormField label="Tanggal" required error={errors.occurred_on?.message}>
            <DateInput max={today} {...form.register('occurred_on')} />
          </FormField>

          <FormField label="Keterangan" error={errors.description?.message} hint="Contoh: infaq Jumat pekan ke-3, bayar listrik">
            <Textarea rows={2} maxLength={500} {...form.register('description')} />
          </FormField>

          <div className="space-y-2">
            <p className="text-sm font-semibold">Foto nota</p>
            {tx?.attachment_url && !file && (
              <a
                href={tx.attachment_url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-(--size-btn) items-center gap-2 text-base font-semibold text-primary"
              >
                <Paperclip aria-hidden className="size-4" />
                Lihat nota tersimpan
              </a>
            )}
            <div className="flex gap-2">
              <label className={pickBtn}>
                <Camera aria-hidden className="size-5" />
                Ambil foto
                <input
                  id={camId}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  className="sr-only"
                  onChange={(e) => {
                    void pick(e.target.files?.[0])
                    e.target.value = ''
                  }}
                />
              </label>
              <label className={pickBtn}>
                <Paperclip aria-hidden className="size-5" />
                Pilih berkas
                <input
                  id={fileId}
                  type="file"
                  accept={ACCEPT}
                  className="sr-only"
                  onChange={(e) => {
                    void pick(e.target.files?.[0])
                    e.target.value = ''
                  }}
                />
              </label>
            </div>
            {fileError && (
              <p role="alert" className="text-sm font-medium text-danger-text">
                {fileError}
              </p>
            )}
            {file && (
              <div className="flex items-center gap-3 rounded-md border border-border bg-surface p-2">
                {preview && <img src={preview} alt="Pratinjau nota" className="size-14 rounded-sm object-cover" />}
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold">{file.name}</p>
                  <p className="text-xs text-muted tabular">{formatBytes(file.size)}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setFile(null)}
                  aria-label="Hapus foto nota"
                  className="grid size-11 place-items-center rounded-full text-muted hover:bg-primary-soft"
                >
                  <X aria-hidden className="size-5" />
                </button>
              </div>
            )}
          </div>
        </form>
      </BottomSheet>
      <ConfirmDialog
        open={confirmDelete}
        title="Hapus transaksi ini?"
        description="Transaksi dihapus dari buku kas dan saldo berjalan dihitung ulang. Tindakan ini tercatat di log audit."
        confirmLabel="Ya, hapus"
        loading={remove.isPending}
        onConfirm={() => void doDelete()}
        onCancel={() => setConfirmDelete(false)}
      />
    </>
  )
}
