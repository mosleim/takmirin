// Bagian formulir yang dipakai halaman daftar dan verifikasi.
import type { InputHTMLAttributes, ReactNode } from 'react'

const INPUT =
  'min-h-11 w-full min-w-0 scroll-mb-28 rounded-sm border border-border bg-surface px-3 text-base text-text aria-invalid:border-danger'

/** Isian berlabel; petunjuk, status, galat, dan catatan terhubung lewat aria-describedby. */
export function Field({
  label,
  name,
  error,
  hint,
  status,
  note,
  suffix,
  announce,
  ...input
}: InputHTMLAttributes<HTMLInputElement> & {
  label: string
  name: string
  error?: string
  hint?: string
  status?: ReactNode
  /** Penjelasan tambahan di bawah galat. */
  note?: string
  suffix?: string
  /** Umumkan galat lewat pembaca layar saat muncul. */
  announce?: boolean
}) {
  const id = `isian-${name}`
  const described = [suffix && `${id}-suffix`, hint && `${id}-hint`, status && `${id}-status`, error && `${id}-error`, note && `${id}-note`]
    .filter(Boolean)
    .join(' ')
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-sm font-semibold">
        {label}
      </label>
      <div className="flex items-center gap-2">
        <input
          id={id}
          name={name}
          className={INPUT}
          aria-invalid={error ? true : undefined}
          aria-describedby={described || undefined}
          {...input}
        />
        {suffix && (
          <span id={`${id}-suffix`} className="max-w-1/2 shrink-0 text-sm break-all text-muted">
            {suffix}
          </span>
        )}
      </div>
      {hint && (
        <p id={`${id}-hint`} className="mt-1 text-sm text-subtle">
          {hint}
        </p>
      )}
      {/* Tetap terpasang meski kosong, agar isi yang baru muncul diumumkan. */}
      {status !== undefined && (
        <p id={`${id}-status`} aria-live="polite" className="mt-1 text-sm break-words empty:mt-0">
          {status}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} role={announce ? 'alert' : undefined} className="mt-1 text-sm break-words text-danger-text">
          {error}
        </p>
      )}
      {note && (
        <p id={`${id}-note`} className="mt-2 text-sm text-muted">
          {note}
        </p>
      )}
    </div>
  )
}

/** Tombol kirim di bilah lengket bawah, dengan galat umum di atasnya. */
export function SubmitBar({
  error,
  pending,
  pendingLabel,
  children,
}: {
  error: string
  pending: boolean
  pendingLabel: string
  children: ReactNode
}) {
  return (
    <StickyBar>
      {error && (
        <p role="alert" className="mb-2 rounded-sm bg-danger-soft px-3 py-2 text-sm break-words text-danger-text">
          {error}
        </p>
      )}
      <button type="submit" disabled={pending} className={`${PRIMARY} disabled:opacity-60`}>
        {pending ? pendingLabel : children}
      </button>
    </StickyBar>
  )
}

/** Gaya aksi utama; dipakai tombol maupun tautan. */
export const PRIMARY =
  'flex min-h-(--size-btn-lg) w-full items-center justify-center rounded-md bg-primary px-4 font-semibold text-on-primary hover:bg-primary-hover'

export function StickyBar({ children }: { children: ReactNode }) {
  return (
    <div className="sticky bottom-0 border-t border-border bg-bg pt-3 pb-[max(12px,env(safe-area-inset-bottom))]">
      {children}
    </div>
  )
}
