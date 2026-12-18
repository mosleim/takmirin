import type { ModuleKey } from '@/lib/permissions'

export interface PublicHomeWidgetsProps {
  orgSlug: string
  /** Modul aktif organisasi; kartu masjid hanya tampil bila `masjid` ada. */
  modules: ModuleKey[]
}

/**
 * Slot beranda publik. Tugas 11-ui mengisinya dengan kartu "Jadwal Jumat berikutnya" dan "Kajian terdekat"
 * (hanya bila modul masjid aktif); selama belum diisi tidak merender apa pun.
 */
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function PublicHomeWidgets(_props: PublicHomeWidgetsProps) {
  return null
}
