// Tipe domain jadwal, diturunkan dari hook (komponen tidak boleh mengimpor api-generated).
import type { useMembersList } from '@/hooks/useMembers'
import type { usePublicMasjid } from '@/hooks/usePublicMasjid'
import type { useSchedule, useScheduleRecap } from '@/hooks/useSchedules'

export type Schedule = NonNullable<ReturnType<typeof useSchedule>['data']>['data']
export type ScheduleKind = Schedule['kind']
export type SchedulePrayer = Schedule['prayer']
export type ScheduleRecapItem = NonNullable<ReturnType<typeof useScheduleRecap>['data']>['data']['items'][number]
export type PublicScheduleItem = NonNullable<
  ReturnType<typeof usePublicMasjid>['schedules']['data']
>['data']['items'][number]
export type MemberOption = NonNullable<ReturnType<typeof useMembersList>['data']>['data'][number]

/** Petugas hasil pilih: anggota atau nama luar. */
export interface Assignee {
  memberId: string | null
  /** Nama anggota (bila `memberId`) atau nama luar. */
  name: string
}

export const assigneeOf = (s: Pick<Schedule, 'member_id' | 'member_name' | 'assignee_name'>): string =>
  s.member_name || s.assignee_name || 'Petugas belum ditetapkan'
