// Tipe domain fitur dokumen, diturunkan dari hook (komponen tidak boleh mengimpor api-generated).
import type { useAuditLogs } from '@/hooks/useAuditLogs'
import type { useDocument } from '@/hooks/useDocuments'
import type { useMySignature, useSignerCandidates } from '@/hooks/useSignature'
import type { useVerifyDocument } from '@/hooks/useVerifyDocument'

export type Doc = NonNullable<ReturnType<typeof useDocument>['data']>['data']
export type DocSignature = Doc['signers'][number]
export type DocStatus = Doc['status']
export type DocCategory = Doc['category']
export type SignatureState = DocSignature['status']
export type SignerCandidate = NonNullable<
  ReturnType<typeof useSignerCandidates>['data']
>['data'][number]
export type MySignature = NonNullable<ReturnType<typeof useMySignature>['data']>['data']
export type VerifyResult = NonNullable<ReturnType<typeof useVerifyDocument>['data']>['data']
export type AuditLog = NonNullable<ReturnType<typeof useAuditLogs>['data']>['data'][number]
export type AuditAction = AuditLog['action']
