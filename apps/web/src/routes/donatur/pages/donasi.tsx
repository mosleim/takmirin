import { HandCoins, Plus, Repeat } from 'lucide-react'
import { useState } from 'react'
import { todayIn } from '@/components/jadwal/datetime'
import { DonationCard } from '@/components/donatur/DonationCard'
import { DonationFormSheet } from '@/components/donatur/DonationFormSheet'
import { ConfirmDonationSheet, DonationActionsSheet } from '@/components/donatur/DonationSheets'
import { DonaturTabs } from '@/components/donatur/DonaturTabs'
import { PURPOSE_OPTIONS } from '@/components/donatur/labels'
import { PlanCard } from '@/components/donatur/PlanCard'
import { PlanFormSheet } from '@/components/donatur/PlanFormSheet'
import type { Donation, DonationPlan, DonationPurpose, DonationStatus } from '@/components/donatur/types'
import { Button } from '@/components/ui/Button'
import { EmptyState } from '@/components/ui/EmptyState'
import { ErrorState } from '@/components/ui/ErrorState'
import { FilterChips } from '@/components/ui/FilterChips'
import { PageHeader } from '@/components/ui/PageHeader'
import { Pagination } from '@/components/ui/Pagination'
import { SearchInput } from '@/components/ui/SearchInput'
import { Skeleton } from '@/components/ui/Skeleton'
import { StickyActionBar } from '@/components/ui/StickyActionBar'
import { Tabs } from '@/components/ui/Tabs'
import { useCan } from '@/hooks/useCan'
import { useDonationPlanMutations, useDonationPlansList } from '@/hooks/useDonationPlans'
import { useDonationsList, useDownloadDonationReceipt } from '@/hooks/useDonations'
import { useListParams } from '@/hooks/useListParams'
import { useOrganization } from '@/hooks/useOrganization'

type Tab = 'semua' | 'menunggu' | 'rutin'
const TABS: { value: Tab; label: string }[] = [
  { value: 'semua', label: 'Semua' },
  { value: 'menunggu', label: 'Menunggu konfirmasi' },
  { value: 'rutin', label: 'Rutin' },
]

function Loading({ label }: { label: string }) {
  return (
    <div aria-busy="true" aria-label={label} className="space-y-3">
      {Array.from({ length: 3 }, (_, i) => (
        <Skeleton key={i} className="h-28 w-full" />
      ))}
    </div>
  )
}

export function Component() {
  const { timezone } = useOrganization()
  const canWrite = useCan('donors:write')
  const today = todayIn(timezone)
  const [params, setParams] = useListParams({ tab: 'semua', purpose: '' })
  const tab: Tab = params.tab === 'menunggu' || params.tab === 'rutin' ? params.tab : 'semua'
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<Donation | null>(null)
  const [confirming, setConfirming] = useState<Donation | null>(null)
  const [more, setMore] = useState<Donation | null>(null)
  const [planOpen, setPlanOpen] = useState(false)
  const [planEditing, setPlanEditing] = useState<DonationPlan | null>(null)

  const status: DonationStatus | undefined = tab === 'menunggu' ? 'pending' : undefined
  const donations = useDonationsList(
    tab === 'rutin'
      ? undefined
      : {
          page: params.page,
          limit: params.limit,
          q: params.q || undefined,
          status,
          purpose: (params.purpose || undefined) as DonationPurpose | undefined,
        },
  )
  const plans = useDonationPlansList(tab === 'rutin' ? { page: params.page, limit: params.limit, q: params.q || undefined } : undefined)
  const pendingCount = useDonationsList({ status: 'pending', limit: 1 })
  const { update: updatePlan } = useDonationPlanMutations()
  const receipt = useDownloadDonationReceipt()

  const list = tab === 'rutin' ? plans : donations
  const meta = list.data?.meta
  const filtered = !!(params.q || params.purpose)

  const tabItems = TABS.map((t) => ({
    ...t,
    badge: t.value === 'menunggu' && pendingCount.data && pendingCount.data.meta.total > 0 ? pendingCount.data.meta.total : undefined,
  }))

  return (
    <>
      <PageHeader title="Donasi" description={meta ? `${meta.total} ${tab === 'rutin' ? 'rencana rutin' : 'donasi'}` : 'Catat, konfirmasi, dan kwitansi'} />
      <DonaturTabs active="donasi" className="mb-3" />
      <Tabs
        label="Daftar donasi"
        items={tabItems}
        value={tab}
        onChange={(t) => setParams({ tab: t, q: '', purpose: '', page: 1 })}
        className="mb-4"
      />

      <div className="mb-4 space-y-2">
        <SearchInput
          value={params.q}
          onChange={(q) => setParams({ q })}
          placeholder={tab === 'rutin' ? 'Cari nama donatur' : 'Cari donatur atau kwitansi'}
          label="Cari donasi"
        />
        {tab !== 'rutin' && (
          <FilterChips
            label="Filter tujuan"
            options={PURPOSE_OPTIONS}
            value={params.purpose}
            onChange={(purpose) => setParams({ purpose })}
            allLabel="Semua tujuan"
          />
        )}
      </div>

      {list.isLoading ? (
        <Loading label={tab === 'rutin' ? 'Memuat donasi rutin' : 'Memuat donasi'} />
      ) : list.error ? (
        <ErrorState error={list.error} onRetry={() => void list.refetch()} />
      ) : tab === 'rutin' ? (
        (plans.data?.data ?? []).length === 0 ? (
          <EmptyState
            icon={Repeat}
            title={filtered ? 'Donasi rutin tidak ditemukan' : 'Belum ada donasi rutin'}
            description={
              canWrite
                ? 'Buat rencana untuk donatur yang berdonasi tiap pekan atau bulan; donasi menunggu konfirmasi dibuat otomatis.'
                : 'Belum ada rencana donasi rutin.'
            }
          />
        ) : (
          <ul className="grid gap-3 md:grid-cols-2">
            {(plans.data?.data ?? []).map((p) => (
              <li key={p.id}>
                <PlanCard
                  plan={p}
                  canWrite={canWrite}
                  toggling={updatePlan.isPending && updatePlan.variables?.id === p.id}
                  onToggle={(plan, active) => updatePlan.mutate({ id: plan.id, data: { is_active: active } })}
                  onEdit={(plan) => {
                    setPlanEditing(plan)
                    setPlanOpen(true)
                  }}
                />
              </li>
            ))}
          </ul>
        )
      ) : (donations.data?.data ?? []).length === 0 ? (
        <EmptyState
          icon={HandCoins}
          title={filtered ? 'Donasi tidak ditemukan' : tab === 'menunggu' ? 'Tidak ada donasi menunggu' : 'Belum ada donasi'}
          description={
            filtered
              ? 'Ubah kata kunci atau tujuan.'
              : tab === 'menunggu'
                ? 'Semua donasi sudah dikonfirmasi.'
                : canWrite
                  ? 'Catat donasi pertama lewat tombol di bawah.'
                  : 'Belum ada donasi yang tercatat.'
          }
        />
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">
          {(donations.data?.data ?? []).map((d) => (
            <li key={d.id}>
              <DonationCard
                donation={d}
                canWrite={canWrite}
                busyId={receipt.isPending ? receipt.variables?.id : null}
                onConfirm={setConfirming}
                onReceipt={(x, mode) => receipt.mutate({ id: x.id, receiptNo: x.receipt_no, mode })}
                onMore={setMore}
              />
            </li>
          ))}
        </ul>
      )}

      {meta && <Pagination page={meta.page} limit={meta.limit} total={meta.total} onPageChange={(page) => setParams({ page })} />}

      {canWrite && (
        <StickyActionBar>
          {tab === 'rutin' ? (
            <Button
              size="lg"
              block
              className="md:w-auto"
              onClick={() => {
                setPlanEditing(null)
                setPlanOpen(true)
              }}
            >
              <Plus aria-hidden className="size-5" />
              Buat donasi rutin
            </Button>
          ) : (
            <Button
              size="lg"
              block
              className="md:w-auto"
              onClick={() => {
                setEditing(null)
                setFormOpen(true)
              }}
            >
              <Plus aria-hidden className="size-5" />
              Catat donasi
            </Button>
          )}
        </StickyActionBar>
      )}

      <DonationFormSheet open={formOpen} onClose={() => setFormOpen(false)} donation={editing} today={today} />
      <ConfirmDonationSheet donation={confirming} today={today} onClose={() => setConfirming(null)} />
      <DonationActionsSheet
        donation={more}
        onClose={() => setMore(null)}
        onEdit={(d) => {
          setMore(null)
          setEditing(d)
          setFormOpen(true)
        }}
      />
      <PlanFormSheet open={planOpen} onClose={() => setPlanOpen(false)} plan={planEditing} today={today} />
    </>
  )
}
