import { MoonStar } from 'lucide-react'
import { useState } from 'react'
import { Badge } from '@/components/ui/Badge'
import { Card } from '@/components/ui/Card'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { Switch } from '@/components/ui/Switch'
import { useToggleModule, useUpdateOrganizationSettings } from '@/hooks/useOrganizationSettings'
import type { ModuleInfo, ModuleKey, OrgSettings } from './types'

const MODULE_TEXT: Record<ModuleKey, { summary: string; on: string; off: string }> = {
  masjid: {
    summary: 'Jadwal imam & khatib, kajian, kas, dan donatur.',
    on: 'Tab Jadwal, serta menu Kajian, Kas, dan Donatur akan muncul untuk pengguna yang berhak, dan situs publik menampilkan jadwal dan kajian.',
    off: 'Tab Jadwal serta menu Kajian, Kas, dan Donatur akan disembunyikan untuk semua pengguna, dan situs publik tidak lagi menampilkan jadwal dan kajian. Data tidak dihapus; modul dapat diaktifkan kembali kapan saja.',
  },
}

/** Daftar modul dengan saklar (aktif/nonaktif dikonfirmasi) + saklar "Laporan kas dapat dilihat publik". */
export function ModuleList({ modules, settings }: { modules: ModuleInfo[]; settings: OrgSettings }) {
  const toggle = useToggleModule()
  const updateSettings = useUpdateOrganizationSettings()
  const [pending, setPending] = useState<{ key: ModuleKey; enabled: boolean; name: string } | null>(null)

  const confirm = () => {
    if (!pending) return
    toggle.mutate(
      { key: pending.key, data: { enabled: pending.enabled } },
      { onSettled: () => setPending(null) },
    )
  }

  return (
    <>
      <ul className="max-w-2xl space-y-3">
        {modules.map((m) => {
          const text = MODULE_TEXT[m.key]
          return (
            <li key={m.key}>
              <Card className="space-y-1">
                <div className="flex items-center gap-3">
                  <span className="grid size-10 shrink-0 place-items-center rounded-md bg-primary-soft text-primary">
                    <MoonStar aria-hidden className="size-5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <h2 className="text-lg leading-tight font-semibold">{m.name}</h2>
                    <Badge tone={m.enabled ? 'success' : 'neutral'} className="mt-1">
                      {m.enabled ? 'Aktif' : 'Nonaktif'}
                    </Badge>
                  </div>
                </div>
                <p className="text-sm text-muted">{text.summary}</p>
                <Switch
                  checked={m.enabled}
                  disabled={toggle.isPending}
                  onChange={(enabled) => setPending({ key: m.key, enabled, name: m.name })}
                  label={`Modul ${m.name}`}
                  hint={m.enabled ? 'Ketuk untuk menonaktifkan.' : 'Ketuk untuk mengaktifkan.'}
                />
                {m.key === 'masjid' && m.enabled && (
                  <div className="border-t border-border pt-1">
                    <Switch
                      checked={settings.masjid_cash_public}
                      disabled={updateSettings.isPending}
                      onChange={(v) => updateSettings.mutate({ data: { masjid_cash_public: v } })}
                      label="Laporan kas dapat dilihat publik"
                      hint="Pengunjung situs publik dapat membuka laporan kas bulanan."
                    />
                  </div>
                )}
              </Card>
            </li>
          )
        })}
      </ul>

      <ConfirmDialog
        open={!!pending}
        tone={pending?.enabled ? 'primary' : 'danger'}
        title={pending?.enabled ? `Aktifkan modul ${pending.name}?` : `Nonaktifkan modul ${pending?.name ?? ''}?`}
        description={pending ? (pending.enabled ? MODULE_TEXT[pending.key].on : MODULE_TEXT[pending.key].off) : ''}
        confirmLabel={pending?.enabled ? 'Ya, aktifkan' : 'Ya, nonaktifkan'}
        loading={toggle.isPending}
        onConfirm={confirm}
        onCancel={() => setPending(null)}
      />
    </>
  )
}
