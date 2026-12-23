import { http, HttpResponse } from 'msw'
import { setupServer } from 'msw/node'
import { ROLE_PERMISSIONS } from '@/lib/permissions'
import type { ModuleKey, Role } from '@/lib/permissions'

/** Respons getMe (bentuk = MeResponse Orval) untuk role tertentu (izin dari peta role->permission). */
export function meFor(role: Role, modules: ModuleKey[] = ['masjid']) {
  return {
    data: {
      enabled_modules: modules,
      org: {
        id: 'org-1',
        logo_url: null,
        name: 'Masjid Al-Hikmah',
        short_name: 'Al-Hikmah',
        slug: 'al-hikmah',
      },
      permissions: [...ROLE_PERMISSIONS[role]],
      user: {
        id: 'user-1',
        email: `${role}@alhikmah.test`,
        full_name: `Tes ${role}`,
        has_signature: false,
        is_active: true,
        last_login_at: null,
        member_id: null,
        role,
        created_at: '2025-01-01T00:00:00Z',
        updated_at: '2025-01-01T00:00:00Z',
      },
    },
  }
}

export const unauthorized = () =>
  HttpResponse.json(
    { type: 'about:blank', title: 'Unauthorized', status: 401, code: 'UNAUTHENTICATED' },
    { status: 401 },
  )

export const server = setupServer(
  // bawaan: tidak ada situs publik organisasi bawaan
  http.get('/api/v1/public/default-site', () => new HttpResponse(null, { status: 404 })),
  
  http.get('/api/v1/auth/config', () => HttpResponse.json({ data: { password_reset: false } })),
  http.get('/api/v1/auth/csrf', () => new HttpResponse(null, { status: 204 })),
  http.post('/api/v1/auth/refresh', unauthorized),
)

/** Pasang sesi login sebagai `role` untuk tes ini. */
export function mockMe(role: Role, modules?: ModuleKey[]) {
  server.use(http.get('/api/v1/auth/me', () => HttpResponse.json(meFor(role, modules))))
}

export function mockAnonymous() {
  server.use(http.get('/api/v1/auth/me', unauthorized))
}
