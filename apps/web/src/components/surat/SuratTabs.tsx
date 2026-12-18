import { useNavigate } from 'react-router'
import { Tabs } from '@/components/ui/Tabs'
import type { TabItem } from '@/components/ui/Tabs'
import { useCan } from '@/hooks/useCan'

export type SuratTab = 'masuk' | 'keluar'

const ALL: (TabItem & { permission: 'letters_in:read' | 'letters_out:read' })[] = [
  { value: 'masuk', label: 'Masuk', permission: 'letters_in:read' },
  { value: 'keluar', label: 'Keluar', permission: 'letters_out:read' },
]

/** Tab Surat (Masuk, Keluar). Tab hanya tampil bila pengguna punya izin baca jenis surat itu. */
export function SuratTabs({ active, className }: { active: SuratTab; className?: string }) {
  const navigate = useNavigate()
  const canIn = useCan('letters_in:read')
  const canOut = useCan('letters_out:read')
  const items = ALL.filter((t) => (t.value === 'masuk' ? canIn : canOut)).map(
    ({ value, label }) => ({
      value,
      label,
    }),
  )
  if (items.length === 0) return null
  return (
    <Tabs
      className={className}
      label="Jenis surat"
      items={items}
      value={active}
      onChange={(v) => {
        if (v !== active) navigate(`/surat/${v}`)
      }}
    />
  )
}
