import { useEffect, useState } from 'react'
import { FormField } from '@/components/form'
import { BottomSheet } from '@/components/ui/BottomSheet'
import { Button } from '@/components/ui/Button'
import { DateInput } from '@/components/ui/DateInput'

export interface KajianRangeSheetProps {
  open: boolean
  onClose: () => void
  from: string
  to: string
  onApply: (range: { from: string; to: string }) => void
}

/** Filter rentang tanggal kajian (disimpan ke URL oleh halaman). */
export function KajianRangeSheet({ open, onClose, from, to, onApply }: KajianRangeSheetProps) {
  const [f, setF] = useState(from)
  const [t, setT] = useState(to)
  useEffect(() => {
    if (open) {
      setF(from)
      setT(to)
    }
  }, [open, from, to])
  const invalid = !!f && !!t && t < f

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title="Rentang tanggal kajian"
      footer={
        <>
          <Button
            size="lg"
            disabled={invalid}
            onClick={() => {
              onApply({ from: f, to: t })
              onClose()
            }}
          >
            Terapkan
          </Button>
          <Button
            variant="secondary"
            size="lg"
            onClick={() => {
              onApply({ from: '', to: '' })
              onClose()
            }}
          >
            Hapus rentang
          </Button>
        </>
      }
    >
      <div className="space-y-4 pb-2">
        <FormField label="Dari tanggal">
          <DateInput value={f} onChange={(e) => setF(e.target.value)} />
        </FormField>
        <FormField label="Sampai tanggal" error={invalid ? 'Tanggal akhir tidak boleh sebelum tanggal awal' : undefined}>
          <DateInput value={t} min={f || undefined} onChange={(e) => setT(e.target.value)} />
        </FormField>
      </div>
    </BottomSheet>
  )
}
