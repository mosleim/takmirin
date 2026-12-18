// Tipe domain situs publik, diturunkan dari hook (komponen tidak boleh mengimpor api-generated).
import type { usePublicOrgChart } from '@/hooks/usePublicOrgChart'
import type { usePublicPage } from '@/hooks/usePublicPage'
import type { usePublicSite } from '@/hooks/usePublicSite'

export type PublicSite = NonNullable<ReturnType<typeof usePublicSite>['data']>['data']
export type PublicOrg = PublicSite['org']
export type PublicNavItem = PublicSite['nav'][number]
export type PublicPageView = NonNullable<ReturnType<typeof usePublicPage>['data']>['data']
export type PublicPosition = NonNullable<
  ReturnType<typeof usePublicOrgChart>['data']
>['data']['positions'][number]
export type PublicHolder = PublicPosition['holders'][number]
