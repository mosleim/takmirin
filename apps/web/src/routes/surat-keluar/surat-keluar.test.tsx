import { useState } from 'react'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { RichTextEditor } from '@/components/surat-keluar/RichTextEditor'
import { LetterStatusStepper } from '@/components/surat-keluar/LetterStatusStepper'
import { SuratTabs } from '@/components/surat/SuratTabs'
import { queryClient } from '@/lib/guards'
import { renderRoutes, renderWithProviders } from '@/test/render'
import { meFor, mockMe, server } from '@/test/server'
import { routes } from './routes'

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }))
vi.mock('sonner', () => ({ toast }))

// jsdom tidak punya geometri; ProseMirror memanggilnya saat menggulir ke kursor.
beforeAll(() => {
  const rect = {
    x: 0,
    y: 0,
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    width: 0,
    height: 0,
    toJSON: () => ({}),
  }
  const list = Object.assign([], { item: () => null })
  Range.prototype.getBoundingClientRect = () => rect as DOMRect
  Range.prototype.getClientRects = () => list as unknown as DOMRectList
  Element.prototype.getClientRects = () => list as unknown as DOMRectList
  document.elementFromPoint = () => null
  if (!HTMLDialogElement.prototype.showModal)
    HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
      this.setAttribute('open', '')
    }
  if (!HTMLDialogElement.prototype.close)
    HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
      this.removeAttribute('open')
    }
})

function mockMedia(md: boolean) {
  vi.stubGlobal('matchMedia', (q: string) => ({
    matches: q.includes('1024') ? md : q.includes('768') ? md : false,
    media: q,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }))
}
beforeEach(() => {
  queryClient.clear()
  document.cookie = 'csrf_token=t; path=/'
})
afterEach(() => {
  vi.unstubAllGlobals()
  toast.success.mockReset()
  toast.error.mockReset()
})

const letter = (extra = {}) => ({
  id: 'lo1',
  template_id: null,
  code: 'UM',
  recipient: 'Kepala KUA Sukamaju',
  subject: 'Undangan Rapat Pengurus',
  body_html: '<p>Isi surat <strong>penting</strong></p>',
  letter_date: '2026-12-18',
  status: 'draft',
  review_note: null,
  signer_ids: ['u-ketua'],
  number_seq: null,
  number_text: null,
  document_id: null,
  created_by: null,
  submitted_at: null,
  approved_at: null,
  published_at: null,
  voided_at: null,
  void_reason: null,
  created_at: '2026-12-18T00:00:00Z',
  updated_at: '2026-12-18T00:00:00Z',
  ...extra,
})
const template = (extra = {}) => ({
  id: 't1',
  name: 'Undangan',
  code: 'UND',
  subject_default: 'Undangan Kegiatan',
  body_html: '<p>Dengan hormat {{penerima}}</p>',
  is_active: true,
  created_at: '2026-12-01T00:00:00Z',
  updated_at: '2026-12-01T00:00:00Z',
  ...extra,
})
const list = (data: unknown[]) => ({ data, meta: { page: 1, limit: 20, total: data.length } })
// handler dasar yang dipanggil form/detail: kandidat penandatangan dan daftar templat
const candidates = () => [
  http.get('/api/v1/signers/candidates', () =>
    HttpResponse.json(
      list([
        { user_id: 'u-ketua', full_name: 'H. Ahmad Fauzi', role: 'ketua', has_signature: true },
        { user_id: 'u-bend', full_name: 'Muhammad Yusuf', role: 'bendahara', has_signature: true },
      ]),
    ),
  ),
  http.get('/api/v1/letter-templates', () => HttpResponse.json(list([template()]))),
]
const open = (route: string) => renderRoutes(routes, { route })
const mockOne = (l: unknown) =>
  server.use(
    http.get('/api/v1/letters-out/lo1', () => HttpResponse.json({ data: l })),
    ...candidates(),
  )

function Harness({ initial = '', onHtml }: { initial?: string; onHtml?: (h: string) => void }) {
  const [v, setV] = useState(initial)
  return (
    <RichTextEditor
      value={v}
      onChange={(h) => {
        setV(h)
        onHtml?.(h)
      }}
    />
  )
}

describe('RichTextEditor', () => {
  it('mengetik, memformat lewat toolbar, dan menyisipkan placeholder', async () => {
    mockMedia(false)
    const seen: string[] = []
    renderWithProviders(<Harness onHtml={(h) => seen.push(h)} />)
    const area = await screen.findByRole('textbox', { name: 'Isi surat' })
    await userEvent.click(area)
    await userEvent.keyboard('Halo')
    await waitFor(() => expect(seen.at(-1)).toContain('Halo'))

    const bar = screen.getByRole('toolbar', { name: 'Pemformatan teks' })
    for (const b of within(bar).getAllByRole('button'))
      expect(b.className).toContain('min-h-(--size-btn)')
    await userEvent.click(within(bar).getByRole('button', { name: 'Tebal' }))
    await userEvent.keyboard('tebal')
    await waitFor(() => expect(seen.at(-1)).toContain('<strong>tebal</strong>'))

    await userEvent.click(within(bar).getByRole('button', { name: 'Sisipkan placeholder' }))
    await userEvent.click(await screen.findByRole('button', { name: /Nomor surat/ }))
    await waitFor(() => expect(seen.at(-1)).toContain('{{nomor}}'))
  })

  it('mode baca tanpa toolbar dan HTML tidak aman tidak dirender', async () => {
    renderWithProviders(
      <RichTextEditor
        readOnly
        value={'<p>Aman</p><script>window.hacked=1</script><img src=x onerror="window.hacked=1">'}
      />,
    )
    expect(await screen.findByText('Aman')).toBeInTheDocument()
    expect(screen.queryByRole('toolbar')).toBeNull()
    expect(document.querySelector('script, img')).toBeNull()
  })
})

describe('LetterStatusStepper', () => {
  it.each([
    ['draft', 'Draf'],
    ['review', 'Review'],
    ['signing', 'TTD'],
    ['published', 'Terbit'],
    ['void', 'Batal'],
  ] as const)('status %s menandai langkah %s', (status, label) => {
    renderWithProviders(<LetterStatusStepper status={status} />)
    const cur = screen
      .getAllByRole('listitem')
      .filter((li) => li.getAttribute('aria-current') === 'step')
    // surat terbit: semua langkah selesai, tanpa langkah "saat ini"
    if (status === 'published') expect(cur).toHaveLength(0)
    else {
      expect(cur).toHaveLength(1)
      expect(cur[0]).toHaveTextContent(label)
    }
  })
})

describe('SuratTabs', () => {
  it('tab Keluar tampil bila ada izin letters_out:read', async () => {
    const me = meFor('bendahara')
    me.data.permissions = ['letters_out:read']
    server.use(http.get('/api/v1/auth/me', () => HttpResponse.json(me)))
    renderWithProviders(<SuratTabs active="keluar" />)
    expect(await screen.findByRole('tab', { name: 'Keluar' })).toHaveAttribute(
      'aria-selected',
      'true',
    )
    expect(screen.queryByRole('tab', { name: 'Masuk' })).toBeNull()
  })
})

describe('/surat/keluar', () => {
  it('daftar kartu, filter status tersimpan di URL dan dikirim ke API', async () => {
    mockMedia(false)
    mockMe('sekretaris')
    let url = ''
    server.use(
      http.get('/api/v1/letters-out', ({ request }) => {
        url = request.url
        return HttpResponse.json(
          list([
            letter(),
            letter({
              id: 'lo2',
              status: 'signing',
              number_text: '001/UM/AHK/XII/2026',
              subject: 'Surat dua',
            }),
          ]),
        )
      }),
    )
    const { router } = open('/surat/keluar')
    expect(await screen.findByText('Undangan Rapat Pengurus')).toBeInTheDocument()
    expect(screen.getByText('001/UM/AHK/XII/2026')).toBeInTheDocument()
    expect(screen.getByText('Belum bernomor')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Buat surat' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Menunggu TTD' }))
    await waitFor(() => expect(router.state.location.search).toContain('status=signing'))
    await waitFor(() => expect(new URL(url).searchParams.get('status')).toBe('signing'))
  })

  it('keadaan kosong dan galat dengan coba lagi', async () => {
    mockMedia(false)
    mockMe('bendahara')
    server.use(http.get('/api/v1/letters-out', () => HttpResponse.json(list([]))))
    open('/surat/keluar')
    expect(await screen.findByText('Belum ada surat keluar')).toBeInTheDocument()
    // bendahara hanya membaca: tanpa tombol "Buat surat"
    expect(screen.queryByRole('button', { name: 'Buat surat' })).toBeNull()
  })

  it('galat server menampilkan ErrorState', async () => {
    mockMedia(false)
    mockMe('sekretaris')
    server.use(
      http.get('/api/v1/letters-out', () =>
        HttpResponse.json({ title: 'x', status: 500, code: 'INTERNAL' }, { status: 500 }),
      ),
    )
    open('/surat/keluar')
    expect(await screen.findByRole('button', { name: 'Coba lagi' })).toBeInTheDocument()
  })
})

describe('/surat/keluar/baru (form)', () => {
  it('validasi: penerima, perihal, kode wajib; tidak mengirim ke API', async () => {
    mockMedia(false)
    mockMe('sekretaris')
    const posted = vi.fn()
    server.use(
      ...candidates(),
      http.post('/api/v1/letters-out', () => {
        posted()
        return HttpResponse.json({ data: letter() }, { status: 201 })
      }),
    )
    open('/surat/keluar/baru')
    await screen.findByRole('textbox', { name: 'Isi surat' })
    await userEvent.click(screen.getByRole('button', { name: 'Simpan draf' }))
    expect(await screen.findByText('Penerima wajib diisi')).toBeInTheDocument()
    expect(screen.getByText('Perihal wajib diisi')).toBeInTheDocument()
    expect(screen.getByText('Kode harus 1-6 huruf (A-Z), mis. UM')).toBeInTheDocument()
    expect(posted).not.toHaveBeenCalled()
  })

  it('pratinjau dengan isian kurang memberi tahu, memfokus isian pertama, tidak mengirim', async () => {
    mockMedia(false)
    mockMe('sekretaris')
    const posted = vi.fn()
    server.use(
      ...candidates(),
      http.post('/api/v1/letters-out', () => {
        posted()
        return HttpResponse.json({ data: letter() }, { status: 201 })
      }),
    )
    const close = vi.fn()
    vi.stubGlobal('open', () => ({ close, document: { body: {}, title: '' } }))
    open('/surat/keluar/baru')
    await screen.findByRole('textbox', { name: 'Isi surat' })
    await userEvent.click(screen.getByRole('button', { name: 'Pratinjau PDF' }))
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(expect.stringContaining('Lengkapi isian')),
    )
    expect(screen.getByLabelText(/Penerima/)).toHaveFocus()
    expect(close).toHaveBeenCalled()
    expect(posted).not.toHaveBeenCalled()
  })

  it('pratinjau dengan isi surat yang salah memfokus editor', async () => {
    mockMedia(false)
    mockMe('sekretaris')
    mockOne(letter({ body_html: '<p>Halo {{tidak_ada}}</p>' }))
    const close = vi.fn()
    vi.stubGlobal('open', () => ({ close, document: { body: {}, title: '' } }))
    open('/surat/keluar/lo1')
    const editor = await screen.findByRole('textbox', { name: 'Isi surat' })
    await userEvent.click(screen.getByRole('button', { name: 'Pratinjau PDF' }))
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(expect.stringContaining('Lengkapi isian')),
    )
    await waitFor(() => expect(editor).toHaveFocus())
    expect(close).toHaveBeenCalled()
  })

  it('"Ajukan review" menolak isi kosong dan tanpa penandatangan', async () => {
    mockMedia(false)
    mockMe('sekretaris')
    server.use(...candidates())
    open('/surat/keluar/baru')
    await screen.findByRole('textbox', { name: 'Isi surat' })
    await userEvent.type(screen.getByLabelText(/Penerima/), 'Kepala KUA')
    await userEvent.type(screen.getByLabelText(/Perihal/), 'Undangan')
    await userEvent.type(screen.getByLabelText(/Kode surat/), 'um')
    await userEvent.click(screen.getByRole('button', { name: 'Ajukan review' }))
    expect(await screen.findByText('Isi surat wajib diisi')).toBeInTheDocument()
    expect(screen.getByText('Pilih minimal satu penandatangan')).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('memilih templat mengisi kode, perihal, dan isi; simpan mengirim template_id', async () => {
    mockMedia(false)
    mockMe('sekretaris')
    let body: Record<string, unknown> = {}
    server.use(
      http.get('/api/v1/letter-templates', () =>
        HttpResponse.json(
          list([template(), template({ id: 't2', name: 'Nonaktif', is_active: false })]),
        ),
      ),
      ...candidates(),
      http.post('/api/v1/letters-out', async ({ request }) => {
        body = (await request.json()) as Record<string, unknown>
        return HttpResponse.json({ data: letter({ id: 'lo9' }) }, { status: 201 })
      }),
      http.get('/api/v1/letters-out/lo9', () => HttpResponse.json({ data: letter({ id: 'lo9' }) })),
    )
    const { router } = open('/surat/keluar/baru')
    await screen.findByRole('textbox', { name: 'Isi surat' })
    await userEvent.click(screen.getByRole('button', { name: 'Pilih templat' }))
    expect(await screen.findByRole('button', { name: /Undangan/ })).toBeInTheDocument()
    expect(screen.queryByText('Nonaktif')).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: /Undangan/ }))
    await waitFor(() => expect(screen.getByLabelText(/Kode surat/)).toHaveValue('UND'))
    expect(screen.getByLabelText(/Perihal/)).toHaveValue('Undangan Kegiatan')
    expect(await screen.findByText(/Dengan hormat/)).toBeInTheDocument()
    await userEvent.type(screen.getByLabelText(/Penerima/), 'Bapak Camat')
    await userEvent.click(screen.getByRole('button', { name: 'Simpan draf' }))
    await waitFor(() => expect(body.template_id).toBe('t1'))
    expect(body.code).toBe('UND')
    expect(body.recipient).toBe('Bapak Camat')
    expect(String(body.body_html)).toContain('Dengan hormat')
    await waitFor(() => expect(router.state.location.pathname).toBe('/surat/keluar/lo9'))
  })

  it('galat 422 dari server ditampilkan pada field', async () => {
    mockMedia(false)
    mockMe('sekretaris')
    server.use(
      ...candidates(),
      http.post('/api/v1/letters-out', () =>
        HttpResponse.json(
          {
            title: 'v',
            status: 422,
            code: 'VALIDATION_ERROR',
            errors: [{ field: 'code', message: 'Kode surat harus 1-6 huruf besar (A-Z)' }],
          },
          { status: 422 },
        ),
      ),
    )
    open('/surat/keluar/baru')
    await screen.findByRole('textbox', { name: 'Isi surat' })
    await userEvent.type(screen.getByLabelText(/Penerima/), 'Bapak')
    await userEvent.type(screen.getByLabelText(/Perihal/), 'Hal')
    await userEvent.type(screen.getByLabelText(/Kode surat/), 'UM')
    await userEvent.click(screen.getByRole('button', { name: 'Simpan draf' }))
    expect(await screen.findByText('Kode surat harus 1-6 huruf besar (A-Z)')).toBeInTheDocument()
  })

  it('anggota (tanpa izin tulis) dialihkan ke /403', async () => {
    mockMe('bendahara')
    const { router } = open('/surat/keluar/baru')
    await waitFor(() => expect(router.state.location.pathname).toBe('/403'))
  })
})

describe('/surat/keluar/:id', () => {
  it('draf bagi penulis menampilkan editor, ajukan memakai konfirmasi', async () => {
    mockMedia(false)
    mockMe('sekretaris')
    mockOne(letter({ review_note: 'Perbaiki tanggal' }))
    const submitted = vi.fn()
    server.use(
      http.post('/api/v1/letters-out/lo1/submit', () => {
        submitted()
        return HttpResponse.json({ data: letter({ status: 'review' }) })
      }),
    )
    open('/surat/keluar/lo1')
    expect(await screen.findByRole('textbox', { name: 'Isi surat' })).toBeInTheDocument()
    expect(screen.getByText(/Perbaiki tanggal/)).toBeInTheDocument()
    expect(await screen.findByText('H. Ahmad Fauzi')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Ajukan review' }))
    const dlg = await screen.findByRole('dialog')
    expect(submitted).not.toHaveBeenCalled()
    await userEvent.click(within(dlg).getByRole('button', { name: 'Ya, ajukan' }))
    await waitFor(() => expect(submitted).toHaveBeenCalledTimes(1))
  })

  it('draf bagi pembaca (bendahara) hanya detail tanpa editor', async () => {
    mockMedia(false)
    mockMe('bendahara')
    mockOne(letter())
    open('/surat/keluar/lo1')
    expect(await screen.findByTestId('letter-subject')).toHaveTextContent('Undangan Rapat Pengurus')
    expect(screen.queryByRole('toolbar')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Ajukan review' })).toBeNull()
  })

  it('review: reviewer melihat Setujui & Tolak; penulis biasa tidak', async () => {
    mockMedia(false)
    mockMe('sekretaris')
    mockOne(letter({ status: 'review', submitted_at: '2026-12-18T01:00:00Z' }))
    open('/surat/keluar/lo1')
    expect(await screen.findByRole('button', { name: /Setujui & beri nomor/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Tolak' })).toBeInTheDocument()
    expect(screen.getByRole('listitem', { current: 'step' })).toHaveTextContent('Review')
  })

  it('review: bendahara (hanya baca) tanpa tombol aksi', async () => {
    mockMedia(false)
    mockMe('bendahara')
    mockOne(letter({ status: 'review' }))
    open('/surat/keluar/lo1')
    await screen.findByTestId('letter-subject')
    expect(screen.queryByRole('button', { name: /Setujui/ })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Tolak' })).toBeNull()
  })

  it('setujui: tombol dinonaktifkan saat memuat (tanpa dobel kirim), nomor muncul sesudahnya', async () => {
    mockMedia(false)
    mockMe('ketua')
    let current = letter({ status: 'review' })
    let calls = 0
    server.use(
      http.get('/api/v1/letters-out/lo1', () => HttpResponse.json({ data: current })),
      ...candidates(),
      http.post('/api/v1/letters-out/lo1/approve', async () => {
        calls++
        await new Promise((r) => setTimeout(r, 150))
        current = letter({
          status: 'signing',
          number_text: '001/UM/AHK/XII/2026',
          document_id: 'd1',
        })
        return HttpResponse.json({ data: current })
      }),
      http.get('/api/v1/documents/d1', () => new HttpResponse(null, { status: 404 })),
    )
    open('/surat/keluar/lo1')
    await userEvent.click(await screen.findByRole('button', { name: /Setujui & beri nomor/ }))
    const dlg = await screen.findByRole('dialog')
    expect(within(dlg).getByText(/Pembuatan PDF memerlukan beberapa detik/)).toBeInTheDocument()
    const confirm = within(dlg).getByRole('button', { name: 'Ya, setujui' })
    await userEvent.click(confirm)
    await waitFor(() =>
      expect(within(dlg).getByRole('button', { name: /Ya, setujui/ })).toBeDisabled(),
    )
    expect(within(dlg).getByText(/Memberi nomor dan membuat PDF/)).toBeInTheDocument()
    await userEvent.click(within(dlg).getByRole('button', { name: /Ya, setujui/ }))
    await waitFor(() =>
      expect(screen.getByTestId('letter-number')).toHaveTextContent('001/UM/AHK/XII/2026'),
    )
    expect(calls).toBe(1)
    expect(toast.success).toHaveBeenCalledWith('Surat disetujui dan diberi nomor')
  })

  it('setujui: dua klik sinkron pada tombol konfirmasi hanya mengirim satu permintaan (guard ref)', async () => {
    mockMedia(false)
    mockMe('ketua')
    let calls = 0
    let current = letter({ status: 'review' })
    server.use(
      http.get('/api/v1/letters-out/lo1', () => HttpResponse.json({ data: current })),
      ...candidates(),
      http.post('/api/v1/letters-out/lo1/approve', async () => {
        calls++
        await new Promise((r) => setTimeout(r, 100))
        current = letter({ status: 'signing', number_text: '001/UM/AHK/XII/2026', document_id: 'd1' })
        return HttpResponse.json({ data: current })
      }),
      http.get('/api/v1/documents/d1', () => new HttpResponse(null, { status: 404 })),
    )
    open('/surat/keluar/lo1')
    await userEvent.click(await screen.findByRole('button', { name: /Setujui & beri nomor/ }))
    const dlg = await screen.findByRole('dialog')
    const confirm = within(dlg).getByRole('button', { name: 'Ya, setujui' })
    // dua klik pada tick yang sama: tombol belum sempat disabled oleh render
    act(() => {
      fireEvent.click(confirm)
      fireEvent.click(confirm)
    })
    await waitFor(() => expect(screen.getByTestId('letter-number')).toHaveTextContent('001/UM/AHK/XII/2026'))
    expect(calls).toBe(1)
  })

  it('setujui gagal 500: pesan jelas, dialog tetap terbuka, status dimuat ulang', async () => {
    mockMedia(false)
    mockMe('ketua')
    let gets = 0
    server.use(
      http.get('/api/v1/letters-out/lo1', () => {
        gets++
        return HttpResponse.json({ data: letter({ status: 'review' }) })
      }),
      ...candidates(),
      http.post('/api/v1/letters-out/lo1/approve', () =>
        HttpResponse.json({ title: 'x', status: 500, code: 'INTERNAL' }, { status: 500 }),
      ),
    )
    open('/surat/keluar/lo1')
    await userEvent.click(await screen.findByRole('button', { name: /Setujui & beri nomor/ }))
    const dlg = await screen.findByRole('dialog')
    await userEvent.click(within(dlg).getByRole('button', { name: 'Ya, setujui' }))
    expect(await within(dlg).findByRole('alert')).toHaveTextContent('Terjadi gangguan pada server')
    expect(within(dlg).getByRole('button', { name: 'Coba lagi' })).toBeEnabled()
    await waitFor(() => expect(gets).toBeGreaterThanOrEqual(2))
    expect(toast.error).toHaveBeenCalled()
  })

  it('tolak: catatan wajib lalu dikirim', async () => {
    mockMedia(false)
    mockMe('sekretaris')
    mockOne(letter({ status: 'review' }))
    let note = ''
    server.use(
      http.post('/api/v1/letters-out/lo1/reject', async ({ request }) => {
        note = ((await request.json()) as { note: string }).note
        return HttpResponse.json({ data: letter() })
      }),
    )
    open('/surat/keluar/lo1')
    await userEvent.click(await screen.findByRole('button', { name: 'Tolak' }))
    const dlg = await screen.findByRole('dialog')
    await userEvent.click(within(dlg).getByRole('button', { name: 'Tolak surat' }))
    expect(await within(dlg).findByText('Wajib diisi')).toBeInTheDocument()
    await userEvent.type(within(dlg).getByLabelText(/Catatan penolakan/), 'Tanggal keliru')
    await userEvent.click(within(dlg).getByRole('button', { name: 'Tolak surat' }))
    await waitFor(() => expect(note).toBe('Tanggal keliru'))
  })

  it('signing: ketua melihat Void + tautan dokumen; sekretaris hanya tautan dokumen', async () => {
    mockMedia(false)
    const signing = letter({
      status: 'signing',
      number_text: '001/UM/AHK/XII/2026',
      document_id: 'd1',
    })
    const doc = {
      id: 'd1',
      title: 'x',
      category: 'umum',
      kind: 'letter',
      status: 'signing',
      file_id: 'f',
      file_sha256: 'a'.repeat(64),
      signed_file_id: null,
      signed_sha256: null,
      verify_code: 'ABCD',
      locked_at: '2026-12-18T00:00:00Z',
      completed_at: null,
      declined_reason: null,
      source_letter_out_id: 'lo1',
      created_by: null,
      created_at: '2026-12-18T00:00:00Z',
      updated_at: '2026-12-18T00:00:00Z',
      signers: [
        {
          id: 's1',
          document_id: 'd1',
          signer_user_id: 'u-ketua',
          signer_name: 'H. Ahmad Fauzi',
          step_order: 1,
          status: 'pending',
          signed_at: null,
          decline_reason: null,
          doc_sha256: null,
        },
      ],
    }
    server.use(http.get('/api/v1/documents/d1', () => HttpResponse.json({ data: doc })))

    mockMe('ketua')
    mockOne(signing)
    const first = open('/surat/keluar/lo1')
    expect(await screen.findByRole('button', { name: 'Batalkan surat' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Buka dokumen TTD' })).toHaveAttribute(
      'href',
      '/dokumen/d1',
    )
    expect(await screen.findByText('Giliran sekarang')).toBeInTheDocument()
    expect(screen.getByTestId('letter-number')).toHaveTextContent('001/UM/AHK/XII/2026')
    first.unmount()
    queryClient.clear()

    mockMe('sekretaris')
    open('/surat/keluar/lo1')
    expect(await screen.findByRole('link', { name: 'Buka dokumen TTD' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Batalkan surat' })).toBeNull()
  })

  it('void: alasan wajib, nomor tetap tampil di surat batal', async () => {
    mockMedia(false)
    mockMe('ketua')
    mockOne(letter({ status: 'signing', number_text: '001/UM/AHK/XII/2026', document_id: 'd1' }))
    server.use(http.get('/api/v1/documents/d1', () => new HttpResponse(null, { status: 404 })))
    let reason = ''
    server.use(
      http.post('/api/v1/letters-out/lo1/void', async ({ request }) => {
        reason = ((await request.json()) as { reason: string }).reason
        return HttpResponse.json({
          data: letter({ status: 'void', number_text: '001/UM/AHK/XII/2026', void_reason: reason }),
        })
      }),
    )
    open('/surat/keluar/lo1')
    await userEvent.click(await screen.findByRole('button', { name: 'Batalkan surat' }))
    const dlg = await screen.findByRole('dialog')
    expect(within(dlg).getByText(/tidak dipakai ulang/)).toBeInTheDocument()
    await userEvent.type(within(dlg).getByLabelText(/Alasan pembatalan/), 'Isi keliru')
    await userEvent.click(within(dlg).getByRole('button', { name: 'Ya, batalkan surat' }))
    await waitFor(() => expect(reason).toBe('Isi keliru'))
  })

  it('terbit: tombol Unduh PDF memanggil /pdf dan mengunduh berkas', async () => {
    mockMedia(false)
    mockMe('bendahara')
    mockOne(
      letter({
        status: 'published',
        number_text: '001/UM/AHK/XII/2026',
        document_id: 'd1',
        published_at: '2026-12-18T05:00:00Z',
      }),
    )
    server.use(
      http.get('/api/v1/documents/d1', () => new HttpResponse(null, { status: 404 })),
      http.get(
        '/api/v1/letters-out/lo1/pdf',
        () => new HttpResponse('%PDF-1.4', { headers: { 'Content-Type': 'application/pdf' } }),
      ),
    )
    const create = vi.fn(() => 'blob:x')
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: create, revokeObjectURL: vi.fn() }))
    open('/surat/keluar/lo1')
    await userEvent.click(await screen.findByRole('button', { name: 'Unduh PDF' }))
    await waitFor(() => expect(create).toHaveBeenCalled())
  })

  it('pratinjau PDF gagal 500 menampilkan pesan jelas dan tombol aktif lagi', async () => {
    mockMedia(false)
    mockMe('bendahara')
    mockOne(letter({ status: 'review' }))
    let calls = 0
    server.use(
      http.get('/api/v1/letters-out/lo1/preview', () => {
        calls++
        return HttpResponse.json({ title: 'x', status: 500, code: 'INTERNAL' }, { status: 500 })
      }),
    )
    vi.stubGlobal('open', () => ({ close: vi.fn(), document: { body: {}, title: '' } }))
    open('/surat/keluar/lo1')
    const btn = await screen.findByRole('button', { name: 'Pratinjau PDF' })
    await userEvent.click(btn)
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(expect.stringContaining('PDF gagal dibuat')),
    )
    expect(calls).toBe(1)
    await waitFor(() => expect(screen.getByRole('button', { name: 'Pratinjau PDF' })).toBeEnabled())
  })

  it('surat tidak ditemukan -> ErrorState', async () => {
    mockMedia(false)
    mockMe('sekretaris')
    server.use(
      http.get('/api/v1/letters-out/lo1', () =>
        HttpResponse.json({ title: 'n', status: 404, code: 'NOT_FOUND' }, { status: 404 }),
      ),
    )
    open('/surat/keluar/lo1')
    expect(await screen.findByText('Surat tidak dapat dimuat')).toBeInTheDocument()
  })
})

describe('/surat/keluar/template', () => {
  it('daftar templat; pembaca tanpa tombol buat, penulis dengan tombol', async () => {
    mockMedia(false)
    server.use(http.get('/api/v1/letter-templates', () => HttpResponse.json(list([template()]))))
    mockMe('bendahara')
    const first = open('/surat/keluar/template')
    expect(await screen.findByText('Undangan')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Buat templat' })).toBeNull()
    first.unmount()
    queryClient.clear()
    mockMe('sekretaris')
    open('/surat/keluar/template')
    expect(await screen.findByRole('button', { name: 'Buat templat' })).toBeInTheDocument()
  })

  it('form templat: validasi nama & kode lalu simpan', async () => {
    mockMedia(false)
    mockMe('sekretaris')
    let body: Record<string, unknown> = {}
    server.use(
      http.get('/api/v1/letter-templates', () => HttpResponse.json(list([]))),
      http.post('/api/v1/letter-templates', async ({ request }) => {
        body = (await request.json()) as Record<string, unknown>
        return HttpResponse.json({ data: template() }, { status: 201 })
      }),
    )
    const { router } = open('/surat/keluar/template/baru')
    await screen.findByRole('textbox', { name: 'Isi templat' })
    await userEvent.click(screen.getByRole('button', { name: 'Simpan templat' }))
    expect(await screen.findByText('Nama templat wajib diisi')).toBeInTheDocument()
    await userEvent.type(screen.getByLabelText(/Nama templat/), 'Edaran')
    await userEvent.type(screen.getByLabelText(/Kode surat/), 'edr')
    await userEvent.click(screen.getByRole('button', { name: 'Simpan templat' }))
    await waitFor(() => expect(body.code).toBe('EDR'))
    expect(body.name).toBe('Edaran')
    await waitFor(() => expect(router.state.location.pathname).toBe('/surat/keluar/template'))
  })
})
