import { act, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Inbox } from 'lucide-react'
import { ApiError } from '@/lib/api-mutator'
import {
  Avatar, Badge, BottomSheet, Button, Card, Checkbox, ConfirmDialog, DataList, DateInput, DateTimeInput,
  Dialog, EmptyState, ErrorState, FileDropzone, FilterChips, Input, MoneyInput, PageHeader, Pagination,
  SearchInput, Select, Skeleton, Spinner, StickyActionBar, Switch, Tabs, Textarea,
} from './index'

function mockMedia(matches: boolean) {
  vi.stubGlobal('matchMedia', (q: string) => ({
    matches,
    media: q,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }))
}
afterEach(() => vi.unstubAllGlobals())

describe('ui kit', () => {
  it('Button: varian, loading menonaktifkan', () => {
    const { rerender } = render(<Button>Simpan</Button>)
    expect(screen.getByRole('button', { name: 'Simpan' })).toBeEnabled()
    rerender(<Button loading>Simpan</Button>)
    expect(screen.getByRole('button', { name: /Simpan/ })).toBeDisabled()
  })
  it('Input/Textarea/Select/DateInput/DateTimeInput', () => {
    render(
      <>
        <Input aria-label="a" />
        <Textarea aria-label="b" />
        <Select aria-label="c"><option>x</option></Select>
        <DateInput aria-label="d" />
        <DateTimeInput aria-label="e" />
      </>,
    )
    expect(screen.getByLabelText('d')).toHaveAttribute('type', 'date')
    expect(screen.getByLabelText('e')).toHaveAttribute('type', 'datetime-local')
    expect(screen.getByLabelText('c')).toBeInTheDocument()
  })
  it('Checkbox & Switch', async () => {
    const onChange = vi.fn()
    render(<><Checkbox label="Setuju" /><Switch checked={false} onChange={onChange} label="Aktif" /></>)
    await userEvent.click(screen.getByLabelText('Setuju'))
    await userEvent.click(screen.getByRole('switch', { name: 'Aktif' }))
    expect(onChange).toHaveBeenCalledWith(true)
  })
  it('Badge, Card, Skeleton, Spinner, Avatar, PageHeader', () => {
    render(
      <>
        <Badge tone="success">Terbit</Badge>
        <Card>isi</Card>
        <Skeleton data-testid="sk" />
        <Spinner />
        <Avatar name="Ahmad Fauzi" />
        <PageHeader title="Surat" actions={<button>Baru</button>} />
      </>,
    )
    expect(screen.getByText('Terbit')).toBeInTheDocument()
    expect(screen.getByRole('status')).toBeInTheDocument()
    expect(screen.getByRole('img', { name: 'Ahmad Fauzi' })).toHaveTextContent('AF')
    expect(screen.getByRole('heading', { name: 'Surat' })).toBeInTheDocument()
  })
  it('EmptyState & ErrorState (pesan ApiError + coba lagi)', async () => {
    const retry = vi.fn()
    render(
      <>
        <EmptyState title="Belum ada surat" icon={Inbox} />
        <ErrorState error={new ApiError({ status: 409, detail: 'Data bentrok' })} onRetry={retry} />
      </>,
    )
    expect(screen.getByText('Belum ada surat')).toBeInTheDocument()
    expect(screen.getByText('Data bentrok')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Coba lagi' }))
    expect(retry).toHaveBeenCalled()
  })
  it('Dialog menampilkan judul saat open dan menutup lewat tombol', async () => {
    const onClose = vi.fn()
    const { rerender } = render(<Dialog open={false} onClose={onClose} title="Judul">isi</Dialog>)
    expect(screen.queryByText('isi')).toBeNull()
    rerender(<Dialog open onClose={onClose} title="Judul">isi</Dialog>)
    expect(screen.getByText('isi')).toBeInTheDocument()
    fireEvent.click(screen.getByLabelText('Tutup'))
    expect(onClose).toHaveBeenCalled()
  })
  it('BottomSheet: sheet di mobile, dialog tengah di md', () => {
    mockMedia(false)
    const { unmount } = render(<BottomSheet open onClose={() => undefined} title="Pilih">x</BottomSheet>)
    expect(document.querySelector('dialog')?.className).toContain('dlg-sheet')
    unmount()
    mockMedia(true)
    render(<BottomSheet open onClose={() => undefined} title="Pilih">x</BottomSheet>)
    expect(document.querySelector('dialog')?.className).toContain('dlg-center')
  })
  it('ConfirmDialog', async () => {
    const ok = vi.fn()
    render(<ConfirmDialog open title="Hapus?" description="Tidak bisa dibatalkan" onConfirm={ok} onCancel={() => undefined} />)
    await userEvent.click(screen.getByRole('button', { name: 'Ya, lanjutkan' }))
    expect(ok).toHaveBeenCalled()
  })
  it('Tabs terkendali lewat props', async () => {
    function T() {
      const [v, setV] = useState('a')
      return <Tabs items={[{ value: 'a', label: 'Masuk' }, { value: 'b', label: 'Keluar' }]} value={v} onChange={setV} />
    }
    render(<T />)
    expect(screen.getByRole('tab', { name: 'Masuk' })).toHaveAttribute('aria-selected', 'true')
    await userEvent.click(screen.getByRole('tab', { name: 'Keluar' }))
    expect(screen.getByRole('tab', { name: 'Keluar' })).toHaveAttribute('aria-selected', 'true')
  })
  it('Pagination terkendali lewat props', async () => {
    const onPage = vi.fn()
    render(<Pagination page={2} limit={10} total={35} onPageChange={onPage} />)
    expect(screen.getByText('11-20 dari 35')).toBeInTheDocument()
    await userEvent.click(screen.getByLabelText('Halaman berikutnya'))
    expect(onPage).toHaveBeenCalledWith(3)
  })
  it('SearchInput: debounce 300 ms', () => {
    vi.useFakeTimers()
    const onChange = vi.fn()
    render(<SearchInput onChange={onChange} />)
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'kajian' } })
    act(() => void vi.advanceTimersByTime(299))
    expect(onChange).not.toHaveBeenCalled()
    act(() => void vi.advanceTimersByTime(2))
    expect(onChange).toHaveBeenCalledWith('kajian')
    vi.useRealTimers()
  })
  it('FilterChips', async () => {
    const onChange = vi.fn()
    render(<FilterChips options={[{ value: 'baru', label: 'Baru' }]} value="" onChange={onChange} />)
    await userEvent.click(screen.getByRole('button', { name: 'Baru' }))
    expect(onChange).toHaveBeenCalledWith('baru')
  })
  const rows = [{ id: '1', judul: 'Undangan Rapat' }]
  const list = (
    <DataList
      items={rows}
      rowKey={(r) => r.id}
      columns={[{ key: 'judul', header: 'Judul', render: (r) => r.judul }]}
      renderCard={(r) => <div data-testid="kartu">{r.judul}</div>}
    />
  )
  it('DataList: kartu di 360 px', () => {
    mockMedia(false)
    render(list)
    expect(screen.getByTestId('kartu')).toBeInTheDocument()
    expect(screen.queryByRole('table')).toBeNull()
  })
  it('DataList: tabel di 1024 px', () => {
    mockMedia(true)
    render(list)
    expect(screen.getByRole('table')).toBeInTheDocument()
    expect(screen.queryByTestId('kartu')).toBeNull()
  })
  it('DataList: empat keadaan', () => {
    mockMedia(false)
    const base = { columns: [], renderCard: () => null, rowKey: () => 'x' }
    const { rerender } = render(<DataList {...base} items={[]} isLoading />)
    expect(screen.getByLabelText('Memuat daftar')).toBeInTheDocument()
    rerender(<DataList {...base} items={[]} error={new Error('x')} />)
    expect(screen.getByRole('alert')).toBeInTheDocument()
    rerender(<DataList {...base} items={[]} empty={<p>Kosong</p>} />)
    expect(screen.getByText('Kosong')).toBeInTheDocument()
  })
  it('MoneyInput memformat ribuan dan mengembalikan bilangan bulat', () => {
    const onChange = vi.fn()
    render(<MoneyInput aria-label="Nominal" value={1250000} onChange={onChange} />)
    const el = screen.getByLabelText('Nominal')
    expect(el).toHaveValue('1.250.000')
    expect(el).toHaveAttribute('inputmode', 'numeric')
    fireEvent.change(el, { target: { value: '2.500.000' } })
    expect(onChange).toHaveBeenCalledWith(2500000)
    // Rupiah bulat: bagian desimal (setelah koma) dibuang, tidak digabung menjadi 125.000.050
    fireEvent.change(el, { target: { value: '1.250.000,50' } })
    expect(onChange).toHaveBeenLastCalledWith(1250000)
  })
  it('FileDropzone menolak berkas melebihi batas', () => {
    const onChange = vi.fn()
    render(<FileDropzone onChange={onChange} maxSize={10} />)
    const input = document.querySelector('input[type=file]') as HTMLInputElement
    fireEvent.change(input, { target: { files: [new File(['x'.repeat(50)], 'a.pdf')] } })
    expect(screen.getByRole('alert')).toHaveTextContent('maksimal')
    expect(onChange).not.toHaveBeenCalled()
  })
  it('StickyActionBar', () => {
    render(<StickyActionBar><button>Simpan</button></StickyActionBar>)
    expect(screen.getByRole('button', { name: 'Simpan' })).toBeInTheDocument()
  })
})
