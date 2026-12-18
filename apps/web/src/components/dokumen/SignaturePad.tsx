import { useCallback, useEffect, useImperativeHandle, useRef } from 'react'
import type { PointerEvent, Ref } from 'react'
import { cn } from '@/lib/cn'

/** Lebar maksimum PNG hasil ekspor (sama dengan batas resize di server). */
export const MAX_EXPORT_WIDTH = 600
const PAD = 8

export interface SignaturePadHandle {
  clear: () => void
  /** PNG transparan (tanpa latar), dipotong sesuai goresan; `null` bila kanvas kosong. */
  toPng: () => Promise<Blob | null>
}

interface Bounds {
  minX: number
  minY: number
  maxX: number
  maxY: number
}

/**
 * Kanvas tanda tangan (Pointer Events: sentuh, pena, mouse). Latar kanvas hanya CSS, sehingga PNG ekspor
 * transparan. `onInkChange` memberi tahu halaman apakah sudah ada goresan.
 */
export function SignaturePad({
  ref,
  onInkChange,
  className,
}: {
  ref?: Ref<SignaturePadHandle>
  onInkChange?: (hasInk: boolean) => void
  className?: string
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const drawing = useRef(false)
  const last = useRef<{ x: number; y: number } | null>(null)
  const bounds = useRef<Bounds | null>(null)
  const scale = useRef(1)

  const ctx = () => canvas.current?.getContext('2d') ?? null

  const fit = useCallback(() => {
    const c = canvas.current
    if (!c) return
    const w = c.clientWidth || c.parentElement?.clientWidth || 300
    const h = c.clientHeight || 192
    const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1
    scale.current = Math.min(dpr, MAX_EXPORT_WIDTH / w)
    c.width = Math.round(w * scale.current)
    c.height = Math.round(h * scale.current)
    const g = ctx()
    if (!g) return
    g.lineWidth = 2.5 * scale.current
    g.lineCap = 'round'
    g.lineJoin = 'round'
    // tinta mengikuti `color` kanvas (kertas tanda tangan selalu terang)
    g.strokeStyle = 'currentColor'
  }, [])

  useEffect(() => {
    fit()
  }, [fit])

  const pos = (e: PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    return { x: (e.clientX - r.left) * scale.current, y: (e.clientY - r.top) * scale.current }
  }
  const grow = (p: { x: number; y: number }) => {
    const b = bounds.current
    bounds.current = b
      ? {
          minX: Math.min(b.minX, p.x),
          minY: Math.min(b.minY, p.y),
          maxX: Math.max(b.maxX, p.x),
          maxY: Math.max(b.maxY, p.y),
        }
      : { minX: p.x, minY: p.y, maxX: p.x, maxY: p.y }
  }

  const down = (e: PointerEvent<HTMLCanvasElement>) => {
    const g = ctx()
    if (!g) return
    e.preventDefault()
    e.currentTarget.setPointerCapture?.(e.pointerId)
    drawing.current = true
    const p = pos(e)
    last.current = p
    const first = !bounds.current
    grow(p)
    // titik tunggal tetap terlihat
    g.beginPath()
    g.arc(p.x, p.y, g.lineWidth / 2, 0, Math.PI * 2)
    g.fillStyle = 'currentColor'
    g.fill()
    if (first) onInkChange?.(true)
  }
  const move = (e: PointerEvent<HTMLCanvasElement>) => {
    if (!drawing.current || !last.current) return
    const g = ctx()
    if (!g) return
    e.preventDefault()
    const p = pos(e)
    g.beginPath()
    g.moveTo(last.current.x, last.current.y)
    g.lineTo(p.x, p.y)
    g.stroke()
    last.current = p
    grow(p)
  }
  const up = () => {
    drawing.current = false
    last.current = null
  }

  const clear = useCallback(() => {
    const c = canvas.current
    const g = ctx()
    if (c && g) g.clearRect(0, 0, c.width, c.height)
    bounds.current = null
    drawing.current = false
    last.current = null
    onInkChange?.(false)
  }, [onInkChange])

  useImperativeHandle(
    ref,
    () => ({
      clear,
      toPng: () => {
        const c = canvas.current
        const b = bounds.current
        if (!c || !b) return Promise.resolve(null)
        const pad = PAD * scale.current
        const sx = Math.max(0, Math.floor(b.minX - pad))
        const sy = Math.max(0, Math.floor(b.minY - pad))
        const sw = Math.min(c.width - sx, Math.ceil(b.maxX - b.minX + pad * 2))
        const sh = Math.min(c.height - sy, Math.ceil(b.maxY - b.minY + pad * 2))
        const k = Math.min(1, MAX_EXPORT_WIDTH / sw)
        const out = document.createElement('canvas')
        out.width = Math.max(1, Math.round(sw * k))
        out.height = Math.max(1, Math.round(sh * k))
        // tanpa fillRect: piksel di luar goresan tetap transparan
        out.getContext('2d')?.drawImage(c, sx, sy, sw, sh, 0, 0, out.width, out.height)
        return new Promise<Blob | null>((resolve) => out.toBlob((blob) => resolve(blob), 'image/png'))
      },
    }),
    [clear],
  )

  return (
    <canvas
      ref={canvas}
      role="img"
      aria-label="Kanvas tanda tangan. Gambar tanda tangan dengan jari atau pena."
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
      onPointerLeave={up}
      className={cn(
        'block h-48 w-full touch-none rounded-md border-2 border-dashed border-border bg-white text-neutral-900',
        className,
      )}
    />
  )
}
