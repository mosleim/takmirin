import { useMe } from '@/hooks/useMe'

/** Role `anggota` hanya menerima id, nama, foto, dan jabatan (tanpa kontak/tanggal) serta tanpa aksi. */
export function useIsLimitedMember(): boolean {
  return useMe().data?.data.user.role === 'anggota'
}
