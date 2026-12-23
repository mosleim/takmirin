import { ChevronRight } from 'lucide-react'
import { useId, useState } from 'react'
import { FormField } from '@/components/form'
import { BottomSheet } from '@/components/ui/BottomSheet'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { usePositionsList } from '@/hooks/usePositions'
import { cn } from '@/lib/cn'
import { barisBlock, kepalaBlock, MAX_TITLE, polosBlock, titleProblem, ttdBlock } from './blocks'

const itemClass =
  'flex min-h-(--size-btn) w-full items-center gap-2 px-1 py-2 text-left hover:bg-primary-soft'

const BLOCKS = [
  {
    label: 'Kepala surat',
    hint: 'Nomor, Lampiran, Perihal di kiri; tanggal dan Kepada Yth. di kanan',
    html: kepalaBlock,
  },
  {
    label: 'Baris label',
    hint: 'Label, titik dua, isi. Mis. Hari, Waktu, Tempat',
    html: barisBlock,
  },
  { label: 'Tabel tanpa garis', hint: 'Dua kolom bebas', html: polosBlock },
]

/** Pilihan jumlah kolom dan jabatan penandatangan; saran dari jabatan periode aktif. */
function SignatureForm({
  onInsert,
  onBack,
}: {
  onInsert: (html: string) => void
  onBack: () => void
}) {
  const listId = useId()
  const positions = usePositionsList()
  const suggestions = [...new Set(positions.data?.data.map((p) => p.title))].filter(
    (t) => !titleProblem(t),
  )
  const [count, setCount] = useState(1)
  const [titles, setTitles] = useState(['', '', ''])
  const [checked, setChecked] = useState(false)

  const submit = () => {
    setChecked(true)
    const used = titles.slice(0, count)
    if (used.some((t) => titleProblem(t))) return
    onInsert(ttdBlock(used))
  }

  return (
    // bukan <form>: sheet ini dirender di dalam form surat/templat, dan form bersarang mengirim form luar
    <div
      onKeyDown={(e) => {
        if (e.key !== 'Enter' || !(e.target instanceof HTMLInputElement)) return
        e.preventDefault()
        submit()
      }}
      className="space-y-4 pb-[calc(0.5rem+env(safe-area-inset-bottom))]"
    >
      <fieldset>
        <legend className="mb-1.5 text-sm font-semibold">Jumlah penandatangan</legend>
        <div className="grid grid-cols-3 gap-2">
          {[1, 2, 3].map((n) => (
            <label
              key={n}
              className={cn(
                'flex min-h-(--size-btn) cursor-pointer items-center justify-center rounded-md border text-sm font-semibold has-focus-visible:ring-2 has-focus-visible:ring-primary/30',
                n === count ? 'border-primary bg-primary-soft text-primary' : 'border-border',
              )}
            >
              <input
                type="radio"
                name={`${listId}-kolom`}
                checked={n === count}
                onChange={() => setCount(n)}
                className="sr-only"
              />
              {n} kolom
            </label>
          ))}
        </div>
      </fieldset>

      {titles.slice(0, count).map((title, i) => (
        <FormField
          key={i}
          label={`Jabatan kolom ${i + 1}`}
          required
          error={checked ? (titleProblem(title) ?? undefined) : undefined}
        >
          <Input
            list={listId}
            autoComplete="off"
            maxLength={MAX_TITLE}
            placeholder="Contoh: Ketua"
            value={title}
            onChange={(e) => setTitles(titles.map((t, j) => (j === i ? e.target.value : t)))}
          />
        </FormField>
      ))}
      <datalist id={listId}>
        {suggestions.map((t) => (
          <option key={t} value={t} />
        ))}
      </datalist>
      <p className="text-sm text-muted">
        Nama pejabat diisi otomatis dari struktur periode aktif. Teks jabatan di atas nama boleh
        Anda ubah di editor.
      </p>

      <div className="flex gap-2">
        <Button variant="secondary" onClick={onBack}>
          Kembali
        </Button>
        <Button className="min-w-0 flex-1" onClick={submit}>
          Sisipkan tanda tangan
        </Button>
      </div>
    </div>
  )
}

function BlockMenu({ onInsert }: { onInsert: (html: string) => void }) {
  const [signature, setSignature] = useState(false)
  if (signature) return <SignatureForm onInsert={onInsert} onBack={() => setSignature(false)} />
  return (
    <ul className="divide-y divide-border pb-2">
      {[
        ...BLOCKS,
        { label: 'Tanda tangan', hint: '1 sampai 3 kolom, nama terisi otomatis', html: null },
      ].map(({ label, hint, html }) => (
        <li key={label}>
          <button
            type="button"
            onClick={() => (html ? onInsert(html()) : setSignature(true))}
            className={itemClass}
          >
            <span className="min-w-0 flex-1">
              <span className="block font-semibold">{label}</span>
              <span className="block text-sm text-muted">{hint}</span>
            </span>
            {!html && <ChevronRight aria-hidden className="size-5 shrink-0 text-subtle" />}
          </button>
        </li>
      ))}
    </ul>
  )
}

/** Sheet "Sisipkan blok". Isinya dipasang hanya saat terbuka, jadi selalu mulai dari daftar blok. */
export function BlockSheet({
  open,
  onClose,
  onInsert,
}: {
  open: boolean
  onClose: () => void
  onInsert: (html: string) => void
}) {
  return (
    <BottomSheet open={open} onClose={onClose} title="Sisipkan blok">
      <BlockMenu onInsert={onInsert} />
    </BottomSheet>
  )
}
