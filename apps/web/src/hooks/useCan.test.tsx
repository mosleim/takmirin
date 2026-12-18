import { waitFor } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { mockMe } from '@/test/server'
import { renderHookWithProviders } from '@/test/render'
import { useCan } from './useCan'
import { useModuleEnabled } from './useModules'

describe('useCan / useModuleEnabled', () => {
  it('false sebelum sesi termuat, lalu mengikuti permission', async () => {
    mockMe('bendahara')
    const { result } = renderHookWithProviders(() => ({
      kas: useCan('kas:write'),
      users: useCan('users:manage'),
      any: useCan(['letters_in:write', 'kas:read']),
      none: useCan(['letters_in:write', 'users:manage']),
      masjid: useModuleEnabled('masjid'),
    }))
    expect(result.current).toEqual({
      kas: false,
      users: false,
      any: false,
      none: false,
      masjid: false,
    })
    await waitFor(() => expect(result.current.kas).toBe(true))
    expect(result.current).toEqual({
      kas: true,
      users: false,
      any: true,
      none: false,
      masjid: true,
    })
  })
  it('modul OFF', async () => {
    mockMe('anggota', [])
    const { result } = renderHookWithProviders(() => ({
      can: useCan('org:read'),
      masjid: useModuleEnabled('masjid'),
    }))
    await waitFor(() => expect(result.current.can).toBe(true))
    expect(result.current.masjid).toBe(false)
  })
})
