import { ActionCard } from '@/components/home/ActionCard'
import { ActivityCard } from '@/components/home/ActivityCard'
import { CashBalanceCard } from '@/components/home/CashBalanceCard'
import { HomeSkeleton } from '@/components/home/HomeSkeleton'
import { KajianCard } from '@/components/home/KajianCard'
import { ScheduleCard } from '@/components/home/ScheduleCard'
import { Shortcuts } from '@/components/home/Shortcuts'
import { dateOf, dayLabel } from '@/components/jadwal/datetime'
import { ErrorState } from '@/components/ui/ErrorState'
import { Skeleton } from '@/components/ui/Skeleton'
import { useDashboard } from '@/hooks/useDashboard'
import { useMe } from '@/hooks/useMe'
import { useOrganization } from '@/hooks/useOrganization'

function greeting(hour: number): string {
  if (hour < 11) return 'Selamat pagi'
  if (hour < 15) return 'Selamat siang'
  if (hour < 18) return 'Selamat sore'
  return 'Selamat malam'
}

const HONORIFIC = /^(h|hj|k|kh|ust|ustaz|ustadz|ustadzah|dr|drs|dra|ir|prof)\.?$/i

/** Nama panggilan untuk sapaan: lewati gelar di depan nama ("H. Ahmad Fauzi" -> "Ahmad"). */
function callName(fullName: string): string {
  const parts = fullName.trim().split(/\s+/)
  return parts.find((p) => !HONORIFIC.test(p)) ?? parts[0] ?? ''
}

/** Beranda: sapaan, pintasan, lalu kartu per blok yang ada di respons `/dashboard` (blok tak berhak tidak dirender). */
export function Component() {
  const me = useMe().data?.data
  const { timezone } = useOrganization()
  const dash = useDashboard()
  const now = new Date()
  const hour = Number(
    new Intl.DateTimeFormat('id-ID', { hour: 'numeric', hourCycle: 'h23', timeZone: timezone }).format(now),
  )
  const d = dash.data?.data

  return (
    <>
      <section
        className="relative isolate overflow-hidden rounded-lg bg-primary-800 bg-[radial-gradient(circle_at_0%_0%,var(--color-primary-600),transparent_60%)] p-5 text-primary-100 shadow-md"
        aria-label="Sapaan"
      >
        <svg aria-hidden className="absolute -top-8 -right-8 size-44 text-primary-300 opacity-15" viewBox="0 0 48 48">
          <g fill="none" stroke="currentColor" strokeWidth="1.2">
            <rect x="10" y="10" width="28" height="28" />
            <rect x="10" y="10" width="28" height="28" transform="rotate(45 24 24)" />
            <circle cx="24" cy="24" r="6" />
          </g>
        </svg>
        {me ? (
          <div className="relative">
            <p className="text-sm font-medium">{greeting(hour)},</p>
            <p className="mt-0.5 text-2xl font-bold text-white">{callName(me.user.full_name)}</p>
            <p className="mt-3 text-sm">
              {me.org.name} · {dayLabel(dateOf(now.toISOString(), timezone))}
            </p>
          </div>
        ) : (
          <Skeleton className="h-20 w-full bg-primary-700" />
        )}
      </section>

      <Shortcuts />

      {dash.isPending ? (
        <HomeSkeleton />
      ) : dash.isError || !d ? (
        <ErrorState error={dash.error} title="Gagal memuat beranda" onRetry={() => void dash.refetch()} />
      ) : (
        <div className="mt-4 lg:columns-2 lg:gap-4">
          <ActionCard data={d} />
          {d.cash_balance !== undefined && <CashBalanceCard balance={d.cash_balance} />}
          {d.upcoming_schedules !== undefined && <ScheduleCard items={d.upcoming_schedules} timezone={timezone} />}
          {d.upcoming_kajian !== undefined && <KajianCard items={d.upcoming_kajian} timezone={timezone} />}
          {d.recent_activity !== undefined && <ActivityCard items={d.recent_activity} timezone={timezone} />}
        </div>
      )}
    </>
  )
}
