import { AUDIT_ACTION_LABEL, entityLabel } from '@/components/dokumen/labels'
import { formatDateTime } from '@/lib/format'
import { HomeSection } from './HomeSection'
import type { DashActivity } from './types'

export function ActivityCard({ items, timezone }: { items: DashActivity[]; timezone: string }) {
  return (
    <HomeSection id="home-aktivitas" title="Aktivitas terbaru" to="/audit" toLabel="Riwayat">
      {items.length === 0 ? (
        <p className="py-2 text-sm text-muted">Belum ada aktivitas.</p>
      ) : (
        <ul className="divide-y divide-border">
          {items.slice(0, 6).map((a) => (
            <li key={a.id} className="py-2">
              {a.action === 'login' || a.action === 'logout' ? (
                <p className="text-sm">
                  <span className="font-semibold">{a.actor_name}</span>{' '}
                  <span className="text-muted">{a.action === 'login' ? 'masuk ke aplikasi' : 'keluar dari aplikasi'}</span>
                </p>
              ) : (
                <>
                  <p className="text-sm">
                    <span className="font-semibold">{a.actor_name}</span>{' '}
                    <span className="text-muted">{AUDIT_ACTION_LABEL[a.action].toLowerCase()}</span>{' '}
                    <span className="font-semibold">{entityLabel(a.entity_type).toLowerCase()}</span>
                  </p>
                  {a.summary && <p className="line-clamp-2 text-sm text-muted">{a.summary}</p>}
                </>
              )}
              <p className="text-xs text-subtle">{formatDateTime(a.created_at, timezone)}</p>
            </li>
          ))}
        </ul>
      )}
    </HomeSection>
  )
}
