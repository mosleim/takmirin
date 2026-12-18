import { Pencil, Trash2, XCircle } from 'lucide-react'
import { useEffect, useState } from 'react'
import { rupiah } from '@/components/kas/money'
import { BottomSheet } from '@/components/ui/BottomSheet'
import { Button } from '@/components/ui/Button'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { DateInput } from '@/components/ui/DateInput'
import { FormField } from '@/components/form'
import { useDonationMutations } from '@/hooks/useDonations'
import type { Donation } from './types'

/** Sheet konfirmasi donasi diterima: tanggal terima (default hari ini) -> masuk kas + nomor kwitansi. */
export function ConfirmDonationSheet({ donation, today, onClose }: { donation: Donation | null; today: string; onClose: () => void }) {
  const { confirm } = useDonationMutations()
  const [date, setDate] = useState(today)
  useEffect(() => {
    if (donation) setDate(today)
  }, [donation, today])

  const submit = async () => {
    if (!donation) return
    try {
      await confirm.mutateAsync({ id: donation.id, data: { received_on: date } })
      onClose()
    } catch {
      /* toast oleh hook */
    }
  }
  return (
    <BottomSheet
      open={!!donation}
      onClose={onClose}
      title="Konfirmasi donasi diterima"
      description={
        donation && (
          <>
            {donation.donor_name} · <span className="font-semibold tabular">{rupiah(donation.amount)}</span>. Donasi dicatat sebagai
            pemasukan kas dan kwitansi diterbitkan.
          </>
        )
      }
      footer={
        <>
          <Button size="lg" loading={confirm.isPending} onClick={() => void submit()}>
            Konfirmasi diterima
          </Button>
          <Button variant="ghost" size="lg" onClick={onClose} disabled={confirm.isPending}>
            Batal
          </Button>
        </>
      }
    >
      <FormField label="Tanggal diterima" required>
        <DateInput value={date} max={today} onChange={(e) => setDate(e.target.value)} />
      </FormField>
    </BottomSheet>
  )
}

/** Aksi lain pada satu donasi: ubah, batalkan (menunggu), hapus (dengan konfirmasi). */
export function DonationActionsSheet({
  donation,
  onClose,
  onEdit,
}: {
  donation: Donation | null
  onClose: () => void
  onEdit: (d: Donation) => void
}) {
  const { cancel, remove } = useDonationMutations()
  const [ask, setAsk] = useState<'cancel' | 'delete' | null>(null)
  const row = 'flex min-h-(--size-btn) w-full items-center gap-3 rounded-md px-3 text-left text-base font-semibold hover:bg-primary-soft'

  const run = async () => {
    if (!donation || !ask) return
    try {
      if (ask === 'cancel') await cancel.mutateAsync({ id: donation.id })
      else await remove.mutateAsync({ id: donation.id })
      setAsk(null)
      onClose()
    } catch {
      setAsk(null)
    }
  }

  return (
    <>
      <BottomSheet open={!!donation && !ask} onClose={onClose} title="Aksi donasi" description={donation?.donor_name}>
        <div className="space-y-1 pb-2">
          {donation && donation.status !== 'cancelled' && (
            <button type="button" className={row} onClick={() => onEdit(donation)}>
              <Pencil aria-hidden className="size-5 text-muted" />
              Ubah donasi
            </button>
          )}
          {donation?.status === 'pending' && (
            <button type="button" className={row} onClick={() => setAsk('cancel')}>
              <XCircle aria-hidden className="size-5 text-muted" />
              Batalkan donasi
            </button>
          )}
          <button type="button" className={`${row} text-danger-text`} onClick={() => setAsk('delete')}>
            <Trash2 aria-hidden className="size-5" />
            Hapus donasi
          </button>
        </div>
      </BottomSheet>
      <ConfirmDialog
        open={!!ask}
        title={ask === 'cancel' ? 'Batalkan donasi ini?' : 'Hapus donasi ini?'}
        description={
          ask === 'cancel'
            ? 'Donasi ditandai dibatalkan dan tidak masuk ke kas. Donasi yang dibatalkan tidak dapat diubah lagi.'
            : 'Donasi dihapus dari daftar. Bila sudah diterima, pemasukan kas dan kwitansinya ikut dihapus dan saldo dihitung ulang.'
        }
        confirmLabel={ask === 'cancel' ? 'Ya, batalkan' : 'Ya, hapus'}
        loading={cancel.isPending || remove.isPending}
        onConfirm={() => void run()}
        onCancel={() => setAsk(null)}
      />
    </>
  )
}
