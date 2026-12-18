import { beforeEach, describe, expect, it } from 'vitest'
import type { LoaderFunctionArgs } from 'react-router'
import { mockAnonymous, mockMe } from '@/test/server'
import { queryClient, requireAuth, requireModule, requirePermission, safeNext } from './guards'

const args = (path: string) =>
  ({ request: new Request(`http://localhost${path}`) }) as unknown as LoaderFunctionArgs

async function redirectOf(p: Promise<unknown>): Promise<string> {
  try {
    await p
  } catch (e) {
    const res = e as Response
    expect(res.status).toBe(302)
    return res.headers.get('Location') ?? ''
  }
  throw new Error('loader tidak melempar redirect')
}

beforeEach(() => queryClient.clear())

describe('requireAuth', () => {
  it('401 -> /login?next=<path+query>', async () => {
    mockAnonymous()
    expect(await redirectOf(requireAuth(args('/surat/masuk?page=2')))).toBe(
      '/login?next=%2Fsurat%2Fmasuk%3Fpage%3D2',
    )
  })
  it('sesi valid -> mengembalikan me', async () => {
    mockMe('sekretaris')
    const me = await requireAuth(args('/'))
    expect(me.user.role).toBe('sekretaris')
  })
})

describe('requirePermission', () => {
  it('izin ada -> lolos', async () => {
    mockMe('bendahara')
    await expect(requirePermission('kas:read')(args('/kas'))).resolves.toBeTruthy()
  })
  it('izin tidak ada -> /403', async () => {
    mockMe('anggota')
    expect(await redirectOf(requirePermission('kas:read')(args('/kas')))).toBe('/403')
  })
  it('semua izin yang diminta wajib ada', async () => {
    mockMe('bendahara')
    expect(await redirectOf(requirePermission('kas:read', 'users:manage')(args('/x')))).toBe('/403')
  })
  it('tanpa sesi -> /login', async () => {
    mockAnonymous()
    expect(await redirectOf(requirePermission('kas:read')(args('/kas')))).toBe('/login?next=%2Fkas')
  })
})

describe('requireModule', () => {
  it('modul ON -> lolos', async () => {
    mockMe('anggota', ['masjid'])
    await expect(requireModule('masjid')(args('/jadwal'))).resolves.toBeTruthy()
  })
  it('modul OFF -> /404', async () => {
    mockMe('anggota', [])
    expect(await redirectOf(requireModule('masjid')(args('/jadwal')))).toBe('/404')
  })
})

describe('safeNext', () => {
  it('hanya path internal', () => {
    expect(safeNext('/surat')).toBe('/surat')
    expect(safeNext('//evil.com')).toBe('/')
    expect(safeNext('https://evil.com')).toBe('/')
    expect(safeNext(null)).toBe('/')
  })
})
