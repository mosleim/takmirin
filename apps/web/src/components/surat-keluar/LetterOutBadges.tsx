import { Badge } from '@/components/ui/Badge'
import { STATUS_LABEL, STATUS_TONE } from './labels'
import type { LetterOutStatus } from './types'

export const LetterOutStatusBadge = ({ status }: { status: LetterOutStatus }) => (
  <Badge tone={STATUS_TONE[status]}>{STATUS_LABEL[status]}</Badge>
)
