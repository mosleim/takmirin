import { render } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { usePwaUpdate } from './usePwaUpdate'

const toast = vi.fn()
const updateServiceWorker = vi.fn()
let needRefresh = false

vi.mock('sonner', () => ({ toast: (...a: unknown[]) => toast(...a) }))
vi.mock('virtual:pwa-register/react', () => ({
  useRegisterSW: () => ({
    needRefresh: [needRefresh, vi.fn()],
    offlineReady: [false, vi.fn()],
    updateServiceWorker,
  }),
}))

function Probe() {
  usePwaUpdate()
  return null
}

beforeEach(() => {
  toast.mockReset()
  updateServiceWorker.mockReset()
})

describe('usePwaUpdate', () => {
  it('tanpa pembaruan: tidak ada toast', () => {
    needRefresh = false
    render(<Probe />)
    expect(toast).not.toHaveBeenCalled()
  })
  it('ada pembaruan: toast persisten dengan tombol Perbarui; klik memuat ulang lewat updateServiceWorker(true)', () => {
    needRefresh = true
    render(<Probe />)
    expect(toast).toHaveBeenCalledTimes(1)
    const [msg, opts] = toast.mock.calls[0]
    expect(msg).toBe('Versi baru tersedia')
    expect(opts.duration).toBe(Infinity)
    expect(opts.action.label).toBe('Perbarui')
    expect(updateServiceWorker).not.toHaveBeenCalled() // tidak ada reload otomatis
    opts.action.onClick()
    expect(updateServiceWorker).toHaveBeenCalledWith(true)
  })
})
