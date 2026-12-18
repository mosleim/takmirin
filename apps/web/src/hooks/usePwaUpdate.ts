import { useEffect, useRef } from 'react'
import { useRegisterSW } from 'virtual:pwa-register/react'
import { toast } from 'sonner'

const CHECK_INTERVAL_MS = 60 * 60 * 1000
const TOAST_ID = 'pwa-update'

/** Memasang service worker dan menampilkan toast persisten "Versi baru tersedia" (tanpa reload otomatis). */
export function usePwaUpdate() {
  const registration = useRef<ServiceWorkerRegistration | undefined>(undefined)
  const { needRefresh, updateServiceWorker } = useRegisterSW({
    onRegisteredSW(_url, reg) {
      registration.current = reg
    },
  })
  const [needsRefresh] = needRefresh

  useEffect(() => {
    if (!needsRefresh) return
    toast('Versi baru tersedia', {
      id: TOAST_ID,
      duration: Infinity,
      action: { label: 'Perbarui', onClick: () => void updateServiceWorker(true) },
    })
  }, [needsRefresh, updateServiceWorker])

  useEffect(() => {
    const check = () => void registration.current?.update().catch(() => undefined)
    const timer = window.setInterval(check, CHECK_INTERVAL_MS)
    const onVisible = () => document.visibilityState === 'visible' && check()
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [])
}
