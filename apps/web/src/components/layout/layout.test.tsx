import { screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { mockMe } from '@/test/server'
import { renderRoutes, renderWithProviders } from '@/test/render'
import { AppLayout } from './AppLayout'
import { BottomNav } from './BottomNav'
import { OfflineBanner } from './OfflineBanner'
import { Sidebar } from './Sidebar'
import { TopBar } from './TopBar'
import { UpdateToast } from './UpdateToast'
import { activeBottomKey } from './navActive'
import { navConfig } from './navConfig'

vi.mock('@/hooks/usePwaUpdate', () => ({ usePwaUpdate: vi.fn() }))
afterEach(() => vi.unstubAllGlobals())

const bottom = (masjid: boolean) =>
  navConfig.filter((i) => i.placement.includes('bottom') && (masjid || i.key !== 'jadwal'))

describe('layout', () => {
  it('BottomNav: 5 item (masjid ON) dan 4 item (OFF), badge, item aktif', () => {
    const { unmount } = renderWithProviders(<BottomNav items={bottom(true)} badges={{ surat: 3 }} />, { route: '/surat/masuk' })
    expect(screen.getAllByRole('link')).toHaveLength(5)
    expect(screen.getByText('3')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Surat/ })).toHaveAttribute('aria-current', 'page')
    unmount()
    renderWithProviders(<BottomNav items={bottom(false)} />)
    expect(screen.getAllByRole('link')).toHaveLength(4)
  })
  it('activeBottomKey: halaman lain jatuh ke Lainnya', () => {
    expect(activeBottomKey('/kas', bottom(true))).toBe('lainnya')
    expect(activeBottomKey('/', bottom(true))).toBe('home')
  })
  it('Sidebar menampilkan menu', () => {
    renderWithProviders(<Sidebar items={navConfig.filter((i) => i.placement.includes('sidebar'))} orgName="Masjid Al-Hikmah" />)
    expect(screen.getByRole('link', { name: /Beranda/ })).toBeInTheDocument()
    expect(screen.getByText('Masjid Al-Hikmah')).toBeInTheDocument()
  })
  it('TopBar: lonceng dengan badge dan menu profil', () => {
    renderWithProviders(<TopBar title="Surat" userName="Ahmad Fauzi" notificationCount={4} onLogout={() => undefined} />)
    expect(screen.getByRole('link', { name: /4 belum dibaca/ })).toHaveAttribute('href', '/notifikasi')
    expect(screen.getByRole('button', { name: 'Menu profil' })).toBeInTheDocument()
  })
  it('OfflineBanner tampil saat offline', () => {
    vi.stubGlobal('navigator', { ...navigator, onLine: false })
    renderWithProviders(<OfflineBanner />)
    expect(screen.getByRole('status')).toHaveTextContent('offline')
  })
  it('UpdateToast tidak merender DOM', () => {
    const { container } = renderWithProviders(<UpdateToast />)
    expect(container).toBeEmptyDOMElement()
  })
  it('AppLayout: BottomNav + Sidebar sesuai role & modul', async () => {
    mockMe('anggota', [])
    renderRoutes([{ element: <AppLayout />, children: [{ path: '/', element: <p>isi</p> }] }])
    await waitFor(() => expect(screen.getByText('isi')).toBeInTheDocument())
    await waitFor(() => expect(screen.getAllByRole('navigation', { name: 'Navigasi utama' })).toHaveLength(1))
    const nav = screen.getByRole('navigation', { name: 'Navigasi utama' })
    expect(nav.querySelectorAll('a')).toHaveLength(2) // anggota: Beranda + Lainnya (tanpa Surat/Dokumen/Jadwal)
  })
})
