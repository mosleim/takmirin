import { X } from 'lucide-react'
import { useEffect, useId, useRef } from 'react'
import type { ReactNode } from 'react'
import { cn } from '@/lib/cn'

export interface DialogProps {
  open: boolean
  onClose: () => void
  title: string
  description?: ReactNode
  children?: ReactNode
  footer?: ReactNode
  /** `sheet` = menempel di bawah layar (dipakai BottomSheet di mobile). */
  variant?: 'center' | 'sheet'
  className?: string
}

/** Dialog modal berbasis elemen `<dialog>` (fokus terperangkap, Esc menutup, klik latar menutup). */
export function Dialog({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  variant = 'center',
  className,
}: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  const descId = useId()

  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (open && !d.open) {
      if (typeof d.showModal === 'function') d.showModal()
      else d.setAttribute('open', '')
    } else if (!open && d.open) {
      if (typeof d.close === 'function') d.close()
      else d.removeAttribute('open')
    }
  }, [open])

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      aria-describedby={description ? descId : undefined}
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
      className={cn(
        'bg-surface-raised text-text shadow-md backdrop:bg-overlay',
        'flex-col overflow-hidden border border-border p-0 open:flex',
        variant === 'sheet'
          ? 'dlg-sheet fixed inset-x-0 top-auto bottom-0 m-0 max-h-[88dvh] w-full max-w-none rounded-t-lg border-b-0 shadow-sheet'
          : 'dlg-center m-auto max-h-[88dvh] w-[calc(100%-2rem)] max-w-md rounded-lg',
        className,
      )}
    >
      {open && (
        <>
          {variant === 'sheet' && (
            <span aria-hidden className="mx-auto mt-2 h-1 w-10 shrink-0 rounded-full bg-border" />
          )}
          <header className="flex items-start justify-between gap-3 px-4 pt-4 pb-2">
            <div>
              <h2 id={titleId} className="text-lg font-semibold">
                {title}
              </h2>
              {description && (
                <p id={descId} className="mt-1 text-sm text-muted">
                  {description}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup"
              className="-mt-1 -mr-2 grid size-11 shrink-0 place-items-center rounded-full text-muted hover:bg-primary-soft"
            >
              <X aria-hidden className="size-5" />
            </button>
          </header>
          {children && <div className="overflow-y-auto px-4 py-2">{children}</div>}
          {footer && (
            <footer className="flex flex-col gap-2 px-4 pt-3 pb-[calc(1rem+env(safe-area-inset-bottom))] md:flex-row-reverse md:pb-4">
              {footer}
            </footer>
          )}
        </>
      )}
    </dialog>
  )
}
