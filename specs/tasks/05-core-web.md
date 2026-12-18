---
id: 05-core
executor: sonnet
butuh: [01, 02, 04]
status: DONE
selesai: 2026-12-18
---
# 05-core — WEB CORE (router, guard, hook sesi, PWA, infrastruktur tes)

**Eksekutor:** Sonnet 5.5 (Claude Code) · **Butuh:** 01, 02, 04 (semua `DONE`) · **Referensi:** `specs/00-OVERVIEW.md` §2, §4 (peta route), §6, §7

## Cara kerja (single-shot)
Baca `CLAUDE.md`, `specs/00-OVERVIEW.md`, `specs/tasks/README.md` (protokol), lalu file ini. Pastikan semua "Butuh" berstatus `DONE` (`make tasks`); bila tidak, berhenti dan laporkan. Kerjakan semuanya dalam satu sesi tanpa bertanya balik: bila ada yang ambigu pilih opsi paling konservatif dan catat di "Laporan akhir". Selesai hanya bila semua kriteria penerimaan lulus; ubah `status` di front-matter menjadi `DONE` (atau `PARTIAL` + daftar yang gagal) dan isi "Laporan akhir".

## Kepemilikan
`apps/web/{index.html,vite.config.ts,vitest.config.ts,public/offline.html,public/icons/source.svg,public/icons/*.png}` (ikon sementara, lihat B6), `apps/web/src/{main.tsx,sw.ts,test/**}`, `apps/web/src/routes/index.tsx`, `apps/web/src/hooks/{useMe,useAuth,useCan,useModules,useOrganization,useListParams,useOnlineStatus,usePwaUpdate,useInstallPrompt}.ts`, `apps/web/src/lib/{permissions.ts,format.ts,cn.ts,guards.ts}`, `apps/web/src/form/{useZodForm.ts,applyApiErrors.ts}`, `apps/web/src/components/layout/navConfig.ts`, halaman **placeholder** (lihat A), `scripts/make-icons.sh`.

Jangan mengubah path di luar daftar ini. Bila bug nyata di path milik tugas lain menghalangi, perbaiki seminimal mungkin dan catat di "Laporan akhir".

## Tujuan
Menyiapkan semua yang **non-visual** di frontend: router + guard, hook sesi/izin, format, PWA (service worker, manifest, registrasi), infrastruktur tes, dan placeholder halaman. Sesudah tugas ini, `05-ui` hanya mengisi tampilan dan tugas fitur hanya menambah hook + halaman.

## A. Cangkang rute & placeholder
- `src/main.tsx`: hanya `QueryClientProvider`, `RouterProvider`, `Toaster` (sonner). Tidak ada provider lain.
- `src/routes/index.tsx`: `createBrowserRouter` dengan route per fitur (peta route final di overview §4), lazy, `buildPublicRoutes(extra)` (stub dari 01) yang mengumpulkan `publicRoutes` tiap fitur, loader `requireAuth` pada rute privat. Halaman fitur yang belum ada = komponen placeholder dari 01.
- **Placeholder yang harus ada agar 05-ui hanya mengganti isi** (teks jelas "belum dibuat", tanpa gaya): `components/layout/AppLayout.tsx` (hanya `<Outlet/>` + panggilan `usePwaUpdate()`), `routes/auth/LoginPage.tsx` (form fungsional minimal memakai `useLogin`), `routes/more/{MorePage,ProfilePage,ForbiddenPage,NotFoundPage}.tsx`, `routes/home/HomePage.tsx`, `components/more/{ProfileSignaturePanel,ProfilePushPanel}.tsx` (komponen kosong ber-nama persis). Nama berkas & ekspor ini **kontrak** dengan `05-ui`.
- `src/components/layout/navConfig.ts`: satu konfigurasi (item, path, `permission?`, `module?`, ikon sebagai nama string lucide) yang dipakai BottomNav, Sidebar, dan halaman Lainnya; fungsi murni `visibleNav(config, {can, moduleEnabled})`. Item Surat tampil bila punya `letters_in:read` **atau** `letters_out:read`. Menu sesuai peta route overview §4; BottomNav = Beranda, Surat, Dokumen, Jadwal (modul masjid), Lainnya.
- Halaman 403/404 dirutekan lewat `ForbiddenPage`/`NotFoundPage`.

## B. Auth & hooks bersama (tanpa store global)
- `useMe()` (TanStack Query atas `useGetMe`, `retry:false`, `staleTime` 5 menit). **Sumber kebenaran sesi** — tidak ada context.
- `useLogin()`, `useLogout()` (mutasi; setelah logout: `queryClient.clear()`, hapus seluruh Cache Storage milik SW lewat `caches.keys()`, navigasi ke `/login`).
- `useCan(permission | permission[])` → boolean dari `useMe().data.permissions`; `useModuleEnabled(key)`; `useOrganization()`.
- `src/lib/permissions.ts`: peta role→permission identik dengan backend (overview §7) + test yang membandingkan dengan `apps/api/internal/platform/rbac/matrix.go` (parse sederhana) — dan **hapus `t.Skip`** pada `TestRBACMatrixMatchesWeb` di 04.
- Route guard: loader `requireAuth` (memanggil `queryClient.ensureQueryData` atas `getMe`; 401 → redirect `/login?next=...`), `requirePermission(perm)`, `requireModule(key)` — dipakai agent fitur pada `routes.tsx` masing-masing. Halaman `403` dan `404`.
- `useListParams<T>(defaults)`: membaca/menulis `page, limit, q, sort` + filter lain ke `useSearchParams` (reset `page` saat filter berubah).
- `src/lib/format.ts`: `formatRupiah(n)`, `formatDate`, `formatDateTime` (zona waktu org dari `useOrganization`, fallback `Asia/Jakarta`, locale `id-ID`), `formatBytes`, `romanMonth`.

### B6. Form & ikon
- `src/form/useZodForm.ts` (`useZodForm(schema)` = RHF + `@hookform/resolvers/zod`) dan `src/form/applyApiErrors.ts` (`applyApiErrors(form, err)` memetakan `ApiError.errors[]` → error field + toast untuk error non-field). Komponen `FormField` (visual) milik `05-ui`.
- `scripts/make-icons.sh` (container tools, `sharp-cli`) membuat PNG 192/512/512-maskable/180 dari `public/icons/source.svg`. Di tugas ini `source.svg` boleh **ikon sementara** (lingkaran zamrud + huruf "T"); `05-ui` menggantinya dengan ikon final dan menjalankan ulang skrip. `public/offline.html` di sini = halaman statis polos berbahasa Indonesia ("Anda sedang offline"); `05-ui` mempercantiknya.

## D. PWA (lengkap)
- `vite-plugin-pwa`: `strategies: 'injectManifest'`, `srcDir: 'src'`, `filename: 'sw.ts'`, `registerType: 'prompt'`, `injectRegister: false` (registrasi manual lewat `virtual:pwa-register`), `manifest`: `name "Takmirin"`, `short_name`, `lang id`, `start_url "/"`, `scope "/"`, `display standalone`, `orientation portrait`, `background_color`, `theme_color` (hijau zamrud; sama dengan `<meta name=theme-color>`), ikon 192/512 + 512 maskable + `apple-touch-icon` 180, `shortcuts` (Surat, Dokumen). Ikon dibuat dari satu SVG sumber `apps/web/public/icons/source.svg` oleh `scripts/make-icons.sh` (jalan di container tools; hasil PNG di-commit). Splash iOS: meta `apple-mobile-web-app-*` + `apple-touch-startup-image` minimal untuk 3 ukuran umum.
- `src/sw.ts` (Workbox): `precacheAndRoute(self.__WB_MANIFEST)`, `cleanupOutdatedCaches`, navigasi → `NavigationRoute` ke `index.html` dengan denylist `/api`, **offline fallback**: navigasi gagal → `/offline.html` (halaman statis ber-brand yang diprecache). Runtime caching: aset statis (`script|style|font|image` same-origin) **CacheFirst** (`static-assets`, 60 hari, 200 entri); API **NetworkFirst** (`networkTimeoutSeconds: 4`, cache `api-public`, 7 hari, 100 entri) **hanya** untuk GET yang cocok allowlist regex: `^/api/v1/(public/.*|masjid/schedules.*|masjid/kajian.*)$`. Semua API lain: `NetworkOnly`. Mutasi tidak pernah di-cache. Handler `push` & `notificationclick` (payload `{title, body, url}`; klik membuka/fokus `url`) — **sudah ditulis di sini**, 11 hanya menambah sisi berlangganan. Pesan `SKIP_WAITING` → `self.skipWaiting()`.
- `usePwaUpdate()` memakai `useRegisterSW` (`onNeedRefresh` → toast sonner persisten "Versi baru tersedia" dengan tombol **Perbarui**; klik → `updateServiceWorker(true)` yang memuat ulang halaman). Tidak ada reload otomatis. `AppLayout` memanggil `usePwaUpdate()` sekali (tampilan toast = sonner, tanpa komponen khusus). Periksa pembaruan tiap 60 menit dan saat tab kembali aktif.
- `useInstallPrompt()` (event `beforeinstallprompt`; di iOS tampilkan petunjuk "Bagikan → Tambah ke Layar Utama"); tombol pasang di `/lainnya` & `/profil`.
- `useOnlineStatus()` menyediakan status online; komponen `OfflineBanner` dan penonaktifan tombol submit saat offline dibuat `05-ui`.
- Logout membersihkan semua cache (lihat B).

## E. Test (logika)
Vitest + Testing Library + MSW (handler dari tipe Orval; `src/test/` berisi setup, `server.ts`, util render dengan `QueryClientProvider`+router): guard `requireAuth` redirect (`/login?next=`), `requirePermission`/`requireModule`, `useCan`, `navConfig` terfilter per role & modul (tabel-driven seluruh matriks overview §7), `applyApiErrors`, `usePwaUpdate` (mock `virtual:pwa-register`), `useListParams` (reset `page`), `formatRupiah`/`formatDate`/`romanMonth`, test paritas `permissions.ts` ↔ `matrix.go`.

## Kriteria penerimaan
1. `make test-web`, `make check`, `make lint` hijau; `pnpm --filter web build` menghasilkan `sw.js`, `manifest.webmanifest`, `offline.html`, ikon; `make verify` (tanpa e2e) hijau.
2. `TestRBACMatrixMatchesWeb` di backend tidak lagi `t.Skip` dan lulus.
3. Service worker terdaftar (`navigator.serviceWorker.ready`), manifest valid (tidak ada error lewat skrip Playwright di container `e2e`; satu skrip sekali-jalan dicatat di Laporan akhir), `offline.html` dilayani saat jaringan diputus (`context.setOffline(true)` lalu navigasi).
4. Request ke `/api/v1/dashboard` atau `/members` TIDAK muncul di Cache Storage setelah dipakai (verifikasi `caches.match`).
5. `scripts/check-rules.sh` lulus: tidak ada `fetch`, store global, atau `createContext`.
6. Login sebagai `admin@alhikmah.test` (setelah `make seed`) pada placeholder berhasil dan `getMe` terisi; logout membersihkan Cache Storage dan query cache.

## Laporan akhir (diisi agent saat selesai)

- Status akhir: DONE
- Tanggal: 2026-12-18
- Bukti:
  1. `make verify` -> exit 0: check (check-rules ok, tasks-check, lint, typecheck), spec-check, generate-check (diff nol), test-api (semua paket ok), test-web (10 file, 62 tes lulus); `pnpm --filter web build` menghasilkan `dist/{sw.js,manifest.webmanifest,offline.html,icons/*}` (precache 57 entri).
  2. `TestRBACMatrixMatchesWeb` tidak lagi skip; membandingkan ALL_PERMISSIONS (urutan) + himpunan role + himpunan permission tiap role dengan `rbac.Matrix`; lulus di `make test-api`. Uji mutasi (menambah `kas:read` ke anggota di permissions.ts) membuatnya GAGAL, lalu dikembalikan. Sisi web: `permissions.test.ts` mem-parse `matrix.go`.
  3. Skrip sekali-jalan Playwright (service `e2e`, `vite preview` build produksi + API dev, tmp/e2e-05core.mjs, sudah dihapus): `navigator.serviceWorker.ready` ok + halaman dikendalikan SW; `Page.getAppManifest` errors=[]; 3 ikon manifest 200; server dimatikan + `setOffline(true)` lalu navigasi `/lainnya` menampilkan "Anda sedang offline" (offline.html).
  4. Skrip yang sama: setelah memakai `/api/v1/dashboard` & `/api/v1/members` (+query), Cache Storage hanya berisi `workbox-precache-*`; `caches.match` untuk keduanya kosong.
  5. `make check-rules` -> "check-rules: ok" (tanpa fetch/store global/createContext di luar yang diizinkan).
  6. Skrip yang sama: login `admin@alhikmah.test` di LoginPage -> `getMe` terisi (super_admin, 29 izin), `/profil` menampilkan sesi; klik Keluar -> `/login`, tidak ada cache runtime tersisa, `/auth/me` = 401. Tes unit `useAuth.test.tsx` memeriksa query cache + Cache Storage dibersihkan.
- Deviasi / keputusan konservatif yang diambil:
  - Navigasi di `sw.ts`: `NavigationRoute` bertangan NetworkOnly (bukan shell precache `index.html`) agar kriteria 3 terpenuhi (offline -> `/offline.html`); server SPA tetap mengembalikan index.html saat online.
  - `setOffline` Playwright tidak memengaruhi fetch SW di Chromium, sehingga bukti offline juga mematikan server preview.
  - Logout menghapus semua cache KECUALI `workbox-precache*` (aset build + offline.html, tanpa data user) supaya halaman offline tetap ada.
  - SW baru terdaftar saat masuk AppLayout (rute privat), bukan di /login (sesuai spek: AppLayout memanggil `usePwaUpdate`).
  - `queryClient` tunggal diekspor dari `src/lib/guards.ts` (guard butuh akses ke client yang sama dengan provider); `useCan(array)` = salah satu cukup (any-of); `requirePermission(...perms)` = semua wajib; guard gagal -> redirect `/403` (izin) atau `/404` (modul OFF).
  - Zona waktu org diambil dari `getOrganizationSettings` (OrgBrief tidak memuatnya), fallback `Asia/Jakarta`.
  - Rute publik (`/login`, `/verifikasi/:code`) dipisahkan di `routes/index.tsx` lewat daftar OPEN_PATHS; semua rute fitur lain di bawah AppLayout + `requireAuth`.
  - Ikon sementara: lingkaran zamrud + "T"; splash iOS 750x1334, 1170x2532, 1284x2778 dihasilkan `scripts/make-icons.sh`.
  - Versi dipin: vite-plugin-pwa 0.21.1, workbox-* 7.3.0, msw 2.7.0, react-hook-form 7.54.2, zod 3.24.1, @hookform/resolvers 3.9.1, clsx 2.1.1, tailwind-merge 3.0.1.
- Perubahan di luar Kepemilikan (file, alasan):
  - `apps/api/internal/app/server/server_test.go`: hapus skip + perbandingan penuh (diminta tugas).
  - `apps/web/package.json`, `pnpm-lock.yaml`: dependensi baru.
  - `apps/web/src/vite-env.d.ts`: tipe `vite-plugin-pwa/react`.
  - `apps/web/src/routes/{auth,more}/routes.tsx`: diarahkan ke halaman placeholder baru; berkas lama `auth/pages/login.tsx`, `more/pages/{lainnya,profil}.tsx`, `routes/not-found.tsx` dihapus (digantikan LoginPage/MorePage/ProfilePage/NotFoundPage).
- Yang gagal / belum selesai (wajib bila PARTIAL): tidak ada.
