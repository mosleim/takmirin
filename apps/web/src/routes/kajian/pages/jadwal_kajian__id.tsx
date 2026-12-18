import { ArrowLeft, CalendarDays, MapPin, Pencil, Save, SearchX, Trash2, UserRound } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { dateOf, dayLabel, timeOf, todayIn } from '@/components/jadwal/datetime'
import { AttendanceStepper } from '@/components/kajian/AttendanceStepper'
import { KajianFormSheet } from '@/components/kajian/KajianFormSheet'
import { KAJIAN_STATUS_LABEL, KAJIAN_STATUS_TONE } from '@/components/kajian/labels'
import { MaterialSection } from '@/components/kajian/MaterialSection'
import { PosterUploader } from '@/components/kajian/PosterUploader'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { EmptyState } from '@/components/ui/EmptyState'
import { ErrorState } from '@/components/ui/ErrorState'
import { Skeleton } from '@/components/ui/Skeleton'
import { StickyActionBar } from '@/components/ui/StickyActionBar'
import { useCan } from '@/hooks/useCan'
import { useKajian, useKajianMutations } from '@/hooks/useKajian'
import { useOrganization } from '@/hooks/useOrganization'
import { ApiError } from '@/lib/api-mutator'

function DetailSkeleton() {
  return (
    <div aria-busy="true" aria-label="Memuat kajian" className="space-y-4">
      <Skeleton className="h-8 w-3/4" />
      <Skeleton className="h-4 w-1/2" />
      <Skeleton className="h-48 w-full rounded-lg" />
      <Skeleton className="h-32 w-full rounded-lg" />
    </div>
  )
}

export function Component() {
  const { id = '' } = useParams()
  const navigate = useNavigate()
  const { timezone } = useOrganization()
  const canWrite = useCan('kajian:write')
  const query = useKajian(id)
  const { setAttendance, remove } = useKajianMutations()
  const k = query.data?.data
  const [count, setCount] = useState(0)
  const [notes, setNotes] = useState('')
  const [editing, setEditing] = useState(false)
  const [deleting, setDeleting] = useState(false)

  // sinkron form absensi dengan data server (termasuk setelah disimpan)
  useEffect(() => {
    if (k) {
      setCount(k.attendance_count ?? 0)
      setNotes(k.attendance_notes ?? '')
    }
  }, [k?.id, k?.attendance_count, k?.attendance_notes]) // eslint-disable-line react-hooks/exhaustive-deps

  const back = (
    <Link to="/jadwal/kajian" className="mb-3 inline-flex min-h-(--size-btn) items-center gap-2 text-base font-semibold text-primary">
      <ArrowLeft aria-hidden className="size-5" />
      Semua kajian
    </Link>
  )

  if (query.isLoading) return <>{back}<DetailSkeleton /></>
  if (query.error instanceof ApiError && query.error.status === 404) {
    return (
      <>
        {back}
        <EmptyState icon={SearchX} title="Kajian tidak ditemukan" description="Kajian ini tidak ada atau sudah dihapus." />
      </>
    )
  }
  if (query.error || !k) {
    return <>{back}<ErrorState title="Kajian tidak dapat dimuat" error={query.error} onRetry={() => void query.refetch()} /></>
  }

  // server menolak absensi sebelum kajian dimulai (INVALID_STATE): cegah di UI dengan penjelasan
  const notStarted = new Date(k.starts_at).getTime() > Date.now()
  const dirty = count !== (k.attendance_count ?? 0) || notes !== (k.attendance_notes ?? '')
  const end = k.ends_at ? `-${timeOf(k.ends_at, timezone)}` : ''

  return (
    <>
      {back}
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Badge tone={KAJIAN_STATUS_TONE[k.status]}>{KAJIAN_STATUS_LABEL[k.status]}</Badge>
        {k.category && <Badge>{k.category}</Badge>}
      </div>
      <h1 className="text-2xl font-bold tracking-tight break-words">{k.title}</h1>

      <div className="mt-4 grid gap-6 md:grid-cols-2">
        <div className="space-y-6">
          <ul className="space-y-2 text-base">
            <li className="flex items-start gap-3">
              <UserRound aria-hidden className="mt-0.5 size-5 shrink-0 text-primary" />
              <span className="min-w-0 break-words">{k.speaker_name}</span>
            </li>
            <li className="flex items-start gap-3 tabular">
              <CalendarDays aria-hidden className="mt-0.5 size-5 shrink-0 text-primary" />
              <span>
                {dayLabel(dateOf(k.starts_at, timezone))}, {timeOf(k.starts_at, timezone)}
                {end} WIB
              </span>
            </li>
            {k.location && (
              <li className="flex items-start gap-3">
                <MapPin aria-hidden className="mt-0.5 size-5 shrink-0 text-primary" />
                <span className="min-w-0 break-words">{k.location}</span>
              </li>
            )}
          </ul>
          {k.description && <p className="text-base break-words whitespace-pre-line text-muted">{k.description}</p>}
          <PosterUploader kajianId={k.id} posterUrl={k.poster_url} title={k.title} canEdit={canWrite} />
        </div>

        <div className="space-y-6">
          <MaterialSection kajianId={k.id} materials={k.materials} canEdit={canWrite} />

          <section aria-labelledby="absen-h">
            <h2 id="absen-h" className="mb-3 text-lg font-bold">
              Kehadiran jamaah
            </h2>
            {canWrite ? (
              <Card>
                <AttendanceStepper
                  count={count}
                  onCountChange={setCount}
                  notes={notes}
                  onNotesChange={setNotes}
                  disabled={setAttendance.isPending || notStarted}
                />
                {notStarted && (
                  <p role="status" className="mt-3 rounded-md bg-info-soft px-3 py-2 text-sm text-info-text">
                    Kehadiran baru dapat dicatat setelah kajian dimulai.
                  </p>
                )}
              </Card>
            ) : (
              <Card>
                <p className="text-3xl font-bold tabular">{k.attendance_count ?? '-'}</p>
                <p className="text-sm text-muted">
                  {k.attendance_count === null ? 'Kehadiran belum dicatat.' : 'jamaah hadir'}
                </p>
                {k.attendance_notes && <p className="mt-2 text-sm break-words">{k.attendance_notes}</p>}
              </Card>
            )}
          </section>

          {canWrite && (
            <div className="flex flex-col gap-2 sm:flex-row">
              <Button variant="secondary" onClick={() => setEditing(true)}>
                <Pencil aria-hidden className="size-5" />
                Ubah kajian
              </Button>
              <Button variant="secondary" className="text-danger-text" onClick={() => setDeleting(true)}>
                <Trash2 aria-hidden className="size-5" />
                Hapus kajian
              </Button>
            </div>
          )}
        </div>
      </div>

      {canWrite && (
        <StickyActionBar>
          <Button
            size="lg"
            block
            className="md:w-auto"
            disabled={!dirty || notStarted}
            loading={setAttendance.isPending}
            onClick={() => setAttendance.mutate({ id: k.id, data: { attendance_count: count, attendance_notes: notes } })}
          >
            <Save aria-hidden className="size-5" />
            Simpan jumlah jamaah
          </Button>
        </StickyActionBar>
      )}

      <KajianFormSheet
        open={editing}
        onClose={() => setEditing(false)}
        kajian={k}
        defaultDate={todayIn(timezone)}
        timeZone={timezone}
      />
      <ConfirmDialog
        open={deleting}
        title="Hapus kajian ini?"
        description="Kajian beserta poster dan materinya akan dihapus dan hilang dari situs publik. Tindakan ini tidak dapat dibatalkan."
        confirmLabel="Ya, hapus"
        loading={remove.isPending}
        onCancel={() => setDeleting(false)}
        onConfirm={async () => {
          try {
            await remove.mutateAsync({ id: k.id })
            navigate('/jadwal/kajian', { replace: true })
          } catch {
            setDeleting(false)
          }
        }}
      />
    </>
  )
}
