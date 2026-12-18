import { cn } from '@/lib/cn'

/** Lambang Takmirin: bintang delapan titik (dua persegi bersilang) di atas lingkaran zamrud. */
export function BrandMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" role="img" aria-label="Takmirin" className={cn('size-12', className)}>
      <rect width="48" height="48" rx="12" fill="currentColor" className="text-primary-500" />
      <g fill="none" stroke="white" strokeWidth="2.2" strokeLinejoin="round">
        <rect x="14" y="14" width="20" height="20" />
        <rect x="14" y="14" width="20" height="20" transform="rotate(45 24 24)" />
      </g>
      <circle cx="24" cy="24" r="3.2" fill="white" />
    </svg>
  )
}

/** Pola geometris dekoratif (latar hero), memakai warna teks saat ini. */
export function StarPattern({ className }: { className?: string }) {
  return (
    <svg aria-hidden className={cn('absolute inset-0 size-full', className)}>
      <defs>
        <pattern id="star-pattern" width="56" height="56" patternUnits="userSpaceOnUse">
          <g fill="none" stroke="currentColor" strokeWidth="1">
            <rect x="16" y="16" width="24" height="24" />
            <rect x="16" y="16" width="24" height="24" transform="rotate(45 28 28)" />
          </g>
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill="url(#star-pattern)" />
    </svg>
  )
}
