import { Badge } from '@/components/ui/Badge'
import { AUDIT_ACTION_LABEL, AUDIT_ACTION_TONE, SIGNATURE_LABEL, SIGNATURE_TONE, STATUS_LABEL, STATUS_TONE } from './labels'
import type { AuditAction, DocStatus, SignatureState } from './types'

export const DocumentStatusBadge = ({ status }: { status: DocStatus }) => (
  <Badge tone={STATUS_TONE[status]}>{STATUS_LABEL[status]}</Badge>
)
export const SignatureStatusBadge = ({ status }: { status: SignatureState }) => (
  <Badge tone={SIGNATURE_TONE[status]}>{SIGNATURE_LABEL[status]}</Badge>
)

export const AuditActionBadge = ({ action }: { action: AuditAction }) => (
  <Badge tone={AUDIT_ACTION_TONE[action]}>{AUDIT_ACTION_LABEL[action]}</Badge>
)
