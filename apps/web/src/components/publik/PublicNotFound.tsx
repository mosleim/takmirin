import { SearchX } from 'lucide-react'
import { Link } from 'react-router'
import { Button } from '@/components/ui/Button'
import { EmptyState } from '@/components/ui/EmptyState'
import { usePageMeta } from './usePageMeta'

/** 404 publik: organisasi atau halaman tidak ada (atau masih draf). */
export function PublicNotFound({ homePath, what = 'Halaman' }: { homePath?: string; what?: string }) {
  usePageMeta(`${what} tidak ditemukan`)
  return (
    <EmptyState
      icon={SearchX}
      title={`${what} tidak ditemukan`}
      description={`${what} yang Anda cari tidak ada, sudah dipindahkan, atau belum diterbitkan.`}
      action={
        homePath ? (
          <Link to={homePath}>
            <Button size="lg">Ke beranda</Button>
          </Link>
        ) : undefined
      }
      className="py-20"
    />
  )
}
