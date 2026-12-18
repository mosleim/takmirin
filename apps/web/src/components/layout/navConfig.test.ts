import { describe, expect, it } from 'vitest'
import { ROLE_PERMISSIONS } from '@/lib/permissions'
import type { ModuleKey, Permission, Role } from '@/lib/permissions'
import { navConfig, visibleNav } from './navConfig'
import type { NavPlacement } from './navConfig'

const ROLES = Object.keys(ROLE_PERMISSIONS) as Role[]

function keysFor(role: Role, modules: ModuleKey[], placement: NavPlacement): string[] {
  const granted = ROLE_PERMISSIONS[role]
  return visibleNav(navConfig, {
    can: (p: Permission | Permission[]) =>
      (Array.isArray(p) ? p : [p]).some((x) => granted.includes(x)),
    moduleEnabled: (k) => modules.includes(k),
  })
    .filter((i) => i.placement.includes(placement))
    .map((i) => i.key)
}

// Tabel harapan ditulis tangan dari matriks OVERVIEW §7 (bukan diturunkan dari kode): siapa yang melihat apa.
const ALL: Role[] = ['super_admin', 'ketua', 'sekretaris', 'bendahara', 'anggota']
const BOTTOM: Record<string, Role[]> = {
  home: ALL,
  surat: ['super_admin', 'ketua', 'sekretaris', 'bendahara'], // letters_in:read ATAU letters_out:read
  dokumen: ['super_admin', 'ketua', 'sekretaris', 'bendahara'],
  jadwal: ALL, // + modul masjid
  lainnya: ALL,
}
const MORE: Record<string, { roles: Role[]; masjid?: boolean }> = {
  struktur: { roles: ALL },
  periode: { roles: ALL },
  anggota: { roles: ALL },
  kajian: { roles: ALL, masjid: true },
  kas: { roles: ['super_admin', 'ketua', 'bendahara'], masjid: true },
  donatur: { roles: ['super_admin', 'ketua', 'bendahara'], masjid: true },
  donasi: { roles: ['super_admin', 'ketua', 'bendahara'], masjid: true },
  notifikasi: { roles: ALL },
  audit: { roles: ['super_admin', 'ketua'] },
  profil: { roles: ALL },
  'pengaturan-profil': { roles: ['super_admin'] },
  'pengaturan-kop': { roles: ['super_admin'] },
  'pengaturan-penomoran': { roles: ['super_admin'] },
  'pengaturan-modul': { roles: ['super_admin'] },
  'pengaturan-pengguna': { roles: ['super_admin'] },
  'pengaturan-situs': { roles: ['super_admin', 'ketua', 'sekretaris'] },
}

describe('navConfig terfilter per role & modul', () => {
  for (const role of ROLES) {
    for (const masjid of [true, false]) {
      const modules: ModuleKey[] = masjid ? ['masjid'] : []
      it(`BottomNav ${role}, masjid ${masjid ? 'ON' : 'OFF'}`, () => {
        const expected = Object.entries(BOTTOM)
          .filter(([key, roles]) => roles.includes(role) && (key !== 'jadwal' || masjid))
          .map(([key]) => key)
        expect(keysFor(role, modules, 'bottom')).toEqual(expected)
      })
      it(`menu Lainnya ${role}, masjid ${masjid ? 'ON' : 'OFF'}`, () => {
        const expected = Object.entries(MORE)
          .filter(([, v]) => v.roles.includes(role) && (!v.masjid || masjid))
          .map(([key]) => key)
        expect(keysFor(role, modules, 'more').sort()).toEqual(expected.sort())
      })
    }
  }
  it('BottomNav 4 item saat masjid OFF, 5 saat ON (super_admin)', () => {
    expect(keysFor('super_admin', [], 'bottom')).toHaveLength(4)
    expect(keysFor('super_admin', ['masjid'], 'bottom')).toHaveLength(5)
  })
  it('Surat tampil hanya dengan letters_in:read atau letters_out:read', () => {
    const surat = navConfig.find((i) => i.key === 'surat')!
    const show = (perms: Permission[]) =>
      visibleNav([surat], {
        can: (p) => (Array.isArray(p) ? p : [p]).some((x) => perms.includes(x)),
        moduleEnabled: () => true,
      }).length
    expect(show(['letters_in:read'])).toBe(1)
    expect(show(['letters_out:read'])).toBe(1)
    expect(show(['documents:read'])).toBe(0)
  })
})
