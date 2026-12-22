/// <reference lib="webworker" />
import { clientsClaim } from 'workbox-core'
import { ExpirationPlugin } from 'workbox-expiration'
import { cleanupOutdatedCaches, matchPrecache, precacheAndRoute } from 'workbox-precaching'
import { NavigationRoute, registerRoute, setCatchHandler } from 'workbox-routing'
import { CacheFirst, NetworkFirst, NetworkOnly } from 'workbox-strategies'

declare const self: ServiceWorkerGlobalScope & {
  __WB_MANIFEST: Array<string | { url: string; revision: string | null }>
}

const DAY = 24 * 60 * 60

precacheAndRoute(self.__WB_MANIFEST)
cleanupOutdatedCaches()
clientsClaim()

// Navigasi: jaringan dulu (server mengembalikan index.html untuk semua path SPA); /api tidak disentuh.
// Jaringan gagal -> /offline.html (diprecache) lewat catch handler di bawah.
registerRoute(new NavigationRoute(new NetworkOnly(), { denylist: [/^\/api/] }))

// Aset statis same-origin: CacheFirst.
registerRoute(
  ({ request, url }) =>
    url.origin === self.location.origin &&
    ['script', 'style', 'font', 'image'].includes(request.destination),
  new CacheFirst({
    cacheName: 'static-assets',
    plugins: [new ExpirationPlugin({ maxEntries: 200, maxAgeSeconds: 60 * DAY })],
  }),
)

// API: hanya GET pada allowlist yang NetworkFirst; semua API lain NetworkOnly (data surat/kas/dokumen/anggota tak di-cache).
const API_CACHEABLE = /^\/api\/v1\/(public\/.*|masjid\/schedules.*|masjid\/kajian.*)$/
registerRoute(
  ({ request, url }) =>
    request.method === 'GET' &&
    url.origin === self.location.origin &&
    API_CACHEABLE.test(url.pathname),
  new NetworkFirst({
    cacheName: 'api-public',
    networkTimeoutSeconds: 4,
    plugins: [new ExpirationPlugin({ maxEntries: 100, maxAgeSeconds: 7 * DAY })],
  }),
)
registerRoute(
  ({ url }) => url.origin === self.location.origin && url.pathname.startsWith('/api/'),
  new NetworkOnly(),
)

const PUBLIC_PATH = /^\/(p\/|halaman\/|(struktur|kajian|laporan-kas)\/?$)/

setCatchHandler(async ({ request }) => {
  if (request.mode === 'navigate') {
    // Halaman publik memuat cangkang SPA dari precache; datanya dari cache `api-public` (bila pernah dibuka).
    // `/` dan `/jadwal` tidak ikut: keduanya perlu /auth/me yang tak tersedia tanpa jaringan.
    if (PUBLIC_PATH.test(new URL(request.url).pathname)) {
      const shell = await matchPrecache('/index.html')
      if (shell) return shell
    }
    const offline = await matchPrecache('/offline.html')
    if (offline) return offline
  }
  return Response.error()
})

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') void self.skipWaiting()
})

interface PushPayload {
  title?: string
  body?: string
  url?: string
}

self.addEventListener('push', (event) => {
  let payload: PushPayload = {}
  try {
    payload = (event.data?.json() as PushPayload | undefined) ?? {}
  } catch {
    payload = { body: event.data?.text() }
  }
  event.waitUntil(
    self.registration.showNotification(payload.title ?? 'Takmirin', {
      body: payload.body,
      icon: '/icons/icon-192.png',
      badge: '/icons/icon-192.png',
      data: { url: payload.url ?? '/' },
    }),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const target = new URL(
    (event.notification.data as { url?: string } | undefined)?.url ?? '/',
    self.location.origin,
  ).href
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
      const existing = windows.find((c) => c.url.startsWith(self.location.origin))
      if (existing) {
        await existing.focus()
        await existing.navigate(target)
      } else {
        await self.clients.openWindow(target)
      }
    })(),
  )
})
