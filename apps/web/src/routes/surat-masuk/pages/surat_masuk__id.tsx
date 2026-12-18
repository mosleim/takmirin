import {
  ArrowLeft,
  CalendarDays,
  Inbox,
  Paperclip,
  Pencil,
  Send,
  Settings2,
  Trash2,
  Workflow,
} from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { AttachmentList } from '@/components/surat-masuk/AttachmentList'
import { DispositionActionSheet } from '@/components/surat-masuk/DispositionActionSheet'
import { DispositionTimeline } from '@/components/surat-masuk/DispositionTimeline'
import { DisposeSheet } from '@/components/surat-masuk/DisposeSheet'
import { LetterStatusBadge } from '@/components/surat-masuk/LetterBadges'
import { StatusSheet } from '@/components/surat-masuk/StatusSheet'
import { CATEGORY_LABEL } from '@/components/surat-masuk/labels'
import type { LetterAttachment } from '@/components/surat-masuk/types'
import { Badge } from '@/components/ui/Badge'
import { BottomSheet } from '@/components/ui/BottomSheet'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { EmptyState } from '@/components/ui/EmptyState'
import { ErrorState } from '@/components/ui/ErrorState'
import { Skeleton } from '@/components/ui/Skeleton'
import { StickyActionBar } from '@/components/ui/StickyActionBar'
import { useCan } from '@/hooks/useCan'
import { useDispositions } from '@/hooks/useDispositions'
import { useDeleteLetterIn, useLetterIn, useRemoveLetterInAttachment } from '@/hooks/useLettersIn'
import { useMe } from '@/hooks/useMe'
import { formatDate } from '@/lib/format'

function Row({ label, value }: { label: string; value?: string | null }) {
  return (
    <div className="flex flex-col gap-0.5 py-3 sm:flex-row sm:gap-4">
      <dt className="text-sm text-muted sm:w-44 sm:shrink-0">{label}</dt>
      <dd className="min-w-0 text-base font-medium break-words">{value || '-'}</dd>
    </div>
  )
}

export function Component() {
  const { id } = useParams()
  const navigate = useNavigate()
  const canWrite = useCan('letters_in:write')
  const canDispose = useCan('letters_in:dispose')
  const meId = useMe().data?.data.user.id
  const query = useLetterIn(id)
  const disp = useDispositions(id, { limit: 100, sort: 'created_at' })
  const del = useDeleteLetterIn()
  const removeAtt = useRemoveLetterInAttachment()
  const [disposeOpen, setDisposeOpen] = useState(false)
  const [statusOpen, setStatusOpen] = useState(false)
  const [manageOpen, setManageOpen] = useState(false)
  const [actionOpen, setActionOpen] = useState(false)
  const [delOpen, setDelOpen] = useState(false)
  const [attDel, setAttDel] = useState<LetterAttachment | null>(null)

  const letter = query.data?.data
  const dispositions = disp.data?.data ?? []
  const mine = dispositions.find((d) => d.to_user_id === meId && d.status !== 'selesai')
  const hasBar = canDispose || canWrite || !!mine

  return (
    <>
      <Link
        to="/surat/masuk"
        className="-ml-2 mb-2 inline-flex min-h-(--size-btn) items-center gap-1 rounded-md px-2 text-sm font-semibold text-primary"
      >
        <ArrowLeft aria-hidden className="size-5" />
        Semua surat masuk
      </Link>

      {query.isLoading ? (
        <div aria-busy="true" aria-label="Memuat surat" className="space-y-3">
          <Skeleton className="h-32 w-full" />
          <Skeleton className="h-48 w-full" />
          <Skeleton className="h-32 w-full" />
        </div>
      ) : query.error || !letter ? (
        <ErrorState
          title="Surat tidak dapat dimuat"
          error={query.error}
          onRetry={() => void query.refetch()}
        />
      ) : (
        <>
          <Card className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-semibold text-muted tabular">{letter.agenda_no}</span>
              <LetterStatusBadge status={letter.status} />
              <Badge tone="neutral">{CATEGORY_LABEL[letter.category]}</Badge>
            </div>
            <h1 className="text-xl font-bold break-words" data-testid="letter-subject">
              {letter.subject}
            </h1>
            <p className="text-sm text-muted">Dari {letter.sender}</p>
          </Card>

          <Card className="mt-4">
            <dl className="divide-y divide-border">
              <Row label="Nomor surat" value={letter.letter_number} />
              <Row label="Pengirim" value={letter.sender} />
              <Row label="Tanggal surat" value={formatDate(letter.letter_date)} />
              <Row label="Tanggal diterima" value={formatDate(letter.received_date)} />
              <Row label="Ringkasan" value={letter.summary} />
            </dl>
          </Card>

          <section aria-labelledby="lampiran" className="mt-6">
            <h2 id="lampiran" className="mb-2 flex items-center gap-2 text-lg font-semibold">
              <Paperclip aria-hidden className="size-5 text-primary" />
              Lampiran
              <span className="text-sm font-normal text-muted">({letter.attachments.length})</span>
            </h2>
            {letter.attachments.length === 0 ? (
              <Card>
                <p className="text-sm text-muted">
                  Belum ada lampiran.
                  {canWrite && ' Tambahkan lewat tombol Ubah.'}
                </p>
              </Card>
            ) : (
              <AttachmentList
                items={letter.attachments}
                onRemove={canWrite ? setAttDel : undefined}
              />
            )}
          </section>

          <section aria-labelledby="disposisi" className="mt-6">
            <h2 id="disposisi" className="mb-3 flex items-center gap-2 text-lg font-semibold">
              <Workflow aria-hidden className="size-5 text-primary" />
              Disposisi
              <span className="text-sm font-normal text-muted">({dispositions.length})</span>
            </h2>
            {disp.isLoading ? (
              <div aria-busy="true" aria-label="Memuat disposisi" className="space-y-3">
                <Skeleton className="h-28 w-full" />
              </div>
            ) : disp.error ? (
              <ErrorState
                title="Disposisi tidak dapat dimuat"
                error={disp.error}
                onRetry={() => void disp.refetch()}
              />
            ) : dispositions.length === 0 ? (
              <Card>
                <EmptyState
                  icon={Inbox}
                  className="py-6"
                  title="Belum ada disposisi"
                  description={
                    canDispose
                      ? 'Disposisikan surat ini kepada pengurus yang akan menindaklanjuti.'
                      : 'Surat ini belum diteruskan kepada siapa pun.'
                  }
                />
              </Card>
            ) : (
              <DispositionTimeline items={dispositions} meId={meId} />
            )}
          </section>

          {hasBar && (
            <StickyActionBar>
              <div className="flex gap-2 md:flex-row-reverse">
                {mine ? (
                  <Button
                    size="lg"
                    className="min-w-0 flex-1 md:w-auto md:flex-none"
                    onClick={() => setActionOpen(true)}
                  >
                    {mine.status === 'pending' ? 'Tandai dibaca' : 'Tandai selesai'}
                  </Button>
                ) : canDispose ? (
                  <Button
                    size="lg"
                    className="min-w-0 flex-1 md:w-auto md:flex-none"
                    onClick={() => setDisposeOpen(true)}
                  >
                    <Send aria-hidden className="size-5" />
                    Disposisikan
                  </Button>
                ) : (
                  <Button
                    size="lg"
                    className="min-w-0 flex-1 md:w-auto md:flex-none"
                    onClick={() => setManageOpen(true)}
                  >
                    <Settings2 aria-hidden className="size-5" />
                    Kelola surat
                  </Button>
                )}
                {canWrite && (mine || canDispose) && (
                  <Button
                    variant="secondary"
                    size="lg"
                    className="shrink-0"
                    onClick={() => setManageOpen(true)}
                  >
                    <Settings2 aria-hidden className="size-5" />
                    Kelola
                  </Button>
                )}
              </div>
            </StickyActionBar>
          )}

          {canDispose && (
            <DisposeSheet
              open={disposeOpen}
              onClose={() => setDisposeOpen(false)}
              letterId={letter.id}
            />
          )}
          {canWrite && (
            <>
              <BottomSheet
                open={manageOpen}
                onClose={() => setManageOpen(false)}
                title="Kelola surat"
              >
                <ul className="divide-y divide-border pb-2">
                  {[
                    { label: 'Ubah status', icon: CalendarDays, run: () => setStatusOpen(true) },
                    {
                      label: 'Ubah data surat',
                      icon: Pencil,
                      run: () => navigate(`/surat/masuk/${letter.id}/ubah`),
                    },
                    {
                      label: 'Hapus surat',
                      icon: Trash2,
                      run: () => setDelOpen(true),
                      danger: true,
                    },
                  ].map(({ label, icon: Icon, run, danger }) => (
                    <li key={label}>
                      <button
                        type="button"
                        onClick={() => {
                          setManageOpen(false)
                          run()
                        }}
                        className={`flex min-h-(--size-btn) w-full items-center gap-3 px-1 py-3 text-left text-base font-semibold hover:bg-primary-soft ${danger ? 'text-danger-text' : ''}`}
                      >
                        <Icon aria-hidden className="size-5" />
                        {label}
                      </button>
                    </li>
                  ))}
                </ul>
              </BottomSheet>
              <StatusSheet
                open={statusOpen}
                onClose={() => setStatusOpen(false)}
                letterId={letter.id}
                status={letter.status}
              />
              <ConfirmDialog
                open={delOpen}
                title="Hapus surat masuk?"
                description={`Surat ${letter.agenda_no} beserta lampirannya akan dihapus. Surat yang masih punya disposisi menunggu atau dibaca tidak dapat dihapus.`}
                confirmLabel="Ya, hapus"
                loading={del.isPending}
                onCancel={() => setDelOpen(false)}
                onConfirm={async () => {
                  try {
                    await del.mutateAsync({ id: letter.id })
                    setDelOpen(false)
                    navigate('/surat/masuk', { replace: true })
                  } catch {
                    setDelOpen(false)
                  }
                }}
              />
              <ConfirmDialog
                open={!!attDel}
                title="Hapus lampiran?"
                description={`"${attDel?.original_name ?? ''}" akan dihapus dari surat ini.`}
                confirmLabel="Ya, hapus"
                loading={removeAtt.isPending}
                onCancel={() => setAttDel(null)}
                onConfirm={async () => {
                  if (!attDel) return
                  try {
                    await removeAtt.mutateAsync({ id: letter.id, fileId: attDel.id })
                  } finally {
                    setAttDel(null)
                  }
                }}
              />
            </>
          )}
          {mine && (
            <DispositionActionSheet
              open={actionOpen}
              onClose={() => setActionOpen(false)}
              disposition={mine}
            />
          )}
        </>
      )}
    </>
  )
}
