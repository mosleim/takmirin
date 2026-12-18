import { CircleAlert } from 'lucide-react'
import { ApiError } from '@/lib/api-mutator'
import { cn } from '@/lib/cn'
import { Button } from './Button'

/** Pesan ramah dari `ApiError` (atau galat jaringan). */
export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status >= 500) return 'Terjadi gangguan pada server. Coba lagi sebentar lagi.'
    return error.detail || error.message
  }
  return 'Tidak dapat terhubung ke server. Periksa sambungan internet Anda.'
}

export interface ErrorStateProps {
  error?: unknown
  title?: string
  onRetry?: () => void
  className?: string
}

export function ErrorState({ error, title = 'Gagal memuat data', onRetry, className }: ErrorStateProps) {
  return (
    <div role="alert" className={cn('flex flex-col items-center px-6 py-12 text-center', className)}>
      <span className="mb-4 grid size-16 place-items-center rounded-full bg-danger-soft text-danger-text">
        <CircleAlert aria-hidden className="size-8" />
      </span>
      <h2 className="text-lg font-semibold">{title}</h2>
      <p className="mt-1 max-w-xs text-sm text-muted">{errorMessage(error)}</p>
      {onRetry && (
        <Button variant="secondary" className="mt-5" onClick={onRetry}>
          Coba lagi
        </Button>
      )}
    </div>
  )
}
