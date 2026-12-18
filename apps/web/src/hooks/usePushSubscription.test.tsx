import { act, waitFor } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { renderHookWithProviders } from '@/test/render'
import { server } from '@/test/server'
import { usePushSubscription } from './usePushSubscription'

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }))
vi.mock('sonner', () => ({ toast }))

const UA_DESKTOP = 'Mozilla/5.0 (X11; Linux x86_64) Chrome/130'
const UA_IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Safari/604.1'

// kunci VAPID uji (base64url, 65 byte)
const VAPID = 'BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U'

function mockBrowser(opts: { permission?: NotificationPermission; request?: NotificationPermission; ua?: string; existing?: boolean; standalone?: boolean; push?: boolean }) {
  const sub = {
    endpoint: 'https://push.example/abc',
    toJSON: () => ({ keys: { p256dh: 'P256', auth: 'AUTH' } }),
    unsubscribe: vi.fn().mockResolvedValue(true),
  }
  const pushManager = {
    getSubscription: vi.fn().mockResolvedValue(opts.existing ? sub : null),
    subscribe: vi.fn().mockResolvedValue(sub),
  }
  const requestPermission = vi.fn().mockResolvedValue(opts.request ?? 'granted')
  Object.defineProperty(navigator, 'userAgent', { value: opts.ua ?? UA_DESKTOP, configurable: true })
  Object.defineProperty(navigator, 'standalone', { value: opts.standalone, configurable: true })
  if (opts.push === false) {
    Reflect.deleteProperty(navigator, 'serviceWorker')
    vi.stubGlobal('PushManager', undefined)
  } else {
    Object.defineProperty(navigator, 'serviceWorker', { value: { ready: Promise.resolve({ pushManager }) }, configurable: true })
    vi.stubGlobal('PushManager', function PushManager() {})
  }
  vi.stubGlobal('Notification', { permission: opts.permission ?? 'default', requestPermission })
  return { sub, pushManager, requestPermission }
}

beforeEach(() => {
  toast.success.mockReset()
  toast.error.mockReset()
})
afterEach(() => {
  vi.unstubAllGlobals()
  Reflect.deleteProperty(navigator, 'standalone')
  Object.defineProperty(navigator, 'userAgent', { value: UA_DESKTOP, configurable: true })
})

describe('usePushSubscription: status', () => {
  it.each([['default'], ['denied'], ['granted']] as const)('mencerminkan izin %s', (perm) => {
    mockBrowser({ permission: perm })
    const { result } = renderHookWithProviders(() => usePushSubscription())
    expect(result.current.status).toBe(perm)
  })

  it('unsupported tanpa Service Worker/PushManager', () => {
    mockBrowser({ push: false })
    const { result } = renderHookWithProviders(() => usePushSubscription())
    expect(result.current.status).toBe('unsupported')
  })

  it('ios-needs-install di iOS Safari yang belum dipasang ke Layar Utama', () => {
    mockBrowser({ ua: UA_IPHONE, push: false })
    const { result } = renderHookWithProviders(() => usePushSubscription())
    expect(result.current.status).toBe('ios-needs-install')
  })

  it('iOS yang sudah dipasang (standalone) memakai izin normal', () => {
    mockBrowser({ ua: UA_IPHONE, standalone: true, permission: 'default' })
    const { result } = renderHookWithProviders(() => usePushSubscription())
    expect(result.current.status).toBe('default')
  })

  it('subscribed true bila perangkat sudah punya langganan', async () => {
    mockBrowser({ permission: 'granted', existing: true })
    const { result } = renderHookWithProviders(() => usePushSubscription())
    await waitFor(() => expect(result.current.subscribed).toBe(true))
  })
})

describe('usePushSubscription: enable/disable', () => {
  it('enable: izin -> subscribe dengan kunci server -> subscribePush', async () => {
    const m = mockBrowser({ permission: 'default', request: 'granted' })
    let body: unknown
    server.use(
      http.get('/api/v1/push/public-key', () => HttpResponse.json({ data: { public_key: VAPID } })),
      http.post('/api/v1/push/subscriptions', async ({ request }) => {
        body = await request.json()
        return HttpResponse.json({ data: { ok: true } }, { status: 201 })
      }),
    )
    const { result } = renderHookWithProviders(() => usePushSubscription())
    let ok = false
    await act(async () => {
      ok = await result.current.enable()
    })
    expect(ok).toBe(true)
    expect(m.requestPermission).toHaveBeenCalledOnce()
    const arg = m.pushManager.subscribe.mock.calls[0][0] as { userVisibleOnly: boolean; applicationServerKey: Uint8Array }
    expect(arg.userVisibleOnly).toBe(true)
    expect(arg.applicationServerKey).toHaveLength(65)
    expect(arg.applicationServerKey[0]).toBe(0x04)
    expect(body).toMatchObject({ endpoint: 'https://push.example/abc', keys: { p256dh: 'P256', auth: 'AUTH' } })
    expect(result.current.status).toBe('granted')
    expect(result.current.subscribed).toBe(true)
    expect(toast.success).toHaveBeenCalled()
  })

  it('enable ditolak pengguna: status denied, tidak subscribe', async () => {
    const m = mockBrowser({ permission: 'default', request: 'denied' })
    const { result } = renderHookWithProviders(() => usePushSubscription())
    let ok = true
    await act(async () => {
      ok = await result.current.enable()
    })
    expect(ok).toBe(false)
    expect(result.current.status).toBe('denied')
    expect(m.pushManager.subscribe).not.toHaveBeenCalled()
  })

  it('enable di iOS yang belum dipasang tidak meminta izin', async () => {
    const m = mockBrowser({ ua: UA_IPHONE, push: false })
    const { result } = renderHookWithProviders(() => usePushSubscription())
    await act(async () => {
      expect(await result.current.enable()).toBe(false)
    })
    expect(m.requestPermission).not.toHaveBeenCalled()
  })

  it('enable gagal di server: toast galat memakai ApiError.detail', async () => {
    mockBrowser({ permission: 'default', request: 'granted' })
    server.use(
      http.get('/api/v1/push/public-key', () => HttpResponse.json({ data: { public_key: VAPID } })),
      http.post('/api/v1/push/subscriptions', () =>
        HttpResponse.json({ type: 'about:blank', title: 'x', status: 422, code: 'VALIDATION_ERROR', detail: 'Endpoint tidak valid' }, { status: 422 }),
      ),
    )
    const { result } = renderHookWithProviders(() => usePushSubscription())
    await act(async () => {
      expect(await result.current.enable()).toBe(false)
    })
    expect(toast.error).toHaveBeenCalledWith('Endpoint tidak valid')
    expect(result.current.subscribed).toBe(false)
  })

  it('disable: unsubscribePush lalu unsubscribe di browser', async () => {
    const m = mockBrowser({ permission: 'granted', existing: true })
    let body: unknown
    server.use(
      http.delete('/api/v1/push/subscriptions', async ({ request }) => {
        body = await request.json()
        return new HttpResponse(null, { status: 204 })
      }),
    )
    const { result } = renderHookWithProviders(() => usePushSubscription())
    await waitFor(() => expect(result.current.subscribed).toBe(true))
    await act(async () => {
      await result.current.disable()
    })
    expect(body).toEqual({ endpoint: 'https://push.example/abc' })
    expect(m.sub.unsubscribe).toHaveBeenCalledOnce()
    expect(result.current.subscribed).toBe(false)
  })
})
