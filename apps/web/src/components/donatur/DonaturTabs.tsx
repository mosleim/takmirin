import { useNavigate } from 'react-router'
import { Tabs } from '@/components/ui/Tabs'

/** Segmen Donatur | Donasi (dua halaman, dipisah URL). */
export function DonaturTabs({ active, className }: { active: 'donatur' | 'donasi'; className?: string }) {
  const navigate = useNavigate()
  return (
    <Tabs
      className={className}
      label="Donatur dan donasi"
      items={[
        { value: 'donasi', label: 'Donasi' },
        { value: 'donatur', label: 'Donatur' },
      ]}
      value={active}
      onChange={(v) => {
        if (v !== active) navigate(v === 'donatur' ? '/donatur' : '/donasi')
      }}
    />
  )
}
