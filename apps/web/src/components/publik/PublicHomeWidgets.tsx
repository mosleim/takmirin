import { ArrowRight, CalendarDays, Clock, GraduationCap, MapPin, MessageSquareQuote, UserRound } from 'lucide-react'
import { Link } from 'react-router'
import { dateOf, dayLabel, groupByDay, monthOf, shiftMonth, timeOf, todayIn } from '@/components/jadwal/datetime'
import { KIND_LABEL } from '@/components/jadwal/labels'
import { PosterThumb } from '@/components/kajian/KajianCard'
import { Badge } from '@/components/ui/Badge'
import { Skeleton } from '@/components/ui/Skeleton'
import { usePublicMasjid } from '@/hooks/usePublicMasjid'
import { DEFAULT_TIMEZONE } from '@/lib/format'
import type { ModuleKey } from '@/lib/permissions'
import { usePublicPath } from './usePublicRoute'

export interface PublicHomeWidgetsProps {
  orgSlug: string
  /** Modul aktif organisasi; kartu masjid hanya tampil bila `masjid` ada. */
  modules: ModuleKey[]
}

const tz = DEFAULT_TIMEZONE

function WidgetCard({ title, icon, to, linkLabel, children }: { title: string; icon: React.ReactNode; to: string; linkLabel: string; children: React.ReactNode }) {
  const id = `w-${to.split('/').pop()}`
  return (
    <section aria-labelledby={id} className="flex flex-col rounded-lg border border-border bg-surface p-4 shadow-sm">
      <div className="mb-3 flex items-center gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-md bg-primary-soft text-primary">{icon}</span>
        <h2 id={id} className="min-w-0 flex-1 text-lg font-bold">
          {title}
        </h2>
      </div>
      <div className="flex-1">{children}</div>
      <Link to={to} className="mt-3 inline-flex min-h-(--size-btn) items-center gap-2 self-start text-base font-semibold text-primary">
        {linkLabel}
        <ArrowRight aria-hidden className="size-4" />
      </Link>
    </section>
  )
}

/** Slot beranda publik: "Jadwal Jumat berikutnya" dan "Kajian terdekat" (hanya bila modul masjid aktif). */
export function PublicHomeWidgets({ orgSlug, modules }: PublicHomeWidgetsProps) {
  if (!modules.includes('masjid')) return null
  return <MasjidWidgets orgSlug={orgSlug} />
}

function MasjidWidgets({ orgSlug }: { orgSlug: string }) {
  const path = usePublicPath(orgSlug)
  const now = new Date()
  const month = monthOf(todayIn(tz, now))
  const current = usePublicMasjid(orgSlug, { month })
  const upcomingIn = (items: NonNullable<typeof current.schedules.data>['data']['items']) =>
    items.filter((s) => s.prayer === 'jumat' && new Date(s.ends_at) >= now)
  const fromCurrent = upcomingIn(current.schedules.data?.data.items ?? [])
  // Jumat berikutnya bisa jatuh di bulan depan: ambil bulan depan hanya bila bulan ini sudah habis.
  const needNext = current.schedules.isSuccess && fromCurrent.length === 0
  const next = usePublicMasjid(needNext ? orgSlug : undefined, { month: shiftMonth(month, 1) })
  const friday = fromCurrent.length > 0 ? fromCurrent : upcomingIn(next.schedules.data?.data.items ?? [])
  const firstDay = groupByDay(friday, (s) => s.starts_at, tz)[0]

  const kajian = current.kajian.data?.data.find((k) => k.status === 'scheduled' && new Date(k.ends_at ?? k.starts_at) >= now)

  // modul mati / galat: sembunyikan kartu (beranda tetap utuh)
  if (current.schedules.isError && current.kajian.isError) return null

  const scheduleLoading = current.schedules.isLoading || (needNext && next.schedules.isLoading)

  return (
    <div className="grid gap-4 md:grid-cols-2">
      {!current.schedules.isError && (
        <WidgetCard
          title="Jadwal Jumat berikutnya"
          icon={<CalendarDays aria-hidden className="size-5" />}
          to={path('jadwal')}
          linkLabel="Lihat jadwal lengkap"
        >
          {scheduleLoading ? (
            <div aria-busy="true" aria-label="Memuat jadwal Jumat" className="space-y-2">
              <Skeleton className="h-5 w-2/3" />
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
            </div>
          ) : !firstDay ? (
            <p className="text-sm text-muted">Jadwal Jumat berikutnya belum disusun pengurus.</p>
          ) : (
            <>
              <p className="flex items-center gap-2 text-base font-semibold tabular">
                <Clock aria-hidden className="size-4 text-primary" />
                {dayLabel(firstDay[0])}, {timeOf(firstDay[1][0].starts_at, tz)} WIB
              </p>
              <ul className="mt-3 space-y-2">
                {firstDay[1].map((s, i) => (
                  <li key={i} className="rounded-md bg-bg px-3 py-2">
                    <div className="flex items-center gap-2">
                      <Badge tone={s.kind === 'imam' ? 'primary' : 'gold'}>{KIND_LABEL[s.kind]}</Badge>
                      <span className="min-w-0 text-base font-semibold break-words">{s.assignee_name}</span>
                    </div>
                    {s.topic && (
                      <p className="mt-1 flex items-start gap-1.5 text-sm text-muted">
                        <MessageSquareQuote aria-hidden className="mt-0.5 size-4 shrink-0" />
                        <span className="min-w-0 break-words">{s.topic}</span>
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            </>
          )}
        </WidgetCard>
      )}

      {!current.kajian.isError && (
        <WidgetCard
          title="Kajian terdekat"
          icon={<GraduationCap aria-hidden className="size-5" />}
          to={path('kajian')}
          linkLabel="Lihat semua kajian"
        >
          {current.kajian.isLoading ? (
            <div aria-busy="true" aria-label="Memuat kajian terdekat" className="flex gap-3">
              <Skeleton className="size-20" />
              <div className="flex-1 space-y-2">
                <Skeleton className="h-5 w-3/4" />
                <Skeleton className="h-4 w-1/2" />
              </div>
            </div>
          ) : !kajian ? (
            <p className="text-sm text-muted">Belum ada kajian yang dijadwalkan.</p>
          ) : (
            <div className="flex gap-3">
              <PosterThumb src={kajian.poster_url} className="size-20" />
              <div className="min-w-0 flex-1">
                <p className="text-base leading-snug font-bold break-words">{kajian.title}</p>
                <p className="mt-1 flex items-center gap-1.5 text-sm text-muted">
                  <UserRound aria-hidden className="size-4 shrink-0" />
                  <span className="min-w-0 break-words">{kajian.speaker_name}</span>
                </p>
                <p className="mt-0.5 text-sm text-muted tabular">
                  {dayLabel(dateOf(kajian.starts_at, tz), false)}, {timeOf(kajian.starts_at, tz)} WIB
                </p>
                {kajian.location && (
                  <p className="mt-0.5 flex items-center gap-1.5 text-sm text-muted">
                    <MapPin aria-hidden className="size-4 shrink-0" />
                    <span className="min-w-0 break-words">{kajian.location}</span>
                  </p>
                )}
              </div>
            </div>
          )}
        </WidgetCard>
      )}
    </div>
  )
}
