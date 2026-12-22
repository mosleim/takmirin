// Halaman publik bawaan yang punya alamat pendek sendiri; slug lain adalah halaman statis buatan pengguna.
const FEATURE_SLUGS = new Set(['struktur', 'jadwal', 'kajian', 'laporan-kas'])

/**
 * Path situs publik: slug kosong = beranda. Organisasi bawaan memakai alamat pendek; halaman statisnya di bawah
 * `/halaman/` agar slug buatan pengguna tak pernah menutupi rute aplikasi.
 */
export function publicPath(orgSlug: string, slug = '', isDefault = false): string {
  if (!isDefault) return slug ? `/p/${orgSlug}/${slug}` : `/p/${orgSlug}`
  if (!slug) return '/'
  return FEATURE_SLUGS.has(slug) ? `/${slug}` : `/halaman/${slug}`
}
