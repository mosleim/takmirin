import { BellOff, CheckCheck } from 'lucide-react'
import { useNavigate } from 'react-router'
import { NotificationItem, internalLink } from '@/components/notifikasi/NotificationItem'
import type { AppNotification } from '@/components/notifikasi/types'
import { Button } from '@/components/ui/Button'
import { EmptyState } from '@/components/ui/EmptyState'
import { ErrorState } from '@/components/ui/ErrorState'
import { FilterChips } from '@/components/ui/FilterChips'
import { PageHeader } from '@/components/ui/PageHeader'
import { Pagination } from '@/components/ui/Pagination'
import { Skeleton } from '@/components/ui/Skeleton'
import { StickyActionBar } from '@/components/ui/StickyActionBar'
import { useAccess } from '@/hooks/useAccess'
import { useListParams } from '@/hooks/useListParams'
import { useNotificationActions, useNotifications, useUnreadNotificationCount } from '@/hooks/useNotifications'
import { useOrganization } from '@/hooks/useOrganization'

const FILTERS = [{ value: 'unread', label: 'Belum dibaca' }]

export function Component() {
  const navigate = useNavigate()
  const { timezone } = useOrganization()
  const [params, setParams] = useListParams({ filter: '' })
  const unreadOnly = params.filter === 'unread'
  const query = useNotifications({ page: params.page, limit: params.limit, unread_only: unreadOnly || undefined })
  const { count: unreadCount } = useUnreadNotificationCount()
  const { markRead, markAllRead } = useNotificationActions()
  const { readonly } = useAccess()
  const items = query.data?.data ?? []
  const meta = query.data?.meta

  const open = (n: AppNotification) => {
    if (n.read_at === null && !readonly) markRead.mutate({ id: n.id })
    const to = internalLink(n.link)
    if (to) navigate(to)
  }

  return (
    <>
      <PageHeader
        title="Notifikasi"
        description={unreadCount > 0 ? `${unreadCount} belum dibaca` : 'Semua sudah dibaca'}
      />
      <FilterChips
        label="Filter notifikasi"
        options={FILTERS}
        value={params.filter}
        onChange={(filter) => setParams({ filter })}
        allLabel="Semua"
        className="mb-3"
      />

      {query.isLoading ? (
        <div aria-busy="true" aria-label="Memuat notifikasi" className="space-y-3">
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className="h-20 w-full rounded-lg" />
          ))}
        </div>
      ) : query.error ? (
        <ErrorState title="Notifikasi tidak dapat dimuat" error={query.error} onRetry={() => void query.refetch()} />
      ) : items.length === 0 ? (
        <EmptyState
          icon={BellOff}
          title={unreadOnly ? 'Tidak ada yang belum dibaca' : 'Belum ada notifikasi'}
          description={
            unreadOnly
              ? 'Semua notifikasi sudah Anda baca.'
              : 'Pengingat jadwal dan pemberitahuan penting akan muncul di sini.'
          }
        />
      ) : (
        <ul className="space-y-2">
          {items.map((n) => (
            <li key={n.id}>
              <NotificationItem notification={n} timeZone={timezone} onOpen={open} />
            </li>
          ))}
        </ul>
      )}

      {meta && (
        <Pagination page={meta.page} limit={meta.limit} total={meta.total} onPageChange={(page) => setParams({ page })} />
      )}

      {unreadCount > 0 && !readonly && (
        <StickyActionBar>
          <Button size="lg" block className="md:w-auto" loading={markAllRead.isPending} onClick={() => markAllRead.mutate()}>
            <CheckCheck aria-hidden className="size-5" />
            Tandai semua dibaca
          </Button>
        </StickyActionBar>
      )}
    </>
  )
}
