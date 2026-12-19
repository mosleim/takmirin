# Arsitektur Takmirin

Sumber kebenaran keputusan: `specs/00-OVERVIEW.md`. Dokumen ini merangkum cara kerjanya dan mencatat deviasi nyata yang ditemukan saat implementasi.

## 1. Alur request

```mermaid
flowchart LR
  B[Browser / PWA] -->|/api/v1/*| N[webui di proses API (prod, SPA fallback untuk non-/api) / Vite proxy dev]
  N --> R[chi Router]
  R --> M1[RequestID, realIP, logger, Recoverer, Timeout 30s, Compress, batas body]
  M1 --> M2[audit.Middleware]
  M2 --> M3[CSRF double-submit]
  M3 --> M4[Authenticate: JWT akses dari cookie]
  M4 --> M5["rbac.Authorize: x-permission + x-module dari openapi.yaml ter-embed"]
  M5 --> M6[OapiValidator kin-openapi: bentuk request]
  M6 --> H["handler (api.HandlerWithOptions per tag)"]
  H --> S[service: aturan bisnis + d.Tx]
  S --> Q["repository sqlc (selalu org_id)"]
  S --> A["audit.Record (tx yang sama)"]
  Q --> DB[(PostgreSQL 16)]
  S --> F[storage.Store: disk lokal]
  S --> P[pdf: chromedp + pdfcpu]
```

- Rute hanya terdaftar lewat `api.HandlerWithOptions` di `module.go` tiap modul (`internal/modules/<tag>`); `TestRoutesMatchSpec` memastikan setiap operasi spek punya handler dan tidak ada rute di luar spek.
- Frontend: halaman memakai hook domain `src/hooks/*` yang membungkus hook Orval; satu-satunya `fetch` ada di `src/lib/api-mutator.ts` (menyisipkan `X-CSRF-Token`). State server lewat TanStack Query; tanpa store global.
- Auth: access JWT 15 menit + refresh opaque 30 hari (hash di DB, rotasi, deteksi pemakaian ulang mencabut seluruh keluarga token), semua cookie httpOnly kecuali `csrf_token`.

## 2. Penomoran surat dan tanda tangan (TTD)

```mermaid
sequenceDiagram
  participant Sek as Sekretaris
  participant K as Ketua (reviewer)
  participant API
  participant DB
  participant Doc as Modul documents
  Sek->>API: POST /letters-out (draft, templat, signer_ids)
  Sek->>API: POST /letters-out/{id}/submit (draft -> review, isi dibekukan)
  K->>API: POST /letters-out/{id}/approve
  API->>DB: BEGIN; kunci baris counter (seq.Next, cakupan global/per-kode, reset tahunan/bulanan)
  API->>API: render PDF bernomor (chromedp) di dalam transaksi
  API->>Doc: CreateForLetterOut (dokumen langsung signing + terkunci)
  API->>DB: COMMIT (gagal = rollback = tanpa nomor bolong)
  K->>API: POST /documents/{id}/sign (giliran 1)
  Note over API: penandatangan berikutnya baru boleh setelah giliran sebelumnya selesai
  K->>API: POST /documents/{id}/sign oleh penandatangan terakhir (mis. Bendahara)
  API->>Doc: gabung TTD visual + Lembar Pengesahan (SHA-256, QR) -> signed_file
  Doc-->>API: hook selesai: surat keluar -> published
  Note over API: GET /public/verify/{kode} (tanpa login) -> valid + hash + penandatangan
```

- Nomor dialokasikan saat reviewer menyetujui (bukan saat TTD) karena nomor harus tercetak di PDF yang ditandatangani. Surat yang di-void tetap memegang nomornya.
- Sidik jari: `file_sha256` (PDF bernomor) dan `signed_sha256` (PDF akhir). Halaman `/verifikasi/{kode}` membandingkan hash berkas lokal di peramban.
- Skala: render PDF maksimal 2 bersamaan (`platform/pdf`) dan dilakukan sambil menahan transaksi + kunci penomoran; lihat risiko di `docs/OPERATIONS.md`.

## 3. Modul masjid dan worker

```mermaid
flowchart TB
  subgraph Flag["organization_settings.enabled_modules ('masjid')"]
    SCH[schedule: imam/khatib]
    KAJ[kajian + absensi]
    KAS[kas]
    DON[donors: donatur, donasi, rencana rutin]
  end
  DON -- "donasi diterima: kas.Service di transaksi yang sama" --> KAS
  KAS -- ringkasan --> DASH[dashboard]
  W["worker (proses api, pg_try_advisory_lock)"] --> H1["schedule.h1: pengingat H-1 (tiap 15 mnt)"]
  W --> PL["donors.plans: buat donasi rutin (tiap 1 jam)"]
  H1 --> N["notify.Create (tabel notifications)"]
  N --> PUSH[Web Push VAPID, best-effort]
```

- Modul OFF: seluruh operasi ber-`x-module: masjid` membalas 404 `MODULE_DISABLED`; menu & rute web hilang (data `me.enabled_modules`).
- Privasi donasi: donasi anonim tampil "Hamba Allah" kecuali untuk `super_admin`, `ketua`, `bendahara`; kwitansi memakai nama asli; laporan kas publik tidak memuat nama donatur.
- Worker berjalan di proses api (matikan dengan `WORKER_ENABLED=false`); kunci advisory mencegah dua instance menjalankan pekerjaan yang sama.

## 4. Cache PWA
Aset statis: CacheFirst. API: NetworkFirst hanya untuk `public/*`, jadwal, kajian. Data surat/kas/dokumen/anggota tidak pernah di-cache. Logout menghapus semua cache runtime (cache precache aset build dipertahankan). Navigasi offline: halaman publik `/p/*` memuat cangkang SPA dari precache (data dari cache `api-public` bila pernah dibuka); rute lain membuka `offline.html`. Pembaruan SW memakai `registerType: 'prompt'` (toast "Versi baru tersedia", tanpa reload otomatis).

## 5. Keputusan final (ringkas)
| Topik | Keputusan |
|---|---|
| Tenancy | satu deployment, `org_id` di semua tabel, filter dari klaim JWT, tanpa RLS |
| Backend | Go 1.23, chi v5, handler -> service -> repository, pgx v5, sqlc, golang-migrate |
| Kontrak | OpenAPI 3.0.3 satu berkas; oapi-codegen (satu paket per tag), Orval (react-query, tags-split) |
| Respons | `{data, meta}` sukses; `application/problem+json` untuk error dengan `code` |
| Auth | JWT 15 mnt + refresh opaque 30 hr, rotasi + deteksi reuse, CSRF double-submit, Argon2id |
| RBAC | peta `role -> permission` di Go (`rbac/matrix.go`) dan web (`permissions.ts`); tes menjaga keduanya sama |
| PDF | HTML -> PDF chromedp; gabung pdfcpu; QR skip2/go-qrcode |
| TTD | gambar TTD milik user + Lembar Pengesahan (SHA-256 + QR), berjenjang, terkunci |
| Penomoran | dialokasikan saat disetujui, transaksi + row lock, render di dalam transaksi |
| Storage | disk lokal di balik `storage.Store` |
| Notifikasi | in-app + Web Push (VAPID); tanpa email/WhatsApp |
| PWA | vite-plugin-pwa `injectManifest`, `registerType: 'prompt'` |
| Modul | paket Go compile-time + flag `enabled_modules`; satu modul: `masjid` |

## 6. Deviasi dan keputusan konservatif yang tercatat
Dari tugas 14-qa (rincian di `specs/tasks/14-qa-e2e-docs.md` "Laporan akhir"):
- **Offline halaman publik**: service worker semula hanya menyajikan `offline.html` untuk semua navigasi yang gagal; sekarang navigasi `/p/*` jatuh ke cangkang SPA (precache `index.html`). Dibutuhkan agar halaman publik tampil offline seperti spek C.3.
- **Uji offline**: `context.setOffline` Playwright tidak memengaruhi request yang dibuat service worker, jadi uji memakai server statis uji (`e2e/support/pwa-server.mjs`) yang dapat "dimatikan"; prompt pembaruan diuji dengan versi v2 yang diturunkan dari build v1 (sw.js berbeda + revisi `index.html`), bukan dua build penuh.
- **Privasi "Hamba Allah" untuk Sekretaris**: matriks RBAC final tidak memberi Sekretaris akses donasi/kas sama sekali (403), jadi kasus "Sekretaris melihat Hamba Allah" tidak terjangkau; pengujian membuktikan 403 dan privasi di laporan publik.
- **Kontrak `listSchedules`**: `from`/`to` sekarang `required: true` (perilaku sebenarnya 422 tanpa keduanya, rentang maks 62 hari).
- **Validator multipart**: tipe DOCX/XLSX didaftarkan di validator OpenAPI; sebelumnya unggahan `.docx` dari peramban (Content-Type asli) ditolak 422 dan seed memakai `application/octet-stream`.
- **Halaman publik baru** mendapat `sort_order = maks + 1` (sebelumnya 0 = paling atas).
- Sisanya (tindak lanjut yang sengaja tidak dikerjakan) dicatat di Laporan akhir 14-qa.
