/** Path situs publik: slug kosong = beranda. */
export function publicPath(orgSlug: string, slug = ''): string {
  return slug ? `/p/${orgSlug}/${slug}` : `/p/${orgSlug}`
}
