import { CircleAlert, CircleCheck, FileSearch } from 'lucide-react'
import { useId, useState } from 'react'
import { cn } from '@/lib/cn'
import { sha256Hex } from '@/lib/sha256'

type Outcome =
  | { kind: 'idle' }
  | { kind: 'busy'; name: string }
  | { kind: 'ok' | 'no'; name: string; hash: string }
  | { kind: 'error' }
  | { kind: 'insecure' }

/**
 * Cek keaslian berkas PDF lokal: SHA-256 dihitung di browser (tidak ada yang diunggah) lalu dibandingkan
 * dengan hash dokumen bertanda tangan yang tercatat.
 */
export function VerifyFileCheck({ expected }: { expected: string | null | undefined }) {
  const id = useId()
  const [out, setOut] = useState<Outcome>({ kind: 'idle' })

  const check = async (file: File | undefined) => {
    if (!file || !expected) return
    setOut({ kind: 'busy', name: file.name })
    if (typeof crypto === 'undefined' || !crypto.subtle) {
      setOut({ kind: 'insecure' })
      return
    }
    try {
      const hash = await sha256Hex(file)
      setOut({ kind: hash === expected.toLowerCase() ? 'ok' : 'no', name: file.name, hash })
    } catch {
      setOut({ kind: 'error' })
    }
  }

  return (
    <section aria-labelledby={`${id}-t`} className="space-y-3">
      <h2 id={`${id}-t`} className="flex items-center gap-2 text-lg font-semibold">
        <FileSearch aria-hidden className="size-5 text-primary" />
        Cek keaslian berkas
      </h2>
      <p className="text-sm text-muted">
        Pilih berkas PDF dokumen bertanda tangan yang Anda pegang. Sidik jarinya dihitung di perangkat Anda;
        berkas tidak diunggah ke mana pun.
      </p>
      {expected ? (
        <label
          htmlFor={id}
          className="flex min-h-(--size-btn-lg) cursor-pointer items-center justify-center gap-2 rounded-md border border-border bg-surface px-4 text-base font-semibold hover:bg-primary-soft focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-primary"
        >
          <FileSearch aria-hidden className="size-5 text-primary" />
          Pilih berkas PDF
          <input
            id={id}
            type="file"
            accept="application/pdf"
            className="sr-only"
            onChange={(e) => {
              void check(e.target.files?.[0])
              e.target.value = ''
            }}
          />
        </label>
      ) : (
        <p className="rounded-md border border-dashed border-border p-3 text-sm text-muted">
          Pengecekan berkas tersedia setelah dokumen selesai ditandatangani.
        </p>
      )}
      <div aria-live="polite">
        {out.kind === 'busy' && <p className="text-sm text-muted">Menghitung sidik jari {out.name}...</p>}
        {out.kind === 'error' && (
          <p role="alert" className="text-sm font-medium text-danger-text">
            Berkas tidak dapat dibaca. Coba pilih ulang.
          </p>
        )}
        {out.kind === 'insecure' && (
          <p role="alert" className="text-sm font-medium text-danger-text">
            Pengecekan berkas memerlukan sambungan aman (HTTPS). Buka halaman ini lewat alamat https.
          </p>
        )}
        {(out.kind === 'ok' || out.kind === 'no') && (
          <div
            className={cn(
              'flex gap-3 rounded-md p-3',
              out.kind === 'ok' ? 'bg-success-soft text-success-text' : 'bg-danger-soft text-danger-text',
            )}
          >
            {out.kind === 'ok' ? (
              <CircleCheck aria-hidden className="mt-0.5 size-6 shrink-0" />
            ) : (
              <CircleAlert aria-hidden className="mt-0.5 size-6 shrink-0" />
            )}
            <div className="min-w-0">
              <p className="font-semibold">
                {out.kind === 'ok' ? 'Berkas cocok dengan catatan' : 'Berkas tidak cocok dengan catatan'}
              </p>
              <p className="text-sm break-words">
                {out.kind === 'ok'
                  ? `${out.name} identik dengan dokumen bertanda tangan yang terdaftar.`
                  : `${out.name} berbeda dari dokumen bertanda tangan yang terdaftar. Pastikan yang dipilih adalah PDF hasil akhir (bertanda tangan, dengan Lembar Pengesahan), bukan berkas asli sebelum ditandatangani. Bila sudah benar, berkas mungkin telah diubah.`}
              </p>
              <p className="mt-1 font-mono text-xs break-all">{out.hash}</p>
            </div>
          </div>
        )}
      </div>
    </section>
  )
}
