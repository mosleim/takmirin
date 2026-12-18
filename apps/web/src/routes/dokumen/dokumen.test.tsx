import { webcrypto } from 'node:crypto'
import { createRef } from 'react'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { SignaturePad } from '@/components/dokumen/SignaturePad'
import type { SignaturePadHandle } from '@/components/dokumen/SignaturePad'
import { ProfileSignaturePanel } from '@/components/more/ProfileSignaturePanel'
import { queryClient } from '@/lib/guards'
import { renderRoutes, renderWithProviders } from '@/test/render'
import { mockMe, server } from '@/test/server'
import { routes } from './routes'

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))

beforeAll(() => {
  if (!globalThis.crypto?.subtle) {
    Object.defineProperty(globalThis, 'crypto', { value: webcrypto, configurable: true })
  }
  if (!File.prototype.arrayBuffer) {
    Object.defineProperty(File.prototype, 'arrayBuffer', {
      value: function (this: File) {
        // isi tes ASCII; ArrayBuffer dari realm Node agar diterima crypto.subtle
        return new Promise<ArrayBuffer>((resolve) => {
          const r = new FileReader()
          r.onload = () => resolve(new TextEncoder().encode(r.result as string).buffer as ArrayBuffer)
          r.readAsText(this)
        })
      },
    })
  }
})
beforeEach(() => {
  queryClient.clear()
  document.cookie = 'csrf_token=t; path=/'
})
afterEach(() => vi.unstubAllGlobals())

function mockMedia(md: boolean) {
  vi.stubGlobal('matchMedia', (q: string) => ({
    matches: q.includes('1024') ? md : q.includes('768') ? md : false,
    media: q,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }))
}

const sig = (n: number, userId: string, status = 'pending', extra = {}) => ({
  id: `s${n}`,
  document_id: 'd1',
  signer_user_id: userId,
  signer_name: `Penandatangan ${n}`,
  step_order: n,
  status,
  signed_at: status === 'signed' ? '2026-03-02T03:00:00Z' : null,
  decline_reason: null,
  doc_sha256: null,
  ...extra,
})
const doc = (extra = {}) => ({
  id: 'd1',
  title: 'SK Kepengurusan 2026',
  category: 'keputusan',
  kind: 'upload',
  status: 'signing',
  file_id: 'f1',
  file_sha256: 'a'.repeat(64),
  signed_file_id: null,
  signed_sha256: null,
  verify_code: 'ABCD2345XYZ9',
  locked_at: '2026-03-01T00:00:00Z',
  completed_at: null,
  declined_reason: null,
  source_letter_out_id: null,
  created_by: null,
  created_at: '2026-03-01T00:00:00Z',
  updated_at: '2026-03-01T00:00:00Z',
  signers: [sig(1, 'user-2', 'signed'), sig(2, 'user-1'), sig(3, 'user-3')],
  ...extra,
})
const list = (data: unknown[]) => ({ data, meta: { page: 1, limit: 20, total: data.length } })
const open = (route: string) => renderRoutes(routes, { route })

describe('SignaturePad', () => {
  function fakeCanvas() {
    const ctx = {
      beginPath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      stroke: vi.fn(),
      arc: vi.fn(),
      fill: vi.fn(),
      clearRect: vi.fn(),
      drawImage: vi.fn(),
      fillRect: vi.fn(),
    }
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(
      ctx as unknown as CanvasRenderingContext2D,
    )
    const types: (string | undefined)[] = []
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((cb, type) => {
      types.push(type)
      cb(new Blob(['png'], { type: type ?? 'image/png' }))
    })
    return { ctx, types }
  }

  it('goresan menghasilkan PNG transparan (tanpa mengisi latar) dan hapus mengosongkan', async () => {
    const { ctx, types } = fakeCanvas()
    const ref = createRef<SignaturePadHandle>()
    const onInk = vi.fn()
    renderWithProviders(<SignaturePad ref={ref} onInkChange={onInk} />)
    const canvas = screen.getByRole('img', { name: /Kanvas tanda tangan/ })
    expect(await ref.current!.toPng()).toBeNull()

    const ev = (x: number, y: number) => ({ pointerId: 1, clientX: x, clientY: y })
    canvas.setPointerCapture = vi.fn()
    // jsdom belum punya PointerEvent: tiru dengan MouseEvent + pointerId
    class FakePointerEvent extends MouseEvent {
      pointerId: number
      constructor(type: string, init: MouseEventInit & { pointerId?: number } = {}) {
        super(type, init)
        this.pointerId = init.pointerId ?? 1
      }
    }
    vi.stubGlobal('PointerEvent', FakePointerEvent)
    fireEvent.pointerDown(canvas, ev(10, 10))
    expect(onInk).toHaveBeenCalledWith(true)
    fireEvent.pointerMove(canvas, ev(40, 30))
    fireEvent.pointerUp(canvas, ev(40, 30))
    expect(ctx.stroke).toHaveBeenCalled()

    const blob = await ref.current!.toPng()
    expect(blob).not.toBeNull()
    expect(blob!.type).toBe('image/png')
    expect(types).toContain('image/png')
    expect(ctx.fillRect).not.toHaveBeenCalled()

    act(() => ref.current!.clear())
    expect(onInk).toHaveBeenLastCalledWith(false)
    expect(await ref.current!.toPng()).toBeNull()
  })
})

describe('ProfileSignaturePanel', () => {
  it('mengunggah PNG; menolak berkas selain PNG', async () => {
    mockMe('sekretaris')
    server.use(
      http.get('/api/v1/users/me/signature', () =>
        HttpResponse.json({ data: { has_signature: false, url: null } }),
      ),
    )
    let uploaded = ''
    server.use(
      http.put('/api/v1/users/me/signature', async ({ request }) => {
        uploaded = request.headers.get('content-type') ?? ''
        return HttpResponse.json({ data: { has_signature: true, url: '/api/v1/files/s' } })
      }),
    )
    renderWithProviders(<ProfileSignaturePanel />)
    await userEvent.click(await screen.findByRole('tab', { name: 'Unggah' }))
    const input = document.querySelector('input[type="file"]') as HTMLInputElement
    await userEvent.upload(input, new File(['x'], 'a.jpg', { type: 'image/jpeg' }), {
      applyAccept: false,
    })
    expect(await screen.findByRole('alert')).toHaveTextContent('harus berupa berkas PNG')
    await userEvent.upload(input, new File(['x'], 'ttd.png', { type: 'image/png' }))
    await waitFor(() => expect(uploaded).toContain('multipart/form-data; boundary='))
  })

  it('tanpa izin documents:sign panel tidak tampil dan tidak memanggil API', async () => {
    mockMe('anggota')
    renderWithProviders(<ProfileSignaturePanel />)
    await new Promise((r) => setTimeout(r, 30))
    expect(screen.queryByRole('region', { name: 'Tanda tangan' })).toBeNull()
  })
})

describe('/dokumen', () => {
  it('tab Perlu TTD saya mengirim scope dan tersimpan di URL; kartu menampilkan kemajuan', async () => {
    mockMedia(false)
    mockMe('sekretaris')
    let url = ''
    server.use(
      http.get('/api/v1/documents', ({ request }) => {
        url = request.url
        return HttpResponse.json(list([doc()]))
      }),
    )
    const { router } = open('/dokumen')
    expect(await screen.findByText('SK Kepengurusan 2026')).toBeInTheDocument()
    expect(screen.getByText('1/3 TTD')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('tab', { name: 'Perlu TTD saya' }))
    await waitFor(() => expect(router.state.location.search).toContain('tab=perlu'))
    await waitFor(() => expect(new URL(url).searchParams.get('scope')).toBe('awaiting_my_signature'))
    expect(screen.getByRole('button', { name: /Unggah dokumen/ })).toBeInTheDocument()
  })

  it('keadaan kosong dan galat', async () => {
    mockMedia(false)
    mockMe('sekretaris')
    server.use(http.get('/api/v1/documents', () => HttpResponse.json(list([]))))
    open('/dokumen')
    expect(await screen.findByText('Belum ada dokumen')).toBeInTheDocument()
  })

  it('galat server menampilkan ErrorState', async () => {
    mockMedia(false)
    mockMe('sekretaris')
    server.use(
      http.get('/api/v1/documents', () =>
        HttpResponse.json({ code: 'INTERNAL', detail: 'Gagal' }, { status: 500 }),
      ),
    )
    open('/dokumen')
    expect(await screen.findByRole('button', { name: /Coba lagi/ })).toBeInTheDocument()
  })
})

describe('/dokumen/baru', () => {
  const candidates = {
    data: [
      { user_id: 'u-a', full_name: 'H. Ahmad', role: 'ketua', has_signature: true },
      { user_id: 'u-b', full_name: 'Siti Aminah', role: 'sekretaris', has_signature: true },
    ],
    meta: { page: 1, limit: 20, total: 2 },
  }

  it('unggah PDF, urutkan penandatangan naik/turun, konfirmasi kunci, lalu mulai TTD', async () => {
    mockMedia(false)
    mockMe('sekretaris')
    let signers: string[] = []
    let started = false
    server.use(
      http.post('/api/v1/documents', () =>
        HttpResponse.json({ data: doc({ status: 'draft', locked_at: null, signers: [] }) }, { status: 201 }),
      ),
      http.get('/api/v1/signers/candidates', () => HttpResponse.json(candidates)),
      http.put('/api/v1/documents/d1/signers', async ({ request }) => {
        signers = ((await request.json()) as { signer_user_ids: string[] }).signer_user_ids
        return HttpResponse.json({ data: doc({ status: 'draft', locked_at: null }) })
      }),
      http.post('/api/v1/documents/d1/start-signing', () => {
        started = true
        return HttpResponse.json({ data: doc() })
      }),
      http.get('/api/v1/documents/d1', () => HttpResponse.json({ data: doc() })),
    )
    const { router } = open('/dokumen/baru')
    const picker = (await screen.findByLabelText(/Berkas dokumen|Pilih berkas/, { selector: 'input[accept*="pdf"]' })) as HTMLInputElement
    await userEvent.upload(picker, new File(['%PDF'], 'sk.pdf', { type: 'application/pdf' }))
    expect(screen.getByLabelText(/Judul dokumen/)).toHaveValue('sk')
    await userEvent.click(screen.getByRole('button', { name: 'Unggah dan lanjut' }))

    expect(await screen.findByRole('heading', { name: 'Atur penandatangan' })).toBeInTheDocument()
    await userEvent.click(await screen.findByRole('button', { name: /H\. Ahmad/ }))
    await userEvent.click(screen.getByRole('button', { name: /Siti Aminah/ }))
    const order = () =>
      within(screen.getByRole('list', { name: 'Urutan penandatangan terpilih' }))
        .getAllByRole('listitem')
        .map((li) => li.textContent)
    expect(order()[0]).toContain('H. Ahmad')
    await userEvent.click(screen.getByRole('button', { name: 'Naikkan Siti Aminah' }))
    expect(order()[0]).toContain('Siti Aminah')

    await userEvent.click(screen.getByRole('button', { name: /Mulai proses TTD/ }))
    expect(await screen.findByText(/Dokumen akan terkunci/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Ya, kunci dan mulai' }))
    await waitFor(() => expect(started).toBe(true))
    expect(signers).toEqual(['u-b', 'u-a'])
    await waitFor(() => expect(router.state.location.pathname).toBe('/dokumen/d1'))
  })

  it('berkas non-PDF diarsipkan tanpa langkah penandatangan', async () => {
    mockMedia(false)
    mockMe('sekretaris')
    server.use(
      http.post('/api/v1/documents', () =>
        HttpResponse.json({ data: doc({ status: 'draft', locked_at: null, signers: [] }) }, { status: 201 }),
      ),
    )
    open('/dokumen/baru')
    const input = (await screen.findByText('Pilih berkas')).querySelector('input') as HTMLInputElement
    await userEvent.upload(input, new File(['x'], 'foto.png', { type: 'image/png' }))
    await userEvent.click(screen.getByRole('button', { name: 'Simpan sebagai arsip' }))
    expect(await screen.findByText('Dokumen diarsipkan')).toBeInTheDocument()
  })

  it('bendahara tidak boleh membuka form (403)', async () => {
    mockMedia(false)
    mockMe('bendahara')
    const { router } = open('/dokumen/baru')
    await waitFor(() => expect(router.state.location.pathname).toBe('/403'))
  })
})

describe('/dokumen/:id penandatanganan', () => {
  const mockDoc = (d: unknown) => {
    server.use(
      http.get('/api/v1/documents/d1', () => HttpResponse.json({ data: d })),
      http.get('/api/v1/users/me/signature', () =>
        HttpResponse.json({ data: { has_signature: true, url: '/api/v1/files/s1' } }),
      ),
    )
  }

  it('penandatangan giliran sekarang: tanda tangani memanggil API', async () => {
    mockMedia(false)
    mockMe('ketua')
    let signed = false
    mockDoc(doc())
    server.use(
      http.post('/api/v1/documents/d1/sign', () => {
        signed = true
        return HttpResponse.json({ data: doc({ status: 'signed' }) })
      }),
    )
    open('/dokumen/d1')
    expect(await screen.findByText('Giliran Anda menandatangani dokumen ini.')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /Tanda tangani/ }))
    expect(await screen.findByAltText('Tanda tangan Anda')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /Tanda tangani sekarang/ }))
    await waitFor(() => expect(signed).toBe(true))
  })

  it('bukan giliran Anda: tanpa tombol tanda tangan/tolak', async () => {
    mockMedia(false)
    mockMe('ketua')
    mockDoc(doc({ signers: [sig(1, 'user-2'), sig(2, 'user-1')] }))
    open('/dokumen/d1')
    expect(await screen.findByText('SK Kepengurusan 2026')).toBeInTheDocument()
    expect(screen.getByText('Giliran sekarang')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Tanda tangani/ })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Tolak' })).toBeNull()
  })

  it('tolak: alasan wajib lalu dikirim', async () => {
    mockMedia(false)
    mockMe('ketua')
    let reason = ''
    mockDoc(doc())
    server.use(
      http.post('/api/v1/documents/d1/decline', async ({ request }) => {
        reason = ((await request.json()) as { reason: string }).reason
        return HttpResponse.json({ data: doc({ status: 'declined' }) })
      }),
    )
    open('/dokumen/d1')
    await userEvent.click(await screen.findByRole('button', { name: 'Tolak' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Tolak dokumen' }))
    expect(await screen.findByText('Alasan wajib diisi')).toBeInTheDocument()
    await userEvent.type(screen.getByLabelText(/Alasan penolakan/), 'Pasal 3 perlu direvisi')
    await userEvent.click(screen.getByRole('button', { name: 'Tolak dokumen' }))
    await waitFor(() => expect(reason).toBe('Pasal 3 perlu direvisi'))
  })

  it('tanpa gambar tanda tangan: tombol tanda tangani nonaktif dan mengarah ke profil', async () => {
    mockMedia(false)
    mockMe('ketua')
    server.use(
      http.get('/api/v1/documents/d1', () => HttpResponse.json({ data: doc() })),
      http.get('/api/v1/users/me/signature', () =>
        HttpResponse.json({ data: { has_signature: false, url: null } }),
      ),
    )
    open('/dokumen/d1')
    await userEvent.click(await screen.findByRole('button', { name: /Tanda tangani/ }))
    expect(await screen.findByText('Anda belum memiliki tanda tangan.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Tanda tangani sekarang/ })).toBeDisabled()
  })

  it('dokumen selesai: tautan unduh bertanda tangan dan verifikasi publik', async () => {
    mockMedia(false)
    mockMe('sekretaris')
    mockDoc(
      doc({
        status: 'signed',
        signed_file_id: 'f2',
        signed_sha256: 'b'.repeat(64),
        signers: [sig(1, 'user-2', 'signed'), sig(2, 'user-3', 'signed')],
      }),
    )
    open('/dokumen/d1')
    const dl = await screen.findAllByRole('link', { name: /Unduh dokumen bertanda tangan/ })
    expect(dl[0]).toHaveAttribute('href', '/api/v1/documents/d1/signed-file')
    expect(screen.getByRole('link', { name: /halaman verifikasi publik/ })).toHaveAttribute(
      'href',
      '/verifikasi/ABCD2345XYZ9',
    )
  })

  it('galat memuat dokumen', async () => {
    mockMedia(false)
    mockMe('sekretaris')
    server.use(
      http.get('/api/v1/documents/d1', () =>
        HttpResponse.json({ code: 'NOT_FOUND', detail: 'Tidak ada' }, { status: 404 }),
      ),
    )
    open('/dokumen/d1')
    expect(await screen.findByText('Dokumen tidak dapat dimuat')).toBeInTheDocument()
  })
})

describe('/verifikasi/:code (publik)', () => {
  const verify = (extra = {}) => ({
    data: {
      valid: true,
      verify_code: 'ABCD2345XYZ9',
      title: 'SK Kepengurusan 2026',
      org_name: 'Masjid Al-Hikmah',
      status: 'signed',
      completed_at: '2026-03-02T03:00:00Z',
      signed_sha256: 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
      signatures: [
        { step_order: 2, signer_name: 'Siti Aminah', signed_at: '2026-03-02T03:00:00Z' },
        { step_order: 1, signer_name: 'H. Ahmad', signed_at: '2026-03-02T02:00:00Z' },
      ],
      ...extra,
    },
  })

  it('sah: tanpa login, penandatangan urut, hash lokal cocok / tidak cocok', async () => {
    server.use(http.get('/api/v1/public/verify/ABCD2345XYZ9', () => HttpResponse.json(verify())))
    open('/verifikasi/ABCD2345XYZ9')
    expect(await screen.findByRole('heading', { name: 'Dokumen sah' })).toBeInTheDocument()
    const items = within(screen.getByRole('list')).getAllByRole('listitem')
    expect(items[0]).toHaveTextContent('H. Ahmad')

    const input = document.querySelector('input[type="file"]') as HTMLInputElement
    await userEvent.upload(input, new File(['abc'], 'asli.pdf', { type: 'application/pdf' }))
    expect(await screen.findByText('Berkas cocok dengan catatan')).toBeInTheDocument()
    await userEvent.upload(input, new File(['abd'], 'palsu.pdf', { type: 'application/pdf' }))
    expect(await screen.findByText('Berkas tidak cocok dengan catatan')).toBeInTheDocument()
    // pesan menjelaskan kemungkinan memilih berkas asli (belum ditandatangani), bukan hanya "diubah"
    expect(screen.getByText(/bukan berkas asli sebelum ditandatangani/)).toBeInTheDocument()
  })

  it('tidak sah', async () => {
    server.use(
      http.get('/api/v1/public/verify/ABCD2345XYZ9', () =>
        HttpResponse.json(verify({ valid: false })),
      ),
    )
    open('/verifikasi/ABCD2345XYZ9')
    expect(await screen.findByRole('heading', { name: 'Dokumen tidak sah' })).toBeInTheDocument()
  })

  it('kode tak dikenal (404)', async () => {
    server.use(
      http.get('/api/v1/public/verify/XXXX', () =>
        HttpResponse.json({ code: 'NOT_FOUND', detail: 'x' }, { status: 404 }),
      ),
    )
    open('/verifikasi/XXXX')
    expect(await screen.findByRole('heading', { name: 'Kode tidak dikenal' })).toBeInTheDocument()
  })
})

describe('/audit', () => {
  const log = (extra = {}) => ({
    id: 'a1',
    action: 'sign',
    actor_name: 'H. Ahmad',
    actor_user_id: 'u-a',
    entity_type: 'document',
    entity_id: 'd1',
    summary: 'Menandatangani dokumen SK Kepengurusan 2026',
    changes: { status: { from: 'pending', to: 'signed' } },
    ip: '10.0.0.1',
    user_agent: 'Mozilla',
    request_id: 'req-1',
    created_at: '2026-03-02T03:00:00Z',
    ...extra,
  })

  it('daftar, filter ke URL dan API, detail perubahan di sheet', async () => {
    mockMedia(false)
    mockMe('ketua')
    let url = ''
    server.use(
      http.get('/api/v1/audit-logs', ({ request }) => {
        url = request.url
        return HttpResponse.json(list([log()]))
      }),
    )
    const { router } = open('/audit')
    expect(await screen.findByText('Menandatangani dokumen SK Kepengurusan 2026')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Filter' }))
    await userEvent.selectOptions(await screen.findByLabelText('Aksi'), 'sign')
    await userEvent.selectOptions(screen.getByLabelText('Jenis data'), 'document')
    await userEvent.click(screen.getByRole('button', { name: 'Terapkan' }))
    await waitFor(() => expect(router.state.location.search).toContain('action=sign'))
    expect(router.state.location.search).toContain('entity_type=document')
    await waitFor(() => expect(new URL(url).searchParams.get('entity_type')).toBe('document'))

    await userEvent.click(screen.getByText('Menandatangani dokumen SK Kepengurusan 2026'))
    expect(await screen.findByLabelText('Rincian perubahan')).toHaveTextContent('"to": "signed"')
  })

  it('anggota tanpa izin audit dialihkan ke /403', async () => {
    mockMedia(false)
    mockMe('anggota')
    const { router } = open('/audit')
    await waitFor(() => expect(router.state.location.pathname).toBe('/403'))
  })

  it('kosong', async () => {
    mockMedia(false)
    mockMe('ketua')
    server.use(http.get('/api/v1/audit-logs', () => HttpResponse.json(list([]))))
    open('/audit')
    expect(await screen.findByText('Belum ada aktivitas tercatat')).toBeInTheDocument()
  })
})
