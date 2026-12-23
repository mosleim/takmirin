import { render, screen } from '@testing-library/react'
import { App } from '../App'
import { config } from '../config'
import { HomePage } from './HomePage'

afterEach(() => {
  config.repoUrl = ''
})

it('rute / menampilkan perkenalan, fitur, dan formulir daftar', () => {
  render(<App />)
  expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument()
  for (const name of ['Surat masuk dan keluar', 'Dokumen dan tanda tangan', 'Struktur dan anggota', 'Situs publik', 'Modul masjid']) {
    expect(screen.getByRole('heading', { name })).toBeInTheDocument()
  }
  expect(screen.getByLabelText('Nama organisasi')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Daftar' })).toBeInTheDocument()
  expect(screen.getByText('Data pendaftaran hanya dipakai untuk membuat akun.')).toBeInTheDocument()
})

it('mencantumkan harga berlangganan', () => {
  render(<HomePage />)
  expect(screen.getByText('Rp30.000')).toBeInTheDocument()
  expect(screen.getByText(/per bulan per organisasi/)).toBeInTheDocument()
})

it('tautan pasang sendiri menuju VITE_REPO_URL', () => {
  config.repoUrl = 'https://git.example.test/takmirin'
  render(<HomePage />)
  expect(screen.getByRole('link', { name: 'Pasang di server sendiri' })).toHaveAttribute(
    'href',
    'https://git.example.test/takmirin',
  )
})

it('tanpa VITE_REPO_URL tautan tidak tampil', () => {
  render(<HomePage />)
  expect(screen.queryByRole('link', { name: 'Pasang di server sendiri' })).not.toBeInTheDocument()
})
