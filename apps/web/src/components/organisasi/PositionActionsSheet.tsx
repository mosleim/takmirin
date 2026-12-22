import { ArrowDown, ArrowUp, Pencil, Plus, Trash2, UserPlus } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { BottomSheet } from '@/components/ui/BottomSheet'
import { cn } from '@/lib/cn'
import type { Position } from './types'

export type PositionAction = 'assign' | 'add-child' | 'edit' | 'up' | 'down' | 'delete'

function Item({
  icon: Icon,
  label,
  onClick,
  disabled,
  danger,
}: {
  icon: LucideIcon
  label: string
  onClick: () => void
  disabled?: boolean
  danger?: boolean
}) {
  return (
    <li>
      <button
        type="button"
        onClick={onClick}
        disabled={disabled}
        className={cn(
          'flex min-h-12 w-full items-center gap-3 rounded-md px-3 text-left text-base font-semibold hover:bg-primary-soft disabled:opacity-40 disabled:hover:bg-transparent',
          danger && 'text-danger-text',
        )}
      >
        <Icon aria-hidden className="size-5 shrink-0" />
        {label}
      </button>
    </li>
  )
}

/** Menu kelola satu jabatan (tugaskan, tambah anak, ubah, urutkan, hapus). */
export function PositionActionsSheet({
  position,
  isFirst,
  isLast,
  onClose,
  onAction,
}: {
  position: Position | null
  isFirst: boolean
  isLast: boolean
  onClose: () => void
  onAction: (a: PositionAction) => void
}) {
  return (
    <BottomSheet open={!!position} onClose={onClose} title={position?.title ?? 'Jabatan'} description="Pilih tindakan untuk jabatan ini.">
      <ul className="pb-4" aria-label="Tindakan jabatan">
        <Item icon={UserPlus} label="Tugaskan atau cabut pemegang" onClick={() => onAction('assign')} />
        <Item icon={Plus} label="Tambah jabatan di bawahnya" onClick={() => onAction('add-child')} />
        <Item icon={Pencil} label="Ubah nama, kelompok, atau deskripsi" onClick={() => onAction('edit')} />
        <Item icon={ArrowUp} label="Naikkan urutan" onClick={() => onAction('up')} disabled={isFirst} />
        <Item icon={ArrowDown} label="Turunkan urutan" onClick={() => onAction('down')} disabled={isLast} />
        <Item icon={Trash2} label="Hapus jabatan" onClick={() => onAction('delete')} danger />
      </ul>
    </BottomSheet>
  )
}
