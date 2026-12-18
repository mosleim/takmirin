// Tipe domain kajian, diturunkan dari hook (komponen tidak boleh mengimpor api-generated).
import type { useKajian, useKajianList } from '@/hooks/useKajian'
import type { usePublicMasjid } from '@/hooks/usePublicMasjid'

export type Kajian = NonNullable<ReturnType<typeof useKajian>['data']>['data']
export type KajianListItem = NonNullable<ReturnType<typeof useKajianList>['data']>['data'][number]
export type KajianStatus = Kajian['status']
export type KajianMaterial = Kajian['materials'][number]
export type PublicKajian = NonNullable<ReturnType<typeof usePublicMasjid>['kajian']['data']>['data'][number]
