import { Hourglass } from 'lucide-react'
import { EmptyState } from '@/components/ui/EmptyState'
import { PageHeader } from '@/components/ui/PageHeader'

// Halaman sementara untuk fitur yang belum dibangun (digantikan tugas fitur terkait).
export function ComingSoon({ title }: { title: string }) {
  return (
    <>
      <PageHeader title={title} />
      <EmptyState
        icon={Hourglass}
        title="Segera hadir"
        description="Halaman ini sedang disiapkan dan akan tersedia pada pembaruan berikutnya."
      />
    </>
  )
}
