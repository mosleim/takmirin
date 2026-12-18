import { Plus, UserCog } from 'lucide-react'
import { useState } from 'react'
import { SettingsShell } from '@/components/pengaturan/SettingsShell'
import { TempPasswordDialog } from '@/components/pengaturan/TempPasswordDialog'
import { UserActionsSheet } from '@/components/pengaturan/UserActionsSheet'
import { UserFormSheet } from '@/components/pengaturan/UserFormSheet'
import type { AdminUser } from '@/components/pengaturan/types'
import { ROLE_LABEL } from '@/components/pengaturan/userLabels'
import { Avatar } from '@/components/ui/Avatar'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { DataList } from '@/components/ui/DataList'
import type { DataColumn } from '@/components/ui/DataList'
import { EmptyState } from '@/components/ui/EmptyState'
import { Pagination } from '@/components/ui/Pagination'
import { SearchInput } from '@/components/ui/SearchInput'
import { StickyActionBar } from '@/components/ui/StickyActionBar'
import { useListParams } from '@/hooks/useListParams'
import { useMe } from '@/hooks/useMe'
import { useUserMutations, useUsersAdmin } from '@/hooks/useUsersAdmin'
import { formatDateTime } from '@/lib/format'

/** `/pengaturan/pengguna` (users:manage): kartu di HP, tabel di desktop; tambah, ubah, reset sandi, hapus. */
export function Component() {
  const selfId = useMe().data?.data.user.id
  const [params, setParams] = useListParams({})
  const query = useUsersAdmin({ page: params.page, limit: params.limit, q: params.q || undefined, sort: 'full_name' })
  const { remove, resetPassword } = useUserMutations()
  const items = query.data?.data ?? []
  const meta = query.data?.meta

  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<AdminUser | undefined>()
  const [actions, setActions] = useState<AdminUser | null>(null)
  const [deleting, setDeleting] = useState<AdminUser | null>(null)
  const [temp, setTemp] = useState<{ password: string; name: string } | null>(null)

  const openAdd = () => {
    setEditing(undefined)
    setFormOpen(true)
  }
  const openEdit = (u: AdminUser) => {
    setActions(null)
    setEditing(u)
    setFormOpen(true)
  }
  const doReset = async (u: AdminUser) => {
    setActions(null)
    try {
      const res = await resetPassword.mutateAsync({ id: u.id })
      setTemp({ password: res.data.temporary_password, name: u.full_name })
    } catch {
      /* toast ditangani hook */
    }
  }
  const doDelete = async () => {
    if (!deleting) return
    try {
      await remove.mutateAsync({ id: deleting.id })
    } finally {
      setDeleting(null)
    }
  }

  const status = (u: AdminUser) => (
    <Badge tone={u.is_active ? 'success' : 'neutral'}>{u.is_active ? 'Aktif' : 'Nonaktif'}</Badge>
  )
  const columns: DataColumn<AdminUser>[] = [
    {
      key: 'name',
      header: 'Pengguna',
      render: (u) => (
        <span className="block">
          <span className="block font-semibold">
            {u.full_name}
            {u.id === selfId && <span className="ml-2 text-xs font-bold text-primary">(Anda)</span>}
          </span>
          <span className="block text-muted">{u.email}</span>
        </span>
      ),
    },
    { key: 'role', header: 'Peran', render: (u) => ROLE_LABEL[u.role] },
    { key: 'status', header: 'Status', render: status },
    {
      key: 'login',
      header: 'Masuk terakhir',
      render: (u) => (u.last_login_at ? formatDateTime(u.last_login_at) : 'Belum pernah'),
      className: 'whitespace-nowrap',
    },
  ]

  return (
    <SettingsShell title="Pengguna" description={meta ? `${meta.total} akun` : undefined}>
      <div className="mb-4">
        <SearchInput value={params.q} onChange={(q) => setParams({ q })} placeholder="Cari nama atau email" label="Cari pengguna" />
      </div>
      <DataList
        items={items}
        columns={columns}
        rowKey={(u) => u.id}
        onRowClick={(u) => setActions(u)}
        isLoading={query.isLoading}
        error={query.error}
        onRetry={() => void query.refetch()}
        empty={
          <EmptyState
            icon={UserCog}
            title={params.q ? 'Pengguna tidak ditemukan' : 'Belum ada pengguna'}
            description={params.q ? 'Ubah kata kunci pencarian.' : 'Tambahkan akun pertama dengan tombol di bawah.'}
          />
        }
        renderCard={(u) => (
          <Card className="flex items-center gap-3">
            <Avatar name={u.full_name} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-base font-bold">
                {u.full_name}
                {u.id === selfId && <span className="ml-2 text-xs font-bold text-primary">(Anda)</span>}
              </p>
              <p className="truncate text-sm text-muted">{u.email}</p>
              <div className="mt-1 flex flex-wrap gap-1.5">
                <Badge tone="primary">{ROLE_LABEL[u.role]}</Badge>
                {status(u)}
              </div>
            </div>
          </Card>
        )}
      />
      {meta && (
        <Pagination page={params.page} limit={params.limit} total={meta.total} onPageChange={(page) => setParams({ page })} />
      )}

      <StickyActionBar>
        <Button size="lg" onClick={openAdd}>
          <Plus aria-hidden className="size-5" />
          Tambah pengguna
        </Button>
      </StickyActionBar>

      <UserFormSheet open={formOpen} onClose={() => setFormOpen(false)} user={editing} selfId={selfId} />
      <UserActionsSheet
        user={actions}
        isSelf={!!actions && actions.id === selfId}
        onClose={() => setActions(null)}
        onEdit={openEdit}
        onReset={(u) => void doReset(u)}
        onDelete={(u) => {
          setActions(null)
          setDeleting(u)
        }}
      />
      <ConfirmDialog
        open={!!deleting}
        title="Hapus pengguna?"
        description={`Akun ${deleting?.full_name ?? ''} (${deleting?.email ?? ''}) akan dihapus dan tidak bisa masuk lagi. Riwayat audit tetap tersimpan.`}
        confirmLabel="Ya, hapus"
        loading={remove.isPending}
        onConfirm={() => void doDelete()}
        onCancel={() => setDeleting(null)}
      />
      <TempPasswordDialog password={temp?.password ?? null} userName={temp?.name ?? ''} onClose={() => setTemp(null)} />
    </SettingsShell>
  )
}
