import { ArrowLeft } from 'lucide-react'
import { Link } from 'react-router'
import { LetterOutForm } from '@/components/surat-keluar/LetterOutForm'
import { PageHeader } from '@/components/ui/PageHeader'

/** `/surat/keluar/baru`: tulis surat keluar baru (pilih templat, isi, penandatangan). */
export function Component() {
  return (
    <>
      <Link
        to="/surat/keluar"
        className="-ml-2 mb-2 inline-flex min-h-(--size-btn) items-center gap-1 rounded-md px-2 text-sm font-semibold text-primary"
      >
        <ArrowLeft aria-hidden className="size-5" />
        Semua surat keluar
      </Link>
      <PageHeader title="Tulis surat keluar" />
      <LetterOutForm />
    </>
  )
}
