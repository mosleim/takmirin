import { screen, waitFor } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { meFor, server } from '@/test/server'
import { renderWithProviders } from '@/test/render'
import { AccessBanner } from './AccessBanner'

const PAY = 'https://takmirin.test/bayar?alamat=al-hikmah'

function mockAccess(level: string, until: string | null = null, payUrl = PAY) {
  const me = meFor('anggota')
  server.use(
    http.get('/api/v1/auth/me', () =>
      HttpResponse.json({ data: { ...me.data, access: { level, until, pay_url: payUrl } } }),
    ),
  )
}

describe('AccessBanner', () => {
  it('warning: tanggal hanya baca dan tautan perpanjang', async () => {
    mockAccess('warning', '2027-01-10T00:00:00+07:00')
    renderWithProviders(<AccessBanner />)
    expect(await screen.findByRole('status')).toHaveTextContent('menjadi hanya baca pada 10 Januari 2027')
    expect(screen.getByRole('link', { name: 'Perpanjang' })).toHaveAttribute('href', PAY)
  })
  it('readonly: menjelaskan bahwa data tidak bisa diubah; tanpa pay_url tanpa tautan', async () => {
    mockAccess('readonly', null, '')
    renderWithProviders(<AccessBanner />)
    expect(await screen.findByRole('status')).toHaveTextContent('tidak bisa diubah')
    expect(screen.queryByRole('link')).toBeNull()
  })
  it('full: tidak tampil', async () => {
    mockAccess('full')
    const { container, client } = renderWithProviders(<AccessBanner />)
    await waitFor(() => expect(client.isFetching()).toBe(0))
    expect(container).toBeEmptyDOMElement()
  })
})
