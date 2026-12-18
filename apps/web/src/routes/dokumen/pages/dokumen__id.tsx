import {
  ArrowLeft,
  Download,
  ExternalLink,
  FileText,
  Lock,
  PenLine,
  ShieldCheck,
  Trash2,
  Users,
  X,
} from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { DocumentStatusBadge } from '@/components/dokumen/DocumentBadges'
import { CATEGORY_LABEL, currentSigner } from '@/components/dokumen/labels'
import { DeclineSheet, SignSheet } from '@/components/dokumen/SignActionSheets'
import { SignerSetup } from '@/components/dokumen/SignerSetup'
import { SignerTimeline } from '@/components/dokumen/SignerTimeline'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { ErrorState } from '@/components/ui/ErrorState'
import { Skeleton } from '@/components/ui/Skeleton'
import { StickyActionBar } from '@/components/ui/StickyActionBar'
import { useIsMd } from '@/components/ui/useMediaQuery'
import { useCan } from '@/hooks/useCan'
import { useDeleteDocument, useDocument } from '@/hooks/useDocuments'
import { useMe } from '@/hooks/useMe'
import { formatDateTime } from '@/lib/format'

const linkBase =
  'inline-flex min-h-(--size-btn) items-center justify-center gap-2 rounded-md px-4 text-base font-semibold transition-colors'
const linkPrimary = `${linkBase} min-h-(--size-btn-lg) w-full bg-primary text-on-primary shadow-sm hover:bg-primary-hover md:w-auto`
const linkSecondary = `${linkBase} border border-border bg-surface text-text hover:bg-primary-soft`

function Hash({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="font-mono text-xs break-all">{value}</dd>
    </div>
  )
}

export function Component() {
  const { id } = useParams()
  const navigate = useNavigate()
  const isMd = useIsMd()
  const canWrite = useCan('documents:write')
  const canSign = useCan('documents:sign')
  const meId = useMe().data?.data.user.id
  const query = useDocument(id)
  const del = useDeleteDocument()
  const [signOpen, setSignOpen] = useState(false)
  const [declineOpen, setDeclineOpen] = useState(false)
  const [delOpen, setDelOpen] = useState(false)

  const doc = query.data?.data
  const turn = doc ? currentSigner(doc.signers, doc.status) : undefined
  const myTurn = !!doc && !!turn && turn.signer_user_id === meId && canSign
  const fileUrl = doc ? `/api/v1/documents/${doc.id}/file` : ''
  const signedUrl = doc ? `/api/v1/documents/${doc.id}/signed-file` : ''
  const previewUrl = doc?.status === 'signed' && doc.signed_file_id ? signedUrl : fileUrl
  const isDraft = doc?.status === 'draft'

  return (
    <>
      <Link
        to="/dokumen"
        className="-ml-2 mb-2 inline-flex min-h-(--size-btn) items-center gap-1 rounded-md px-2 text-sm font-semibold text-primary"
      >
        <ArrowLeft aria-hidden className="size-5" />
        Semua dokumen
      </Link>

      {query.isLoading ? (
        <div aria-busy="true" aria-label="Memuat dokumen" className="space-y-3">
          <Skeleton className="h-32 w-full" />
          <Skeleton className="h-48 w-full" />
          <Skeleton className="h-32 w-full" />
        </div>
      ) : query.error || !doc ? (
        <ErrorState title="Dokumen tidak dapat dimuat" error={query.error} onRetry={() => void query.refetch()} />
      ) : (
        <>
          <Card className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <DocumentStatusBadge status={doc.status} />
              <Badge tone="neutral">{CATEGORY_LABEL[doc.category]}</Badge>
              {doc.locked_at && (
                <Badge tone="info">
                  <Lock aria-hidden className="size-3.5" />
                  Terkunci
                </Badge>
              )}
            </div>
            <h1 className="text-xl font-bold break-words" data-testid="document-title">
              {doc.title}
            </h1>
            <p className="text-sm text-muted">
              Dibuat {formatDateTime(doc.created_at)}
              {doc.locked_at && <> · Terkunci sejak {formatDateTime(doc.locked_at)}</>}
              {doc.completed_at && <> · Selesai {formatDateTime(doc.completed_at)}</>}
            </p>
            {doc.status === 'declined' && doc.declined_reason && (
              <p role="status" className="rounded-md bg-danger-soft p-3 text-sm break-words text-danger-text">
                <span className="font-semibold">Ditolak.</span> {doc.declined_reason}
              </p>
            )}
            {myTurn && (
              <p role="status" className="rounded-md bg-primary-soft p-3 text-sm font-semibold text-primary">
                Giliran Anda menandatangani dokumen ini.
              </p>
            )}
          </Card>

          <section aria-labelledby="pratinjau" className="mt-6">
            <h2 id="pratinjau" className="mb-2 flex items-center gap-2 text-lg font-semibold">
              <FileText aria-hidden className="size-5 text-primary" />
              {doc.status === 'signed' ? 'Dokumen bertanda tangan' : 'Berkas dokumen'}
            </h2>
            {isMd ? (
              <iframe
                title={`Pratinjau ${doc.title}`}
                src={previewUrl}
                className="h-[70vh] w-full rounded-lg border border-border bg-surface"
              />
            ) : (
              <Card className="flex flex-col gap-2">
                <p className="text-sm text-muted">Buka berkas di penampil PDF perangkat Anda.</p>
                <a href={previewUrl} target="_blank" rel="noopener noreferrer" className={linkSecondary}>
                  <ExternalLink aria-hidden className="size-5" />
                  Buka PDF
                </a>
              </Card>
            )}
            <div className="mt-3 flex flex-col gap-2 sm:flex-row">
              <a href={fileUrl} download className={linkSecondary}>
                <Download aria-hidden className="size-5" />
                Unduh berkas asli
              </a>
              {doc.status === 'signed' && doc.signed_file_id && (
                <a href={signedUrl} download className={linkSecondary}>
                  <Download aria-hidden className="size-5" />
                  Unduh yang sudah ditandatangani
                </a>
              )}
            </div>
          </section>

          <section aria-labelledby="penandatangan" className="mt-6">
            <h2 id="penandatangan" className="mb-3 flex items-center gap-2 text-lg font-semibold">
              <Users aria-hidden className="size-5 text-primary" />
              Penandatangan
              <span className="text-sm font-normal text-muted">({doc.signers.length})</span>
            </h2>
            {isDraft && canWrite ? (
              <SignerSetup
                key={doc.updated_at}
                documentId={doc.id}
                initial={doc.signers.map((s) => ({ userId: s.signer_user_id, name: s.signer_name }))}
              />
            ) : doc.signers.length === 0 ? (
              <Card>
                <p className="text-sm text-muted">Belum ada penandatangan yang ditetapkan.</p>
              </Card>
            ) : (
              <SignerTimeline signers={doc.signers} status={doc.status} meId={meId} />
            )}
          </section>

          <section aria-labelledby="keaslian" className="mt-6">
            <h2 id="keaslian" className="mb-2 flex items-center gap-2 text-lg font-semibold">
              <ShieldCheck aria-hidden className="size-5 text-primary" />
              Keaslian
            </h2>
            <Card className="space-y-3">
              <dl className="space-y-3">
                <div>
                  <dt className="text-sm text-muted">Kode verifikasi</dt>
                  <dd className="font-mono text-sm">{doc.verify_code}</dd>
                </div>
                <Hash label="SHA-256 berkas asli" value={doc.file_sha256} />
                {doc.signed_sha256 && <Hash label="SHA-256 dokumen bertanda tangan" value={doc.signed_sha256} />}
              </dl>
              {doc.status === 'signed' && (
                <Link to={`/verifikasi/${doc.verify_code}`} className={linkSecondary}>
                  <ShieldCheck aria-hidden className="size-5" />
                  Buka halaman verifikasi publik
                </Link>
              )}
            </Card>
          </section>

          {isDraft && canWrite && (
            <section className="mt-6">
              <Button variant="secondary" size="lg" block className="text-danger-text md:w-auto" onClick={() => setDelOpen(true)}>
                <Trash2 aria-hidden className="size-5" />
                Hapus dokumen
              </Button>
            </section>
          )}

          {myTurn && (
            <StickyActionBar>
              <div className="flex gap-2 md:flex-row-reverse">
                <Button size="lg" className="min-w-0 flex-1 md:w-auto md:flex-none" onClick={() => setSignOpen(true)}>
                  <PenLine aria-hidden className="size-5" />
                  Tanda tangani
                </Button>
                <Button
                  variant="secondary"
                  size="lg"
                  className="shrink-0 text-danger-text"
                  onClick={() => setDeclineOpen(true)}
                >
                  <X aria-hidden className="size-5" />
                  Tolak
                </Button>
              </div>
            </StickyActionBar>
          )}
          {!myTurn && doc.status === 'signed' && doc.signed_file_id && (
            <StickyActionBar>
              <a href={signedUrl} download className={linkPrimary}>
                <Download aria-hidden className="size-5" />
                Unduh dokumen bertanda tangan
              </a>
            </StickyActionBar>
          )}

          {myTurn && (
            <>
              <SignSheet open={signOpen} onClose={() => setSignOpen(false)} documentId={doc.id} title={doc.title} />
              <DeclineSheet open={declineOpen} onClose={() => setDeclineOpen(false)} documentId={doc.id} />
            </>
          )}
          <ConfirmDialog
            open={delOpen}
            title="Hapus dokumen?"
            description={`Draf "${doc.title}" beserta berkasnya akan dihapus. Dokumen yang sudah masuk proses tanda tangan tidak dapat dihapus.`}
            confirmLabel="Ya, hapus"
            loading={del.isPending}
            onCancel={() => setDelOpen(false)}
            onConfirm={async () => {
              try {
                await del.mutateAsync({ id: doc.id })
                setDelOpen(false)
                navigate('/dokumen', { replace: true })
              } catch {
                setDelOpen(false)
              }
            }}
          />
        </>
      )}
    </>
  )
}
