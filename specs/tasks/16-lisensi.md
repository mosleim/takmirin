---
id: 16
executor: sonnet
butuh: [15]
status: DONE
selesai: 2026-12-19
---
# 16 — LISENSI AGPL-3.0-only

**Eksekutor:** Sonnet 5.5 (Claude Code) · **Butuh:** 15 (`DONE`) · Permintaan lanjutan pengguna.

## Tujuan
Pasang lisensi copyleft kuat agar proyek tidak dapat ditutup pihak lain, termasuk bila dihosting sebagai layanan: GNU AGPL v3.0 saja (`AGPL-3.0-only`). Audit kompatibilitas dependensi.

## Kepemilikan
`LICENSE`, `THIRD_PARTY_NOTICES.md`, `README.md` (bagian Lisensi + lencana), `package.json`, `apps/web/package.json` (bidang `license`), `Dockerfile` (label OCI), `.github/workflows/release.yml` (label metadata-action), `specs/tasks/16-lisensi.md`.

## Kriteria penerimaan
1. `LICENSE` berisi teks resmi AGPL v3 utuh, verbatim dari gnu.org.
2. README memuat bagian Lisensi dan lencana SPDX; metadata `license` dan label OCI `org.opencontainers.image.licenses=AGPL-3.0-only` terpasang.
3. Audit dependensi Go dan web: tidak ada yang tidak kompatibel dengan AGPL-3.0; temuan dilaporkan.
4. `make check` hijau (25 tugas); `actionlint` lolos.

## Laporan akhir

- Status akhir: DONE
- Tanggal: 2026-12-19
- Bukti:
  - LICENSE: `curl https://www.gnu.org/licenses/agpl-3.0.txt` (container curlimages/curl), 661 baris, judul "GNU AFFERO GENERAL PUBLIC LICENSE / Version 3, 19 November 2007", memuat "END OF TERMS AND CONDITIONS" dan "How to Apply These Terms to Your New Programs". sha256 `0d96a4ff68ad6d4b6f1f30f713b18d5184912ba8dd389f86aa7710db079abcb0`.
  - Audit Go (`go-licenses report ./cmd/server`, 116 paket): Apache-2.0 6, BSD-2 1, BSD-3 12, MIT 32, MPL-2.0 2 (`hashicorp/errwrap`, `go-multierror`; copyleft tingkat berkas, tak dimodifikasi, kompatibel), sisanya paket milik sendiri. Tidak ada yang tidak kompatibel (tanpa GPL-2.0-only, SSPL, BUSL, Commons Clause, atau komersial; `pdfcpu` Apache-2.0).
  - Audit web (`pnpm --filter web licenses list --prod`, 192 paket): MIT 186, ISC 4, BSD-2 1, PSF-2.0 1 (`argparse`, kompatibel). Seluruh workspace termasuk dev (873 paket): tambahan Apache-2.0, BlueOak-1.0.0, MIT-0, CC-BY-4.0 (`caniuse-lite`, data), MPL-2.0 (`lightningcss`, alat build, tidak dibundel), 0BSD; tidak ada yang bermasalah.
  - Aset image: Chromium dan pustaka Debian bookworm (lisensi bebas beragam, terpisah sebagai agregat), `fonts-liberation` dan `fonts-noto-core` (SIL OFL 1.1; boleh didistribusikan). Tidak ada konflik nyata.
  - `THIRD_PARTY_NOTICES.md` dihasilkan dari data audit di atas.
  - `docker run rhysd/actionlint:1.7.7` pada `.github/workflows/` -> tanpa temuan; `make check` hijau ("ok: 25 tugas valid").
- Deviasi/catatan: header lisensi per berkas sumber sengaja tidak ditambahkan. Pemegang hak cipta "mosleim" perlu dikonfirmasi pengguna. Image GHCR memuat Chromium/Debian yang berlisensi sendiri; kewajiban sumber AGPL hanya untuk kode Takmirin.
