// Tipe domain beranda, diturunkan dari hook (komponen tidak boleh mengimpor api-generated).
import type { useDashboard } from '@/hooks/useDashboard'

export type DashboardData = NonNullable<ReturnType<typeof useDashboard>['data']>['data']
export type DashSchedule = NonNullable<DashboardData['upcoming_schedules']>[number]
export type DashKajian = NonNullable<DashboardData['upcoming_kajian']>[number]
export type DashActivity = NonNullable<DashboardData['recent_activity']>[number]
