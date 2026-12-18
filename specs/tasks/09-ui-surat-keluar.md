---
id: 09-ui
executor: claude-design
butuh: [09-be, 08-ui, 07-ui]
status: DONE
selesai: 2026-12-18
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

- Status akhir: DONE
- Tanggal: 2026-12-18
- Bukti (perintah → ringkasan hasil; satu baris per kriteria penerimaan):
  - K1 `make test-web` → 46 file / 313 tes hijau; `src/routes/surat-keluar/surat-keluar.test.tsx` (30 tes): editor (ketik, toolbar tebal, sisip placeholder `{{nomor}}`, mode baca tanpa toolbar dan tanpa script/img), validasi form (penerima/perihal/kode, ajukan tanpa isi & penandatangan, 422 server per field), pilih templat (kode/perihal/isi terisi, `template_id` terkirim), tombol aksi per status & role (draf penulis/pembaca, review: sekretaris/ketua vs bendahara, signing: ketua Void + sekretaris tanpa Void, terbit: Unduh PDF), setujui (tombol disabled, satu panggilan, nomor muncul), setujui 500 (pesan jelas, dialog tetap, status dimuat ulang), tolak/void wajib catatan, stepper 5 status, `SuratTabs` izin `letters_out:read`, empty/galat/403, PDF 500.
  - K2 `make shot ID=09-ui PATHS=/surat/keluar,/surat/keluar/baru,/surat/keluar/<draft|review|signing|published|void>,/surat/keluar/template,/surat/keluar/template/baru,/surat/keluar/template/<id>` → 40 PNG (360x640 + 1280x800, terang+gelap) di `design/screens/09-ui/`, tanpa baris OVERFLOW; PNG dilihat dan diperbaiki. Tambahan per role: `design/screens/09-ui-{bendahara,sekretaris,anggota}/` (anggota -> 403).
  - K2 alur nyata (Playwright via service e2e, skrip sekali pakai sudah dihapus): sekretaris buat templat (bold, placeholder, tabel) -> tulis surat dari templat -> pratinjau PDF (GET /preview 200 application/pdf, ~0,9 dtk; popup menerima PDF) -> ajukan review; ketua setujui (tombol disabled saat memuat, nomor `005/EDR/AHK/XII/2026` muncul ~1,1 dtk) -> buka dokumen -> TTD; bendahara TTD -> surat Terbit, "Unduh PDF" menghasilkan `surat-007-EDR-AHK-XII-2026.pdf`; 0 galat konsol/pageerror, 0 overflow. Viewport 360x400: toolbar editor terlihat (y=55, tinggi 53) di atas area ketik (`flow-toolbar-viewport-400.png`).
  - U1 `make check` hijau (check-rules, tasks-check 23 valid, lint Go+web, typecheck); `make build` hijau; `make verify` (tanpa e2e): check, spec-check, generate-check, test-api (semua paket ok) hijau; tes web hijau pada jalan ulang (lihat catatan flaky).
  - U2 skrip shot: tanpa OVERFLOW pada semua halaman di 360 px. U3 aksi utama di `StickyActionBar`, tombol toolbar `min-h-(--size-btn)` (44 px, diuji), input `text-base`. U4 empat keadaan pada daftar/detail/form/templat (skeleton, EmptyState, ErrorState + coba lagi, terisi). U5 tanpa warna/ukuran literal (CSS editor memakai token `var(--...)`), tanpa fetch/store; komponen tidak mengimpor api-generated. U6 teks Indonesia.
- Deviasi / keputusan konservatif yang diambil:
  - Tiptap belum ada di repo: ditambahkan `@tiptap/*` 2.11.5 (dipin eksak) lewat `pnpm --filter web add`, dicatat di `docs/VERSIONS.md`. Kode & blok kode dimatikan (di luar allowlist sanitasi backend); tombol: urungkan/ulangi, tebal, miring, garis bawah, judul/subjudul, daftar, rata teks x4, tabel (+ baris/kolom/hapus saat kursor di tabel), Sisipkan placeholder (6 placeholder backend; disisipkan sebagai teks `{{nama}}`). Tombol "Sisipkan" diletakkan paling kiri agar tidak tersembunyi saat toolbar discroll.
  - Toolbar `sticky` di bawah TopBar (+ penyesuaian `visualViewport.offsetTop` saat fokus); ini tidak teruji di keyboard virtual perangkat sungguhan, hanya viewport 360x400 di Chromium.
  - "Pilih template" berupa kartu + sheet di form (tidak membuka otomatis); mengganti isi yang sudah ada meminta konfirmasi. Draf `/surat/keluar/:id` bagi penulis = form; bagi pembaca/status lain = detail. "FAB Buat surat" memakai `StickyActionBar` (konvensi 07-ui). Pratinjau PDF diletakkan di bawah editor (bukan di bilah) agar bilah tetap dua tombol (Simpan draf, Ajukan review).
  - Pratinjau/unduh PDF memakai fetch Blob lewat mutator (batas 60 dtk, satu permintaan sekali jalan, jendela dibuka saat klik agar tidak diblokir pop-up; jika diblokir, PDF diunduh). Setujui: tombol/dialog disabled saat memuat, pesan "masih diproses" setelah 10 dtk, galat 5xx -> pesan jelas + status surat dimuat ulang (cegah dobel kirim bila server sebenarnya sudah menyetujui).
  - Surat void menampilkan rencana penandatangan (bukan status "Menunggu" dari dokumen terbatalkan); nomor tetap ditampilkan.
  - Tes web yang berat dapat time-out di tes pertama tiap file saat mesin sibuk (organisasi, surat-masuk; bukan kode 09-ui); lulus pada jalan ulang.
- Perubahan di luar Kepemilikan (file, alasan):
  - `apps/web/package.json`, `pnpm-lock.yaml`, `docs/VERSIONS.md`: dependensi Tiptap.
  - `apps/web/src/hooks/useLettersOut.ts`: tambah `useLetterOutPdf` (ambil PDF preview/final dengan timeout & toast galat) dan pesan galat 5xx/jaringan yang lebih jelas (`errMsg`); tes hook lama tetap hijau.
  - `design/screens/09-ui*/`: bukti visual.
  - `SuratTabs.tsx` tidak perlu diubah: sudah menampilkan tab Keluar sesuai `letters_out:read` dan menavigasi ke `/surat/keluar`.
- Yang gagal / belum selesai (wajib bila PARTIAL): tidak ada.
