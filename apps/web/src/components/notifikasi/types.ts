// Tipe domain notifikasi, diturunkan dari hook (komponen tidak boleh mengimpor api-generated).
import type { useNotifications } from '@/hooks/useNotifications'

export type AppNotification = NonNullable<ReturnType<typeof useNotifications>['data']>['data'][number]
