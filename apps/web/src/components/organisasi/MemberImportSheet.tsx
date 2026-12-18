import { CircleCheck, Download } from 'lucide-react'
import { useState } from 'react'
import { BottomSheet } from '@/components/ui/BottomSheet'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { FileDropzone } from '@/components/ui/FileDropzone'
import { useMemberImportCommit, useMemberImportPreview, useMemberImportTemplate } from '@/hooks/useMemberImport'
import type { MemberImportPreview, MemberImportResult } from './types'

type Step = 'pilih' | 'pratinjau' | 'hasil'

const STEPS: { key: Step; label: string }[] = [
  { key: 'pilih', label: 'Pilih berkas' },
  { key: 'pratinjau', label: 'Pratinjau' },
  { key: 'hasil', label: 'Hasil' },
]

function Stepper({ step }: { step: Step }) {
  const index = STEPS.findIndex((s) => s.key === step)
  return (
    <ol className="mb-4 flex items-center gap-2 text-xs font-semibold" aria-label="Langkah impor">
      {STEPS.map((s, i) => (
        <li
          key={s.key}
          aria-current={i === index ? 'step' : undefined}
          className={
            i === index
              ? 'flex-1 rounded-full bg-primary px-2 py-1 text-center text-on-primary'
              : i < index
                ? 'flex-1 rounded-full bg-primary-soft px-2 py-1 text-center text-primary'
                : 'flex-1 rounded-full bg-border/60 px-2 py-1 text-center text-muted'
          }
        >
          {i + 1}. {s.label}
        </li>
      ))}
    </ol>
  )
}

/** Impor CSV bertahap: pilih berkas (+ templat) -> pratinjau -> konfirmasi -> hasil. */
export function MemberImportSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [step, setStep] = useState<Step>('pilih')
  const [file, setFile] = useState<File | null>(null)
  const [preview, setPreview] = useState<MemberImportPreview | null>(null)
  const [result, setResult] = useState<MemberImportResult | null>(null)
  const template = useMemberImportTemplate()
  const previewMut = useMemberImportPreview()
  const commitMut = useMemberImportCommit()

  const reset = () => {
    setStep('pilih')
    setFile(null)
    setPreview(null)
    setResult(null)
  }
  const close = () => {
    onClose()
    reset()
  }

  const downloadTemplate = async () => {
    const res = await template.refetch()
    if (!res.data) return
    const url = URL.createObjectURL(res.data)
    const a = document.createElement('a')
    a.href = url
    a.download = 'templat-anggota.csv'
    a.click()
    URL.revokeObjectURL(url)
  }

  const runPreview = async () => {
    if (!file) return
    const res = await previewMut.mutateAsync({ data: { file } })
    setPreview(res.data)
    setStep('pratinjau')
  }

  const runCommit = async () => {
    if (!preview) return
    const res = await commitMut.mutateAsync({ data: { import_token: preview.import_token } })
    setResult(res.data)
    setStep('hasil')
  }

  let footer
  if (step === 'pilih') {
    footer = (
      <>
        <Button size="lg" onClick={runPreview} disabled={!file} loading={previewMut.isPending}>
          Lihat pratinjau
        </Button>
        <Button variant="secondary" size="lg" onClick={close}>
          Batal
        </Button>
      </>
    )
  } else if (step === 'pratinjau') {
    footer = (
      <>
        <Button
          size="lg"
          onClick={runCommit}
          disabled={!preview || preview.valid_rows === 0}
          loading={commitMut.isPending}
        >
          Impor {preview?.valid_rows ?? 0} anggota
        </Button>
        <Button variant="secondary" size="lg" onClick={reset} disabled={commitMut.isPending}>
          Pilih berkas lain
        </Button>
      </>
    )
  } else {
    footer = (
      <Button size="lg" onClick={close}>
        Selesai
      </Button>
    )
  }

  return (
    <BottomSheet open={open} onClose={close} title="Impor anggota dari CSV" footer={footer}>
      <Stepper step={step} />
      {step === 'pilih' && (
        <div className="space-y-4 pb-2">
          <p className="text-sm text-muted">
            Unduh templat, isi data anggota, lalu unggah kembali berkasnya. Baris yang bermasalah akan
            ditampilkan sebelum apa pun disimpan.
          </p>
          <Button variant="secondary" block onClick={downloadTemplate} loading={template.isFetching}>
            <Download aria-hidden className="size-5" />
            Unduh templat CSV
          </Button>
          <FileDropzone
            accept=".csv,text/csv"
            maxSize={2 * 1024 * 1024}
            label="Pilih berkas CSV"
            hint="Maksimal 2 MB"
            onChange={setFile}
          />
        </div>
      )}
      {step === 'pratinjau' && preview && (
        <div className="space-y-4 pb-2">
          <div className="grid grid-cols-3 gap-2 text-center">
            <Card className="p-3">
              <p className="text-xl font-bold tabular">{preview.total_rows}</p>
              <p className="text-xs text-muted">Total baris</p>
            </Card>
            <Card className="p-3">
              <p className="text-xl font-bold text-success-text tabular">{preview.valid_rows}</p>
              <p className="text-xs text-muted">Valid</p>
            </Card>
            <Card className="p-3">
              <p className="text-xl font-bold text-danger-text tabular">{preview.error_rows}</p>
              <p className="text-xs text-muted">Tidak valid</p>
            </Card>
          </div>
          {preview.errors.length > 0 && (
            <section aria-label="Baris bermasalah">
              <h3 className="mb-2 text-sm font-semibold">Baris bermasalah (akan dilewati)</h3>
              <ul className="space-y-2">
                {preview.errors.map((e) => (
                  <li key={e.row} className="rounded-md border border-border bg-danger-soft p-3 text-sm">
                    <Badge tone="danger">Baris {e.row}</Badge>
                    <p className="mt-1 text-danger-text">{e.messages.join('; ')}</p>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {preview.valid_rows === 0 && (
            <p role="alert" className="text-sm font-medium text-danger-text">
              Tidak ada baris valid untuk diimpor. Perbaiki berkas lalu coba lagi.
            </p>
          )}
        </div>
      )}
      {step === 'hasil' && result && (
        <div className="flex flex-col items-center px-4 py-6 text-center" role="status">
          <span className="mb-3 grid size-16 place-items-center rounded-full bg-success-soft text-success-text">
            <CircleCheck aria-hidden className="size-8" />
          </span>
          <h3 className="text-lg font-semibold">Impor selesai</h3>
          <p className="mt-1 text-sm text-muted">
            {result.created} anggota ditambahkan, {result.skipped} baris dilewati.
          </p>
        </div>
      )}
    </BottomSheet>
  )
}
