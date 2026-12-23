import {
  ArrowLeft,
  Ban,
  ExternalLink,
  Eye,
  FileDown,
  FileText,
  PenLine,
  ShieldCheck,
  Users,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router'
import { SignerTimeline } from '@/components/dokumen/SignerTimeline'
import { dayLabel } from '@/components/jadwal/datetime'
import { LetterOutForm } from '@/components/surat-keluar/LetterOutForm'
import { LetterOutStatusBadge } from '@/components/surat-keluar/LetterOutBadges'
import { LetterStatusStepper } from '@/components/surat-keluar/LetterStatusStepper'
import { openPdfWindow, pdfFilename } from '@/components/surat-keluar/pdf'
import { RichTextEditor } from '@/components/surat-keluar/RichTextEditor'
import { RejectSheet, VoidSheet } from '@/components/surat-keluar/ReviewSheets'
import type { LetterOut } from '@/components/surat-keluar/types'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { ErrorState, errorMessage } from '@/components/ui/ErrorState'
import { PageHeader } from '@/components/ui/PageHeader'
import { Skeleton } from '@/components/ui/Skeleton'
import { StickyActionBar } from '@/components/ui/StickyActionBar'
import { useCan } from '@/hooks/useCan'
import { useDocument } from '@/hooks/useDocuments'
import { useApproveLetterOut, useLetterOut, useLetterOutPdf } from '@/hooks/useLettersOut'
import { useMe } from '@/hooks/useMe'
import { useSignerCandidates } from '@/hooks/useSignature'
import { downloadBlob } from '@/lib/download'
import { formatDate, formatDateTime } from '@/lib/format'

const linkBase =
  'inline-flex min-h-(--size-btn-lg) items-center justify-center gap-2 rounded-md px-4 text-base font-semibold transition-colors'
const linkPrimary = `${linkBase} min-w-0 flex-1 whitespace-nowrap bg-primary text-on-primary shadow-sm hover:bg-primary-hover md:flex-none`
const linkSecondary = `${linkBase} border border-border bg-surface text-text hover:bg-primary-soft`

function Row({ label, value }: { label: string; value?: string | null }) {
  return (
    <div className="flex flex-col gap-0.5 py-3 sm:flex-row sm:gap-4">
      <dt className="text-sm text-muted sm:w-44 sm:shrink-0">{label}</dt>
      <dd className="min-w-0 text-base font-medium break-words">{value || '-'}</dd>
    </div>
  )
}

/** Nilai isian seperti yang tercetak di PDF; string kosong bila belum diisi. */
function fieldValueText(type: LetterOut['fields'][number]['type'], value: string) {
  if (!value.trim()) return ''
  if (type === 'date' && /^\d{4}-\d{2}-\d{2}$/.test(value)) return dayLabel(value)
  if (type === 'time') return value.replace(':', '.')
  return value
}

/** Nilai isian khusus: isi surat masih memuat `{{isian.*}}`, jadi penelaah membacanya di sini. */
function FieldValues({
  fields,
  values,
}: {
  fields: LetterOut['fields']
  values: LetterOut['field_values']
}) {
  if (fields.length === 0) return null
  return (
    <section aria-labelledby="isian" className="mt-6">
      <h2 id="isian" className="mb-2 text-lg font-semibold">
        Isian surat
      </h2>
      <Card>
        <dl className="divide-y divide-border">
          {fields.map((f) => {
            const text = fieldValueText(f.type, values[f.key] ?? '')
            return (
              <div key={f.key} className="flex flex-col gap-0.5 py-3 sm:flex-row sm:gap-4">
                <dt className="text-sm break-words text-muted sm:w-44 sm:shrink-0">{f.label}</dt>
                <dd
                  className={`min-w-0 text-base break-words whitespace-pre-wrap ${text ? 'font-medium' : 'text-muted italic'}`}
                >
                  {text || 'belum diisi'}
                </dd>
              </div>
            )
          })}
        </dl>
      </Card>
    </section>
  )
}

/** Penandatangan dari dokumen TTD (setelah disetujui): garis waktu berjenjang bersama status tiap langkah. */
function DocumentSigners({ documentId, meId }: { documentId: string; meId?: string }) {
  const q = useDocument(documentId)
  const doc = q.data?.data
  if (q.isLoading) return <Skeleton className="h-28 w-full" aria-label="Memuat penandatangan" />
  if (q.error || !doc)
    return (
      <ErrorState
        title="Penandatangan tidak dapat dimuat"
        error={q.error}
        onRetry={() => void q.refetch()}
      />
    )
  return <SignerTimeline signers={doc.signers} status={doc.status} meId={meId} />
}

/** Rencana penandatangan sebelum dokumen TTD dibuat; nama hanya dimuat bagi pemilik izin dokumen. */
function PlannedSigners({ ids }: { ids: string[] }) {
  const canNames = useCan('documents:write')
  const q = useSignerCandidates({ limit: 100 })
  if (ids.length === 0) return <p className="text-sm text-muted">Belum ada penandatangan.</p>
  const names = new Map((q.data?.data ?? []).map((c) => [c.user_id, c.full_name]))
  return (
    <ol aria-label="Urutan penandatangan" className="space-y-2">
      {ids.map((id, i) => (
        <li
          key={id}
          className="flex items-center gap-3 rounded-md border border-border bg-surface px-3 py-2"
        >
          <span className="grid size-7 shrink-0 place-items-center rounded-full bg-primary-soft text-sm font-bold text-primary tabular">
            {i + 1}
          </span>
          <span className="min-w-0 font-semibold break-words">
            {canNames ? (names.get(id) ?? 'Penandatangan') : `Penandatangan ${i + 1}`}
          </span>
        </li>
      ))}
    </ol>
  )
}

/** Mengembalikan true bila `active` berlangsung lebih lama dari `ms` (untuk pesan "masih diproses"). */
function useSlow(active: boolean, ms: number) {
  const [slow, setSlow] = useState(false)
  useEffect(() => {
    if (!active) {
      setSlow(false)
      return
    }
    const t = setTimeout(() => setSlow(true), ms)
    return () => clearTimeout(t)
  }, [active, ms])
  return slow
}

function Detail({ letter, refetch }: { letter: LetterOut; refetch: () => void }) {
  const canReview = useCan('letters_out:review')
  const canVoid = useCan('letters_out:void')
  const canDocs = useCan('documents:read')
  const meId = useMe().data?.data.user.id
  const approve = useApproveLetterOut()
  const { fetchPdf, pending: pdfPending } = useLetterOutPdf()
  const [approveOpen, setApproveOpen] = useState(false)
  const [approveError, setApproveError] = useState<string | null>(null)
  const [rejectOpen, setRejectOpen] = useState(false)
  const [voidOpen, setVoidOpen] = useState(false)
  const approving = useRef(false) // penjaga sinkron: dobel klik cepat terjadi sebelum isPending ter-render
  const slow = useSlow(approve.isPending, 10_000)

  const { status } = letter
  const filename = pdfFilename(letter.number_text, letter.id)
  const docLink = letter.document_id && canDocs ? `/dokumen/${letter.document_id}` : null

  const onPreview = async () => {
    const show = openPdfWindow(filename)
    show(await fetchPdf(letter.id, 'preview'))
  }
  const onDownload = async () => {
    const blob = await fetchPdf(letter.id, 'final')
    if (blob) downloadBlob(blob, filename)
  }
  const onApprove = async () => {
    if (approving.current || approve.isPending) return
    approving.current = true
    setApproveError(null)
    try {
      await approve.mutateAsync({ id: letter.id })
      setApproveOpen(false)
    } catch (e) {
      // persetujuan bisa saja sudah berhasil di server meski respons gagal: muat ulang status sebelum mencoba lagi
      setApproveError(errorMessage(e))
      refetch()
    } finally {
      approving.current = false
    }
  }
  // status berubah (mis. sudah disetujui walau respons gagal) -> tutup dialog
  const approveDialogOpen = approveOpen && status === 'review'

  return (
    <>
      <Card className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <LetterOutStatusBadge status={status} />
          <span className="text-sm font-semibold text-muted tabular" data-testid="letter-number">
            {letter.number_text ?? 'Belum bernomor'}
          </span>
        </div>
        <h1 className="text-xl font-bold break-words" data-testid="letter-subject">
          {letter.subject}
        </h1>
        <p className="text-sm text-muted">Kepada {letter.recipient}</p>
        <div className="pt-2">
          <LetterStatusStepper status={status} />
        </div>
        {status === 'void' && (
          <p
            role="status"
            className="flex gap-2 rounded-md bg-danger-soft p-3 text-sm break-words text-danger-text"
          >
            <Ban aria-hidden className="mt-0.5 size-5 shrink-0" />
            <span>
              <span className="font-semibold">Surat dibatalkan.</span> {letter.void_reason}
              {letter.number_text && (
                <> Nomor {letter.number_text} tetap tercatat dan tidak dipakai ulang.</>
              )}
            </span>
          </p>
        )}
        {status === 'draft' && letter.review_note && (
          <p
            role="status"
            className="rounded-md bg-warning-soft p-3 text-sm break-words text-warning-text"
          >
            <span className="font-semibold">Dikembalikan oleh reviewer.</span> {letter.review_note}
          </p>
        )}
        {status === 'review' && (
          <p role="status" className="rounded-md bg-info-soft p-3 text-sm text-info-text">
            {canReview
              ? 'Surat menunggu telaah Anda.'
              : 'Surat sedang ditelaah. Isi surat dibekukan selama review.'}
          </p>
        )}
        {status === 'signing' && (
          <p role="status" className="rounded-md bg-warning-soft p-3 text-sm text-warning-text">
            Surat sudah bernomor dan menunggu tanda tangan di dokumen terkait.
          </p>
        )}
      </Card>

      <Card className="mt-4">
        <dl className="divide-y divide-border">
          <Row label="Nomor surat" value={letter.number_text} />
          <Row label="Tanggal surat" value={formatDate(letter.letter_date)} />
          <Row label="Kode surat" value={letter.code} />
          <Row label="Penerima" value={letter.recipient} />
          {letter.submitted_at && (
            <Row label="Diajukan" value={formatDateTime(letter.submitted_at)} />
          )}
          {letter.approved_at && (
            <Row label="Disetujui" value={formatDateTime(letter.approved_at)} />
          )}
          {letter.published_at && (
            <Row label="Terbit" value={formatDateTime(letter.published_at)} />
          )}
          {letter.voided_at && <Row label="Dibatalkan" value={formatDateTime(letter.voided_at)} />}
        </dl>
      </Card>

      <section aria-labelledby="ttd" className="mt-6">
        <h2 id="ttd" className="mb-3 flex items-center gap-2 text-lg font-semibold">
          <Users aria-hidden className="size-5 text-primary" />
          Penandatangan
          <span className="text-sm font-normal text-muted">({letter.signer_ids.length})</span>
        </h2>
        {letter.document_id && canDocs && status !== 'void' ? (
          <DocumentSigners documentId={letter.document_id} meId={meId} />
        ) : (
          <PlannedSigners ids={letter.signer_ids} />
        )}
        {docLink && (
          <Link to={docLink} className={`${linkSecondary} mt-3 w-full sm:w-auto`}>
            <PenLine aria-hidden className="size-5" />
            {status === 'signing' ? 'Buka dokumen untuk tanda tangan' : 'Buka dokumen'}
            <ExternalLink aria-hidden className="size-4" />
          </Link>
        )}
      </section>

      <FieldValues fields={letter.fields} values={letter.field_values} />

      <section aria-labelledby="isi" className="mt-6">
        <h2 id="isi" className="mb-2 flex items-center gap-2 text-lg font-semibold">
          <FileText aria-hidden className="size-5 text-primary" />
          Isi surat
        </h2>
        <Card>
          <RichTextEditor readOnly value={letter.body_html} label="Isi surat (hanya baca)" />
        </Card>
        <div className="mt-3 flex flex-col gap-2 sm:flex-row">
          {(status === 'draft' || status === 'review') && (
            <Button
              variant="secondary"
              loading={pdfPending === 'preview'}
              disabled={pdfPending !== null}
              onClick={() => void onPreview()}
            >
              <Eye aria-hidden className="size-5" />
              Pratinjau PDF
            </Button>
          )}
          {status === 'signing' && (
            <Button
              variant="secondary"
              loading={pdfPending === 'final'}
              disabled={pdfPending !== null}
              onClick={() => void onDownload()}
            >
              <FileDown aria-hidden className="size-5" />
              Unduh PDF bernomor
            </Button>
          )}
        </div>
      </section>

      {status === 'review' && canReview && (
        <StickyActionBar>
          <div className="flex gap-2 md:flex-row-reverse">
            <Button
              size="lg"
              className="min-w-0 flex-1 md:flex-none"
              onClick={() => {
                setApproveError(null)
                setApproveOpen(true)
              }}
            >
              <ShieldCheck aria-hidden className="size-5" />
              Setujui &amp; beri nomor
            </Button>
            <Button
              variant="secondary"
              size="lg"
              className="shrink-0"
              onClick={() => setRejectOpen(true)}
            >
              Tolak
            </Button>
          </div>
        </StickyActionBar>
      )}
      {status === 'signing' && (docLink || canVoid) && (
        <StickyActionBar>
          <div className="flex gap-2 md:flex-row-reverse">
            {docLink && (
              <Link to={docLink} className={linkPrimary}>
                Buka dokumen TTD
              </Link>
            )}
            {canVoid && (
              <Button
                variant="secondary"
                size="lg"
                className="shrink-0 text-danger-text"
                onClick={() => setVoidOpen(true)}
              >
                Batalkan surat
              </Button>
            )}
          </div>
        </StickyActionBar>
      )}
      {status === 'published' && (
        <StickyActionBar>
          <Button
            size="lg"
            block
            className="md:w-auto"
            loading={pdfPending === 'final'}
            disabled={pdfPending !== null}
            onClick={() => void onDownload()}
          >
            <FileDown aria-hidden className="size-5" />
            Unduh PDF
          </Button>
        </StickyActionBar>
      )}

      <ConfirmDialog
        open={approveDialogOpen}
        tone="primary"
        title="Setujui dan beri nomor surat?"
        description={
          <span className="block space-y-2">
            <span className="block">
              Nomor surat dialokasikan sekarang dan dicetak pada PDF yang akan ditandatangani. Isi
              surat tidak dapat diubah lagi. Pembuatan PDF memerlukan beberapa detik.
            </span>
            {approve.isPending && (
              <span role="status" className="block font-semibold text-primary">
                {slow
                  ? 'Masih diproses, mohon tunggu dan jangan tutup halaman ini...'
                  : 'Memberi nomor dan membuat PDF...'}
              </span>
            )}
            {approveError && !approve.isPending && (
              <span role="alert" className="block font-semibold text-danger-text">
                {approveError} Status surat sudah dimuat ulang; periksa sebelum mencoba lagi.
              </span>
            )}
          </span>
        }
        confirmLabel={approveError ? 'Coba lagi' : 'Ya, setujui'}
        loading={approve.isPending}
        onCancel={() => !approve.isPending && setApproveOpen(false)}
        onConfirm={() => void onApprove()}
      />
      <RejectSheet open={rejectOpen} onClose={() => setRejectOpen(false)} letterId={letter.id} />
      <VoidSheet open={voidOpen} onClose={() => setVoidOpen(false)} letterId={letter.id} />
    </>
  )
}

/**
 * `/surat/keluar/:id`. Draf (bagi yang boleh menulis) menampilkan editor; status lain menampilkan detail,
 * stepper status, penandatangan, dan aksi sesuai izin.
 */
export function Component() {
  const { id } = useParams()
  const canWrite = useCan('letters_out:write')
  const query = useLetterOut(id)
  const letter = query.data?.data
  const editing = !!letter && letter.status === 'draft' && canWrite

  return (
    <>
      <Link
        to="/surat/keluar"
        className="-ml-2 mb-2 inline-flex min-h-(--size-btn) items-center gap-1 rounded-md px-2 text-sm font-semibold text-primary"
      >
        <ArrowLeft aria-hidden className="size-5" />
        Semua surat keluar
      </Link>
      {editing && <PageHeader title="Ubah draf surat" />}

      {query.isLoading ? (
        <div aria-busy="true" aria-label="Memuat surat" className="space-y-3">
          <Skeleton className="h-32 w-full" />
          <Skeleton className="h-48 w-full" />
          <Skeleton className="h-32 w-full" />
        </div>
      ) : query.error || !letter ? (
        <ErrorState
          title="Surat tidak dapat dimuat"
          error={query.error}
          onRetry={() => void query.refetch()}
        />
      ) : editing ? (
        <LetterOutForm key={letter.id} letter={letter} />
      ) : (
        <Detail letter={letter} refetch={() => void query.refetch()} />
      )}
    </>
  )
}
