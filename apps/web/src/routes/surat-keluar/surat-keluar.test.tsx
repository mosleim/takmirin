import { useState } from 'react'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { fieldKey, unknownPlaceholders } from '@/components/surat-keluar/labels'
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
  fields: [],
  field_values: {},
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
  fields: [],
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

describe('Sisipkan blok', () => {
  const positions = (titles: string[]) =>
    server.use(
      http.get('/api/v1/positions', () =>
        HttpResponse.json(
          list(titles.map((title, i) => ({ id: `p${i}`, title, parent_id: null, sort_order: i }))),
        ),
      ),
    )
  const setup = async () => {
    mockMedia(false)
    const seen: string[] = []
    renderWithProviders(<Harness onHtml={(h) => seen.push(h)} />)
    await screen.findByRole('textbox', { name: 'Isi surat' })
    await userEvent.click(screen.getByRole('button', { name: 'Sisipkan blok' }))
    return seen
  }
  const pick = async (name: RegExp) => userEvent.click(await screen.findByRole('button', { name }))

  it.each([
    [/Kepala surat/, 'kepala'],
    [/Baris label/, 'baris'],
    [/Tabel tanpa garis/, 'polos'],
  ])('menu %s menyisipkan blok %s', async (name, layout) => {
    const seen = await setup()
    await pick(name)
    await waitFor(() => expect(seen.at(-1)).toContain(`data-layout="${layout}"`))
    expect(document.querySelector(`.rte-content table[data-layout="${layout}"]`)).not.toBeNull()
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('tanda tangan: jumlah kolom, saran jabatan periode aktif, ketik bebas', async () => {
    let query = 'belum'
    server.use(
      http.get('/api/v1/positions', ({ request }) => {
        query = new URL(request.url).searchParams.get('period_id') ?? ''
        return HttpResponse.json(
          list([
            { id: 'p1', title: 'Ketua', parent_id: null, sort_order: 0 },
            { id: 'p2', title: 'Sekretaris', parent_id: null, sort_order: 1 },
          ]),
        )
      }),
    )
    const seen = await setup()
    await pick(/Tanda tangan/)
    await userEvent.click(screen.getByRole('radio', { name: '2 kolom' }))
    const first = screen.getByLabelText(/^Jabatan kolom 1/)
    await waitFor(() =>
      expect([...(first as HTMLInputElement).list!.options].map((o) => o.value)).toEqual([
        'Ketua',
        'Sekretaris',
      ]),
    )
    expect(query).toBe('')
    await userEvent.type(first, 'Ketua')
    await userEvent.type(screen.getByLabelText(/^Jabatan kolom 2/), 'Ketua  Panitia')
    await userEvent.click(screen.getByRole('button', { name: 'Sisipkan tanda tangan' }))
    await waitFor(() => expect(seen.at(-1)).toContain('{{nama:Ketua Panitia}}'))
    expect(seen.at(-1)).toContain('{{nama:Ketua}}')
    expect(seen.at(-1)!.match(/<p><br><\/p>/g)).toHaveLength(6)
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('tanda tangan di dalam form: Enter menyisipkan, tanpa form bersarang dan tanpa submit', async () => {
    mockMedia(false)
    positions(['Ketua'])
    const onSubmit = vi.fn((e: { preventDefault: () => void }) => e.preventDefault())
    const seen: string[] = []
    renderWithProviders(
      <form onSubmit={onSubmit}>
        <Harness onHtml={(h) => seen.push(h)} />
        <button type="submit">Simpan</button>
      </form>,
    )
    await screen.findByRole('textbox', { name: 'Isi surat' })
    await userEvent.click(screen.getByRole('button', { name: 'Sisipkan blok' }))
    await pick(/Tanda tangan/)
    expect(document.querySelector('form form')).toBeNull()
    await userEvent.type(screen.getByLabelText(/^Jabatan kolom 1/), 'Ketua{Enter}')
    await waitFor(() => expect(seen.at(-1)).toContain('{{nama:Ketua}}'))
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('tanda tangan: daftar gagal dimuat tetap bisa diketik; kolom kosong ditolak', async () => {
    server.use(
      http.get('/api/v1/positions', () => HttpResponse.json({ code: 'INTERNAL' }, { status: 500 })),
    )
    const seen = await setup()
    await pick(/Tanda tangan/)
    await userEvent.click(screen.getByRole('button', { name: 'Sisipkan tanda tangan' }))
    expect(await screen.findByText('Jabatan wajib diisi')).toBeInTheDocument()
    await userEvent.type(screen.getByLabelText(/^Jabatan kolom 1/), 'Imam')
    await userEvent.click(screen.getByRole('button', { name: 'Sisipkan tanda tangan' }))
    await waitFor(() => expect(seen.at(-1)).toContain('{{nama:Imam}}'))
  })
})

describe('kursor sesudah menyisipkan', () => {
  it.each([
    ['Sisipkan blok', /Baris label/],
    ['Sisipkan placeholder', /Nomor surat/],
  ])(
    '%s: seleksi kembali ke editor walau dialog sudah mengembalikan fokus',
    async (open_, item) => {
      mockMedia(false)
      renderWithProviders(<Harness />)
      const area = await screen.findByRole('textbox', { name: 'Isi surat' })
      await userEvent.click(area)
      await userEvent.click(screen.getByRole('button', { name: open_ }))
      const choice = await screen.findByRole('button', { name: item })
      // seperti <dialog> asli: saat ditutup, fokus kembali ke editor tetapi seleksi tertinggal di dialog
      const dialog = choice.closest('dialog')!
      dialog.close = () => {
        dialog.removeAttribute('open')
        area.focus()
        window.getSelection()!.collapse(dialog, 0)
      }
      await userEvent.click(choice)
      await waitFor(() => expect(area.contains(window.getSelection()!.anchorNode)).toBe(true))
    },
  )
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
    const patched = vi.fn()
    server.use(
      http.patch('/api/v1/letters-out/lo1', () => {
        patched()
        return HttpResponse.json({ data: letter() })
      }),
    )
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
    expect(patched).not.toHaveBeenCalled()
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
    const confirm = within(dlg).getByRole('button', { name: 'Ya, setujui' })
    // dua klik pada tick yang sama: tombol belum sempat disabled oleh render
    act(() => {
      fireEvent.click(confirm)
      fireEvent.click(confirm)
    })
    await waitFor(() =>
      expect(screen.getByTestId('letter-number')).toHaveTextContent('001/UM/AHK/XII/2026'),
    )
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

const field = (key: string, label: string, type = 'text', required = false) => ({
  key,
  label,
  type,
  required,
})
const allTypes = [
  field('acara', 'Acara', 'text', true),
  field('agenda', 'Agenda', 'long_text'),
  field('hari', 'Hari', 'date'),
  field('pukul', 'Pukul', 'time'),
]

describe('kunci isian dan placeholder', () => {
  it('kunci dibuat dari label, unik dengan akhiran, maksimal 40', () => {
    expect(fieldKey('Nama Acara', [])).toBe('nama_acara')
    expect(fieldKey('  Acara: (Utama)! ', [])).toBe('acara_utama')
    expect(fieldKey('Acara', ['acara'])).toBe('acara_2')
    expect(fieldKey('Acara', ['acara', 'acara_2'])).toBe('acara_3')
    expect(fieldKey('???', [])).toBe('isian')
    expect(fieldKey('constructor', [])).toBe('constructor_2')
    const long = 'a'.repeat(60)
    expect(fieldKey(long, [])).toBe('a'.repeat(40))
    expect(fieldKey(long, ['a'.repeat(40)])).toBe(`${'a'.repeat(38)}_2`)
  })

  it('isian.* dan nama:* diterima; yang lain ditolak', () => {
    expect(unknownPlaceholders('{{isian.acara}} {{nama:Ketua}} {{ nama:Ketua DKM }}')).toEqual([])
    expect(unknownPlaceholders('{{isian}} {{nama}} {{x}}')).toEqual(['isian', 'nama', 'x'])
  })

  it('menu Sisipkan memuat extraPlaceholders', async () => {
    mockMedia(false)
    const seen: string[] = []
    renderWithProviders(
      <RichTextEditor
        value=""
        onChange={(h) => seen.push(h)}
        extraPlaceholders={[{ name: 'isian.acara', label: 'Acara', hint: 'Isian surat' }]}
      />,
    )
    await userEvent.click(await screen.findByRole('button', { name: 'Sisipkan placeholder' }))
    await userEvent.click(await screen.findByRole('button', { name: /Acara/ }))
    await waitFor(() => expect(seen.at(-1)).toContain('{{isian.acara}}'))
  })
})

describe('isian di form templat', () => {
  const capture = (method: 'post' | 'patch', url: string) => {
    const bodies: Record<string, unknown>[] = []
    server.use(
      http.get('/api/v1/letter-templates', () => HttpResponse.json(list([]))),
      http[method](url, async ({ request }) => {
        bodies.push((await request.json()) as Record<string, unknown>)
        return HttpResponse.json({ data: template() }, { status: method === 'post' ? 201 : 200 })
      }),
    )
    return bodies
  }
  const add = async (label: string) => {
    await userEvent.type(screen.getByLabelText('Label isian baru'), label)
    await userEvent.click(screen.getByRole('button', { name: 'Tambah isian' }))
  }
  const row = (key: string) => screen.getByRole('listitem', { name: `Isian {{isian.${key}}}` })

  it('tambah, ubah label (kunci tetap), hapus, lalu kirim fields', async () => {
    mockMedia(false)
    mockMe('sekretaris')
    const bodies = capture('post', '/api/v1/letter-templates')
    open('/surat/keluar/template/baru')
    await screen.findByRole('textbox', { name: 'Isi templat' })
    await userEvent.selectOptions(screen.getByLabelText('Jenis isian baru'), 'date')
    await userEvent.click(screen.getByRole('switch', { name: 'Isian baru wajib diisi' }))
    await add('Nama Acara')
    await add('Nama Acara')
    await add('Dibuang')
    expect(screen.getByLabelText('Label isian baru')).toHaveValue('')

    const label = within(row('nama_acara')).getByLabelText(/^Label/)
    await userEvent.clear(label)
    await userEvent.type(label, 'Kegiatan')
    expect(row('nama_acara')).toBeInTheDocument()
    await userEvent.selectOptions(within(row('nama_acara_2')).getByLabelText('Jenis'), 'time')
    expect(
      within(row('nama_acara')).getByRole('button', { name: 'Hapus isian Kegiatan' }),
    ).toBeInTheDocument()
    await userEvent.click(within(row('dibuang')).getByRole('button', { name: /Hapus isian/ }))

    await userEvent.click(screen.getByRole('button', { name: 'Sisipkan placeholder' }))
    await userEvent.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: /Kegiatan/ }),
    )
    // editor difokus pada frame berikutnya; ketikan sebelum itu bisa tercuri
    await waitFor(() => expect(screen.getByRole('textbox', { name: 'Isi templat' })).toHaveFocus())

    await userEvent.type(screen.getByLabelText(/Nama templat/), 'Undangan')
    await userEvent.type(screen.getByLabelText(/Kode surat/), 'und')
    await userEvent.click(screen.getByRole('button', { name: 'Simpan templat' }))
    await waitFor(() => expect(bodies).toHaveLength(1))
    expect(bodies[0].fields).toEqual([
      field('nama_acara', 'Kegiatan', 'date', true),
      field('nama_acara_2', 'Nama Acara', 'time', false),
    ])
    expect(String(bodies[0].body_html)).toContain('{{isian.nama_acara}}')
  })

  it('templat lama: isian dimuat, PATCH mengirim daftar; label kosong ditolak', async () => {
    mockMedia(false)
    mockMe('sekretaris')
    const bodies = capture('patch', '/api/v1/letter-templates/t1')
    server.use(
      http.get('/api/v1/letter-templates/t1', () =>
        HttpResponse.json({ data: template({ fields: allTypes }) }),
      ),
    )
    open('/surat/keluar/template/t1')
    await screen.findByRole('textbox', { name: 'Isi templat' })
    const label = within(row('acara')).getByLabelText(/^Label/)
    await userEvent.clear(label)
    await userEvent.click(screen.getByRole('button', { name: 'Simpan perubahan' }))
    expect(await screen.findByText('Label wajib diisi')).toBeInTheDocument()
    expect(bodies).toHaveLength(0)
    await userEvent.type(label, 'Acara')
    await userEvent.click(screen.getByRole('button', { name: 'Simpan perubahan' }))
    await waitFor(() => expect(bodies).toHaveLength(1))
    expect(bodies[0].fields).toEqual(allTypes)
  })

  it('maksimal 20 isian', async () => {
    mockMedia(false)
    mockMe('sekretaris')
    const many = Array.from({ length: 20 }, (_, i) => field(`k${i}`, `Isian ${i}`))
    server.use(
      http.get('/api/v1/letter-templates/t1', () =>
        HttpResponse.json({ data: template({ fields: many }) }),
      ),
    )
    open('/surat/keluar/template/t1')
    await screen.findByRole('textbox', { name: 'Isi templat' })
    expect(screen.queryByRole('button', { name: 'Tambah isian' })).toBeNull()
    expect(screen.getByText('Maksimal 20 isian.')).toBeInTheDocument()
  })

  it('label isian baru yang belum ditambahkan menahan simpan', async () => {
    mockMedia(false)
    mockMe('sekretaris')
    const bodies = capture('post', '/api/v1/letter-templates')
    open('/surat/keluar/template/baru')
    await screen.findByRole('textbox', { name: 'Isi templat' })
    await userEvent.type(screen.getByLabelText(/Nama templat/), 'Undangan')
    await userEvent.type(screen.getByLabelText(/Kode surat/), 'und')
    await userEvent.type(screen.getByLabelText('Label isian baru'), 'Tempat')
    await userEvent.click(screen.getByRole('button', { name: 'Simpan templat' }))
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(expect.stringContaining('Tambah isian')),
    )
    expect(screen.getByLabelText('Label isian baru')).toHaveFocus()
    expect(bodies).toHaveLength(0)
  })
})

describe('isian di form surat', () => {
  const withTemplates = (...ts: unknown[]) =>
    server.use(http.get('/api/v1/letter-templates', () => HttpResponse.json(list(ts))))
  const capturePatch = (response = () => HttpResponse.json({ data: letter() })) => {
    const bodies: Record<string, unknown>[] = []
    server.use(
      http.patch('/api/v1/letters-out/lo1', async ({ request }) => {
        bodies.push((await request.json()) as Record<string, unknown>)
        return response()
      }),
    )
    return bodies
  }
  const pick = async (button: string, name: RegExp) => {
    await userEvent.click(screen.getByRole('button', { name: button }))
    await userEvent.click(await screen.findByRole('button', { name }))
  }
  const save = () => userEvent.click(screen.getByRole('button', { name: 'Simpan draf' }))

  it('templat terpilih memberi satu kontrol per isian dan peta lengkap dikirim', async () => {
    mockMedia(false)
    mockMe('sekretaris')
    let body: Record<string, unknown> = {}
    server.use(
      ...candidates(),
      http.post('/api/v1/letters-out', async ({ request }) => {
        body = (await request.json()) as Record<string, unknown>
        return HttpResponse.json({ data: letter({ id: 'lo9' }) }, { status: 201 })
      }),
      http.get('/api/v1/letters-out/lo9', () => HttpResponse.json({ data: letter({ id: 'lo9' }) })),
    )
    withTemplates(template({ fields: allTypes }))
    open('/surat/keluar/baru')
    await screen.findByRole('textbox', { name: 'Isi surat' })
    await pick('Pilih templat', /Undangan/)
    const acara = await screen.findByLabelText(/^Acara/)
    expect(acara).toHaveAttribute('type', 'text')
    expect(acara).toHaveAttribute('aria-required', 'true')
    expect(screen.getByLabelText(/^Agenda/).tagName).toBe('TEXTAREA')
    expect(screen.getByLabelText(/^Hari/)).toHaveAttribute('type', 'date')
    expect(screen.getByLabelText(/^Pukul/)).toHaveAttribute('type', 'time')
    await userEvent.type(screen.getByLabelText(/Penerima/), 'Bapak Camat')
    await userEvent.type(acara, 'Rapat')
    fireEvent.change(screen.getByLabelText(/^Pukul/), { target: { value: '19:30' } })
    await save()
    await waitFor(() =>
      expect(body.field_values).toEqual({ acara: 'Rapat', agenda: '', hari: '', pukul: '19:30' }),
    )
  })

  it('surat tersimpan: semua isian tampil walau tidak dirujuk; PATCH mengirim peta lengkap', async () => {
    mockMedia(false)
    mockMe('sekretaris')
    mockOne(
      letter({
        fields: [field('acara', 'Acara'), field('tempat', 'Tempat')],
        field_values: { acara: 'Rapat', tempat: 'Serambi' },
      }),
    )
    const bodies = capturePatch()
    open('/surat/keluar/lo1')
    const acara = await screen.findByLabelText(/^Acara/)
    expect(acara).toHaveValue('Rapat')
    expect(screen.getByLabelText(/^Tempat/)).toHaveValue('Serambi')
    await userEvent.clear(acara)
    await userEvent.type(acara, 'Kajian')
    await save()
    await waitFor(() => expect(bodies).toHaveLength(1))
    expect(bodies[0].field_values).toEqual({ acara: 'Kajian', tempat: 'Serambi' })
  })

  it('ganti templat: nilai berkunci sama bertahan, body_html ikut dikirim', async () => {
    mockMedia(false)
    mockMe('sekretaris')
    mockOne(
      letter({
        template_id: 't0',
        fields: [field('acara', 'Acara'), field('hari', 'Hari'), field('lama', 'Lama')],
        field_values: { acara: 'Rapat', hari: 'Senin depan', lama: 'x' },
      }),
    )
    const t2 = template({
      id: 't2',
      name: 'Edaran',
      body_html: '<p>Edaran {{isian.acara}}</p>',
      fields: [field('acara', 'Nama acara'), field('hari', 'Hari', 'date'), field('baru', 'Baru')],
    })
    server.use(
      http.get('/api/v1/letter-templates/t0', () =>
        HttpResponse.json({ data: template({ id: 't0', name: 'Lama' }) }),
      ),
    )
    withTemplates(t2)
    const bodies = capturePatch()
    open('/surat/keluar/lo1')
    await screen.findByLabelText(/^Lama/)
    await pick('Ganti', /Edaran/)
    await userEvent.click(await screen.findByRole('button', { name: 'Ya, ganti isi' }))
    expect(await screen.findByLabelText(/^Nama acara/)).toHaveValue('Rapat')
    expect(screen.getByLabelText(/^Baru/)).toHaveValue('')
    expect(screen.queryByLabelText(/^Lama/)).toBeNull()
    await save()
    await waitFor(() => expect(bodies).toHaveLength(1))
    expect(bodies[0].template_id).toBe('t2')
    expect(String(bodies[0].body_html)).toContain('Edaran {{isian.acara}}')
    // teks lama tidak sah untuk jenis tanggal: dikosongkan agar server tidak menolak
    expect(bodies[0].field_values).toEqual({ acara: 'Rapat', hari: '', baru: '' })
  })

  it('isian baru di templat yang dirujuk isi surat ikut mendapat kontrol', async () => {
    mockMedia(false)
    mockMe('sekretaris')
    mockOne(
      letter({
        template_id: 't1',
        body_html: '<p>{{isian.tempat}}</p>',
        fields: [field('acara', 'Acara')],
      }),
    )
    server.use(
      http.get('/api/v1/letter-templates/t1', () =>
        HttpResponse.json({
          data: template({ fields: [field('tempat', 'Tempat'), field('lain', 'Lain')] }),
        }),
      ),
    )
    open('/surat/keluar/lo1')
    expect(await screen.findByLabelText(/^Tempat/)).toBeInTheDocument()
    expect(screen.getByLabelText(/^Acara/)).toBeInTheDocument()
    expect(screen.queryByLabelText(/^Lain/)).toBeNull()
  })

  it('galat server field_values.<kunci> tampil di kontrolnya', async () => {
    mockMedia(false)
    mockMe('sekretaris')
    mockOne(letter({ fields: [field('hari', 'Hari', 'date')], field_values: {} }))
    capturePatch(() =>
      HttpResponse.json(
        {
          title: 'v',
          status: 422,
          code: 'VALIDATION_ERROR',
          errors: [{ field: 'field_values.hari', message: 'Hari harus berupa tanggal' }],
        },
        { status: 422 },
      ),
    )
    open('/surat/keluar/lo1')
    const input = await screen.findByLabelText(/^Hari/)
    fireEvent.change(input, { target: { value: '2026-12-25' } })
    await save()
    expect(await screen.findByText('Hari harus berupa tanggal')).toBeInTheDocument()
    expect(input).toHaveAttribute('aria-invalid', 'true')
  })
})

describe('"Ajukan review" menunjukkan isian yang salah', () => {
  const ask = () => userEvent.click(screen.getByRole('button', { name: 'Ajukan review' }))
  const warned = () =>
    waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(expect.stringContaining('Lengkapi isian')),
    )

  it('hanya tanpa penandatangan: toast dan fokus ke bagian penandatangan', async () => {
    mockMedia(false)
    mockMe('sekretaris')
    mockOne(letter({ signer_ids: [] }))
    open('/surat/keluar/lo1')
    await screen.findByRole('textbox', { name: 'Isi surat' })
    await ask()
    await warned()
    expect(screen.getByRole('region', { name: 'Penandatangan' })).toHaveFocus()
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('Penerima kosong dan tanpa penandatangan: fokus ke Penerima', async () => {
    mockMedia(false)
    mockMe('sekretaris')
    mockOne(letter({ signer_ids: [], recipient: '' }))
    open('/surat/keluar/lo1')
    await screen.findByRole('textbox', { name: 'Isi surat' })
    await ask()
    await warned()
    expect(screen.getByLabelText(/Penerima/)).toHaveFocus()
    expect(screen.getByText('Pilih minimal satu penandatangan')).toBeInTheDocument()
  })

  it('isian wajib kosong: pesan di kontrol dan fokus, tanpa dialog', async () => {
    mockMedia(false)
    mockMe('sekretaris')
    mockOne(letter({ signer_ids: [], fields: [field('acara', 'Acara', 'text', true)] }))
    open('/surat/keluar/lo1')
    const acara = await screen.findByLabelText(/^Acara/)
    await ask()
    await warned()
    expect(screen.getByText('Acara wajib diisi')).toBeInTheDocument()
    expect(acara).toHaveFocus()
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('pesan "wajib diisi" hilang begitu isiannya diisi', async () => {
    mockMedia(false)
    mockMe('sekretaris')
    mockOne(letter({ recipient: '', fields: [field('acara', 'Acara', 'text', true)] }))
    open('/surat/keluar/lo1')
    const acara = await screen.findByLabelText(/^Acara/)
    await ask()
    await warned()
    expect(screen.getByText('Acara wajib diisi')).toBeInTheDocument()
    await userEvent.type(acara, ' ')
    expect(screen.getByText('Acara wajib diisi')).toBeInTheDocument()
    await userEvent.type(acara, 'Rapat')
    expect(screen.queryByText('Acara wajib diisi')).toBeNull()
    expect(screen.getByText('Penerima wajib diisi')).toBeInTheDocument()
    await userEvent.type(screen.getByLabelText(/Penerima/), 'Bapak Camat')
    await waitFor(() => expect(screen.queryByText('Penerima wajib diisi')).toBeNull())
  })
})

describe('isian di tampilan baca', () => {
  it('menampilkan label dan nilai tiap isian di atas isi surat', async () => {
    mockMedia(false)
    mockMe('ketua')
    mockOne(
      letter({
        status: 'review',
        body_html: '<p>{{isian.acara}}</p>',
        fields: [
          field('acara', 'Acara'),
          field('agenda', 'Agenda', 'long_text'),
          field('hari', 'Hari', 'date'),
          field('pukul', 'Pukul', 'time'),
          field('tempat', 'Tempat'),
        ],
        field_values: {
          acara: 'Rapat Pengurus',
          agenda: 'Laporan kas\nRencana kajian',
          hari: '2026-12-25',
          pukul: '19:30',
        },
      }),
    )
    open('/surat/keluar/lo1')
    const region = await screen.findByRole('region', { name: 'Isian surat' })
    const value = (label: string) => within(region).getByText(label).nextElementSibling
    expect(value('Acara')).toHaveTextContent('Rapat Pengurus')
    expect(value('Agenda')?.textContent).toBe('Laporan kas\nRencana kajian')
    expect(value('Agenda')).toHaveClass('whitespace-pre-wrap')
    expect(value('Hari')).toHaveTextContent('Jumat, 25 Desember 2026')
    expect(value('Pukul')).toHaveTextContent('19.30')
    expect(value('Tempat')).toHaveTextContent('belum diisi')
    const body = screen.getByRole('region', { name: 'Isi surat' })
    expect(region.compareDocumentPosition(body) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('tanpa isian tidak merender apa pun', async () => {
    mockMedia(false)
    mockMe('ketua')
    mockOne(letter({ status: 'review' }))
    open('/surat/keluar/lo1')
    await screen.findByRole('region', { name: 'Isi surat' })
    expect(screen.queryByRole('region', { name: 'Isian surat' })).toBeNull()
  })
})

describe('galat yang masih benar tidak hilang saat mengetik', () => {
  const ask = () => userEvent.click(screen.getByRole('button', { name: 'Ajukan review' }))
  const typeBody = async () => {
    await userEvent.click(screen.getByRole('textbox', { name: 'Isi surat' }))
    await userEvent.keyboard('tambahan')
    await waitFor(() =>
      expect(screen.getByRole('textbox', { name: 'Isi surat' })).toHaveTextContent('tambahan'),
    )
  }

  it('"Placeholder tidak dikenal" tetap tampil selama placeholdernya masih ada', async () => {
    mockMedia(false)
    mockMe('sekretaris')
    mockOne(letter({ body_html: '<p>{{salah}}</p>' }))
    open('/surat/keluar/lo1')
    await screen.findByRole('textbox', { name: 'Isi surat' })
    await ask()
    expect(await screen.findByText('Placeholder tidak dikenal: {{salah}}')).toBeInTheDocument()
    await typeBody()
    expect(screen.getByText('Placeholder tidak dikenal: {{salah}}')).toBeInTheDocument()
  })

  it('galat server pada isian dan isi surat tetap tampil', async () => {
    mockMedia(false)
    mockMe('sekretaris')
    mockOne(letter({ fields: [field('acara', 'Acara')], field_values: { acara: 'Rapat' } }))
    server.use(
      http.post('/api/v1/letters-out/lo1/submit', () =>
        HttpResponse.json(
          {
            title: 'v',
            status: 422,
            code: 'VALIDATION_ERROR',
            errors: [
              { field: 'field_values.acara', message: 'Acara ditolak server' },
              { field: 'body_html', message: 'Isi ditolak server' },
            ],
          },
          { status: 422 },
        ),
      ),
    )
    open('/surat/keluar/lo1')
    const acara = await screen.findByLabelText(/^Acara/)
    await ask()
    await userEvent.click(await screen.findByRole('button', { name: 'Ya, ajukan' }))
    expect(await screen.findByText('Acara ditolak server')).toBeInTheDocument()
    await userEvent.type(acara, ' akbar')
    await typeBody()
    expect(screen.getByText('Acara ditolak server')).toBeInTheDocument()
    expect(screen.getByText('Isi ditolak server')).toBeInTheDocument()
  })
})
