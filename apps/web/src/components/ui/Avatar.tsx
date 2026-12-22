import { cn } from '@/lib/cn'

const sizes = { sm: 'size-8 text-xs', md: 'size-10 text-sm', lg: 'size-14 text-lg' } as const

// Gelar/sapaan di depan nama yang tidak ikut inisial.
const TITLES = new Set(['h', 'hj', 'gus', 'bpk', 'ibu', 'mas', 'mbak', 'ust', 'ustaz', 'ustadz', 'kh', 'drs', 'ir', 'dr'])

function nameWords(name: string): string[] {
  // "H.M.Arif" ditulis rapat tetap dipisah per gelar
  const words = name.replace(/\b(h|hj|m|kh|drs|dr|ir|ust|bpk)\.(?=\p{L})/giu, '$1. ').split(/\s+/).filter(Boolean)
  let i = 0
  for (; i < words.length; i++) {
    const word = words[i].toLowerCase().replace(/\.+$/, '')
    // "M." (Muhammad) hanya dilewati bila masih tersisa minimal dua kata
    if (!(TITLES.has(word) || (word === 'm' && words.length - i > 2))) break
  }
  // nama yang seluruhnya gelar: pakai apa adanya agar inisial tidak kosong
  return i < words.length ? words.slice(i) : words
}

function initials(name: string): string {
  const parts = nameWords(name)
  if (parts.length === 0) return '?'
  return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase()
}

export interface AvatarProps {
  name: string
  src?: string | null
  size?: keyof typeof sizes
  className?: string
}

export function Avatar({ name, src, size = 'md', className }: AvatarProps) {
  return src ? (
    <img
      src={src}
      alt={name}
      className={cn('shrink-0 rounded-full object-cover', sizes[size], className)}
    />
  ) : (
    <span
      role="img"
      aria-label={name}
      className={cn(
        'grid shrink-0 place-items-center rounded-full bg-primary-soft font-bold text-primary',
        sizes[size],
        className,
      )}
    >
      {initials(name)}
    </span>
  )
}
