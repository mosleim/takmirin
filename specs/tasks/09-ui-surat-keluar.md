---
id: 09-ui
executor: claude-design
butuh: [09-be, 08-ui, 07-ui]
status: TODO
selesai:
---
# 09-ui — SURAT KELUAR — halaman web (editor, alur, template)

**Eksekutor:** Claude Design (skill coding UI: menulis TSX nyata di repo, bukan artboard kanvas) · **Butuh:** 09-be, 08-ui, 07-ui (semua `DONE`) · **Referensi:** `specs/00-OVERVIEW.md`, `design/PROMPT.md` A5

## Cara kerja (single-shot, Claude Design)
Kamu mengerjakan **kode UI sungguhan** (React + TypeScript + Tailwind v4) di repo ini memakai skill coding UI-mu, bukan membuat artboard di kanvas. Baca `CLAUDE.md`, `specs/00-OVERVIEW.md`, `specs/tasks/README.md` (protokol, termasuk bagian "Eksekutor Claude Design"), lalu file ini. Pastikan semua "Butuh" berstatus `DONE` (`make tasks`); bila tidak, berhenti dan laporkan. Pakai komponen `components/ui/*` dan token dari tugas `05-ui`; jangan menduplikasi. Verifikasi visual wajib lewat render nyata (`make shot`) pada 360 px dan 1280 px, terang dan gelap. Jangan bertanya balik: ambil keputusan paling sederhana yang konsisten dengan token dan catat di "Laporan akhir". Selesai hanya bila semua kriteria lulus; ubah `status` di front-matter menjadi `DONE` (atau `PARTIAL` + daftar yang gagal) dan isi "Laporan akhir".

## Kepemilikan
`apps/web/src/routes/surat-keluar/**`, `apps/web/src/components/surat-keluar/**` (termasuk `RichTextEditor`, Tiptap), `apps/web/src/components/surat/SuratTabs.tsx` (menyambungkan tab Keluar ke komponen buatan `07-ui`).

Jangan mengubah path di luar daftar ini. Bila bug nyata di path milik tugas lain menghalangi, perbaiki seminimal mungkin dan catat di "Laporan akhir".

> Backend, kontrak API, dan hook (`src/hooks/*`) fitur ini sudah selesai di tugas `09-be`. Pakai apa adanya; jangan menulis ulang atau menambah hook baru kecuali mutlak perlu (catat di Laporan akhir). Komponen dasar dari `05-ui` dipakai, bukan diduplikasi.

## Alur status (FINAL)
`draft` → `submit` → `review` → `approve` → **`signing`** → (semua TTD) → **`published`**; `review` → `reject` → `draft` (dengan `review_note`); `signing` → `void` (Ketua/SA).
- Edit/hapus hanya di `draft`. Mulai `review`, isi surat dibekukan.
- **Nomor dialokasikan saat `approve`** (bukan saat draf): nomor harus tercetak di PDF yang akan ditandatangani. Surat `void` **tetap memegang nomornya** (tercatat, tidak dipakai ulang).
- `published` terjadi otomatis lewat completion hook dari modul documents saat penandatangan terakhir selesai. PDF final surat = `signed_file` dokumen.

## Web
- Tab "Keluar" di `/surat/keluar`: daftar kartu (nomor atau "—", perihal, penerima, badge status), filter status, FAB "Buat surat".
- `/surat/keluar/baru` & `/surat/keluar/:id` (draft): pilih template (sheet) → form (penerima, perihal, tanggal, kode, penandatangan berurut seperti 08) + **`RichTextEditor`** (Tiptap: bold, italic, underline, daftar, rata teks, heading, tabel sederhana; toolbar **sticky di atas keyboard** dengan scroll horizontal, tombol ≥ 44 px; placeholder disisipkan dari menu "Sisipkan"), tombol "Pratinjau PDF" (buka `previewLetterOutPdf`), "Ajukan review".
- Detail non-draft: status stepper (Draf → Review → TTD → Terbit), nomor, daftar penandatangan & statusnya, tombol sesuai izin: Setujui & beri nomor / Tolak (sheet catatan) bagi `letters_out:review`; Void (sheet alasan) bagi `letters_out:void`; unduh PDF; tautan ke dokumen (`/dokumen/{id}`) tempat TTD dilakukan.
- Template: `/surat/keluar/template` (daftar, buat, ubah dengan editor yang sama).
- `SuratTabs` menampilkan tab sesuai izin (Masuk bila `letters_in:read`, Keluar bila `letters_out:read`).

## Kriteria penerimaan
1. `make test-web`: editor (input, toolbar, sisip placeholder), form validasi, tombol aksi per status & per role, stepper status, `SuratTabs` sesuai izin.
2. Dengan stack hidup, `make shot` (ID=09-ui): `/surat/keluar`, `/surat/keluar/baru`, `/surat/keluar/:id` (draft dan non-draft), `/surat/keluar/template` di 360×640 tanpa overflow; membuat surat sampai pratinjau PDF berhasil; toolbar editor tidak tertutup keyboard virtual (uji viewport tinggi 400 px: toolbar tetap terlihat di atas area ketik).

### Kriteria UI umum (berlaku untuk semua tugas `-ui`)
- U1. `make check`, `make lint`, `make test-web` hijau; `make verify` (tanpa e2e) hijau.
- U2. Tidak ada scroll horizontal pada 360×640 di setiap halaman milik tugas ini (`document.documentElement.scrollWidth <= innerWidth`), dibuktikan skrip `make shot` yang juga menyimpan tangkapan layar terang+gelap pada 360 dan 1280 px ke `design/screens/<id-tugas>/`.
- U3. Aksi utama setiap form/halaman ada di `StickyActionBar` bawah; tap target ≥ 44 px; input `text-base`; label terhubung ke input; fokus terlihat.
- U4. Setiap halaman daftar/detail menampilkan empat keadaan dengan benar: memuat (skeleton), kosong, galat (`ErrorState` + coba lagi), terisi.
- U5. Tidak ada warna/ukuran literal di luar token (`styles/theme.css`); tanpa `fetch`/axios, tanpa store global/context bisnis; halaman hanya memakai hook dari `src/hooks/*` (bukan `@/lib/api-generated` langsung).
- U6. Semua teks UI berbahasa Indonesia; tidak ada teks placeholder/lorem.

## Laporan akhir (diisi agent saat selesai)

- Status akhir: <!-- DONE | PARTIAL; samakan dengan front-matter -->
- Tanggal:
- Bukti (perintah → ringkasan hasil; satu baris per kriteria penerimaan):
- Deviasi / keputusan konservatif yang diambil:
- Perubahan di luar Kepemilikan (file, alasan):
- Yang gagal / belum selesai (wajib bila PARTIAL):
