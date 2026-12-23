# 00 — OVERVIEW (WAJIB DIBACA SEMUA AGENT)

Dokumen induk. Berisi keputusan FINAL, konvensi, dan aturan yang berlaku untuk semua file tugas dan spek lain. Jika file lain bertentangan dengan dokumen ini, dokumen ini menang. Jangan membuka ulang keputusan di sini; jika menemukan masalah teknis nyata, catat di "Laporan akhir" tugasmu dan lanjutkan dengan opsi paling konservatif.

## 1. Produk

**Takmirin**: aplikasi manajemen organisasi modular (surat, dokumen, tanda tangan, struktur, anggota, website publik) dengan modul opsional **masjid** (jadwal imam/khatib, kajian, kas, donatur). Bahasa UI: Indonesia. Bahasa kode/identifier: Inggris. Mata uang: Rupiah (bilangan bulat, tanpa desimal). Zona waktu default: `Asia/Jakarta` (dapat diubah per organisasi).

## 2. Keputusan final

| Topik | Keputusan |
|---|---|
| Tenancy | Satu deployment, **siap multi-org**: semua tabel domain punya `org_id`; semua query WAJIB difilter `org_id` dari klaim JWT. Tanpa RLS. Satu user = satu org. Tidak ada fitur lintas-org. |
| Backend | Go 1.23, **Chi v5**, Clean Architecture `handler -> service -> repository`, pgx v5, sqlc, golang-migrate |
| Kontrak API | **OpenAPI 3.0.3** (bukan 3.1: oapi-codegen belum mendukung penuh). Satu file: `packages/openapi/openapi.yaml` |
| Codegen server | oapi-codegen v2, **satu paket per tag** (`include-tags`), chi-server + models |
| Codegen client | Orval, `client: react-query`, mode `tags-split`, custom mutator |
| Respons sukses | `{ "data": ..., "meta": { "page", "limit", "total" } }` (`meta` hanya untuk list) |
| Respons error | HTTP status + `application/problem+json` (lihat §5). **Tidak** ada field `error` di body sukses |
| Auth | Access JWT 15 menit + refresh token opaque 30 hari (hash di DB, rotasi + deteksi reuse), keduanya cookie httpOnly. CSRF double-submit. Argon2id |
| Router web | React Router v7 mode data: `createBrowserRouter`, route per-fitur, lazy |
| State | Hanya yang diizinkan di §6. Tidak ada store global |
| PWA | `vite-plugin-pwa`, strategi `injectManifest` (`src/sw.ts`), `registerType: 'prompt'` + toast "Versi baru tersedia" (BUKAN autoUpdate diam-diam) |
| Cache SW | Aset statis: CacheFirst. API: NetworkFirst **hanya** allowlist (jadwal, kajian, halaman publik). Data surat/kas/dokumen/anggota TIDAK di-cache. Semua cache dihapus saat logout |
| Modul | Modul = paket Go compile-time + feature flag di `organization_settings.enabled_modules`. Satu modul saat ini: `masjid`. Modul OFF: endpoint → 404 `MODULE_DISABLED`; menu & route web disembunyikan |
| PDF | HTML → PDF via **chromedp** (Chromium di image api). Merge PDF via **pdfcpu**. QR via skip2/go-qrcode |
| Tanda tangan | TTD visual (gambar milik user) + **Lembar Pengesahan** ditambahkan di akhir PDF (hash SHA-256, QR verifikasi publik). Berjenjang (berurutan). Terkunci setelah proses TTD dimulai |
| Penomoran surat | Dialokasikan saat surat **disetujui reviewer masuk tahap TTD** (nomor harus ada di dokumen yang ditandatangani), dalam satu transaksi dengan row lock; render PDF di dalam transaksi sehingga gagal = rollback = tanpa nomor bolong. Surat yang di-void tetap memegang nomornya |
| Storage file | Disk lokal (volume Docker) di balik interface `storage.Store`; tanpa S3 |
| Notifikasi | In-app (tabel) + Web Push (VAPID). Tanpa email/WhatsApp. Worker di proses api dengan `pg_try_advisory_lock` |
| Ramadan | Rentang tanggal diisi admin di setting (`ramadan_ranges`); tidak menghitung kalender Hijriah |
| Docker | Semua perintah dev/test/generate berjalan **di dalam Docker**; host hanya butuh `docker` + `make` |

## 3. Struktur repo (final)

```
/CLAUDE.md                      aturan singkat untuk agent (dibuat di 01)
/Makefile
/docker-compose.yml  /docker-compose.prod.yml  /.env.example
/docker/                        Dockerfile.tools, db-init/, nginx.conf
/specs/                         00-OVERVIEW.md (dokumen ini) + tasks/ (satu file per tugas agent; status & bukti di tiap file)
/design/                        PROMPT.md (hanya brief visual & token A1/A4/A5), screens/ (tangkapan layar bukti dari `make shot`)
/docs/                          VERSIONS.md, ARCHITECTURE.md, OPERATIONS.md (dibuat 14)
/scripts/                       gen-oapi.sh, check-rules.sh, check-spec.sh, ...
/packages/openapi/openapi.yaml  SATU-SATUNYA kontrak
/packages/db/migrations/        NNNNNN_nama.{up,down}.sql
/packages/db/queries/<tag>.sql  query sqlc, satu file per modul
/packages/db/sqlc.yaml
/apps/api/                      Go module (go.mod di sini)
  cmd/server  cmd/seed
  internal/config  internal/app (Deps, router)  internal/spec (openapi.yaml hasil salin, embed)
  internal/db/gen               HASIL sqlc (di-commit)
  internal/platform/{httpx,auth,rbac,audit,storage,pdf,sanitize,seq,notify,worker,push,testutil}
  internal/modules/<tag>/{module.go,handler.go,service.go,repository.go,*_test.go}
  internal/modules/<tag>/api/api.gen.go   HASIL oapi-codegen (di-commit)
/apps/web/
  src/routes/<fitur>/           halaman + routes.tsx per fitur
  src/components/{ui,form,layout}/ dan src/components/<fitur>/
  src/hooks/use<Nama>.ts        custom hooks per fitur
  src/lib/api-generated/        HASIL Orval (di-commit)
  src/lib/{api-mutator.ts,format.ts,...}
  src/sw.ts
```

Kode hasil generate **di-commit**. `make generate-check` harus menghasilkan diff nol.

## 4. Daftar modul backend (tag = nama paket = nama file query)

`health, auth, users, organization, files, structure, members, lettersin, documents, audit, lettersout, site, schedule, kajian, notifications, kas, donors, dashboard`

Modul yang butuh flag `masjid`: `schedule, kajian, kas, donors` (dan endpoint publik masjid di dalamnya). Ditandai di OpenAPI dengan `x-module: masjid`.

Fitur web (folder `src/routes/`): `auth, home, more, organisasi, surat-masuk, surat-keluar, dokumen, publik, pengaturan, jadwal, kajian, notifikasi, kas, donatur`.

Peta route web (final):

| Path | Fitur | Catatan |
|---|---|---|
| `/login` | auth | publik |
| `/` | home | Beranda (dashboard) |
| `/surat` → `/surat/masuk`, `/surat/masuk/:id`, `/surat/keluar`, `/surat/keluar/baru`, `/surat/keluar/:id` | surat-masuk, surat-keluar | tab Surat |
| `/dokumen`, `/dokumen/baru`, `/dokumen/:id` | dokumen | |
| `/jadwal` (imam & khatib), `/jadwal/kajian`, `/jadwal/kajian/:id` | jadwal, kajian | tab Jadwal, hanya jika modul masjid ON |
| `/lainnya` | more | hub menu |
| `/organisasi/struktur`, `/organisasi/periode`, `/organisasi/anggota`, `/organisasi/anggota/:id` | organisasi | |
| `/kas`, `/kas/laporan`, `/donatur`, `/donasi` | kas, donatur | modul masjid |
| `/pengaturan/*` (`profil`, `kop`, `penomoran`, `modul`, `pengguna`, `situs`) | pengaturan | |
| `/profil`, `/notifikasi`, `/audit` | more, notifikasi, dokumen | |
| `/p/:orgSlug/*`, `/verifikasi/:code` | publik, dokumen | publik, tanpa login |

Bottom nav mobile: **Beranda, Surat, Dokumen, Jadwal, Lainnya**. Jika modul masjid OFF, tab Jadwal disembunyikan (4 item). Desktop (≥ `lg`): sidebar.

## 5. Konvensi API

- Base path `/api/v1`. JSON field **snake_case**. Waktu RFC 3339 dengan offset; tanggal `YYYY-MM-DD`.
- `operationId` camelCase, unik, **persis seperti di `specs/tasks/02-contract.md`** (nama hook Orval & nama method Go bergantung padanya).
- Setiap operasi: tepat satu `tags: [<tag modul>]`, `x-permission` (`public` | `authenticated` | nama permission), dan bila perlu `x-module: masjid`.
- List: query `page` (default 1), `limit` (default 20, maks 100), `q`, `sort` (allowlist per endpoint, awalan `-` = desc). Respons `{data:[...], meta:{page,limit,total}}`.
- Error `application/problem+json`:
  ```json
  {"type":"about:blank","title":"Validation failed","status":422,"code":"VALIDATION_ERROR","detail":"...","request_id":"...","errors":[{"field":"email","message":"..."}]}
  ```
  Kode: `VALIDATION_ERROR(422) UNAUTHENTICATED(401) FORBIDDEN(403) NOT_FOUND(404) CONFLICT(409) INVALID_STATE(409) SCHEDULE_CONFLICT(409) DOCUMENT_LOCKED(409) MODULE_DISABLED(404) ORG_NOT_FOUND(404, host tanpa organisasi pada mode BASE_DOMAIN) FILE_TOO_LARGE(413) UNSUPPORTED_MEDIA(415) RATE_LIMITED(429) INTERNAL(500) NOT_IMPLEMENTED(501, hanya stub sementara)`.
- Validasi request di backend otomatis dari OpenAPI (kin-openapi middleware global). Handler tidak mengulang validasi bentuk; hanya aturan bisnis.
- Otorisasi: middleware global membaca `x-permission` & `x-module` dari spec (di-embed) untuk method+path. Modul tidak memanggil cek permission sendiri, tetapi WAJIB melakukan cek tingkat objek (`org_id`, kepemilikan, pembatasan field).
- Cookie: `access_token` (httpOnly, path `/`, 15m), `refresh_token` (httpOnly, path `/api/v1/auth`, 30 hari), `csrf_token` (bukan httpOnly, path `/`). Method POST/PUT/PATCH/DELETE wajib header `X-CSRF-Token` = cookie `csrf_token`, kecuali `login` dan endpoint publik. `Secure` mengikuti env `COOKIE_SECURE`. `SameSite=Lax`.
- Web memakai origin yang sama: Vite dev server mem-proxy `/api` ke `api:8080`; produksi lewat nginx.

## 6. Aturan state frontend (ditegakkan `make check`)

Diizinkan: `useState/useReducer/useMemo/useRef/useEffect` lokal, custom hooks `src/hooks/use*.ts`, TanStack Query (semua data API), React Hook Form (form), URL state (`useSearchParams`). 
Dilarang: Redux, Zustand, Jotai, Recoil, MobX, `createContext`/`useContext` untuk state bisnis, `fetch(`/`axios` di luar `src/lib/api-mutator.ts`. 
Satu-satunya provider yang diizinkan: `QueryClientProvider`, `RouterProvider`, `Toaster`. 
Halaman/komponen **tidak boleh** mengimpor `@/lib/api-generated` langsung: hanya `src/hooks/*` yang boleh. Hook domain membungkus hook Orval (menambah invalidasi cache, toast, penamaan domain).

## 7. RBAC (final)

Role: `super_admin, ketua, sekretaris, bendahara, anggota`. Permission (string): 

`users:manage org:read org:write structure:read structure:write members:read members:write members:import letters_in:read letters_in:write letters_in:dispose letters_out:read letters_out:write letters_out:review letters_out:void documents:read documents:write documents:sign audit:read pages:write schedule:read schedule:write kajian:read kajian:write kas:read kas:write kas:report donors:read donors:write`

Matriks per role (final; `*` = semua):

| Role | Permission |
|---|---|
| `super_admin` | `*` |
| `ketua` | semua kecuali `users:manage`, `org:write`, `kas:write`, `donors:write` |
| `sekretaris` | `org:read structure:read structure:write members:read members:write members:import letters_in:read letters_in:write letters_in:dispose letters_out:read letters_out:write letters_out:review documents:read documents:write documents:sign pages:write schedule:read schedule:write kajian:read kajian:write` |
| `bendahara` | `org:read structure:read members:read letters_in:read letters_out:read documents:read documents:sign schedule:read kajian:read kas:read kas:write kas:report donors:read donors:write` |
| `anggota` | `org:read structure:read members:read schedule:read kajian:read` |

Implementasi: satu peta `role -> []permission` di `internal/platform/rbac/matrix.go` + peta identik di `apps/web/src/lib/permissions.ts`; sebuah test memastikan keduanya sama.

Pembatasan field: role `anggota` hanya melihat anggota dengan field `id, full_name, photo_url, positions` (tanpa telepon/email/alamat/tgl lahir). Donasi anonim (`is_anonymous`) tampil "Hamba Allah" untuk semua kecuali `super_admin`, `ketua`, `bendahara`; kwitansi memakai nama asli.

## 8. Docker & Makefile (kontrak)

Layanan compose: `db` (postgres:16-alpine, host port **5433**), `api` (**8080**, air hot-reload, Chromium terpasang), `web` (**5173**, Vite), `tools` (profile `tools`: Go + Node + oapi-codegen + sqlc + migrate + redocly + yq), `e2e` (profile `e2e`: Playwright). DB dev `takmirin`, DB test `takmirin_test`.

Target `make` yang wajib ada setelah file 01 (agent boleh menambah, tidak boleh mengganti nama):

`dev` `up` `down` `logs` `generate` `generate-check` `migrate` `migrate-down` `migrate-new name=...` `seed` `reset-db` `psql` `test` `test-api` `test-web` `lint` `check` `spec-lint` `spec-check` `e2e` `build` `verify`

`make verify` = `check` + `spec-check` + `generate-check` + `test` + `e2e`. Semua file spek mensyaratkan `make verify` hijau (kecuali `e2e` sampai file 13) sebelum dinyatakan selesai.

## 9. Urutan, kepemilikan, dan ketergantungan

Pekerjaan dibagi menjadi **tugas satu-agent-satu-sesi** di `specs/tasks/` (lihat `specs/tasks/README.md`): `sonnet` (Sonnet 5.5) untuk semua yang non-visual, `claude-design` untuk kode UI (TSX nyata, bukan kanvas). Tiap fitur dipecah `NN-be` → `NN-ui`. Agent hanya mengubah path "Kepemilikan" tugasnya; bug nyata di path lain diperbaiki seminimal mungkin dan dicatat di "Laporan akhir" tugasnya. Status & dependensi ada di front-matter tiap file (`make tasks`).

| ID | Eksekutor | Butuh | Isi |
|---|---|---|---|
| 01 | sonnet | — | monorepo, Docker, Makefile, skeleton api+web, pipeline generate, aturan, `make tasks`, `make shot` |
| 02 | sonnet | 01 | `openapi.yaml` lengkap |
| 03 | sonnet | 01 | migrasi, sqlc config, trigger |
| 04 | sonnet | 01,02,03 | platform + auth/users/organization/files |
| 05-core | sonnet | 01,02,04 | router, guard, hook sesi/izin, format, PWA (sw, manifest), infrastruktur tes, placeholder halaman |
| 05-ui | claude-design | 05-core | token tema, UI kit, layout, login/lainnya/profil/403/404, aset PWA visual |
| 06…12 `-be` | sonnet | 04,05-core (+ lihat file) | backend + hook web + tes per fitur: 06 organisasi, 07 surat masuk, 08 dokumen, 09 surat keluar, 10 pengaturan & publik, 11 jadwal/kajian/notifikasi/worker/push, 12 kas/donatur |
| 06…12 `-ui` | claude-design | pasangan `-be` + 05-ui (+ lihat file) | halaman web fitur yang sama |
| 13-be | sonnet | semua `-be` | dashboard (backend + hook) + seed lengkap |
| 13-ui | claude-design | 13-be, 05-ui | Beranda |
| 14-qa | sonnet | semua | e2e Playwright, dokumentasi, verifikasi akhir dari clone bersih |

Setelah `05-core`, semua `-be` yang dependensinya terpenuhi boleh paralel (git worktree terpisah); `-ui` mulai setelah pasangan `-be` dan `05-ui`. Default: urutan linear di `specs/tasks/README.md`. `14-qa` paling akhir.

## 10. Protokol agent (semua tugas)

1. Baca `00-OVERVIEW.md` dan file tugasmu (`specs/tasks/<id>-*.md`). Pastikan semua id di "Butuh" berstatus `DONE` (`make tasks`). Jika tidak, berhenti dan laporkan.
2. Kerjakan hanya path "Kepemilikan". Jangan menambah dependensi di luar daftar tanpa alasan tercatat di `docs/VERSIONS.md`.
3. Semua perintah lewat `make` / `docker compose`. Jangan memasang tool di host.
4. Tulis test bersamaan dengan kode. Test backend memakai Postgres asli (`takmirin_test`), bukan mock DB.
5. Setiap operasi tulis memanggil `audit.Record` (backend) dalam transaksi yang sama.
6. Selesai = semua "Kriteria penerimaan" di file tugasmu lulus dan **bukti** (perintah + ringkasan output) dicatat di "Laporan akhir" file itu; set `status: DONE` + `selesai` di front-matter. Jika ada yang gagal, `status: PARTIAL` dengan daftar yang gagal; jangan klaim DONE. Single-shot: jangan bertanya balik, pilih opsi paling konservatif dan catat deviasi.
7. Jangan menambah endpoint di luar `openapi.yaml`. Perlu endpoint baru → ubah `openapi.yaml` (tugas 02 memiliki; perubahan kecil oleh agent lain diizinkan, harus ditambah di bagian yang sesuai tag-nya, dicatat, lalu `make generate`).

## 11. Glosarium

Surat Masuk/Keluar, Disposisi (instruksi tindak lanjut surat masuk), Kop Surat, Lembar Pengesahan (halaman bukti TTD), Periode (masa kepengurusan), Jabatan (position), Takmir (pengurus masjid), Kajian, Khatib, Imam, Kas, Donatur, Kwitansi, "Hamba Allah" (donatur anonim).
