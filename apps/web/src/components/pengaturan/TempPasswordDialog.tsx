import { Check, Copy } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/Button'
import { Dialog } from '@/components/ui/Dialog'

/** Sandi sementara ditampilkan SEKALI setelah reset, dengan tombol salin. */
export function TempPasswordDialog({
  password,
  userName,
  onClose,
}: {
  password: string | null
  userName: string
  onClose: () => void
}) {
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(password ?? '')
      setCopied(true)
      toast.success('Sandi disalin')
    } catch {
      toast.error('Tidak dapat menyalin. Salin manual dari kotak di atas.')
    }
  }
  const close = () => {
    setCopied(false)
    onClose()
  }
  return (
    <Dialog
      open={password !== null}
      onClose={close}
      title="Sandi sementara"
      description={`Sampaikan sandi ini kepada ${userName}. Sandi hanya ditampilkan sekali; setelah ditutup tidak bisa dilihat lagi.`}
      footer={
        <>
          <Button size="lg" onClick={() => void copy()}>
            {copied ? <Check aria-hidden className="size-5" /> : <Copy aria-hidden className="size-5" />}
            {copied ? 'Tersalin' : 'Salin sandi'}
          </Button>
          <Button variant="secondary" size="lg" onClick={close}>
            Selesai
          </Button>
        </>
      }
    >
      <p
        aria-label="Sandi sementara"
        className="my-2 rounded-md border border-border bg-bg px-3 py-4 text-center font-mono text-xl font-bold tracking-wider break-all select-all"
      >
        {password}
      </p>
    </Dialog>
  )
}
