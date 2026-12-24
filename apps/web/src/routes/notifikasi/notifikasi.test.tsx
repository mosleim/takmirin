import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { meFor, server } from '@/test/server'
import { renderWithProviders } from '@/test/render'
import { Component } from './pages/notifikasi'

const item = {
  id: 'n-1',
  type: 'system',
  title: 'Pengingat jadwal',
  body: 'Besok',
  link: null,
  read_at: null,
  created_at: '2026-01-01T00:00:00Z',
}

describe('halaman notifikasi saat hanya baca', () => {
  it('membuka notifikasi tidak mengirim tanda dibaca, dan tombol tandai semua disembunyikan', async () => {
    const me = meFor('anggota')
    let marked = 0
    server.use(
      http.get('/api/v1/auth/me', () =>
        HttpResponse.json({ data: { ...me.data, access: { level: 'readonly', until: null, pay_url: '' } } }),
      ),
      http.get('/api/v1/notifications', () =>
        HttpResponse.json({ data: [item], meta: { page: 1, limit: 20, total: 1 } }),
      ),
      http.post('/api/v1/notifications/:id/read', () => {
        marked++
        return new HttpResponse(null, { status: 204 })
      }),
    )
    const { client } = renderWithProviders(<Component />)
    await userEvent.click(await screen.findByText('Pengingat jadwal'))
    await waitFor(() => expect(client.isMutating()).toBe(0))
    expect(marked).toBe(0)
    expect(screen.queryByRole('button', { name: /Tandai semua/ })).toBeNull()
  })
})
