import { useEffect, useRef, useState } from 'react'

const SRC = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
// Skrip yang tidak pernah selesai dimuat dianggap gagal.
const LOAD_TIMEOUT_MS = 15_000

interface TurnstileOptions {
  sitekey: string
  size: 'flexible'
  language: string
  callback: (token: string) => void
  'expired-callback': () => void
  'error-callback': () => void
}

declare global {
  interface Window {
    turnstile?: {
      render: (el: HTMLElement, options: TurnstileOptions) => string
      reset: (widgetId: string) => void
      remove: (widgetId: string) => void
    }
  }
}

/**
 * Widget anti-bot Cloudflare. Token sekali pakai: naikkan `resetSignal` setelah kirim yang gagal.
 * `onToken('')` berarti tidak ada token yang bisa dipakai.
 */
export function Turnstile({
  siteKey,
  resetSignal,
  onToken,
}: {
  siteKey: string
  resetSignal: number
  onToken: (token: string) => void
}) {
  const box = useRef<HTMLDivElement>(null)
  const widgetId = useRef<string>(undefined)
  const notify = useRef(onToken)
  const [attempt, setAttempt] = useState(0)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    notify.current = onToken
  }, [onToken])

  useEffect(() => {
    const mount = () => {
      if (!window.turnstile || !box.current || widgetId.current !== undefined) return
      widgetId.current = window.turnstile.render(box.current, {
        sitekey: siteKey,
        size: 'flexible',
        language: 'id',
        callback: (token) => notify.current(token),
        'expired-callback': () => notify.current(''),
        'error-callback': () => notify.current(''),
      })
    }
    let script: HTMLScriptElement | null = null
    let timer: ReturnType<typeof setTimeout> | undefined
    const stop = () => {
      clearTimeout(timer)
      script?.removeEventListener('load', onLoad)
      script?.removeEventListener('error', fail)
    }
    const fail = () => {
      stop()
      script?.remove()
      setFailed(true)
    }
    // Termuat tanpa `window.turnstile` (mis. diganti pemblokir iklan) juga gagal.
    const onLoad = () => {
      if (!window.turnstile) return fail()
      stop()
      mount()
    }
    if (window.turnstile) {
      mount()
    } else {
      script = document.querySelector<HTMLScriptElement>(`script[src="${SRC}"]`)
      if (!script) {
        script = document.createElement('script')
        script.src = SRC
        script.async = true
        document.head.append(script)
      }
      script.addEventListener('load', onLoad)
      script.addEventListener('error', fail)
      timer = setTimeout(fail, LOAD_TIMEOUT_MS)
    }
    return () => {
      stop()
      if (widgetId.current !== undefined) window.turnstile?.remove(widgetId.current)
      widgetId.current = undefined
    }
  }, [siteKey, attempt])

  useEffect(() => {
    if (resetSignal > 0 && widgetId.current !== undefined) window.turnstile?.reset(widgetId.current)
  }, [resetSignal])

  return (
    <div>
      <div ref={box} />
      {failed && (
        <div role="alert" className="text-sm text-danger-text">
          <p>Verifikasi anti-bot tidak bisa dimuat. Periksa koneksi atau pemblokir iklan.</p>
          <button
            type="button"
            className="min-h-11 font-semibold underline"
            onClick={() => {
              setFailed(false)
              setAttempt((n) => n + 1)
            }}
          >
            Muat lagi
          </button>
        </div>
      )}
    </div>
  )
}
