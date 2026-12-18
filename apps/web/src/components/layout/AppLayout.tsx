import { Outlet } from 'react-router'
import { usePwaUpdate } from '@/hooks/usePwaUpdate'

// PLACEHOLDER (tugas 05-core): 05-ui mengganti isi dengan cangkang visual (BottomNav/Sidebar). Kontrak: nama berkas & ekspor.
export function AppLayout() {
  usePwaUpdate()
  return <Outlet />
}

export const Component = AppLayout
