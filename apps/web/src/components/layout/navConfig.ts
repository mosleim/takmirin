// Satu konfigurasi navigasi untuk BottomNav, Sidebar, dan halaman Lainnya (peta route: OVERVIEW §4).
import type { ModuleKey, Permission } from '@/lib/permissions'

export type NavPlacement = 'bottom' | 'sidebar' | 'more'

export interface NavItem {
  key: string
  label: string
  path: string
  /** Nama ikon lucide (string; pemetaan ke komponen di 05-ui). */
  icon: string
  /** Larik = salah satu cukup. Tanpa `permission` = semua user login. */
  permission?: Permission | Permission[]
  module?: ModuleKey
  placement: NavPlacement[]
  /** Pengelompokan di halaman Lainnya / Sidebar. */
  group?: 'organisasi' | 'masjid' | 'sistem' | 'pengaturan'
}

export const navConfig: NavItem[] = [
  { key: 'home', label: 'Beranda', path: '/', icon: 'house', placement: ['bottom', 'sidebar'] },
  {
    key: 'surat',
    label: 'Surat',
    path: '/surat',
    icon: 'mail',
    permission: ['letters_in:read', 'letters_out:read'],
    placement: ['bottom', 'sidebar'],
  },
  {
    key: 'dokumen',
    label: 'Dokumen',
    path: '/dokumen',
    icon: 'file-text',
    permission: 'documents:read',
    placement: ['bottom', 'sidebar'],
  },
  {
    key: 'jadwal',
    label: 'Jadwal',
    path: '/jadwal',
    icon: 'calendar-days',
    permission: 'schedule:read',
    module: 'masjid',
    placement: ['bottom', 'sidebar'],
  },
  { key: 'lainnya', label: 'Lainnya', path: '/lainnya', icon: 'ellipsis', placement: ['bottom'] },

  {
    key: 'struktur',
    label: 'Struktur',
    path: '/organisasi/struktur',
    icon: 'network',
    permission: 'structure:read',
    placement: ['sidebar', 'more'],
    group: 'organisasi',
  },
  {
    key: 'periode',
    label: 'Periode',
    path: '/organisasi/periode',
    icon: 'calendar-range',
    permission: 'structure:read',
    placement: ['sidebar', 'more'],
    group: 'organisasi',
  },
  {
    key: 'anggota',
    label: 'Anggota',
    path: '/organisasi/anggota',
    icon: 'users',
    permission: 'members:read',
    placement: ['sidebar', 'more'],
    group: 'organisasi',
  },

  {
    key: 'kajian',
    label: 'Kajian',
    path: '/jadwal/kajian',
    icon: 'book-open',
    permission: 'kajian:read',
    module: 'masjid',
    placement: ['sidebar', 'more'],
    group: 'masjid',
  },
  {
    key: 'kas',
    label: 'Kas',
    path: '/kas',
    icon: 'wallet',
    permission: 'kas:read',
    module: 'masjid',
    placement: ['sidebar', 'more'],
    group: 'masjid',
  },
  {
    key: 'donatur',
    label: 'Donatur',
    path: '/donatur',
    icon: 'hand-heart',
    permission: 'donors:read',
    module: 'masjid',
    placement: ['sidebar', 'more'],
    group: 'masjid',
  },
  {
    key: 'donasi',
    label: 'Donasi',
    path: '/donasi',
    icon: 'heart-handshake',
    permission: 'donors:read',
    module: 'masjid',
    placement: ['sidebar', 'more'],
    group: 'masjid',
  },

  {
    key: 'notifikasi',
    label: 'Notifikasi',
    path: '/notifikasi',
    icon: 'bell',
    placement: ['sidebar', 'more'],
    group: 'sistem',
  },
  {
    key: 'audit',
    label: 'Audit',
    path: '/audit',
    icon: 'scroll-text',
    permission: 'audit:read',
    placement: ['sidebar', 'more'],
    group: 'sistem',
  },
  {
    key: 'profil',
    label: 'Profil',
    path: '/profil',
    icon: 'user',
    placement: ['more'],
    group: 'sistem',
  },

  {
    key: 'pengaturan-profil',
    label: 'Profil Organisasi',
    path: '/pengaturan/profil',
    icon: 'building-2',
    permission: 'org:write',
    placement: ['sidebar', 'more'],
    group: 'pengaturan',
  },
  {
    key: 'pengaturan-kop',
    label: 'Kop Surat',
    path: '/pengaturan/kop',
    icon: 'panel-top',
    permission: 'org:write',
    placement: ['sidebar', 'more'],
    group: 'pengaturan',
  },
  {
    key: 'pengaturan-penomoran',
    label: 'Penomoran Surat',
    path: '/pengaturan/penomoran',
    icon: 'hash',
    permission: 'org:write',
    placement: ['sidebar', 'more'],
    group: 'pengaturan',
  },
  {
    key: 'pengaturan-modul',
    label: 'Modul',
    path: '/pengaturan/modul',
    icon: 'blocks',
    permission: 'org:write',
    placement: ['sidebar', 'more'],
    group: 'pengaturan',
  },
  {
    key: 'pengaturan-pengguna',
    label: 'Pengguna',
    path: '/pengaturan/pengguna',
    icon: 'user-cog',
    permission: 'users:manage',
    placement: ['sidebar', 'more'],
    group: 'pengaturan',
  },
  {
    key: 'pengaturan-situs',
    label: 'Situs Publik',
    path: '/pengaturan/situs',
    icon: 'globe',
    permission: 'pages:write',
    placement: ['sidebar', 'more'],
    group: 'pengaturan',
  },
]

export interface NavContext {
  can: (permission: Permission | Permission[]) => boolean
  moduleEnabled: (key: ModuleKey) => boolean
}

/** Fungsi murni: item yang boleh dilihat user (izin terpenuhi dan modul aktif). */
export function visibleNav(config: NavItem[], { can, moduleEnabled }: NavContext): NavItem[] {
  return config.filter(
    (item) =>
      (!item.permission || can(item.permission)) && (!item.module || moduleEnabled(item.module)),
  )
}
