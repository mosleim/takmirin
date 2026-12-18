import { CalendarPlus, ChevronLeft, ChevronRight, ClipboardList, Printer, CalendarX2, ArrowLeft } from 'lucide-react'
import { useMemo, useState } from 'react'
import { AgendaList } from '@/components/jadwal/AgendaList'
import { DayStrip } from '@/components/jadwal/DayStrip'
import { JadwalTabs } from '@/components/jadwal/JadwalTabs'
import { MonthGrid } from '@/components/jadwal/MonthGrid'
import { RecapTable } from '@/components/jadwal/RecapTable'
import { ScheduleFormSheet } from '@/components/jadwal/ScheduleFormSheet'
import { SlotActionsSheet } from '@/components/jadwal/SlotActionsSheet'
import { SwapSheet } from '@/components/jadwal/SwapSheet'
import { dateOf, daysInMonth, groupByDay, isDate, isMonth, monthLabel, monthOf, shiftMonth, todayIn } from '@/components/jadwal/datetime'
import { KIND_OPTIONS } from '@/components/jadwal/labels'
import type { Schedule } from '@/components/jadwal/types'
import { Button } from '@/components/ui/Button'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { EmptyState } from '@/components/ui/EmptyState'
import { ErrorState } from '@/components/ui/ErrorState'
import { FilterChips } from '@/components/ui/FilterChips'
import { PageHeader } from '@/components/ui/PageHeader'
import { Select } from '@/components/ui/Select'
import { Skeleton } from '@/components/ui/Skeleton'
import { StickyActionBar } from '@/components/ui/StickyActionBar'
import { useIsMd } from '@/components/ui/useMediaQuery'
import { useCan } from '@/hooks/useCan'
import { useListParams } from '@/hooks/useListParams'
import { useMembersList } from '@/hooks/useMembers'
import { useOrganization } from '@/hooks/useOrganization'
import { useSchedules, useScheduleMutations, useScheduleRecap } from '@/hooks/useSchedules'
import { cn } from '@/lib/cn'

const PAGE_LIMIT = 100

function MonthNav({ month, onChange }: { month: string; onChange: (m: string) => void }) {
  const btn = 'grid size-11 shrink-0 place-items-center rounded-full border border-border bg-surface text-muted hover:bg-primary-soft'
  return (
    <div className="flex items-center justify-between gap-2" role="group" aria-label="Pilih bulan">
      <button type="button" aria-label="Bulan sebelumnya" className={btn} onClick={() => onChange(shiftMonth(month, -1))}>
        <ChevronLeft aria-hidden className="size-6" />
      </button>
      <p aria-live="polite" className="min-w-0 flex-1 text-center text-lg font-bold">
        {monthLabel(month)}
      </p>
      <button type="button" aria-label="Bulan berikutnya" className={btn} onClick={() => onChange(shiftMonth(month, 1))}>
        <ChevronRight aria-hidden className="size-6" />
      </button>
    </div>
  )
}

function AgendaSkeleton() {
  return (
    <div aria-busy="true" aria-label="Memuat jadwal" className="space-y-3">
      <Skeleton className="h-4 w-32" />
      {Array.from({ length: 3 }, (_, i) => (
        <Skeleton key={i} className="h-20 w-full rounded-lg" />
      ))}
    </div>
  )
}

export function Component() {
  const { timezone } = useOrganization()
  const canWrite = useCan('schedule:write')
  const isMd = useIsMd()
  const today = todayIn(timezone)
  const [p, setParams] = useListParams({ month: monthOf(today), day: '', kind: '', member_id: '', view: '', slot: '' })
  const month = isMonth(p.month) ? p.month : monthOf(today)
  const day = isDate(p.day) && monthOf(p.day) === month ? p.day : ''
  const recap = p.view === 'rekap'

  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<Schedule | null>(null)
  const [actions, setActions] = useState<Schedule | null>(null)
  const [swapping, setSwapping] = useState<Schedule | null>(null)
  const [deleting, setDeleting] = useState<Schedule | null>(null)
  const { remove } = useScheduleMutations()

  const query = useSchedules({
    from: `${month}-01`,
    to: `${month}-${String(daysInMonth(month)).padStart(2, '0')}`,
    kind: (p.kind || undefined) as 'imam' | 'khatib' | undefined,
    member_id: p.member_id || undefined,
    sort: 'starts_at',
    limit: PAGE_LIMIT,
  })
  const recapQuery = useScheduleRecap(recap ? month : undefined)
  const members = useMembersList({ limit: 100, status: 'active', sort: 'full_name' })

  const items = useMemo(() => query.data?.data ?? [], [query.data])
  const total = query.data?.meta.total ?? 0
  const byDay = useMemo(() => {
    const out: Record<string, Schedule[]> = {}
    for (const [d, list] of groupByDay(items, (s) => s.starts_at, timezone)) out[d] = list
    return out
  }, [items, timezone])
  const counts = useMemo(() => Object.fromEntries(Object.entries(byDay).map(([d, l]) => [d, l.length])), [byDay])
  const filtered = !!(p.kind || p.member_id)
  const addDate = day || (monthOf(today) === month ? today : `${month}-01`)

  const openAdd = () => {
    setEditing(null)
    setFormOpen(true)
  }
  const gotoMonth = (m: string) => setParams({ month: m, day: '', slot: '' })

  return (
    <>
      <PageHeader
        title="Jadwal"
        description={recap ? `Rekap ${monthLabel(month)}` : 'Imam & khatib, kajian'}
        actions={
          recap ? (
            <Button variant="secondary" onClick={() => setParams({ view: '' })} data-print-hide>
              <ArrowLeft aria-hidden className="size-5" />
              Agenda
            </Button>
          ) : (
            <Button variant="secondary" onClick={() => setParams({ view: 'rekap', slot: '', day: '' })}>
              <ClipboardList aria-hidden className="size-5" />
              Rekap bulan ini
            </Button>
          )
        }
      />
      <div data-print-hide>
        <JadwalTabs active="jadwal" className="mb-4" />
      </div>

      <div data-print-hide className="mb-4">
        <MonthNav month={month} onChange={gotoMonth} />
      </div>

      {recap ? (
        <>
          <h2 className="mb-3 hidden text-xl font-bold print:block">Rekap imam & khatib {monthLabel(month)}</h2>
          <RecapTable
            items={recapQuery.data?.data.items ?? []}
            isLoading={recapQuery.isLoading}
            error={recapQuery.error}
            onRetry={() => void recapQuery.refetch()}
          />
          <StickyActionBar className="print:hidden">
            <Button size="lg" block className="md:w-auto" onClick={() => window.print()}>
              <Printer aria-hidden className="size-5" />
              Cetak rekap
            </Button>
          </StickyActionBar>
        </>
      ) : (
        <>
          <div className="mb-4 space-y-2">
            <FilterChips
              label="Filter peran"
              options={KIND_OPTIONS}
              value={p.kind}
              onChange={(kind) => setParams({ kind })}
              allLabel="Semua peran"
            />
            <Select
              aria-label="Filter petugas"
              value={p.member_id}
              onChange={(e) => setParams({ member_id: e.target.value })}
              disabled={members.isLoading || !!members.error}
            >
              <option value="">Semua petugas</option>
              {(members.data?.data ?? []).map((m) => (
                <option key={m.id} value={m.id}>
                  {m.full_name}
                </option>
              ))}
            </Select>
          </div>

          {!query.isLoading && !query.error && (
            <div className={cn('mb-4', isMd ? 'hidden' : 'block')}>
              <DayStrip
                month={month}
                counts={counts}
                selected={day}
                today={today}
                onSelect={(d) => setParams({ day: d === day ? '' : d, slot: '' })}
              />
            </div>
          )}

          {query.isLoading ? (
            <AgendaSkeleton />
          ) : query.error ? (
            <ErrorState title="Jadwal tidak dapat dimuat" error={query.error} onRetry={() => void query.refetch()} />
          ) : (
            <>
              {isMd && (
                <div className="mb-6">
                  <MonthGrid
                    month={month}
                    byDay={byDay}
                    selected={day}
                    today={today}
                    onSelect={(d) => setParams({ day: d === day ? '' : d, slot: '' })}
                  />
                </div>
              )}
              {items.length === 0 ? (
                <EmptyState
                  icon={CalendarX2}
                  title={filtered ? 'Jadwal tidak ditemukan' : `Belum ada jadwal ${monthLabel(month)}`}
                  description={
                    filtered
                      ? 'Ubah filter peran atau petugas untuk melihat jadwal lain.'
                      : canWrite
                        ? 'Tambahkan jadwal imam atau khatib pertama untuk bulan ini.'
                        : 'Jadwal untuk bulan ini belum disusun pengurus.'
                  }
                />
              ) : (
                <AgendaList
                  items={items}
                  timeZone={timezone}
                  today={today}
                  selected={day}
                  highlightId={p.slot || undefined}
                  onSlotClick={canWrite ? setActions : undefined}
                />
              )}
              {total > items.length && (
                <p role="status" className="mt-4 text-center text-sm text-muted">
                  Menampilkan {items.length} dari {total} jadwal. Gunakan filter untuk mempersempit.
                </p>
              )}
            </>
          )}

          {canWrite && (
            <StickyActionBar>
              <Button size="lg" block className="md:w-auto" onClick={openAdd}>
                <CalendarPlus aria-hidden className="size-5" />
                Tambah jadwal
              </Button>
            </StickyActionBar>
          )}
        </>
      )}

      <ScheduleFormSheet
        open={formOpen}
        onClose={() => setFormOpen(false)}
        schedule={editing}
        defaultDate={addDate}
        timeZone={timezone}
      />
      <SlotActionsSheet
        schedule={actions}
        timeZone={timezone}
        onClose={() => setActions(null)}
        onEdit={(s) => {
          setActions(null)
          setEditing(s)
          setFormOpen(true)
        }}
        onSwap={(s) => {
          setActions(null)
          setSwapping(s)
        }}
        onDelete={(s) => {
          setActions(null)
          setDeleting(s)
        }}
      />
      <SwapSheet open={!!swapping} onClose={() => setSwapping(null)} schedule={swapping} timeZone={timezone} />
      <ConfirmDialog
        open={!!deleting}
        title="Hapus jadwal ini?"
        description={`Jadwal ${deleting ? dateOf(deleting.starts_at, timezone) : ''} akan dihapus dan petugasnya tidak lagi dijadwalkan. Tindakan ini tidak dapat dibatalkan.`}
        confirmLabel="Ya, hapus"
        loading={remove.isPending}
        onCancel={() => setDeleting(null)}
        onConfirm={async () => {
          if (!deleting) return
          try {
            await remove.mutateAsync({ id: deleting.id })
            setDeleting(null)
          } catch {
            /* toast ditangani hook */
          }
        }}
      />
    </>
  )
}
