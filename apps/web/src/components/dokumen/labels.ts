import type { BadgeTone } from '@/components/ui/Badge'
import type { AuditAction, DocCategory, DocStatus, DocSignature, SignatureState } from './types'

export const STATUS_LABEL: Record<DocStatus, string> = {
  draft: 'Draf',
  signing: 'Menunggu TTD',
  signed: 'Ditandatangani',
  declined: 'Ditolak',
}
export const STATUS_TONE: Record<DocStatus, BadgeTone> = {
  draft: 'neutral',
  signing: 'warning',
  signed: 'success',
  declined: 'danger',
}

export const CATEGORY_LABEL: Record<DocCategory, string> = {
  umum: 'Umum',
  keputusan: 'Keputusan',
  laporan: 'Laporan',
  kontrak: 'Kontrak',
  lainnya: 'Lainnya',
}

export const SIGNATURE_LABEL: Record<SignatureState, string> = {
  pending: 'Menunggu',
  signed: 'Sudah TTD',
  declined: 'Menolak',
}
export const SIGNATURE_TONE: Record<SignatureState, BadgeTone> = {
  pending: 'warning',
  signed: 'success',
  declined: 'danger',
}

export const AUDIT_ACTION_LABEL: Record<AuditAction, string> = {
  create: 'Membuat',
  update: 'Mengubah',
  delete: 'Menghapus',
  login: 'Masuk',
  logout: 'Keluar',
  sign: 'Menandatangani',
  decline: 'Menolak',
  approve: 'Menyetujui',
  reject: 'Menolak (review)',
  void: 'Membatalkan nomor',
  publish: 'Menerbitkan',
  activate: 'Mengaktifkan',
  import: 'Impor',
  export: 'Ekspor',
  swap: 'Menukar',
  confirm: 'Mengonfirmasi',
  cancel: 'Membatalkan',
  other: 'Lainnya',
}
export const AUDIT_ACTION_TONE: Record<AuditAction, BadgeTone> = {
  create: 'success',
  update: 'info',
  delete: 'danger',
  login: 'neutral',
  logout: 'neutral',
  sign: 'primary',
  decline: 'danger',
  approve: 'success',
  reject: 'danger',
  void: 'warning',
  publish: 'primary',
  activate: 'primary',
  import: 'info',
  export: 'info',
  swap: 'info',
  confirm: 'success',
  cancel: 'warning',
  other: 'neutral',
}

/** Jenis entitas yang dicatat audit (nilai API -> label Indonesia). */
export const ENTITY_LABEL: Record<string, string> = {
  document: 'Dokumen',
  letter_in: 'Surat masuk',
  letter_out: 'Surat keluar',
  letter_template: 'Templat surat',
  disposition: 'Disposisi',
  member: 'Anggota',
  period: 'Periode',
  position: 'Jabatan',
  user: 'Pengguna',
  organization: 'Organisasi',
  organization_settings: 'Pengaturan',
  file: 'Berkas',
  session: 'Sesi',
  public_page: 'Halaman publik',
  push_subscription: 'Notifikasi push',
  schedule: 'Jadwal',
  kajian: 'Kajian',
  cash_transaction: 'Transaksi kas',
  donor: 'Donatur',
  donation_plan: 'Rencana donasi',
}
export const entityLabel = (t: string) => ENTITY_LABEL[t] ?? t

export const options = <T extends string>(labels: Record<T, string>) =>
  (Object.keys(labels) as T[]).map((value) => ({ value, label: labels[value] }))

/** Penandatangan yang sedang giliran: langkah pending terkecil, hanya bila dokumen sedang `signing`. */
export function currentSigner(signers: DocSignature[], status: DocStatus): DocSignature | undefined {
  if (status !== 'signing') return undefined
  return signers
    .filter((s) => s.status === 'pending')
    .sort((a, b) => a.step_order - b.step_order)[0]
}

/** Teks kemajuan, mis. "2/3 TTD". */
export function progressLabel(signers: DocSignature[]): string {
  return `${signers.filter((s) => s.status === 'signed').length}/${signers.length} TTD`
}

export const ROLE_LABEL: Record<string, string> = {
  super_admin: 'Admin',
  ketua: 'Ketua',
  sekretaris: 'Sekretaris',
  bendahara: 'Bendahara',
  anggota: 'Anggota',
}
