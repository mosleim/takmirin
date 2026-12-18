import { Dialog } from './Dialog'
import type { DialogProps } from './Dialog'
import { useIsMd } from './useMediaQuery'

/** Sheet dari bawah di mobile; menjadi `Dialog` di tengah pada `md+`. */
export function BottomSheet(props: Omit<DialogProps, 'variant'>) {
  const isMd = useIsMd()
  return <Dialog {...props} variant={isMd ? 'center' : 'sheet'} />
}
