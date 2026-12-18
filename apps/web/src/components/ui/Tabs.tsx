import { useRef } from 'react'
import type { KeyboardEvent, ReactNode } from 'react'
import { cn } from '@/lib/cn'

export interface TabItem {
  value: string
  label: string
  badge?: ReactNode
}

export interface TabsProps {
  items: TabItem[]
  value: string
  onChange: (value: string) => void
  label?: string
  className?: string
}

/** Tab terkendali; halaman menghubungkan `value` ke URL. Isi panel dirender halaman. */
export function Tabs({ items, value, onChange, label = 'Tab', className }: TabsProps) {
  const refs = useRef<(HTMLButtonElement | null)[]>([])

  const onKeyDown = (e: KeyboardEvent, index: number) => {
    const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
    if (!step) return
    e.preventDefault()
    const next = (index + step + items.length) % items.length
    refs.current[next]?.focus()
    onChange(items[next].value)
  }

  return (
    <div
      role="tablist"
      aria-label={label}
      className={cn('scrollbar-none flex gap-1 overflow-x-auto border-b border-border', className)}
    >
      {items.map((item, i) => {
        const active = item.value === value
        return (
          <button
            key={item.value}
            ref={(el) => {
              refs.current[i] = el
            }}
            type="button"
            role="tab"
            aria-selected={active}
            tabIndex={active ? 0 : -1}
            onClick={() => onChange(item.value)}
            onKeyDown={(e) => onKeyDown(e, i)}
            className={cn(
              'relative inline-flex min-h-(--size-btn) shrink-0 items-center gap-2 px-4 text-base font-semibold whitespace-nowrap transition-colors',
              active ? 'text-primary' : 'text-muted hover:text-text',
            )}
          >
            {item.label}
            {item.badge !== undefined && (
              <span className="rounded-full bg-primary-soft px-2 text-xs text-primary">{item.badge}</span>
            )}
            {active && <span className="absolute inset-x-3 bottom-0 h-0.5 rounded-full bg-primary" />}
          </button>
        )
      })}
    </div>
  )
}
