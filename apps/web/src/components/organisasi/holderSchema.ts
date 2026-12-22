import { z } from 'zod'

/** Batas kolom pemegang jabatan; dicek di form karena galat skema API tidak membawa nama field. */
export const holderNameSchema = z.string().trim().max(200, 'Maksimal 200 karakter')
export const holderNoteSchema = z.string().trim().max(200, 'Maksimal 200 karakter')
export const HOLDER_NAME_REQUIRED = 'Nama wajib diisi'
