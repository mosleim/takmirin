// Tipe domain fitur surat keluar, diturunkan dari hook (komponen tidak boleh mengimpor api-generated).
import type { useLetterOut } from '@/hooks/useLettersOut'
import type { useLetterTemplate } from '@/hooks/useLetterTemplates'

export type LetterOut = NonNullable<ReturnType<typeof useLetterOut>['data']>['data']
export type LetterOutStatus = LetterOut['status']
export type LetterTemplate = NonNullable<ReturnType<typeof useLetterTemplate>['data']>['data']
export type LetterField = LetterTemplate['fields'][number]
export type LetterFieldType = LetterField['type']
