import { Badge } from '@/components/ui/Badge'
import {
  DISPOSITION_STATUS_LABEL,
  DISPOSITION_STATUS_TONE,
  PRIORITY_LABEL,
  PRIORITY_TONE,
  STATUS_LABEL,
  STATUS_TONE,
} from './labels'
import type { DispositionPriority, DispositionStatus, LetterInStatus } from './types'

export const LetterStatusBadge = ({ status }: { status: LetterInStatus }) => (
  <Badge tone={STATUS_TONE[status]}>{STATUS_LABEL[status]}</Badge>
)
export const PriorityBadge = ({ priority }: { priority: DispositionPriority }) => (
  <Badge tone={PRIORITY_TONE[priority]}>{PRIORITY_LABEL[priority]}</Badge>
)
export const DispositionStatusBadge = ({ status }: { status: DispositionStatus }) => (
  <Badge tone={DISPOSITION_STATUS_TONE[status]}>{DISPOSITION_STATUS_LABEL[status]}</Badge>
)
