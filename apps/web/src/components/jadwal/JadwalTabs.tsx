import { useNavigate } from 'react-router'
import { Tabs } from '@/components/ui/Tabs'
import { useCan } from '@/hooks/useCan'

export type JadwalTab = 'jadwal' | 'kajian'

/** Segmen tab Jadwal: "Imam & Khatib" dan "Kajian" (URL). Tab Kajian hanya bila punya izin `kajian:read`. */
export function JadwalTabs({ active, className }: { active: JadwalTab; className?: string }) {
  const navigate = useNavigate()
  const canKajian = useCan('kajian:read')
  const canJadwal = useCan('schedule:read')
  const items = [
    ...(canJadwal ? [{ value: 'jadwal', label: 'Imam & Khatib' }] : []),
    ...(canKajian ? [{ value: 'kajian', label: 'Kajian' }] : []),
  ]
  if (items.length < 2) return null
  return (
    <Tabs
      className={className}
      label="Jenis jadwal"
      items={items}
      value={active}
      onChange={(v) => {
        if (v !== active) navigate(v === 'kajian' ? '/jadwal/kajian' : '/jadwal')
      }}
    />
  )
}
