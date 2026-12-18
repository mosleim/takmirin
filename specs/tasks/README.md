# Tugas agent (satu file = satu agent = satu sesi)

Menggantikan `specs/PROGRESS.md` dan file spek bernomor lama. Status, dependensi, eksekutor, dan bukti hidup **di file tugas masing-masing** (front-matter + "Laporan akhir"); tidak ada berkas progres bersama, jadi agent paralel tidak bentrok.

```
make tasks         # tabel id · eksekutor · status · butuh
make tasks-next    # file tugas pertama yang siap (semua "butuh" DONE); tambah executor: scripts/tasks.sh next claude-design
make tasks-check   # validasi front-matter, id, dependensi, bukti untuk yang DONE
```
Sebelum `01` selesai (belum ada Makefile) pakai `scripts/tasks.sh` langsung.

## Dua eksekutor

| Eksekutor | Mengerjakan | Tugas |
|---|---|---|
| `sonnet` (Sonnet 5.5, Claude Code) | semua yang non-visual: infrastruktur, kontrak, DB, backend, **hook web `src/hooks/*`**, PWA/service worker, tes, seed, e2e, dokumentasi | `01`–`05-core`, `06-be` … `13-be`, `14-qa` |
| `claude-design` (skill coding UI) | semua yang visual: token tema, UI kit, layout, halaman, dan komponen fitur, ditulis sebagai **TSX nyata** di repo | `05-ui`, `06-ui` … `13-ui` |

Pasangan `NN-be` → `NN-ui`: Sonnet menyelesaikan backend + kontrak + hook + tesnya dulu; Claude Design lalu membangun halaman di atas hook itu dan memverifikasinya terhadap backend sungguhan.

## Protokol bersama (semua tugas)
1. Baca `CLAUDE.md`, `specs/00-OVERVIEW.md`, file tugasmu. Jangan membaca file tugas lain kecuali yang disebut di "Referensi".
2. Mulai hanya bila semua id di "Butuh" berstatus `DONE`. Jika tidak, berhenti dan laporkan; jangan mengerjakan sebagian.
3. Set `status: IN_PROGRESS` di front-matter saat mulai. Ubah hanya path di "Kepemilikan"; perbaikan kecil di path lain hanya bila menghalangi, catat di "Laporan akhir".
4. **Single-shot**: selesaikan semuanya dalam satu sesi tanpa bertanya balik. Ambigu → pilih opsi paling konservatif dan catat di "Deviasi". Temuan teknis nyata yang tidak bisa diselesaikan → catat di "Laporan akhir" dan lanjutkan dengan opsi paling aman.
5. Semua perintah lewat `make`/`docker compose`; host hanya punya `docker` + `make` (+ `bash` untuk `scripts/tasks.sh`). Jangan memasang tool di host.
6. Selesai = **semua** "Kriteria penerimaan" lulus. Isi "Laporan akhir" (satu baris bukti per kriteria: perintah → ringkasan hasil), set `status: DONE` dan `selesai: YYYY-MM-DD`, lalu `make tasks-check`. Ada yang gagal → `status: PARTIAL` dengan daftar yang gagal; jangan klaim `DONE`.
7. Setiap penyelesaian dikomit (satu commit per tugas, pesan `tugas <id>: <judul>`).
8. Jangan menambah endpoint di luar `packages/openapi/openapi.yaml`; perlu endpoint baru → ubah kontrak sesuai tag-nya, `make generate`, catat.

## Khusus Sonnet 5.5
- Tes ditulis bersama kode; test backend memakai Postgres sungguhan (`takmirin_test`).
- Hook web: bungkus hook Orval, invalidasi cache, toast; tes Vitest + MSW. Tanpa store global.
- Bila sebuah kriteria menuntut bukti manual, jalankan skripnya dan tempel ringkasan hasilnya (bukan "sudah dicek").

## Khusus Claude Design (kode UI, bukan kanvas)
- Keluaran adalah **berkas `.tsx`/CSS di `apps/web/src/...`** dalam Kepemilikan tugas. Jangan membuat artboard `.dc.html`, jangan memakai folder `design/export/`, jangan menulis konverter. `design/PROMPT.md` hanya dipakai bagian **A1, A4 (token), A5 (pola produk)** sebagai brief visual.
- Mobile-first: rancang di 360×640 dahulu, lalu `md` (768) dan `lg` (1024). Aksi utama di `StickyActionBar`; tap target ≥ 44 px; mode gelap lewat token (jangan hardcode warna).
- Pakai komponen `components/ui/*` dari `05-ui`. Perlu variasi baru → tambahkan ke `components/ui` dengan gaya & token yang sama (catat), jangan membuat salinan di folder fitur.
- Halaman hanya memakai hook dari `src/hooks/*`; bila hook kurang, tambahkan minimal dan catat (tugas `-be` pemiliknya).
- **Verifikasi visual wajib**: `make shot ID=<id> PATHS=/a,/b` (terang+gelap, 360 dan 1280 px; membuktikan tanpa overflow dan menyimpan PNG ke `design/screens/<id>/`), lalu **lihat PNG-nya** dan perbaiki yang janggal sebelum menyatakan selesai. Data demo untuk tangkapan layar dibuat lewat UI/API bila seed penuh (`13-be`) belum ada.
- Kriteria UI umum U1–U6 (di tiap file `-ui`) berlaku selain kriteria spesifik tugas.

## Urutan dan paralelisme
Urutan linear aman: `01 → 02 → 03 → 04 → 05-core → 05-ui → 06-be → 06-ui → 07-be → 07-ui → … → 13-be → 13-ui → 14-qa`.
Bila ingin paralel (git worktree terpisah): setelah `05-core`, semua `*-be` yang "Butuh"-nya terpenuhi boleh berjalan bersamaan; `05-ui` berjalan paralel dengan mereka; tiap `-ui` mulai begitu pasangan `-be` dan `05-ui` selesai. `scripts/tasks.sh next <eksekutor>` selalu memberi tugas berikutnya yang sah.

## Format file tugas
Front-matter (`id`, `executor`, `butuh`, `status`, `selesai`) → judul → cara kerja → Kepemilikan → isi → Kriteria penerimaan → Laporan akhir. `scripts/tasks.sh` hanya membaca front-matter; ubah `butuh` di sana bila dependensi berubah.
