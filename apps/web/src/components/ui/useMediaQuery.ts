import { useSyncExternalStore } from 'react'

/** Pelanggan `matchMedia` (state UI lokal; false bila tidak didukung, mis. jsdom). */
export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (cb) => {
      if (typeof window.matchMedia !== 'function') return () => undefined
      const mq = window.matchMedia(query)
      mq.addEventListener('change', cb)
      return () => mq.removeEventListener('change', cb)
    },
    () => (typeof window.matchMedia === 'function' ? window.matchMedia(query).matches : false),
    () => false,
  )
}

export const useIsMd = () => useMediaQuery('(min-width: 768px)')
export const useIsLg = () => useMediaQuery('(min-width: 1024px)')
