import { useLoaderData, useLocation } from 'react-router'
import { AppLayout } from '@/components/layout/AppLayout'
import { PublicLayout } from '@/components/publik/PublicLayout'
import { publicTwinPath, type requireAuthOrPublicHome } from '@/lib/guards'
import { Component as PublicJadwalPage } from '../jadwal/public/PublicJadwalPage'
import { Component as PublicHomePage } from '../publik/pages'

/** Cangkang privat; di `/` dan `/jadwal` tanpa sesi menjadi situs publik organisasi bawaan. */
export function Component() {
  const { publicSlug } = useLoaderData<typeof requireAuthOrPublicHome>()
  const { pathname } = useLocation()
  if (!publicSlug) return <AppLayout />
  const Page = publicTwinPath(pathname) === '/jadwal' ? PublicJadwalPage : PublicHomePage
  return (
    <PublicLayout orgSlug={publicSlug} homeTo="/">
      <Page orgSlug={publicSlug} />
    </PublicLayout>
  )
}
