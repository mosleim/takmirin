import { usePwaUpdate } from '@/hooks/usePwaUpdate'

/**
 * Memasang service worker dan memunculkan toast persisten "Versi baru tersedia" + tombol "Perbarui"
 * (toast sonner, gayanya mengikuti token di index.css). Tidak merender DOM sendiri.
 */
export function UpdateToast() {
  usePwaUpdate()
  return null
}
