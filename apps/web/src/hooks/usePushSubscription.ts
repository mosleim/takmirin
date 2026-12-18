import { useCallback, useEffect, useState } from 'react'
import { toast } from 'sonner'
import { ApiError } from '@/lib/api-mutator'
import { getPushPublicKey, subscribePush, unsubscribePush } from '@/lib/api-generated/notifications/notifications'

/**
 * - `unsupported`: browser tanpa Service Worker/Push/Notification.
 * - `ios-needs-install`: iOS Safari yang belum dipasang ke Layar Utama (push hanya jalan pada PWA terpasang, iOS >= 16.4).
 * - `denied` / `default` / `granted`: nilai `Notification.permission`.
 */
export type PushStatus = 'unsupported' | 'denied' | 'default' | 'granted' | 'ios-needs-install'

const errMsg = (e: unknown) => (e instanceof ApiError && e.detail ? e.detail : 'Terjadi kesalahan')

function isIos(): boolean {
  const ua = navigator.userAgent
  return /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
}

function isStandalone(): boolean {
  const nav = navigator as Navigator & { standalone?: boolean }
  return nav.standalone === true || (typeof matchMedia === 'function' && matchMedia('(display-mode: standalone)').matches)
}

function readStatus(): PushStatus {
  if (typeof navigator === 'undefined') return 'unsupported'
  if (isIos() && !isStandalone()) return 'ios-needs-install'
  if (!('serviceWorker' in navigator) || typeof PushManager === 'undefined' || typeof Notification === 'undefined') {
    return 'unsupported'
  }
  return Notification.permission as PushStatus
}

/** applicationServerKey VAPID (base64url) -> bytes. */
function toKeyBytes(b64url: string): Uint8Array {
  const pad = '='.repeat((4 - (b64url.length % 4)) % 4)
  const raw = atob((b64url + pad).replace(/-/g, '+').replace(/_/g, '/'))
  return Uint8Array.from(raw, (c) => c.charCodeAt(0))
}

async function currentSubscription(): Promise<PushSubscription | null> {
  const reg = await navigator.serviceWorker.ready
  return reg.pushManager.getSubscription()
}

/**
 * Izin & langganan Web Push perangkat ini (tanpa context). `subscribed` true bila perangkat sudah punya langganan aktif.
 * `enable()` meminta izin lalu mendaftarkan langganan ke server; `disable()` membatalkannya.
 */
export function usePushSubscription() {
  const [status, setStatus] = useState<PushStatus>(readStatus)
  const [subscribed, setSubscribed] = useState(false)
  const [pending, setPending] = useState(false)

  useEffect(() => {
    if (status !== 'granted') return
    let alive = true
    currentSubscription()
      .then((s) => {
        if (alive && s) setSubscribed(true)
      })
      .catch(() => undefined)
    return () => {
      alive = false
    }
  }, [status])

  const enable = useCallback(async () => {
    const st = readStatus()
    if (st === 'unsupported' || st === 'ios-needs-install') {
      setStatus(st)
      return false
    }
    setPending(true)
    try {
      const perm = await Notification.requestPermission()
      setStatus(perm as PushStatus)
      if (perm !== 'granted') return false
      const reg = await navigator.serviceWorker.ready
      const key = (await getPushPublicKey()).data.public_key
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: toKeyBytes(key) as BufferSource })
      const json = sub.toJSON()
      await subscribePush({
        endpoint: sub.endpoint,
        keys: { p256dh: json.keys?.p256dh ?? '', auth: json.keys?.auth ?? '' },
        user_agent: navigator.userAgent.slice(0, 300),
      })
      setSubscribed(true)
      toast.success('Notifikasi diaktifkan')
      return true
    } catch (e) {
      toast.error(errMsg(e))
      return false
    } finally {
      setPending(false)
    }
  }, [])

  const disable = useCallback(async () => {
    setPending(true)
    try {
      const sub = await currentSubscription()
      if (sub) {
        await unsubscribePush({ endpoint: sub.endpoint })
        await sub.unsubscribe()
      }
      setSubscribed(false)
      toast.success('Notifikasi dinonaktifkan')
      return true
    } catch (e) {
      toast.error(errMsg(e))
      return false
    } finally {
      setPending(false)
    }
  }, [])

  return { status, subscribed, pending, enable, disable }
}
