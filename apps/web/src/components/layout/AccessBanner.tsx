import { TriangleAlert } from 'lucide-react'
import { useAccess } from '@/hooks/useAccess'
import { useOrganization } from '@/hooks/useOrganization'
import { formatDate } from '@/lib/format'

/** Pita peringatan saat organisasi akan atau sedang hanya baca. */
export function AccessBanner() {
  const { access } = useAccess()
  const { timezone } = useOrganization()
  if (access?.level !== 'warning' && access?.level !== 'readonly') return null
  return (
    <div role="status" className="bg-warning-soft text-warning-text">
      <p className="mx-auto flex max-w-5xl items-start gap-2 px-4 py-2 text-sm font-semibold">
        <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
        <span className="min-w-0 break-words">
          {access.level === 'readonly'
            ? 'Organisasi sedang hanya baca: data bisa dilihat dan diunduh, tidak bisa diubah.'
            : access.until
              ? `Organisasi ini akan menjadi hanya baca pada ${formatDate(access.until, timezone)}.`
              : 'Organisasi ini akan menjadi hanya baca.'}{' '}
          {access.pay_url && (
            <a href={access.pay_url} className="underline">
              Perpanjang
            </a>
          )}
        </span>
      </p>
    </div>
  )
}
