import { ArrowLeft } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { PageHeader } from '@/components/ui/PageHeader'

/** Kerangka halaman pengaturan: tautan kembali ke hub + judul. */
export function SettingsShell({
  title,
  description,
  back = { to: '/pengaturan', label: 'Pengaturan' },
  actions,
  children,
}: {
  title: string
  description?: ReactNode
  back?: { to: string; label: string }
  actions?: ReactNode
  children: ReactNode
}) {
  return (
    <>
      <Link
        to={back.to}
        className="-ml-2 mb-2 inline-flex min-h-(--size-btn) items-center gap-1 rounded-md px-2 text-sm font-semibold text-primary"
      >
        <ArrowLeft aria-hidden className="size-5" />
        {back.label}
      </Link>
      <PageHeader title={title} description={description} actions={actions} />
      {children}
    </>
  )
}
