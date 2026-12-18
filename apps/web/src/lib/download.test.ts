import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { downloadBlob, shareFileOrDownload } from './download'

const blob = new Blob(['%PDF-1.4'], { type: 'application/pdf' })

function setNav(share?: unknown, canShare?: unknown) {
  Object.defineProperty(navigator, 'share', { value: share, configurable: true, writable: true })
  Object.defineProperty(navigator, 'canShare', { value: canShare, configurable: true, writable: true })
}

let clicked: HTMLAnchorElement[] = []

beforeEach(() => {
  clicked = []
  URL.createObjectURL = vi.fn(() => 'blob:mock')
  URL.revokeObjectURL = vi.fn()
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    clicked.push(this)
  })
})

afterEach(() => {
  setNav(undefined, undefined)
  vi.restoreAllMocks()
})

describe('downloadBlob', () => {
  it('membuat tautan unduh bernama berkas lalu mengkliknya dan melepas URL', () => {
    vi.useFakeTimers()
    downloadBlob(blob, 'laporan.pdf')
    expect(clicked).toHaveLength(1)
    expect(clicked[0].download).toBe('laporan.pdf')
    expect(clicked[0].href).toBe('blob:mock')
    expect(document.body.contains(clicked[0])).toBe(false)
    vi.runAllTimers()
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:mock')
    vi.useRealTimers()
  })
})

describe('shareFileOrDownload', () => {
  it('memakai navigator.share bila canShare mendukung berkas', async () => {
    const share = vi.fn().mockResolvedValue(undefined)
    setNav(share, vi.fn(() => true))
    await expect(shareFileOrDownload(blob, 'k.pdf', 'application/pdf')).resolves.toBe('shared')
    const arg = share.mock.calls[0][0] as { files: File[] }
    expect(arg.files[0].name).toBe('k.pdf')
    expect(arg.files[0].type).toBe('application/pdf')
    expect(clicked).toHaveLength(0)
  })

  it('unduh biasa bila canShare menolak berkas', async () => {
    const share = vi.fn()
    setNav(share, vi.fn(() => false))
    await expect(shareFileOrDownload(blob, 'k.pdf', 'application/pdf')).resolves.toBe('downloaded')
    expect(share).not.toHaveBeenCalled()
    expect(clicked).toHaveLength(1)
  })

  it('unduh biasa bila Web Share tidak tersedia', async () => {
    setNav(undefined, undefined)
    await expect(shareFileOrDownload(blob, 'k.pdf', 'application/pdf')).resolves.toBe('downloaded')
    expect(clicked).toHaveLength(1)
  })

  it('pengguna membatalkan: tidak mengunduh', async () => {
    setNav(vi.fn().mockRejectedValue(new DOMException('x', 'AbortError')), vi.fn(() => true))
    await expect(shareFileOrDownload(blob, 'k.pdf', 'application/pdf')).resolves.toBe('cancelled')
    expect(clicked).toHaveLength(0)
  })

  it('share gagal selain dibatalkan: jatuh ke unduh biasa', async () => {
    setNav(vi.fn().mockRejectedValue(new DOMException('x', 'NotAllowedError')), vi.fn(() => true))
    await expect(shareFileOrDownload(blob, 'k.pdf', 'application/pdf')).resolves.toBe('downloaded')
    expect(clicked).toHaveLength(1)
  })
})
