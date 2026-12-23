import { Link } from 'react-router'
import type { ReactNode } from 'react'
import { BrandMark, StarPattern } from '@/components/more/BrandMark'
import { Button } from '@/components/ui/Button'

/** Kerangka halaman galat penuh layar (403/404) yang konsisten dengan halaman masuk. */
export function ErrorPageShell({
  code,
  title,
  children,
  homeLink = true,
}: {
  code: string
  title: string
  children: ReactNode
  homeLink?: boolean
}) {
  return (
    <main className="relative isolate flex min-h-dvh flex-col items-center justify-center overflow-hidden px-6 py-12 text-center">
      <StarPattern className="text-primary opacity-[0.07]" />
      <div className="animate-rise">
        <BrandMark className="mx-auto size-12" />
        <p className="mt-8 text-6xl font-bold tracking-tight text-primary tabular">{code}</p>
        <h1 className="mt-2 text-2xl font-bold">{title}</h1>
        <p className="mx-auto mt-2 max-w-xs text-base text-muted">{children}</p>
        {homeLink && (
          <Link to="/" className="mt-8 block">
            <Button size="lg" block className="mx-auto max-w-xs">
              Kembali ke Beranda
            </Button>
          </Link>
        )}
      </div>
    </main>
  )
}
