import { Search, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { cn } from '@/lib/cn'
import { fieldBase } from './fieldStyles'

export interface SearchInputProps {
  /** Nilai dari URL (sumber kebenaran halaman). */
  value?: string
  onChange: (value: string) => void
  placeholder?: string
  debounceMs?: number
  label?: string
  className?: string
}

/** Kolom cari dengan debounce (300 ms); halaman menulis nilai ke URL lewat `onChange`. */
export function SearchInput({
  value = '',
  onChange,
  placeholder = 'Cari...',
  debounceMs = 300,
  label = 'Cari',
  className,
}: SearchInputProps) {
  const [text, setText] = useState(value)
  const emitted = useRef(value)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  // sinkron bila URL berubah dari luar (mis. tombol kembali)
  useEffect(() => {
    if (value !== emitted.current) {
      emitted.current = value
      setText(value)
    }
  }, [value])

  useEffect(() => () => clearTimeout(timer.current), [])

  const schedule = (next: string, delay: number) => {
    clearTimeout(timer.current)
    timer.current = setTimeout(() => {
      emitted.current = next
      onChange(next)
    }, delay)
  }

  return (
    <div className={cn('relative', className)}>
      <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2 text-subtle" />
      <input
        type="search"
        role="searchbox"
        aria-label={label}
        value={text}
        placeholder={placeholder}
        onChange={(e) => {
          setText(e.target.value)
          schedule(e.target.value, debounceMs)
        }}
        className={cn(fieldBase, 'min-h-(--size-btn) pr-11 pl-10 [&::-webkit-search-cancel-button]:hidden')}
      />
      {text && (
        <button
          type="button"
          aria-label="Hapus pencarian"
          onClick={() => {
            setText('')
            schedule('', 0)
          }}
          className="absolute top-1/2 right-0 grid size-11 -translate-y-1/2 place-items-center text-subtle"
        >
          <X aria-hidden className="size-5" />
        </button>
      )}
    </div>
  )
}
