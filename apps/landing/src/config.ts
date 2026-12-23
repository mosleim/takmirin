// Setelan build. Kosong = tidak diatur; nilai milik server tertentu tidak disimpan di repo.
const env = import.meta.env

export const config = {
  apiBase: (env.VITE_API_BASE ?? '').replace(/\/+$/, ''),
  baseDomain: env.VITE_BASE_DOMAIN ?? '',
  turnstileSiteKey: env.VITE_TURNSTILE_SITE_KEY ?? '',
  repoUrl: env.VITE_REPO_URL ?? '',
}
