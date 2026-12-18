import { Bell, LogOut, User } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { Avatar } from '@/components/ui/Avatar'

export interface TopBarProps {
  title: string
  userName: string
  roleLabel?: string
  notificationCount?: number
  onLogout: () => void
}

/** Bilah atas: judul, lonceng notifikasi, menu profil. Tinggi 56 px. */
export function TopBar({ title, userName, roleLabel, notificationCount = 0, onLogout }: TopBarProps) {
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  const item =
    'flex min-h-11 w-full items-center gap-3 px-4 text-left text-sm font-semibold hover:bg-primary-soft'

  return (
    <header className="sticky top-0 z-20 border-b border-border bg-surface/95 backdrop-blur">
      <div className="mx-auto flex h-(--size-top-bar) max-w-5xl items-center gap-2 px-4">
        <Link to="/" className="mr-1 grid size-11 shrink-0 place-items-center rounded-md bg-primary text-lg font-bold text-on-primary lg:hidden" aria-label="Beranda">
          T
        </Link>
        <p className="min-w-0 flex-1 truncate text-lg font-bold">{title}</p>
        <Link
          to="/notifikasi"
          aria-label={notificationCount > 0 ? `Notifikasi, ${notificationCount} belum dibaca` : 'Notifikasi'}
          className="relative grid size-11 place-items-center rounded-full text-muted hover:bg-primary-soft"
        >
          <Bell aria-hidden className="size-6" />
          {notificationCount > 0 && (
            <span className="absolute top-1 right-1 grid min-w-5 place-items-center rounded-full bg-danger px-1 text-xs leading-5 font-bold text-white tabular">
              {notificationCount > 99 ? '99+' : notificationCount}
            </span>
          )}
        </Link>
        <div ref={box} className="relative">
          <button
            type="button"
            aria-haspopup="menu"
            aria-expanded={open}
            aria-label="Menu profil"
            onClick={() => setOpen((v) => !v)}
            className="grid size-11 place-items-center rounded-full"
          >
            <Avatar name={userName} size="sm" />
          </button>
          {open && (
            <div
              role="menu"
              className="absolute top-full right-0 mt-1 w-56 overflow-hidden rounded-md border border-border bg-surface-raised py-1 shadow-md"
            >
              <div className="border-b border-border px-4 py-2">
                <p className="truncate text-sm font-bold">{userName}</p>
                {roleLabel && <p className="text-xs text-muted">{roleLabel}</p>}
              </div>
              <Link role="menuitem" to="/profil" className={item} onClick={() => setOpen(false)}>
                <User aria-hidden className="size-5 text-muted" /> Profil
              </Link>
              <button
                role="menuitem"
                type="button"
                className={item}
                onClick={() => {
                  setOpen(false)
                  onLogout()
                }}
              >
                <LogOut aria-hidden className="size-5 text-muted" /> Keluar
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  )
}
