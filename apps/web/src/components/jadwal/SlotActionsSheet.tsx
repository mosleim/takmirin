import { ArrowLeftRight, Pencil, Trash2 } from 'lucide-react'
import { BottomSheet } from '@/components/ui/BottomSheet'
import { Button } from '@/components/ui/Button'
import { dateOf, dayLabel } from './datetime'
import { KIND_LABEL, PRAYER_LABEL } from './labels'
import { ScheduleSlotCard } from './ScheduleSlotCard'
import type { Schedule } from './types'

export interface SlotActionsSheetProps {
  schedule: Schedule | null
  timeZone: string
  onClose: () => void
  onEdit: (s: Schedule) => void
  onSwap: (s: Schedule) => void
  onDelete: (s: Schedule) => void
}

/** Aksi per slot untuk penulis jadwal: Ubah, Ganti petugas, Hapus. */
export function SlotActionsSheet({ schedule, timeZone, onClose, onEdit, onSwap, onDelete }: SlotActionsSheetProps) {
  return (
    <BottomSheet
      open={!!schedule}
      onClose={onClose}
      title={schedule ? `${KIND_LABEL[schedule.kind]} ${PRAYER_LABEL[schedule.prayer]}` : 'Jadwal'}
      description={schedule ? dayLabel(dateOf(schedule.starts_at, timeZone)) : undefined}
    >
      {schedule && (
        <div className="space-y-3 pb-4">
          <ScheduleSlotCard schedule={schedule} timeZone={timeZone} />
          {schedule.notes && (
            <p className="rounded-md bg-bg px-3 py-2 text-sm text-muted">
              <span className="font-semibold text-text">Catatan: </span>
              {schedule.notes}
            </p>
          )}
          <div className="grid gap-2">
            <Button variant="secondary" size="lg" onClick={() => onEdit(schedule)}>
              <Pencil aria-hidden className="size-5" />
              Ubah jadwal
            </Button>
            <Button variant="secondary" size="lg" onClick={() => onSwap(schedule)}>
              <ArrowLeftRight aria-hidden className="size-5" />
              Ganti petugas
            </Button>
            <Button variant="danger" size="lg" onClick={() => onDelete(schedule)}>
              <Trash2 aria-hidden className="size-5" />
              Hapus jadwal
            </Button>
          </div>
        </div>
      )}
    </BottomSheet>
  )
}
