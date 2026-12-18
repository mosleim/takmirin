// Salinan independen matriks RBAC (OVERVIEW §7) dan daftar menu, dipakai untuk memverifikasi UI terhadap spek,
// bukan terhadap kode web. Bila matriks spek berubah, ubah di sini juga.
import type { Role } from './helpers'

const ALL = [
  'users:manage', 'org:read', 'org:write', 'structure:read', 'structure:write', 'members:read', 'members:write',
  'members:import', 'letters_in:read', 'letters_in:write', 'letters_in:dispose', 'letters_out:read', 'letters_out:write',
  'letters_out:review', 'letters_out:void', 'documents:read', 'documents:write', 'documents:sign', 'audit:read',
  'pages:write', 'schedule:read', 'schedule:write', 'kajian:read', 'kajian:write', 'kas:read', 'kas:write',
  'kas:report', 'donors:read', 'donors:write',
]
const sekretaris = [
  'org:read', 'structure:read', 'structure:write', 'members:read', 'members:write', 'members:import', 'letters_in:read',
  'letters_in:write', 'letters_in:dispose', 'letters_out:read', 'letters_out:write', 'letters_out:review', 'documents:read',
  'documents:write', 'documents:sign', 'pages:write', 'schedule:read', 'schedule:write', 'kajian:read', 'kajian:write',
]
const bendahara = [
  'org:read', 'structure:read', 'members:read', 'letters_in:read', 'letters_out:read', 'documents:read', 'documents:sign',
  'schedule:read', 'kajian:read', 'kas:read', 'kas:write', 'kas:report', 'donors:read', 'donors:write',
]
export const PERMS: Record<Role, string[]> = {
  admin: ALL,
  ketua: ALL.filter((p) => !['users:manage', 'org:write', 'kas:write', 'donors:write'].includes(p)),
  sekretaris,
  bendahara,
  anggota: ['org:read', 'structure:read', 'members:read', 'schedule:read', 'kajian:read'],
}
export const can = (role: Role, p: string | string[]) => (Array.isArray(p) ? p : [p]).some((x) => PERMS[role].includes(x))

export interface MenuItem {
  label: string
  path: string
  perm?: string | string[]
  masjid?: boolean
  /** tampil di BottomNav (mobile) / sidebar (desktop) / hub Lainnya */
  bottom?: boolean
  sidebar?: boolean
  more?: boolean
}
export const MENU: MenuItem[] = [
  { label: 'Beranda', path: '/', bottom: true, sidebar: true },
  { label: 'Surat', path: '/surat', perm: ['letters_in:read', 'letters_out:read'], bottom: true, sidebar: true },
  { label: 'Dokumen', path: '/dokumen', perm: 'documents:read', bottom: true, sidebar: true },
  { label: 'Jadwal', path: '/jadwal', perm: 'schedule:read', masjid: true, bottom: true, sidebar: true },
  { label: 'Lainnya', path: '/lainnya', bottom: true },
  { label: 'Struktur', path: '/organisasi/struktur', perm: 'structure:read', sidebar: true, more: true },
  { label: 'Periode', path: '/organisasi/periode', perm: 'structure:read', sidebar: true, more: true },
  { label: 'Anggota', path: '/organisasi/anggota', perm: 'members:read', sidebar: true, more: true },
  { label: 'Kajian', path: '/jadwal/kajian', perm: 'kajian:read', masjid: true, sidebar: true, more: true },
  { label: 'Kas', path: '/kas', perm: 'kas:read', masjid: true, sidebar: true, more: true },
  { label: 'Donatur', path: '/donatur', perm: 'donors:read', masjid: true, sidebar: true, more: true },
  { label: 'Donasi', path: '/donasi', perm: 'donors:read', masjid: true, sidebar: true, more: true },
  { label: 'Notifikasi', path: '/notifikasi', sidebar: true, more: true },
  { label: 'Audit', path: '/audit', perm: 'audit:read', sidebar: true, more: true },
  { label: 'Profil', path: '/profil', more: true },
  { label: 'Profil Organisasi', path: '/pengaturan/profil', perm: 'org:write', sidebar: true, more: true },
  { label: 'Kop Surat', path: '/pengaturan/kop', perm: 'org:write', sidebar: true, more: true },
  { label: 'Penomoran Surat', path: '/pengaturan/penomoran', perm: 'org:write', sidebar: true, more: true },
  { label: 'Modul', path: '/pengaturan/modul', perm: 'org:write', sidebar: true, more: true },
  { label: 'Pengguna', path: '/pengaturan/pengguna', perm: 'users:manage', sidebar: true, more: true },
  { label: 'Situs Publik', path: '/pengaturan/situs', perm: 'pages:write', sidebar: true, more: true },
]

export const visibleFor = (role: Role, where: 'bottom' | 'sidebar' | 'more', masjidOn = true) =>
  MENU.filter((m) => m[where] && (!m.perm || can(role, m.perm)) && (!m.masjid || masjidOn)).map((m) => m.label)

/** Rute top-level (OVERVIEW §4) yang dapat dibuka per role, untuk uji layout & 403. */
export const ROUTES: { path: string; perm?: string | string[] }[] = [
  { path: '/' },
  { path: '/surat/masuk', perm: 'letters_in:read' },
  { path: '/surat/keluar', perm: 'letters_out:read' },
  { path: '/surat/keluar/baru', perm: 'letters_out:write' },
  { path: '/dokumen', perm: 'documents:read' },
  { path: '/dokumen/baru', perm: 'documents:write' },
  { path: '/jadwal', perm: 'schedule:read' },
  { path: '/jadwal/kajian', perm: 'kajian:read' },
  { path: '/lainnya' },
  { path: '/organisasi/struktur', perm: 'structure:read' },
  { path: '/organisasi/periode', perm: 'structure:read' },
  { path: '/organisasi/anggota', perm: 'members:read' },
  { path: '/kas', perm: 'kas:read' },
  { path: '/kas/laporan', perm: 'kas:report' },
  { path: '/donatur', perm: 'donors:read' },
  { path: '/donasi', perm: 'donors:read' },
  { path: '/pengaturan/profil', perm: 'org:write' },
  { path: '/pengaturan/kop', perm: 'org:write' },
  { path: '/pengaturan/penomoran', perm: 'org:write' },
  { path: '/pengaturan/modul', perm: 'org:write' },
  { path: '/pengaturan/pengguna', perm: 'users:manage' },
  { path: '/pengaturan/situs', perm: 'pages:write' },
  { path: '/profil' },
  { path: '/notifikasi' },
  { path: '/audit', perm: 'audit:read' },
]
