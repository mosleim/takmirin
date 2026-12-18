import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { ALL_PERMISSIONS, ROLE_PERMISSIONS, roleCan } from './permissions'

// Paritas dengan backend: matrix.go di-parse sederhana lalu dibandingkan PENUH (role -> himpunan permission).
const go = readFileSync(resolve(process.cwd(), '../api/internal/platform/rbac/matrix.go'), 'utf8')
const quoted = (s: string) => [...s.matchAll(/"([^"]+)"/g)].map((m) => m[1])
const block = (re: RegExp) => {
  const m = go.match(re)
  if (!m) throw new Error(`pola tidak ditemukan di matrix.go: ${re}`)
  return quoted(m[1])
}

const goAll = block(/var AllPermissions = \[\]string\{([\s\S]*?)\n\}/)
const goKetuaExcluded = block(/var ketuaExcluded = map\[string\]bool\{([^}]*)\}/)
const goSet = (role: string) => block(new RegExp(`${role}: set\\(([^)]*)\\)`))

const goMatrix: Record<string, string[]> = {
  super_admin: goAll,
  ketua: goAll.filter((p) => !goKetuaExcluded.includes(p)),
  sekretaris: goSet('Sekretaris'),
  bendahara: goSet('Bendahara'),
  anggota: goSet('Anggota'),
}

describe('permissions.ts == matrix.go', () => {
  it('daftar semua permission sama (urutan juga)', () => {
    expect([...ALL_PERMISSIONS]).toEqual(goAll)
  })
  it('himpunan role sama persis', () => {
    expect(Object.keys(ROLE_PERMISSIONS).sort()).toEqual(Object.keys(goMatrix).sort())
  })
  for (const role of Object.keys(goMatrix)) {
    it(`role ${role}: peta permission identik`, () => {
      const web = [...ROLE_PERMISSIONS[role as keyof typeof ROLE_PERMISSIONS]]
      expect(new Set(web).size).toBe(web.length)
      expect([...web].sort()).toEqual([...goMatrix[role]].sort())
    })
  }
  it('roleCan konsisten', () => {
    expect(roleCan('ketua', 'users:manage')).toBe(false)
    expect(roleCan('super_admin', 'kas:write')).toBe(true)
  })
})
