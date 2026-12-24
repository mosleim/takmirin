import { screen } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it } from 'vitest'
import { queryClient } from '@/lib/guards'
import { renderRoutes } from '@/test/render'
import { server } from '@/test/server'
import { appRoutes } from '../index'

beforeEach(() => queryClient.clear())

// Server menjawab semua permintaan organisasi nonaktif dengan 403 ORG_BLOCKED (middleware orgaccess).
const blocked = () => HttpResponse.json({ code: 'ORG_BLOCKED', status: 403, title: 'x' }, { status: 403 })

describe('organisasi nonaktif, tabel rute aplikasi', () => {
  it.each(['/', '/jadwal', '/kas'])('%s menampilkan pemberitahuan nonaktif', async (route) => {
    server.use(http.all('/api/v1/*', blocked))
    renderRoutes(appRoutes, { route })
    expect(await screen.findByRole('heading', { name: 'Organisasi dinonaktifkan' }, { timeout: 4000 })).toBeInTheDocument()
    expect(screen.queryByText('500')).toBeNull()
  })
})
