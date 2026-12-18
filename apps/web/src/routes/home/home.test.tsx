import { screen, waitFor } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { mockMe, server } from '@/test/server'
import { renderWithProviders } from '@/test/render'
import type { ModuleKey, Role } from '@/lib/permissions'
import { Component as HomePage } from './HomePage'

const SCHEDULE = { id: 's1', starts_at: '2026-12-18T04:45:00Z', kind: 'khatib', prayer: 'jumat', assignee_name: 'Ust. Ahmad' }
const KAJIAN = { id: 'k1', title: 'Tafsir Al-Baqarah', speaker_name: 'Ust. Salim', starts_at: '2026-12-19T11:00:00Z' }
const ACT = { id: 'a1', actor_name: 'Siti Aminah', action: 'create', entity_type: 'letter_in', summary: 'Surat 001/UM', created_at: '2026-12-17T03:00:00Z' }

function setup(role: Role, dash: unknown, modules?: ModuleKey[]) {
  mockMe(role, modules)
  server.use(http.get('/api/v1/dashboard', () => HttpResponse.json({ data: dash })))
  return renderWithProviders(<HomePage />)
}

describe('Beranda', () => {
  it('skeleton saat memuat', async () => {
    mockMe('super_admin')
    server.use(http.get('/api/v1/dashboard', () => new Promise(() => undefined)))
    renderWithProviders(<HomePage />)
    expect(await screen.findByRole('status', { name: 'Memuat beranda' })).toBeInTheDocument()
  })

  it('admin: semua blok, saldo rupiah, tautan kartu tindakan benar', async () => {
    setup('super_admin', {
      letters_in_new: 3, letters_out_pending_review: 2, my_pending_signatures: 1, my_pending_dispositions: 4,
      upcoming_schedules: [SCHEDULE], upcoming_kajian: [KAJIAN], cash_balance: 1250000, recent_activity: [ACT],
    })
    expect(await screen.findByTestId('home-cash-balance')).toHaveTextContent('Rp 1.250.000')
    const href = (name: RegExp) => screen.getByRole('link', { name }).getAttribute('href')
    expect(href(/Disposisi menunggu/)).toBe('/surat/masuk?tab=disposisi')
    expect(href(/menunggu tanda tangan/)).toBe('/dokumen?tab=perlu')
    expect(href(/menunggu review/)).toBe('/surat/keluar?status=review')
    expect(href(/Surat masuk baru/)).toBe('/surat/masuk?status=baru')
    expect(screen.getByRole('link', { name: /Tafsir Al-Baqarah/ })).toHaveAttribute('href', '/jadwal/kajian/k1')
    expect(screen.getByText('Jumat · Ust. Ahmad', { exact: false })).toBeInTheDocument()
    expect(screen.getByText('Aktivitas terbaru')).toBeInTheDocument()
    // pintasan sesuai izin
    expect(screen.getByRole('link', { name: 'Surat baru' })).toHaveAttribute('href', '/surat/keluar/baru')
    expect(screen.getByRole('link', { name: 'Unggah dokumen' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Catat kas' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Absensi kajian' })).toBeInTheDocument()
  })

  it('anggota: hanya blok yang ada; tanpa saldo, tanpa pintasan tulis', async () => {
    setup('anggota', { my_pending_dispositions: 0, upcoming_schedules: [], upcoming_kajian: [KAJIAN] })
    expect(await screen.findByText('Kajian mendatang')).toBeInTheDocument()
    expect(screen.getByText(/Belum ada jadwal imam/)).toBeInTheDocument()
    expect(screen.getByText(/Semua beres/)).toBeInTheDocument()
    expect(screen.queryByTestId('home-cash-balance')).not.toBeInTheDocument()
    expect(screen.queryByText('Aktivitas terbaru')).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Surat baru' })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Catat kas' })).not.toBeInTheDocument()
  })

  it('bendahara: saldo tampil, pintasan Catat kas, surat keluar baru tidak', async () => {
    setup('bendahara', { my_pending_dispositions: 0, cash_balance: 500000, upcoming_schedules: [], upcoming_kajian: [] })
    expect(await screen.findByTestId('home-cash-balance')).toHaveTextContent('Rp 500.000')
    expect(screen.getByRole('link', { name: 'Catat kas' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Absensi kajian' })).not.toBeInTheDocument()
  })

  it('modul masjid OFF: tanpa kartu masjid dan pintasan masjid', async () => {
    setup('super_admin', { letters_in_new: 1, my_pending_dispositions: 0, recent_activity: [] }, [])
    expect(await screen.findByText('Aktivitas terbaru')).toBeInTheDocument()
    expect(screen.queryByText('Jadwal terdekat')).not.toBeInTheDocument()
    expect(screen.queryByText('Saldo kas')).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Catat kas' })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Unggah dokumen' })).toBeInTheDocument()
  })

  it('galat: ErrorState dengan coba lagi', async () => {
    mockMe('super_admin')
    server.use(http.get('/api/v1/dashboard', () => HttpResponse.json({ type: 'about:blank', title: 'x', status: 500, code: 'INTERNAL' }, { status: 500 })))
    renderWithProviders(<HomePage />)
    await waitFor(() => expect(screen.getByRole('button', { name: 'Coba lagi' })).toBeInTheDocument())
  })
})
