# Halaman Depan dan Pendaftaran (bagian 3/3) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Situs statis terpisah berisi perkenalan, formulir daftar, dan halaman verifikasi.

**Architecture:** `apps/landing` (Vite + React) memanggil tiga endpoint `signup` lintas origin. Dipasang sebagai aset statis Cloudflare Workers; tidak ikut image aplikasi.

**Tech Stack:** Vite, React, Tailwind, Vitest/msw, versi sama dengan `apps/web/package.json`.

**Spec:** `docs/superpowers/specs/2026-12-23-multi-domain-design.md` (Tahap 3).

**Butuh:** bagian 2 selesai.

## Global Constraints

- Semua batasan di rencana bagian 1 berlaku; UI Indonesia, mobile-first 360px, tanpa scroll horizontal, aksi utama di sticky bar bawah.
- Setelan build: `VITE_API_BASE`, `VITE_BASE_DOMAIN`, `VITE_TURNSTILE_SITE_KEY` (kosong = tanpa widget), `VITE_REPO_URL`. Repo tidak memuat nilai milik server tertentu.
- `fetch` hanya di `apps/landing/src/api.ts`.
- Tanpa dependensi di luar yang sudah dipakai `apps/web`.
- Token warna dan brief visual: `design/PROMPT.md` bagian A1, A4, A5.

## Review Focus

- API tak terjangkau atau diblokir CORS: isian form tetap ada, pesan jelas (Task 2).
- Tombol daftar ditekan dua kali: satu permintaan (Task 2).
- Jawaban cek alamat yang terlambat tidak menimpa hasil ketikan terbaru (Task 2).
- `/verifikasi` dibuka tanpa token atau dimuat ulang setelah sukses: pesan yang dimengerti, bukan halaman kosong (Task 3).
- Nama organisasi dan alamat panjang tidak membuat halaman melebar di 360px (Task 4).

---

### Task 1: Kerangka paket dan klien API

**Files:**
- Create: `apps/landing/{package.json,index.html,vite.config.ts,tsconfig.json,eslint.config.js}`, `apps/landing/src/{main.tsx,App.tsx,config.ts,api.ts,index.css}`, `apps/landing/src/api.test.ts`
- Modify: `pnpm-lock.yaml`, `Makefile` (`test-landing` masuk `test`; lint dan typecheck landing masuk `lint`), `Dockerfile` (salin `apps/landing/package.json` sebelum `pnpm install --frozen-lockfile`)

**Interfaces:**
- Produces: `config: {apiBase, baseDomain, turnstileSiteKey, repoUrl}`; `class ApiError {status, code, detail, errors}`; `checkSlug(slug, signal): Promise<{available: boolean; reason?: string}>`; `createSignup(body): Promise<void>`; `verifySignup(token, password): Promise<{slug: string; login_url: string}>`. Rute: `/` dan `/verifikasi`.

- [ ] **Step 1: Tes gagal:** ketiga fungsi memanggil `${apiBase}/api/v1/public/signup...` dengan `fetch` biasa, tanpa credentials dan tanpa header CSRF; problem+json menjadi `ApiError` dengan `detail` dan `errors`; gagal jaringan (termasuk 502 dari proxy tanpa header CORS) menjadi `ApiError` `status: 0`.
- [ ] **Step 2:** `make test-landing`; gagal.
- [ ] **Step 3:** Implementasikan.
- [ ] **Step 4:** `make test-landing`, `make lint`, `make image-smoke` lulus (membuktikan image tidak rusak).
- [ ] **Step 5:** Commit `feat(landing): kerangka halaman depan`.

### Task 2: Formulir daftar

**Files:**
- Create: `apps/landing/src/signup/{SignupForm.tsx,useSlugCheck.ts,Turnstile.tsx}`, `SignupForm.test.tsx`

**Interfaces:**
- Consumes: `checkSlug`, `createSignup`, `config`.
- Produces: `<SignupForm />`.

- [ ] **Step 1: Tes gagal**
  - Kolom: "Nama organisasi", "Jenis" (Masjid/Umum), "Alamat" dengan akhiran `.<baseDomain>`, "Nama Anda", "Email", "Kata sandi" (min 12).
  - Alamat terisi otomatis dari nama organisasi (huruf kecil, spasi jadi `-`) sampai diubah manual.
  - Cek alamat ditunda 400 ms; respons usang diabaikan.
  - Sukses → "Cek email Anda" berisi alamat email.
  - Gagal jaringan (termasuk 502 proxy tanpa header CORS) → isian tetap, "Tidak bisa menghubungi server. Coba lagi."; 409 → galat di kolom Alamat; 429 → pesan dari server.
  - 422 dengan `errors` → galat di kolom masing-masing; 422 tanpa `errors` → pesan umum Indonesia, `detail` tidak ditampilkan.
  - 500 → pesan umum; kirim ulang aman.
  - Setelah tiap kirim yang gagal, widget Turnstile direset (galat field `turnstile_token` ikut ditampilkan).
  - Cek alamat hanya saran: tombol daftar tidak dinonaktifkan karenanya.
  - Klik ganda → satu permintaan.
- [ ] **Step 2:** Gagal.
- [ ] **Step 3:** Implementasikan. Turnstile: skrip `https://challenges.cloudflare.com/turnstile/v0/api.js`, hanya bila site key diisi.
- [ ] **Step 4:** Lulus.
- [ ] **Step 5:** Commit `feat(landing): formulir daftar`.

### Task 3: Halaman verifikasi

**Files:**
- Create: `apps/landing/src/verify/VerifyPage.tsx`, `VerifyPage.test.tsx`

**Interfaces:**
- Consumes: `verifySignup`.

- [ ] **Step 1: Tes gagal**
  - Membuka `/verifikasi?token=x` belum memanggil API; ada isian "Kata sandi" (yang diisi saat mendaftar) dan tombol "Aktifkan organisasi"; panggilan `verifySignup(token, password)` terjadi setelah tombol ditekan.
  - Sukses → alamat organisasi dan tombol "Masuk" ke `login_url`.
  - 422 pada field `password` → pesannya tampil di isian dan bisa dicoba lagi, dan di bawah isian tampil kalimat persis ini: "Lupa kata sandi, atau bukan Anda yang mengisi formulir pendaftaran? Daftar lagi dengan email dan alamat yang sama."; 422 tanpa `errors` → pesan umum Indonesia, `detail` tidak ditampilkan.
  - Tanpa token, token lebih dari 200 karakter, atau 409 `INVALID_STATE` → "Tautan tidak berlaku. Bila organisasi Anda sudah aktif, langsung buka alamatnya untuk masuk."
  - 409 `CONFLICT` → tampilkan `detail` dari server (alamat keburu dipakai).
  - 429 → pesan dari server.
  - Gagal jaringan (termasuk 502 proxy tanpa header CORS) → tombol bisa dicoba lagi.
- [ ] **Step 2:** Gagal.
- [ ] **Step 3:** Implementasikan.
- [ ] **Step 4:** Lulus.
- [ ] **Step 5:** Commit `feat(landing): halaman verifikasi`.

### Task 4: Isi, tampilan, dan pemasangan

**Files:**
- Create: `apps/landing/src/home/HomePage.tsx`, `apps/landing/wrangler.jsonc`, `apps/landing/.env.example`, `apps/landing/README.md`
- Modify: `apps/landing/src/{App.tsx,index.css}`, `docs/OPERATIONS.md`

- [ ] **Step 1:** Halaman depan: perkenalan singkat, fitur (surat, dokumen dan tanda tangan, struktur dan anggota, situs publik, modul masjid), formulir, tautan "Pasang di server sendiri" ke `VITE_REPO_URL`, dan satu kalimat bahwa data pendaftaran dipakai hanya untuk akun.
- [ ] **Step 2:** `wrangler.jsonc`: aset `./dist`, `not_found_handling: "single-page-application"`, tanpa nama rute atau domain.
- [ ] **Step 3:** Jalankan dev server dan periksa di 360×640 serta 1280×800, tema terang dan gelap, dengan nama organisasi 80 karakter: tanpa scroll horizontal. Simpan tangkapan layar di `design/screens/halaman-depan/`.
- [ ] **Step 4:** `make test`, `make check` lulus; `pnpm --filter landing build` di image tools menghasilkan `dist/`.
- [ ] **Step 5:** Commit `feat(landing): isi halaman depan dan petunjuk pasang`.

Memasang ke Cloudflare, DNS, dan kunci produksi dilakukan bersama pemilik setelah ketiga bagian digabung; bukan bagian rencana ini.
