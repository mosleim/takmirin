import { useRef, useState, type FormEvent, type InputHTMLAttributes, type ReactNode } from 'react'
import { ApiError, createSignup, type SignupBody } from '../api'
import { config } from '../config'
import { Turnstile } from './Turnstile'
import { slugError, useSlugCheck } from './useSlugCheck'

type Values = Omit<SignupBody, 'turnstile_token'>
type FieldName = Exclude<keyof Values, 'org_kind'> | 'turnstile_token'
type Errors = Partial<Record<FieldName, string>>

// Urutan tampil; kolom galat pertama mendapat fokus.
const FIELDS: FieldName[] = ['org_name', 'slug', 'full_name', 'email', 'password', 'turnstile_token']

const EMPTY: Values = { org_name: '', org_kind: 'masjid', slug: '', full_name: '', email: '', password: '' }

const NEED_TURNSTILE = 'Selesaikan verifikasi anti-bot dulu.'
const GENERAL = 'Pendaftaran tidak bisa diproses. Periksa isian lalu coba lagi.'

const INPUT =
  'min-h-11 w-full min-w-0 scroll-mb-28 rounded-sm border border-border bg-surface px-3 text-base text-text aria-invalid:border-danger'

function toSlug(name: string): string {
  return name
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/['’`]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+/, '')
    .slice(0, 40)
    .replace(/-+$/, '')
}

function nameError(label: string, value: string, max: number): string | undefined {
  if (!value) return `${label} wajib diisi`
  if (value.length > max) return `${label} maksimal ${max} karakter`
  if (value.includes('://') || value.toLowerCase().includes('www.')) return `${label} tidak boleh memuat tautan`
}

/** Batas kontrak SignupRequest (packages/openapi/openapi.yaml). Nilai sudah dipangkas. */
function validate(v: Values): Errors {
  const errors: Errors = {
    org_name: nameError('Nama organisasi', v.org_name, 120),
    slug: slugError(v.slug) ?? undefined,
    full_name: nameError('Nama Anda', v.full_name, 100),
    email: v.email.length > 254 || !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(v.email) ? 'Email tidak valid' : undefined,
    password:
      [...v.password].length < 12
        ? 'Minimal 12 karakter'
        : v.password.length > 128
          ? 'Maksimal 128 karakter'
          : undefined,
  }
  return Object.fromEntries(Object.entries(errors).filter(([, message]) => message))
}

/** Galat server dibagi ke kolom; `general` untuk yang tidak milik kolom mana pun. `detail` 422/500 tidak ditampilkan. */
function fromServer(err: unknown): { errors: Errors; general: string } {
  const only = (general: string) => ({ errors: {}, general })
  if (!(err instanceof ApiError)) return only(GENERAL)
  switch (err.status) {
    case 0:
      return only('Tidak bisa menghubungi server. Coba lagi.')
    case 409:
      return { errors: { slug: err.detail || 'Alamat sudah dipakai' }, general: '' }
    case 429:
      return only(err.detail || 'Terlalu banyak percobaan. Coba lagi nanti.')
    case 422: {
      const known = err.errors.filter((e) => (FIELDS as string[]).includes(e.field))
      const errors: Errors = Object.fromEntries(known.map((e) => [e.field, e.message]))
      return { errors, general: known.length ? '' : GENERAL }
    }
    default:
      return only(err.status >= 500 ? 'Terjadi kesalahan di server. Coba kirim lagi.' : GENERAL)
  }
}

export function SignupForm() {
  const [values, setValues] = useState(EMPTY)
  const [slugEdited, setSlugEdited] = useState(false)
  const [errors, setErrors] = useState<Errors>({})
  const [general, setGeneral] = useState('')
  const [pending, setPending] = useState(false)
  const [sentTo, setSentTo] = useState('')
  const [token, setToken] = useState('')
  const [resetSignal, setResetSignal] = useState(0)
  // Penjaga klik ganda: state `pending` baru terlihat setelah render berikutnya.
  const busy = useRef(false)
  const form = useRef<HTMLFormElement>(null)
  const slugStatus = useSlugCheck(values.slug)
  const siteKey = config.turnstileSiteKey

  const change = (patch: Partial<Values>) => {
    setValues((v) => ({ ...v, ...patch }))
    setErrors((e) => {
      const next = { ...e }
      for (const key of Object.keys(patch)) delete next[key as FieldName]
      return next
    })
  }

  const onToken = (next: string) => {
    setToken(next)
    if (next) setErrors((e) => (e.turnstile_token === NEED_TURNSTILE ? { ...e, turnstile_token: undefined } : e))
  }

  const showErrors = (next: Errors) => {
    setErrors(next)
    const first = FIELDS.find((name) => next[name])
    if (first) (form.current?.elements.namedItem(first) as HTMLElement | null)?.focus()
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (busy.current) return
    setGeneral('')
    const body: Values = {
      ...values,
      org_name: values.org_name.trim(),
      full_name: values.full_name.trim(),
      email: values.email.trim(),
    }
    const invalid = validate(body)
    if (siteKey && !token) invalid.turnstile_token = NEED_TURNSTILE
    showErrors(invalid)
    if (Object.keys(invalid).length) return

    busy.current = true
    setPending(true)
    try {
      await createSignup(siteKey ? { ...body, turnstile_token: token } : body)
      setSentTo(body.email)
    } catch (err) {
      const failure = fromServer(err)
      showErrors(failure.errors)
      setGeneral(failure.general)
      // Token sekali pakai: minta yang baru untuk kirim berikutnya.
      setToken('')
      setResetSignal((n) => n + 1)
    } finally {
      busy.current = false
      setPending(false)
    }
  }

  if (sentTo) {
    return (
      <div className="rounded-lg border border-border bg-surface p-4">
        <h2 ref={(el) => el?.focus()} tabIndex={-1} className="text-xl font-bold">
          Cek email Anda
        </h2>
        <p className="mt-2 text-muted">
          Kami mengirim tautan verifikasi ke <strong className="break-all text-text">{sentTo}</strong>.
        </p>
        <p className="mt-2 text-muted">
          Buka tautan itu untuk mengaktifkan organisasi, dengan kata sandi yang baru saja Anda isi. Bila belum ada,
          periksa folder spam.
        </p>
      </div>
    )
  }

  const text = (name: Exclude<FieldName, 'slug' | 'turnstile_token'>) => ({
    name,
    value: values[name],
    onChange: (e: { target: { value: string } }) => change({ [name]: e.target.value }),
  })

  return (
    <form ref={form} noValidate onSubmit={submit} className="flex flex-col gap-4">
      <Field
        label="Nama organisasi"
        {...text('org_name')}
        onChange={(e) => {
          const org_name = e.target.value
          change(slugEdited ? { org_name } : { org_name, slug: toSlug(org_name) })
        }}
        autoComplete="organization"
        error={errors.org_name}
      />

      <fieldset>
        <legend className="mb-1 text-sm font-semibold">Jenis</legend>
        <div className="grid grid-cols-2 gap-2">
          {(['masjid', 'umum'] as const).map((kind) => (
            <label
              key={kind}
              className="flex min-h-11 items-center gap-2 rounded-sm border border-border bg-surface px-3 has-checked:border-primary has-checked:bg-primary-soft"
            >
              <input
                type="radio"
                name="org_kind"
                className="size-4 accent-(--primary)"
                checked={values.org_kind === kind}
                onChange={() => change({ org_kind: kind })}
              />
              {kind === 'masjid' ? 'Masjid' : 'Umum'}
            </label>
          ))}
        </div>
      </fieldset>

      <Field
        label="Alamat"
        name="slug"
        value={values.slug}
        onChange={(e) => {
          setSlugEdited(true)
          change({ slug: e.target.value.toLowerCase().replace(/\s+/g, '-') })
        }}
        autoCapitalize="none"
        autoComplete="off"
        spellCheck={false}
        error={errors.slug}
        suffix={config.baseDomain && `.${config.baseDomain}`}
        status={
          !errors.slug &&
          slugStatus &&
          (slugStatus === 'checking' ? (
            <span className="text-subtle">Memeriksa alamat…</span>
          ) : slugStatus.available ? (
            <span className="text-success-text">Alamat tersedia</span>
          ) : (
            <span className="text-warning-text">{slugStatus.reason ?? 'Alamat sudah dipakai'}</span>
          ))
        }
      />

      <Field label="Nama Anda" {...text('full_name')} autoComplete="name" error={errors.full_name} />
      <Field label="Email" {...text('email')} type="email" autoComplete="email" error={errors.email} />
      <Field
        label="Kata sandi"
        {...text('password')}
        type="password"
        autoComplete="new-password"
        hint="Minimal 12 karakter"
        error={errors.password}
      />

      {siteKey && <Turnstile siteKey={siteKey} resetSignal={resetSignal} onToken={onToken} />}
      {errors.turnstile_token && (
        <p role="alert" className="text-sm text-danger-text">
          {errors.turnstile_token}
        </p>
      )}

      <div className="sticky bottom-0 border-t border-border bg-bg pt-3 pb-[max(12px,env(safe-area-inset-bottom))]">
        {general && (
          <p role="alert" className="mb-2 rounded-sm bg-danger-soft px-3 py-2 text-sm break-words text-danger-text">
            {general}
          </p>
        )}
        <button
          type="submit"
          disabled={pending}
          className="min-h-(--size-btn-lg) w-full rounded-md bg-primary px-4 font-semibold text-on-primary hover:bg-primary-hover disabled:opacity-60"
        >
          {pending ? 'Mengirim…' : 'Daftar'}
        </button>
      </div>
    </form>
  )
}

function Field({
  label,
  name,
  error,
  hint,
  status,
  suffix,
  ...input
}: InputHTMLAttributes<HTMLInputElement> & {
  label: string
  name: string
  error?: string
  hint?: string
  status?: ReactNode
  suffix?: string
}) {
  const id = `daftar-${name}`
  const described = [hint && `${id}-hint`, status && `${id}-status`, error && `${id}-error`].filter(Boolean).join(' ')
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-sm font-semibold">
        {label}
      </label>
      <div className="flex items-center gap-2">
        <input
          id={id}
          name={name}
          className={INPUT}
          aria-invalid={error ? true : undefined}
          aria-describedby={described || undefined}
          {...input}
        />
        {suffix && <span className="max-w-1/2 text-sm break-all text-muted">{suffix}</span>}
      </div>
      {hint && (
        <p id={`${id}-hint`} className="mt-1 text-sm text-subtle">
          {hint}
        </p>
      )}
      {status && (
        <p id={`${id}-status`} aria-live="polite" className="mt-1 text-sm break-words">
          {status}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} className="mt-1 text-sm break-words text-danger-text">
          {error}
        </p>
      )}
    </div>
  )
}
