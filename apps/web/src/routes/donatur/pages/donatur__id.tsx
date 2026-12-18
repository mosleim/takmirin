import { ArrowLeft, HandCoins, Mail, MapPin, NotebookText, Pencil, Phone } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { dayLabel, todayIn } from '@/components/jadwal/datetime'
import { rupiah } from '@/components/kas/money'
import { DonationFormSheet } from '@/components/donatur/DonationFormSheet'
import { DonorFormSheet } from '@/components/donatur/DonorFormSheet'
import { METHOD_LABEL, PURPOSE_LABEL, STATUS_LABEL, STATUS_TONE } from '@/components/donatur/labels'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { EmptyState } from '@/components/ui/EmptyState'
import { ErrorState } from '@/components/ui/ErrorState'
import { Skeleton } from '@/components/ui/Skeleton'
import { StickyActionBar } from '@/components/ui/StickyActionBar'
import { useCan } from '@/hooks/useCan'
import { useDonationsList } from '@/hooks/useDonations'
import { useDonor } from '@/hooks/useDonors'
import { useOrganization } from '@/hooks/useOrganization'

export function Component() {
  const { id = '' } = useParams()
  const navigate = useNavigate()
  const { timezone } = useOrganization()
  const canWrite = useCan('donors:write')
  const today = todayIn(timezone)
  const donor = useDonor(id)
  const history = useDonationsList({ donor_id: id, limit: 100 })
  const [editOpen, setEditOpen] = useState(false)
  const [donateOpen, setDonateOpen] = useState(false)
  const d = donor.data?.data
  const rows = history.data?.data ?? []
  const complete = !!history.data && history.data.meta.total <= rows.length
  const received = rows.filter((r) => r.status === 'received')
  const total = received.reduce((s, r) => s + r.amount, 0)

  const back = (
    <Link to="/donatur" className="mb-3 inline-flex min-h-(--size-btn) items-center gap-1.5 text-base font-semibold text-primary">
      <ArrowLeft aria-hidden className="size-5" />
      Semua donatur
    </Link>
  )

  if (donor.isLoading) {
    return (
      <div aria-busy="true" aria-label="Memuat donatur" className="space-y-3">
        {back}
        <Skeleton className="h-8 w-2/3" />
        <Skeleton className="h-28 w-full" />
        <Skeleton className="h-20 w-full" />
      </div>
    )
  }
  if (donor.error || !d) {
    return (
      <>
        {back}
        <ErrorState title="Donatur tidak dapat dimuat" error={donor.error} onRetry={() => void donor.refetch()} />
      </>
    )
  }

  const info = (icon: React.ReactNode, text: string | null, label: string) =>
    text ? (
      <li className="flex items-start gap-3 text-base">
        <span aria-hidden className="mt-0.5 text-primary">
          {icon}
        </span>
        <span className="min-w-0 break-words">
          <span className="sr-only">{label}: </span>
          {text}
        </span>
      </li>
    ) : null

  return (
    <>
      {back}
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <h1 className="min-w-0 text-2xl font-bold tracking-tight break-words">{d.name}</h1>
        {d.is_anonymous && <Badge tone="gold">Hamba Allah</Badge>}
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <h2 className="mb-3 text-lg font-bold">Kontak</h2>
          {d.phone || d.email || d.address || d.notes ? (
            <ul className="space-y-2.5">
              {info(<Phone className="size-5" />, d.phone, 'Telepon')}
              {info(<Mail className="size-5" />, d.email, 'Email')}
              {info(<MapPin className="size-5" />, d.address, 'Alamat')}
              {info(<NotebookText className="size-5" />, d.notes, 'Catatan')}
            </ul>
          ) : (
            <p className="text-sm text-muted">Belum ada data kontak.</p>
          )}
        </Card>
        <Card>
          <h2 className="mb-1 text-lg font-bold">Total donasi diterima</h2>
          <div className="text-3xl font-bold tracking-tight tabular" data-testid="donor-total">
            {history.isLoading ? <Skeleton className="h-9 w-40" /> : complete ? rupiah(total) : '-'}
          </div>
          <p className="mt-1 text-sm text-muted tabular">
            {history.isLoading ? '' : `${received.length} donasi diterima${complete ? '' : ' (riwayat panjang, total tidak dihitung)'}`}
          </p>
        </Card>
      </div>

      <section aria-label="Riwayat donasi" className="mt-6">
        <h2 className="mb-2 text-lg font-bold">Riwayat donasi</h2>
        {history.isLoading ? (
          <div aria-busy="true" aria-label="Memuat riwayat" className="space-y-2">
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-16 w-full" />
          </div>
        ) : history.error ? (
          <ErrorState title="Riwayat tidak dapat dimuat" error={history.error} onRetry={() => void history.refetch()} />
        ) : rows.length === 0 ? (
          <Card padded={false}>
            <EmptyState icon={HandCoins} title="Belum ada donasi" description="Donasi dari donatur ini akan muncul di sini." />
          </Card>
        ) : (
          <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-surface shadow-sm">
            {rows.map((r) => (
              <li key={r.id} className="flex items-center gap-3 px-3 py-3">
                <div className="min-w-0 flex-1">
                  <p className="text-base font-semibold">
                    {PURPOSE_LABEL[r.purpose]} · {METHOD_LABEL[r.method]}
                  </p>
                  <p className="mt-0.5 text-sm text-muted">
                    {r.received_on ? dayLabel(r.received_on) : r.due_on ? `Jatuh tempo ${dayLabel(r.due_on)}` : 'Belum ada tanggal'}
                    {r.receipt_no ? ` · ${r.receipt_no}` : ''}
                  </p>
                </div>
                <div className="shrink-0 text-right">
                  <p className="text-base font-bold tabular">{rupiah(r.amount)}</p>
                  <Badge tone={STATUS_TONE[r.status]}>{STATUS_LABEL[r.status]}</Badge>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {canWrite && (
        <StickyActionBar className="flex-row md:flex-row md:justify-start">
          <Button size="lg" className="flex-1 md:flex-none" onClick={() => setDonateOpen(true)}>
            <HandCoins aria-hidden className="size-5" />
            Catat donasi
          </Button>
          <Button size="lg" variant="secondary" className="flex-1 md:flex-none" onClick={() => setEditOpen(true)}>
            <Pencil aria-hidden className="size-5" />
            Ubah
          </Button>
        </StickyActionBar>
      )}

      <DonorFormSheet open={editOpen} onClose={() => setEditOpen(false)} donor={d} onDeleted={() => navigate('/donatur')} />
      <DonationFormSheet open={donateOpen} onClose={() => setDonateOpen(false)} today={today} donorId={d.id} />
    </>
  )
}
