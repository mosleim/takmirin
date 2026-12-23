import { CircleAlert, Eye, EyeOff } from 'lucide-react'
import { useState } from 'react'
import type { ComponentProps, ReactNode } from 'react'
import { BrandMark, StarPattern } from '@/components/more/BrandMark'
import type { ControlA11y } from '@/components/form/FormField'
import { Input } from '@/components/ui/Input'

/** Kerangka halaman tanpa sesi (masuk, lupa sandi, atur sandi): panel merek + kolom isi. */
export function AuthShell({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col lg:grid lg:grid-cols-2">
      <section className="relative isolate overflow-hidden bg-primary-800 text-primary-100 bg-[radial-gradient(circle_at_15%_0%,var(--color-primary-600),transparent_55%),radial-gradient(circle_at_100%_100%,var(--color-primary-950),transparent_60%)] px-6 pt-[calc(2.5rem+env(safe-area-inset-top))] pb-24 lg:flex lg:min-h-dvh lg:flex-col lg:justify-center lg:px-16 lg:pb-10">
        <StarPattern className="text-primary-300 opacity-[0.12]" />
        <div className="relative animate-rise">
          <BrandMark className="size-14" />
          <h1 className="mt-5 text-3xl font-bold tracking-tight text-white">Takmirin</h1>
          <p className="mt-2 max-w-xs text-base text-primary-100">
            Surat, dokumen, dan kegiatan masjid dalam satu tempat yang tenang dan tertata.
          </p>
        </div>
      </section>

      <main className="relative z-10 -mt-16 flex flex-1 flex-col px-4 lg:mt-0 lg:items-center lg:justify-center lg:px-10">
        <div className="mx-auto flex w-full max-w-md flex-1 flex-col lg:flex-none">{children}</div>
      </main>
    </div>
  )
}

export function FormAlert({ children }: { children: ReactNode }) {
  return (
    <div role="alert" className="flex items-start gap-2 rounded-md bg-danger-soft p-3 text-sm font-medium text-danger-text">
      <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
      {children}
    </div>
  )
}

/** Input sandi dengan tombol tampilkan/sembunyikan. `toggleLabel` membedakan beberapa tombol dalam satu form. */
export function PasswordInput({
  toggleLabel = 'kata sandi',
  ...props
}: ComponentProps<'input'> & Partial<ControlA11y> & { toggleLabel?: string }) {
  const [show, setShow] = useState(false)
  return (
    <div className="relative">
      <Input {...props} type={show ? 'text' : 'password'} className="pr-12" />
      <button
        type="button"
        aria-label={`${show ? 'Sembunyikan' : 'Tampilkan'} ${toggleLabel}`}
        aria-pressed={show}
        onClick={() => setShow((v) => !v)}
        className="absolute top-1/2 right-0 grid size-11 -translate-y-1/2 place-items-center text-subtle"
      >
        {show ? <EyeOff aria-hidden className="size-5" /> : <Eye aria-hidden className="size-5" />}
      </button>
    </div>
  )
}
