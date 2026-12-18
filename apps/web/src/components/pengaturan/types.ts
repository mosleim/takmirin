// Tipe domain fitur pengaturan, diturunkan dari hook (komponen tidak boleh mengimpor api-generated).
import type { useModuleList, useOrganizationSettings } from '@/hooks/useOrganizationSettings'
import type { useOrganizationProfile } from '@/hooks/useOrganizationProfile'
import type { usePage } from '@/hooks/usePages'
import type { useUsersAdmin } from '@/hooks/useUsersAdmin'

export type OrgProfile = NonNullable<ReturnType<typeof useOrganizationProfile>['data']>['data']
export type OrgSettings = NonNullable<ReturnType<typeof useOrganizationSettings>['data']>['data']
export type ModuleInfo = NonNullable<ReturnType<typeof useModuleList>['data']>['data'][number]
export type ModuleKey = ModuleInfo['key']
export type AdminUser = NonNullable<ReturnType<typeof useUsersAdmin>['data']>['data'][number]
export type SitePage = NonNullable<ReturnType<typeof usePage>['data']>['data']
export type UserRole = AdminUser['role']
export type NumberReset = OrgSettings['letter_number_reset']
export type NumberScope = OrgSettings['letter_number_scope']
