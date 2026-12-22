import { Avatar } from '@/components/ui/Avatar'

export interface HolderListItem {
  full_name: string
  photo_url?: string | null
  note?: string
}

/** Daftar pemegang satu jabatan: bernomor bila lebih dari satu, keterangan kecil di bawah nama. */
export function HolderList({ holders }: { holders: HolderListItem[] }) {
  const numbered = holders.length > 1
  return (
    <ol className="mt-2 list-none space-y-2">
      {holders.map((h, i) => (
        // nama boleh kembar dan data publik tanpa id: indeks sebagai key
        <li key={i} className="flex items-center gap-2">
          {numbered && <span className="tabular w-5 shrink-0 text-right text-sm text-muted">{i + 1}.</span>}
          <Avatar name={h.full_name} src={h.photo_url} size="sm" />
          <span className="min-w-0 flex-1 break-words">
            <span className="block text-sm font-semibold">{h.full_name}</span>
            {h.note && <span className="block text-xs text-muted">{h.note}</span>}
          </span>
        </li>
      ))}
    </ol>
  )
}
