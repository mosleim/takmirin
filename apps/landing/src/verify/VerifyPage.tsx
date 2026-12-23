import { useRef, useState, type FormEvent, type ReactNode } from 'react'
import { useSearchParams } from 'react-router'
import { ApiError, verifySignup, type VerifiedSignup } from '../api'
import { Field, PRIMARY, StickyBar, SubmitBar } from '../form'

const DEAD = 'Tautan tidak berlaku. Bila organisasi Anda sudah aktif, langsung buka alamatnya untuk masuk.'
const FORGOT =
  'Lupa kata sandi, atau bukan Anda yang mengisi formulir pendaftaran? Daftar lagi dengan email dan alamat yang sama.'
const GENERAL = 'Verifikasi tidak bisa diproses. Coba lagi.'
const UNAVAILABLE = 'Verifikasi tidak bisa dilakukan. Hubungi pengelola layanan ini.'

type Outcome =
  | { kind: 'form' }
  | { kind: 'active'; signup: VerifiedSignup }
  | { kind: 'dead' }
  | { kind: 'taken'; detail: string }

interface Failure {
  /** Galat di isian kata sandi. */
  password?: string
  /** Server menolak sandinya (bukan sekadar isian kosong). */
  mismatch?: boolean
  general?: string
}

/** Galat yang tetap di formulir. `detail` 422/500 tidak ditampilkan. */
function fromServer(err: unknown): Failure {
  if (!(err instanceof ApiError)) return { general: GENERAL }
  switch (err.status) {
    case 0:
      return { general: 'Tidak bisa menghubungi server. Coba lagi.' }
    case 429:
      return { general: err.detail || 'Terlalu banyak percobaan. Coba lagi nanti.' }
    case 422: {
      const password = err.errors.find((e) => e.field === 'password')?.message
      return password ? { password, mismatch: true } : { general: GENERAL }
    }
    default:
      if (err.status >= 500) return { general: 'Terjadi kesalahan di server. Coba kirim lagi.' }
      // 4xx lain (mis. 404) tidak akan berubah bila diulang.
      return { general: err.status >= 400 ? UNAVAILABLE : GENERAL }
  }
}

/** Halaman tujuan tautan di email. API baru dipanggil setelah tombol ditekan. */
export function VerifyPage() {
  const [params] = useSearchParams()
  const token = params.get('token') ?? ''
  const [password, setPassword] = useState('')
  const [failure, setFailure] = useState<Failure>({})
  const [outcome, setOutcome] = useState<Outcome>({ kind: 'form' })
  const [pending, setPending] = useState(false)
  // Penjaga klik ganda: state `pending` baru terlihat setelah render berikutnya.
  const busy = useRef(false)
  const input = useRef<HTMLDivElement>(null)

  const fail = (next: Failure) => {
    setFailure(next)
    if (next.password) input.current?.querySelector('input')?.focus()
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (busy.current) return
    if (!password) return fail({ password: 'Kata sandi wajib diisi' })
    setFailure({})
    busy.current = true
    setPending(true)
    try {
      setOutcome({ kind: 'active', signup: await verifySignup(token, password) })
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setOutcome(
          err.code === 'INVALID_STATE'
            ? { kind: 'dead' }
            : { kind: 'taken', detail: err.detail || 'Alamat sudah dipakai' },
        )
      } else {
        fail(fromServer(err))
      }
    } finally {
      busy.current = false
      setPending(false)
    }
  }

  // Batas panjang mengikuti kontrak SignupVerifyRequest.
  const dead = !token || token.length > 200 || outcome.kind === 'dead'

  let content: ReactNode
  if (dead) {
    content = (
      <>
        <Message>{DEAD}</Message>
        <SignupAgain />
      </>
    )
  } else if (outcome.kind === 'taken') {
    content = (
      <>
        <Message>{outcome.detail}</Message>
        <SignupAgain />
      </>
    )
  } else if (outcome.kind === 'active') {
    const { login_url } = outcome.signup
    content = (
      <>
        <div className="rounded-lg border border-border bg-surface p-4">
          <h2 ref={focusOnMount} tabIndex={-1} className="text-xl font-bold">
            Organisasi sudah aktif
          </h2>
          <p className="mt-2 text-muted">Alamat organisasi Anda:</p>
          <p className="font-semibold break-all">{hostOf(login_url)}</p>
          <p className="mt-2 text-muted">Masuk dengan email dan kata sandi yang Anda isi saat mendaftar.</p>
        </div>
        <StickyBar>
          <a href={login_url} className={PRIMARY}>
            Masuk
          </a>
        </StickyBar>
      </>
    )
  } else {
    content = (
      <form noValidate onSubmit={submit} className="flex flex-col gap-4">
        <div ref={input}>
          <Field
            label="Kata sandi"
            name="password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => {
              setPassword(e.target.value)
              setFailure({})
            }}
            hint="Kata sandi yang Anda isi saat mendaftar."
            error={failure.password}
            announce
            note={failure.mismatch ? FORGOT : undefined}
          />
        </div>
        <SubmitBar error={failure.general ?? ''} pending={pending} pendingLabel="Mengaktifkan…">
          Aktifkan organisasi
        </SubmitBar>
      </form>
    )
  }

  return (
    <main className="mx-auto flex max-w-lg flex-col gap-4 px-4 py-6">
      <h1 className="text-2xl font-bold">Verifikasi pendaftaran</h1>
      {content}
    </main>
  )
}

function SignupAgain() {
  return (
    <StickyBar>
      <a href="/" className={PRIMARY}>
        Daftar lagi
      </a>
    </StickyBar>
  )
}

// Di luar komponen agar ref-nya stabil: fokus sekali saat muncul, bukan tiap render.
function focusOnMount(el: HTMLElement | null) {
  el?.focus()
}

function Message({ children }: { children: ReactNode }) {
  return (
    <p ref={focusOnMount} tabIndex={-1} className="rounded-lg border border-border bg-surface p-4 break-words">
      {children}
    </p>
  )
}

function hostOf(url: string): string {
  try {
    return new URL(url).host
  } catch {
    return url
  }
}
