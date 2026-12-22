import { useLoaderData } from 'react-router'
import { AppLayout } from '@/components/layout/AppLayout'
import { PublicLayout } from '@/components/publik/PublicLayout'
import type { requireAuthOrPublicHome } from '@/lib/guards'
import { Component as PublicHomePage } from '../publik/pages'

/** Cangkang privat; di `/` tanpa sesi menjadi beranda situs publik organisasi bawaan. */
export function Component() {
  const { publicSlug } = useLoaderData<typeof requireAuthOrPublicHome>()
  if (!publicSlug) return <AppLayout />
  return (
    <PublicLayout orgSlug={publicSlug} homeTo="/">
      <PublicHomePage orgSlug={publicSlug} />
    </PublicLayout>
  )
}
