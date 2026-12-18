import type { ReactNode } from 'react'
import { CircleHelp, ShieldCheck, ShieldX } from 'lucide-react'
import { useParams } from 'react-router'
import { STATUS_LABEL } from '@/components/dokumen/labels'
import { VerifyFileCheck } from '@/components/dokumen/VerifyFileCheck'
import { BrandMark } from '@/components/more/BrandMark'
import { Card } from '@/components/ui/Card'
import { ErrorState } from '@/components/ui/ErrorState'
import { Skeleton } from '@/components/ui/Skeleton'
import { useVerifyDocument } from '@/hooks/useVerifyDocument'
import { ApiError } from '@/lib/api-mutator'
import { cn } from '@/lib/cn'
import { formatDateTime } from '@/lib/format'

function Shell({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-dvh bg-bg text-text">
      <header className="border-b border-border bg-surface">
        <div className="mx-auto flex max-w-xl items-center gap-3 px-4 py-3">
          <BrandMark className="size-9" />
          <div>
            <p className="font-bold">Takmirin</p>
            <p className="text-xs text-muted">Verifikasi dokumen elektronik</p>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-xl space-y-4 px-4 pt-6 pb-[calc(2rem+env(safe-area-inset-bottom))]">
        {children}
      </main>
    </div>
  )
}

function Hash({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="font-mono text-xs break-all">{value}</dd>
    </div>
  )
}

export function Component() {
  const { code } = useParams()
  const query = useVerifyDocument(code)
  const r = query.data?.data

  if (query.isLoading) {
    return (
      <Shell>
        <div aria-busy="true" aria-label="Memeriksa dokumen" className="space-y-3">
          <Skeleton className="h-40 w-full" />
          <Skeleton className="h-32 w-full" />
        </div>
      </Shell>
    )
  }
  if (query.error instanceof ApiError && query.error.status === 404) {
    return (
      <Shell>
        <Card className="flex flex-col items-center py-10 text-center" role="alert">
          <span className="mb-4 grid size-16 place-items-center rounded-full bg-warning-soft text-warning-text">
            <CircleHelp aria-hidden className="size-8" />
          </span>
          <h1 className="text-xl font-bold">Kode tidak dikenal</h1>
          <p className="mt-1 max-w-xs text-sm text-muted">
            Tidak ada dokumen dengan kode <span className="font-mono">{code}</span>. Periksa kembali kode pada
            Lembar Pengesahan atau pindai ulang kode QR.
          </p>
        </Card>
      </Shell>
    )
  }
  if (query.error || !r) {
    return (
      <Shell>
        <ErrorState title="Verifikasi gagal dimuat" error={query.error} onRetry={() => void query.refetch()} />
      </Shell>
    )
  }

  const signers = [...(r.signatures ?? [])].sort((a, b) => a.step_order - b.step_order)
  return (
    <Shell>
      <Card
        className={cn(
          'flex flex-col items-center py-8 text-center',
          r.valid ? 'border-success' : 'border-danger',
        )}
        data-testid="verify-result"
      >
        <span
          className={cn(
            'mb-4 grid size-20 place-items-center rounded-full',
            r.valid ? 'bg-success-soft text-success-text' : 'bg-danger-soft text-danger-text',
          )}
        >
          {r.valid ? <ShieldCheck aria-hidden className="size-11" /> : <ShieldX aria-hidden className="size-11" />}
        </span>
        <h1 className={cn('text-2xl font-bold', r.valid ? 'text-success-text' : 'text-danger-text')}>
          {r.valid ? 'Dokumen sah' : 'Dokumen tidak sah'}
        </h1>
        <p className="mt-1 max-w-sm text-sm text-muted">
          {r.valid
            ? 'Dokumen ini ditandatangani secara elektronik dan berkas tersimpan sesuai dengan catatan.'
            : r.status && r.status !== 'signed'
              ? 'Proses tanda tangan dokumen ini belum selesai atau tidak dilanjutkan.'
              : 'Berkas tersimpan tidak sesuai dengan catatan atau dokumen tidak ditemukan sebagai dokumen bertanda tangan.'}
        </p>
      </Card>

      <Card className="space-y-3">
        {r.title && <h2 className="text-lg font-bold break-words">{r.title}</h2>}
        <dl className="space-y-3">
          {r.org_name && (
            <div>
              <dt className="text-sm text-muted">Organisasi</dt>
              <dd className="font-medium">{r.org_name}</dd>
            </div>
          )}
          {r.status && (
            <div>
              <dt className="text-sm text-muted">Status</dt>
              <dd className="font-medium">{STATUS_LABEL[r.status]}</dd>
            </div>
          )}
          {r.completed_at && (
            <div>
              <dt className="text-sm text-muted">Selesai ditandatangani</dt>
              <dd className="font-medium">{formatDateTime(r.completed_at)}</dd>
            </div>
          )}
          <div>
            <dt className="text-sm text-muted">Kode verifikasi</dt>
            <dd className="font-mono text-sm">{r.verify_code}</dd>
          </div>
        </dl>
      </Card>

      {signers.length > 0 && (
        <section aria-labelledby="penandatangan" className="space-y-2">
          <h2 id="penandatangan" className="text-lg font-semibold">
            Penandatangan
          </h2>
          <ol className="space-y-2">
            {signers.map((s) => (
              <li
                key={s.step_order}
                className="flex items-center gap-3 rounded-lg border border-border bg-surface p-3"
              >
                <span className="grid size-8 shrink-0 place-items-center rounded-full bg-primary-soft text-sm font-bold text-primary tabular">
                  {s.step_order}
                </span>
                <div className="min-w-0">
                  <p className="font-semibold break-words">{s.signer_name}</p>
                  <p className="text-xs text-muted">{formatDateTime(s.signed_at)}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>
      )}

      {r.signed_sha256 && (
        <Card>
          <dl>
            <Hash label="SHA-256 dokumen bertanda tangan" value={r.signed_sha256} />
          </dl>
        </Card>
      )}

      <Card>
        <VerifyFileCheck expected={r.signed_sha256} />
      </Card>
    </Shell>
  )
}
