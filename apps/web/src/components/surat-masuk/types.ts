// Tipe domain fitur surat masuk, diturunkan dari hook (komponen tidak boleh mengimpor api-generated).
import type { useMyDispositions } from '@/hooks/useDispositions'
import type { useLetterIn } from '@/hooks/useLettersIn'
import type { useSignerCandidates } from '@/hooks/useSignature'

export type LetterIn = NonNullable<ReturnType<typeof useLetterIn>['data']>['data']
export type LetterAttachment = LetterIn['attachments'][number]
export type LetterInStatus = LetterIn['status']
export type LetterCategory = LetterIn['category']
export type Disposition = NonNullable<ReturnType<typeof useMyDispositions>['data']>['data'][number]
export type DispositionPriority = Disposition['priority']
export type DispositionStatus = Disposition['status']
export type SignerCandidate = NonNullable<
  ReturnType<typeof useSignerCandidates>['data']
>['data'][number]
