import { z } from 'zod'
import type { SitePage } from './types'

/** Slug yang dicadangkan sistem (rute situs publik statis). */
export const RESERVED_SLUGS = ['jadwal', 'kajian', 'laporan-kas', 'struktur', 'verifikasi']

export function slugify(title: string): string {
  return title
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/g, '')
}

export const pageSchema = z.object({
  title: z.string().trim().min(1, 'Judul wajib diisi').max(200, 'Maksimal 200 karakter'),
  slug: z
    .string()
    .trim()
    .min(2, 'Slug minimal 2 karakter')
    .max(60, 'Slug maksimal 60 karakter')
    .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'Gunakan huruf kecil, angka, dan tanda hubung (tanpa spasi)')
    .refine((s) => !RESERVED_SLUGS.includes(s), 'Slug ini dicadangkan sistem'),
  content_md: z.string().max(50000, 'Isi maksimal 50.000 karakter'),
  is_published: z.boolean(),
  show_in_nav: z.boolean(),
})

export type PageFormValues = z.infer<typeof pageSchema>

export const emptyPageValues: PageFormValues = {
  title: '',
  slug: '',
  content_md: '',
  is_published: false,
  show_in_nav: true,
}

export const pageToValues = (p: SitePage): PageFormValues => ({
  title: p.title,
  slug: p.slug,
  content_md: p.content_md,
  is_published: p.is_published,
  show_in_nav: p.show_in_nav,
})
