// Tipe domain fitur organisasi, diturunkan dari hook (halaman/komponen tidak boleh mengimpor api-generated).
import type { useMemberImportCommit, useMemberImportPreview } from '@/hooks/useMemberImport'
import type { useMember } from '@/hooks/useMembers'
import type { useOrgChart } from '@/hooks/useOrgChart'
import type { usePeriods } from '@/hooks/usePeriods'

export type Member = NonNullable<ReturnType<typeof useMember>['data']>['data']
export type Period = NonNullable<ReturnType<typeof usePeriods>['data']>['data'][number]
export type Position = NonNullable<ReturnType<typeof useOrgChart>['data']>['data']['positions'][number]
export type PositionHolder = Position['holders'][number]
export type PositionCategory = Position['category']
export type MemberImportPreview = Awaited<
  ReturnType<ReturnType<typeof useMemberImportPreview>['mutateAsync']>
>['data']
export type MemberImportResult = Awaited<
  ReturnType<ReturnType<typeof useMemberImportCommit>['mutateAsync']>
>['data']
export type MemberStatus = 'active' | 'inactive'
export type Gender = 'L' | 'P'
