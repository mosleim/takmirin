import { Skeleton } from '@/components/ui/Skeleton'

export function HomeSkeleton() {
  return (
    <div role="status" aria-label="Memuat beranda" className="mt-4">
      <div className="lg:columns-2 lg:gap-4">
        {['h-28', 'h-20', 'h-40', 'h-32'].map((h, i) => (
          <div key={i} className="mb-4 break-inside-avoid rounded-lg border border-border bg-surface p-4">
            <Skeleton className="h-5 w-40" />
            <Skeleton className={`mt-3 w-full ${h}`} />
          </div>
        ))}
      </div>
    </div>
  )
}
