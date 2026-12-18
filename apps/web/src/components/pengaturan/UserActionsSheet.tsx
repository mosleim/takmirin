import { KeyRound, Pencil, Trash2 } from 'lucide-react'
import { BottomSheet } from '@/components/ui/BottomSheet'
import { Button } from '@/components/ui/Button'
import type { AdminUser } from './types'

export interface UserActionsSheetProps {
  user: AdminUser | null
  isSelf: boolean
  onClose: () => void
  onEdit: (u: AdminUser) => void
  onReset: (u: AdminUser) => void
  onDelete: (u: AdminUser) => void
}

/** Menu tindakan satu pengguna. Hapus disembunyikan untuk akun sendiri (server juga menolak). */
export function UserActionsSheet({ user, isSelf, onClose, onEdit, onReset, onDelete }: UserActionsSheetProps) {
  return (
    <BottomSheet open={!!user} onClose={onClose} title={user?.full_name ?? 'Pengguna'} description={user?.email}>
      <div className="space-y-2 pb-4">
        <Button variant="secondary" block size="lg" className="justify-start" onClick={() => user && onEdit(user)}>
          <Pencil aria-hidden className="size-5" />
          Ubah data & peran
        </Button>
        <Button variant="secondary" block size="lg" className="justify-start" onClick={() => user && onReset(user)}>
          <KeyRound aria-hidden className="size-5" />
          Reset kata sandi
        </Button>
        {isSelf ? (
          <p className="px-1 pt-2 text-sm text-muted">Ini akun Anda; tidak dapat dihapus atau dinonaktifkan dari sini.</p>
        ) : (
          <Button
            variant="secondary"
            block
            size="lg"
            className="justify-start text-danger-text"
            onClick={() => user && onDelete(user)}
          >
            <Trash2 aria-hidden className="size-5" />
            Hapus pengguna
          </Button>
        )}
      </div>
    </BottomSheet>
  )
}
