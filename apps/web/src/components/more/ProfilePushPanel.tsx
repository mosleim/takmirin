import { Bell, BellOff, BellRing, CircleAlert, Share, Smartphone } from 'lucide-react'
import type { ReactNode } from 'react'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { usePushSubscription } from '@/hooks/usePushSubscription'

function Note({ icon, tone, children }: { icon: ReactNode; tone: 'info' | 'warning'; children: ReactNode }) {
  return (
    <div
      className={
        tone === 'info'
          ? 'flex gap-3 rounded-md bg-info-soft p-3 text-sm text-info-text'
          : 'flex gap-3 rounded-md bg-warning-soft p-3 text-sm text-warning-text'
      }
    >
      <span aria-hidden className="mt-0.5 shrink-0">
        {icon}
      </span>
      <div className="min-w-0 space-y-1 text-text">{children}</div>
    </div>
  )
}

/**
 * Panel di /profil: status izin notifikasi perangkat ini, aktifkan/matikan Web Push, dan penjelasan bila
 * tidak bisa (izin ditolak, browser tidak mendukung, iOS belum dipasang ke Layar Utama).
 */
export function ProfilePushPanel() {
  const { status, subscribed, pending, enable, disable } = usePushSubscription()
  const active = status === 'granted' && subscribed

  return (
    <Card role="region" aria-labelledby="push-title" className="space-y-4">
      <div>
        <h2 id="push-title" className="flex items-center gap-2 text-lg font-semibold">
          <Bell aria-hidden className="size-5 text-primary" />
          Notifikasi
          {active && <Badge tone="success">Aktif</Badge>}
        </h2>
        <p className="mt-1 text-sm text-muted">
          Terima pengingat jadwal imam/khatib dan pemberitahuan penting langsung di perangkat ini, meski aplikasi sedang
          tertutup.
        </p>
      </div>

      {status === 'ios-needs-install' && (
        <Note tone="info" icon={<Smartphone className="size-5" />}>
          <p className="font-semibold">Pasang aplikasi ke Layar Utama dulu</p>
          <ol className="list-decimal space-y-1 pl-5">
            <li>
              Buka situs ini di Safari, ketuk tombol <Share aria-hidden className="inline size-4 align-text-bottom" />{' '}
              <strong>Bagikan</strong>.
            </li>
            <li>
              Pilih <strong>Tambah ke Layar Utama</strong>, lalu buka Takmirin dari ikon di layar utama.
            </li>
            <li>Kembali ke halaman ini dan ketuk "Aktifkan notifikasi".</li>
          </ol>
          <p className="text-muted">Notifikasi di iPhone/iPad hanya tersedia pada iOS 16.4 atau lebih baru.</p>
        </Note>
      )}

      {status === 'unsupported' && (
        <Note tone="warning" icon={<BellOff className="size-5" />}>
          <p className="font-semibold">Browser ini belum mendukung notifikasi</p>
          <p>
            Gunakan Chrome, Edge, Firefox, atau Safari versi terbaru. Pemberitahuan tetap muncul di lonceng dalam aplikasi.
          </p>
        </Note>
      )}

      {status === 'denied' && (
        <Note tone="warning" icon={<CircleAlert className="size-5" />}>
          <p className="font-semibold">Izin notifikasi diblokir</p>
          <p>
            Buka pengaturan situs di browser (ikon gembok di kolom alamat, atau Pengaturan aplikasi), ubah{' '}
            <strong>Notifikasi</strong> menjadi <strong>Izinkan</strong>, lalu muat ulang halaman ini.
          </p>
        </Note>
      )}

      {(status === 'default' || (status === 'granted' && !subscribed)) && (
        <Button size="lg" block className="md:w-auto" loading={pending} onClick={() => void enable()}>
          <BellRing aria-hidden className="size-5" />
          Aktifkan notifikasi
        </Button>
      )}

      {active && (
        <div className="space-y-3">
          <p className="text-sm text-muted">Perangkat ini akan menerima notifikasi push.</p>
          <Button variant="secondary" size="lg" block className="md:w-auto" loading={pending} onClick={() => void disable()}>
            <BellOff aria-hidden className="size-5" />
            Matikan notifikasi
          </Button>
        </div>
      )}
    </Card>
  )
}
