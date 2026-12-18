import { act } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { useSearchParams } from 'react-router'
import { renderHookWithProviders } from '@/test/render'
import { useListParams } from './useListParams'

function useBoth() {
  const [params, setParams] = useListParams({ status: 'all' })
  const [sp] = useSearchParams()
  return { params, setParams, search: sp.toString() }
}

describe('useListParams', () => {
  it('membaca default dan nilai dari URL', () => {
    const { result } = renderHookWithProviders(useBoth, { route: '/x?page=3&q=abc&status=baru' })
    expect(result.current.params).toMatchObject({
      page: 3,
      limit: 20,
      q: 'abc',
      status: 'baru',
      sort: '',
    })
  })
  it('mengubah filter/q mereset page; nilai default tidak ditulis ke URL', () => {
    const { result } = renderHookWithProviders(useBoth, { route: '/x?page=4' })
    act(() => result.current.setParams({ q: 'surat' }))
    expect(result.current.params.page).toBe(1)
    expect(result.current.search).toBe('q=surat')
    act(() => result.current.setParams({ page: 2 }))
    expect(result.current.search).toBe('q=surat&page=2')
    act(() => result.current.setParams({ page: 5, status: 'selesai' })) // page eksplisit dihormati
    expect(result.current.params).toMatchObject({ page: 5, status: 'selesai', q: 'surat' })
    act(() => result.current.setParams({ status: 'all' }))
    expect(result.current.search).toBe('q=surat')
  })
})
