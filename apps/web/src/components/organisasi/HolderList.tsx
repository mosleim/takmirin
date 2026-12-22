import { Avatar } from '@/components/ui/Avatar'
import { cn } from '@/lib/cn'

export interface HolderListItem {
  full_name: string
  photo_url?: string | null
  note?: string
}

/** Daftar pemegang satu jabatan: bernomor bila lebih dari satu, keterangan kecil di bawah nama. */
export function HolderList({ holders, large }: { holders: HolderListItem[]; large?: boolean }) {
  const numbered = holders.length > 1
  return (
    <ol className="mt-2 list-none space-y-2">
      {holders.map((h, i) => (
        // nama boleh kembar dan data publik tanpa id: indeks sebagai key
        <li key={i} className="flex items-center gap-2">
          {numbered && <span className="tabular w-5 shrink-0 text-right text-sm text-muted">{i + 1}.</span>}
          <Avatar name={h.full_name} src={h.photo_url} size={large ? 'md' : 'sm'} />
          <span className="min-w-0 flex-1 break-words">
            <span className={cn('block font-semibold', large ? 'text-base' : 'text-sm')}>{h.full_name}</span>
            {h.note && <span className={cn('block text-muted', large ? 'text-sm' : 'text-xs')}>{h.note}</span>}
          </span>
        </li>
      ))}
    </ol>
  )
}
