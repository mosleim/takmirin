import { BrandMark } from '@/components/more/BrandMark'

/** Pratinjau kop surat di layar (HTML sederhana, bukan PDF). Kertas selalu putih agar mirip cetakan. */
export function KopPreview({ lines, showLogo, logoUrl }: { lines: string[]; showLogo: boolean; logoUrl: string | null }) {
  const filled = lines.map((l) => l.trim()).filter(Boolean)
  return (
    <figure aria-label="Pratinjau kop surat" className="overflow-hidden rounded-md border border-border bg-white p-4 text-neutral-900 shadow-sm">
      <div className="flex items-center gap-3 border-b-4 border-double border-neutral-900 pb-3">
        {showLogo &&
          (logoUrl ? (
            <img src={logoUrl} alt="" className="size-14 shrink-0 object-contain" />
          ) : (
            <BrandMark className="size-14 shrink-0" />
          ))}
        <div className="min-w-0 flex-1 text-center">
          {filled.length === 0 ? (
            <p className="text-sm text-neutral-600 italic">Belum ada baris kop. Tambahkan di bawah.</p>
          ) : (
            filled.map((l, i) => (
              <p
                key={`${i}-${l}`}
                className={i === 0 ? 'text-base leading-tight font-bold tracking-wide break-words uppercase' : 'text-xs leading-snug break-words text-neutral-700'}
              >
                {l}
              </p>
            ))
          )}
        </div>
      </div>
      <div aria-hidden className="mt-3 space-y-2">
        <div className="h-2 w-2/3 rounded-full bg-neutral-200" />
        <div className="h-2 w-full rounded-full bg-neutral-200" />
        <div className="h-2 w-5/6 rounded-full bg-neutral-200" />
      </div>
      <figcaption className="mt-3 text-center text-xs text-neutral-600">Contoh tampilan di atas surat</figcaption>
    </figure>
  )
}
