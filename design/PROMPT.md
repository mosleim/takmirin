> **STATUS (berlaku sekarang):** Alur kanvas Claude Design (artboard `.dc.html`, fase F0–F7, ekspor ke `design/export/`, konverter `05a`) **dibatalkan**. UI sekarang ditulis langsung sebagai TSX oleh agent `claude-design` (lihat `specs/tasks/README.md`). Dari file ini yang masih berlaku hanya **A1 (peran & nada), A4 (token, nilai literal) dan A5 (pola produk)**; sisanya hanya arsip.

# PROMPT CLAUDE DESIGN — Takmirin (UI kit atomic + seluruh layar)

> **Cara pakai.** Claude Design memakai biaya token besar dan satu kanvas dibatasi 512 file, jadi pekerjaan dibagi menjadi **fase**. Tempel **"Konteks bersama" (bagian A)** di awal setiap sesi, lalu tempel **satu prompt fase (bagian B)**. Kerjakan fase berurutan di **kanvas yang sama** (jangan buat kanvas baru). Setelah fase selesai: Export → *Download as .zip* → simpan ke `design/export/` di repo. Setelah F0 selesai, jalankan dulu `specs/05a-design-import.md` pada hasil ekspor untuk membuktikan konversi bekerja, sebelum meneruskan F1+.
>
> **Dasar prompt ini** (hasil riset): Claude Design adalah kanvas *artboard* hidup (obrolan di kiri, kanvas pan/zoom di kanan; tiap layar = satu artboard). Setiap artboard adalah **satu halaman "Design Component" `.dc.html`**: markup `<x-dc>` + blok `<script type="text/x-dc">` berisi `class Component extends DCLogic { renderVals() {...} }` (JS klasik, tanpa `import`), lubang `{{nama}}` hanya pencarian titik ke `renderVals()`, perulangan/kondisi lewat `<sc-for>`/`<sc-if>`, komponen anak lewat `<dc-import>`, **semua UI adalah markup (tidak dibangun dari skrip)**, gaya = atribut `style` inline (itu yang diedit panel properti), jaringan hanya Google Fonts + aset unggahan, tanpa `<iframe>`. Ukuran tetap untuk mockup (HP 390×844) atau *fluid* untuk halaman web (`expand: "fill"`, lebar 1280–1440). Ekspor: .zip, PDF, PPTX, HTML mandiri, per-artboard PNG/PDF/HTML, dan **"Hand off to Claude Code"**. Sumber: panduan resmi Claude Design ([support](https://support.claude.com/en/articles/14604416-get-started-with-claude-design.md), [pengumuman](https://www.anthropic.com/news/claude-design-anthropic-labs), [tutorial prototipe](https://academy.claude.com/tutorials/using-claude-design-for-prototypes-and-ux)) dan instruksi tipe Artifact "Design" itu sendiri. **Yang belum terverifikasi:** sintaks persis `<dc-import>`, `<sc-for>`, `<sc-if>`, event & tautan prototipe (ada di referensi internal Claude Design) — karena itu prompt meminta Claude Design membaca referensinya sendiri dan mendokumentasikan sintaks yang dipakai di `README`.

---

## A. KONTEKS BERSAMA (tempel di setiap sesi)

### A1. Peran & produk
Kamu desainer-engineer UI. Rancang **Takmirin**: aplikasi manajemen organisasi + modul masjid (surat masuk/keluar, dokumen & tanda tangan, struktur & anggota, website publik; modul masjid: jadwal imam/khatib, kajian, kas, donatur). **Mobile-first (HP 360–390px)**, lalu tablet & desktop; **Bahasa Indonesia**; pengguna pengurus/takmir yang banyak tidak teknis dan memakai **satu tangan**. Nada: tenang, tepercaya, bersih, hangat (bukan dashboard korporat dingin). Data contoh realistis: Masjid Al-Hikmah, nama orang Indonesia, nominal Rupiah, tanggal, nomor surat `001/UM/AHK/XII/2026`. Tanpa lorem ipsum.

### A2. Aturan format kanvas (ikuti referensi format bawaan Claude Design; baca dulu)
1. Satu artboard = satu file `project/<path>.dc.html`, mandiri, kerangka persis seperti yang diwajibkan Claude Design (`<script src="./support.js">`, `<x-dc>`, `<helmet>`, blok `data-dc-script`). Ikuti semua aturannya (elemen tertutup, atribut berkutip, `$preview`, tanpa `<iframe>`, ikon = SVG garis inline, bukan emoji).
2. Ukuran: **layar HP = 390×844 tetap**; **layar desktop = halaman fluid** (`expand: "fill"`, `max-width`, lebar pratinjau 1440); komponen = ukuran pratinjau secukupnya.
3. **Gaya hanya dengan atribut `style` inline** (bukan Tailwind, bukan CSS eksternal, bukan kelas) memakai **nilai token persis dari A4** (agar bisa dipetakan balik ke token aplikasi). `<helmet>` hanya untuk tautan font Google Fonts dan `body{margin:0}`.
4. Tata letak dengan flex/grid + `gap`; target sentuh ≥ 44×44px; input 16px; kontras WCAG AA; fokus terlihat; tanpa scroll horizontal di 390px.
5. Penamaan jelas (nama file = nama komponen/layar; stem unik di seluruh kanvas). Nama artboard & komponen **harus bermakna** (dipakai saat handoff ke Claude Code).

### A3. Atomic Design — komponen sebagai Design Component yang diimpor
Pustaka komponen ada di `project/components/<layer>/<PascalCase>.dc.html`, layer: `atoms`, `molecules`, `organisms`, `templates`. **Layar** ada di `project/screens/<kebab-case>.dc.html` dan **hanya menyusun komponen** lewat `<dc-import>` (tidak ada markup UI ad-hoc di layar kecuali pembungkus tata letak tanpa gaya komponen).

Aturan komponen (wajib, dapat dicek):
- **Stateless / murni.** Seluruh keadaan datang dari **props** (`data-props`): `open`, `value`, `checked`, `selected`, `activeTab`, `loading`, `disabled`, `error`, `step`, `theme`, dst. `renderVals()` hanya fungsi murni dari `this.props` (ternary, pencarian peta, penggabungan string) → objek nilai untuk lubang `{{...}}`. **Dilarang** di dalam komponen: state internal, `setTimeout`, `Date.now()`, `Math.random()`, `window/document`, jaringan, mutasi data. Waktu & id datang lewat props.
- **Satu file = satu komponen**; nama file = nama komponen. Setiap komponen punya `$preview` dan nilai default props yang membuat pratinjau bermakna.
- **Arah dependensi satu arah:** atoms → (hanya `Icon`) · molecules → atoms · organisms → molecules/atoms · templates → organisms/molecules/atoms. Tidak boleh mengimpor ke atas atau sesama layer (kecuali atoms→`Icon`).
- **Tema:** setiap komponen menerima prop `theme` (`"light"` default | `"dark"`); `renderVals()` memilih warna dari peta token literal (A4) sesuai tema. Pustaka dipamerkan di kedua tema pada papan katalog.
- **Variasi & state** (default, disabled, loading, error, kosong, teks sangat panjang, aktif) ditampilkan pada **papan katalog** (`project/catalog/<layer>-<kelompok>.dc.html`) yang mengimpor komponen berkali-kali dengan props berbeda. Papan katalog hanya ada untuk dokumentasi.
- **Event = prop callback**, diteruskan apa adanya sesuai cara Claude Design mendefinisikan event/tautan prototipe; komponen tidak mengelola logikanya.
- **Kompleksitas `renderVals()` dibatasi** agar mudah dikonversi ke React/TS: tanpa `class` lain, tanpa `async`, tanpa closure bermuatan state, tanpa `try/catch`; pencarian peta dan ternary saja.
- Setiap komponen tertulis di `project/COMPONENTS.md`: nama, layer, props (nama, tipe, default, deskripsi), apa yang diimpornya.

### A4. Token (nilai LITERAL — pakai persis; jangan menciptakan warna lain)
- **Primer zamrud:** 50 `#ecfdf5` · 100 `#d1fae5` · 200 `#a7f3d0` · 300 `#6ee7b7` · 400 `#34d399` · 500 `#10b981` · 600 `#059669` · 700 `#047857` · 800 `#065f46` · 900 `#064e3b` · 950 `#022c22`
- **Netral slate:** 50 `#f8fafc` · 100 `#f1f5f9` · 200 `#e2e8f0` · 300 `#cbd5e1` · 400 `#94a3b8` · 500 `#64748b` · 600 `#475569` · 700 `#334155` · 800 `#1e293b` · 900 `#0f172a` · 950 `#020617`
- **Aksen emas (kas/donasi):** 50 `#fffbeb` · 100 `#fef3c7` · 300 `#fcd34d` · 500 `#f59e0b` · 600 `#d97706` · 700 `#b45309`
- **Semantik:** sukses `#059669`/bg `#ecfdf5` · peringatan `#d97706`/bg `#fffbeb` · bahaya `#dc2626`/bg `#fef2f2` · info `#0284c7`/bg `#f0f9ff`
- **Peta tema:** terang → latar `#f8fafc`, permukaan `#ffffff`, garis `#e2e8f0`, teks `#0f172a`, teks sekunder `#475569`, teks redup `#64748b`, primer `#059669`, teks-di-primer `#ffffff`. gelap → latar `#020617`, permukaan `#0f172a`, permukaan terangkat `#1e293b`, garis `#334155`, teks `#f1f5f9`, teks sekunder `#cbd5e1`, teks redup `#94a3b8`, primer `#34d399`, teks-di-primer `#022c22`.
- **Font:** Plus Jakarta Sans (Google Fonts `css2`, bobot 400/500/600/700), fallback `system-ui, sans-serif`. Skala: 12/14/16/18/20/24/30 px; tinggi baris 1.5 (judul 1.25); angka uang pakai `font-variant-numeric: tabular-nums`.
- **Radius:** 8 · 12 · 16 · 999. **Bayangan:** sm `0 1px 2px rgba(15,23,42,.06)` · md `0 4px 12px rgba(15,23,42,.08)` · sheet `0 -8px 24px rgba(15,23,42,.16)`. **Spasi:** kelipatan 4px. **Tinggi:** bottom nav 64px, top bar 56px, tombol 44px (lg 52px).
- Tulis juga papan **Tokens** (`project/Tokens.dc.html`) yang memamerkan semuanya, dan `project/tokens.json` berisi nilai yang sama (struktur: `color`, `font`, `radius`, `shadow`, `space`, `size`).

### A5. Pola produk yang harus tampak benar
- **Role → menu:** Bottom nav HP: Beranda, Surat, Dokumen, Jadwal (hilang bila modul masjid mati → 4 item), Lainnya. Desktop: sidebar lengkap. Role: Super Admin, Ketua, Sekretaris, Bendahara, Anggota (menu & tombol berbeda).
- **Aksi utama di bilah lengket bawah layar** (aman `safe-area`), form satu kolom, daftar = kartu di HP dan tabel di desktop.
- **Status** konsisten: surat masuk (baru/diproses/didisposisi/selesai/arsip), surat keluar (draf/review/menunggu TTD/terbit/batal), dokumen (draf/menunggu TTD/ditandatangani/ditolak), donasi (menunggu/diterima/batal).
- **Kas:** Rupiah rata angka, pemasukan hijau dengan tanda +, pengeluaran merah dengan tanda − (tidak hanya warna). Donasi anonim tampil **"Hamba Allah"** kecuali untuk Bendahara/Ketua/Admin.
- **Tindakan destruktif** lewat dialog/sheet dengan konsekuensi jelas (mis. "Dokumen akan terkunci setelah proses TTD dimulai").
- **Keadaan** yang wajib ada per jenis halaman: memuat (skeleton), kosong, galat, terisi.

### A6. Cara kerja (hemat token)
Tulis **satu file → kirim → baru file berikutnya**. Jangan mengulang penulisan komponen yang sudah ada: impor. Setelah tiap fase: perbarui `project/COMPONENTS.md` dan `project/COVERAGE.md` (peta layar → komponen). Jangan bertanya balik; ambil keputusan paling sederhana yang konsisten dengan token dan catat di `project/README.md` bagian "Keputusan desain". Pada akhir fase, laporkan jumlah file/komponen/layar yang dibuat dan hal yang tidak selesai.

---

## B. PROMPT PER FASE

### F0 — Fondasi + atoms
Buat: `Main.dc.html` (papan ringkasan: judul proyek, daftar fase, tautan artboard utama), `Tokens.dc.html`, `project/tokens.json`, `project/README.md` (aturan A2–A3 ringkas, sintaks `<dc-import>`/`<sc-for>`/`<sc-if>`/event yang kamu pakai — **dokumentasikan sintaks nyata dari referensi format Claude Design**), `project/COMPONENTS.md`, `project/COVERAGE.md`.
Atoms (satu file masing-masing, layer `atoms`): `Icon` (≥ 70 ikon garis stroke 1.75: navigasi, aksi, status, surat, dokumen, uang, kalender, masjid, kamera, unduh, bagikan; dipilih lewat prop `name`), `Button` (primary/secondary/danger/ghost; md/lg; loading/disabled/fullWidth; ikon kiri/kanan), `IconButton`, `Link`, `Input`, `Textarea`, `Select`, `Checkbox`, `Radio`, `Switch`, `Label`, `HelpText`, `FieldError`, `Badge` (netral/sukses/peringatan/bahaya/info/primer), `StatusDot`, `Avatar` (foto atau inisial; ukuran), `Spinner`, `Skeleton`, `Divider`, `Chip` (terpilih/tidak), `Logo`, `Heading`, `Text`, `ProgressBar`, `MoneyText` (+/− berwarna, tabular), `DateText`.
Papan katalog: `catalog/atoms-actions`, `atoms-inputs`, `atoms-display` (semua variasi & state, terang + gelap).
**Selesai bila:** semua atom ada dengan `$preview`, kedua tema tampil di katalog, `COMPONENTS.md` terisi, tidak ada warna di luar A4.

### F1 — Molecules
`FormField` (label + kontrol + bantuan + galat), `MoneyField`, `DateField`, `SearchField`, `Tabs`, `SegmentedControl`, `FilterChips`, `StatCard`, `EmptyState`, `ErrorState`, `Toast`, `Banner` (offline/peringatan/info), `Pagination`, `NavItem`, `BottomNavItem`, `PageHeader`, `FileChip`, `FileDropzone` (dengan opsi kamera), `Stepper` (alur status), `TimelineItem`, `KeyValueRow`, `NumberStepper` (absensi jamaah), `MenuTile`, `CalendarDayCell`, `WeekStripDay`, `ScheduleSlot`, `TransactionRow`, `BalanceHeader`, `NotificationItem`, `SignerRow` (urutan, nama, role, status), `RichTextToolbar` (tombol saja), `BarRow`, `QrBox` (placeholder SVG), `SignatureCanvasShell` (bingkai kanvas + tombol hapus/simpan; tanpa logika menggambar).
Katalog: `catalog/molecules-*` (maks 6 papan). **Selesai bila** semua ada, hanya mengimpor atoms.

### F2 — Organisms + templates
Organisms: `AppTopBar, BottomNav, Sidebar, StickyActionBar, Dialog, ConfirmDialog, BottomSheet, ToastRegion, UpdateToast ("Versi baru tersedia" + tombol Perbarui), OfflineBanner, DataList` (kartu HP / tabel desktop; menerima kolom & baris sebagai props), `DataTable, MemberCard, LetterInCard, LetterOutCard, DocumentCard, DispositionTimeline, SignerList, SignerPicker, OrgChartTree, OrgChartNode, CalendarMonthGrid, AgendaDayGroup, KajianCard, CashSummaryCard, DonorCard, DonationCard, ImportWizardSteps, NumberingPreview, KopSuratPreview, PdfPreviewFrame, ReportPreview, RichTextEditorShell, SignaturePanel, PushPanel, InstallPromptCard, AuditLogItem, VerificationResultCard, PublicHeader, PublicFooter, MarkdownEditorShell`, dan **form per entitas**: `MemberForm, PeriodForm, PositionForm, AssignmentForm, LetterInForm, DispositionForm, LetterOutForm, LetterTemplateForm, DocumentUploadForm, DocumentSignersForm, ScheduleForm, SwapAssigneeForm, KajianForm, AttendanceForm, CashTransactionForm, DonorForm, DonationForm, DonationPlanForm, OrgProfileForm, KopForm, NumberingForm, UserForm, PageForm, LoginForm, ChangePasswordForm`.
Templates: `AppShellTemplate` (HP: top bar + konten + bottom nav; desktop: sidebar; slot `header`/`content`/`actions`), `ListPageTemplate`, `DetailPageTemplate`, `FormPageTemplate`, `SettingsTemplate`, `AuthTemplate`, `PublicSiteTemplate`, `MinimalTemplate`.
Katalog: `catalog/organisms-*`, `catalog/templates`. **Selesai bila** semua ada, dependensi layer benar, form menampilkan state galat per field.

### F3 — Layar: autentikasi, cangkang, organisasi, surat masuk
Setiap layar HP (390×844) dan, ditandai ★, juga versi desktop (1440 fluid).
`login`, `offline-fallback`, `forbidden-403`, `not-found-404`, `update-available` (toast di atas Beranda), `install-prompt`; `beranda` ★ (varian: ketua, sekretaris, bendahara, anggota; modul masjid on/off), `lainnya`, `profil` (ganti sandi, panel tanda tangan dengan kanvas, panel notifikasi push, pasang aplikasi), `notifikasi`; `anggota-list` ★, `anggota-detail`, `anggota-form` (sheet), `anggota-import-1-template`, `-2-pratinjau`, `-3-hasil`, `periode-list`, `periode-form`, `struktur` ★ (pohon lipat HP; pohon horizontal desktop), `struktur-kelola-jabatan` (sheet); `surat-masuk-list` ★, `surat-masuk-filter` (sheet), `surat-masuk-form`, `surat-masuk-detail`, `disposisi-sheet`, `disposisi-saya`.
Tambahan keadaan: untuk `anggota-list` dan `surat-masuk-list` buat artboard `-loading`, `-empty`, `-error`.

### F4 — Layar: surat keluar & dokumen
`surat-keluar-list` ★, `surat-keluar-editor` (toolbar lengket di atas keyboard; sisip placeholder), `surat-keluar-detail-{draft,review,signing,published,void}` (stepper Draf→Review→TTD→Terbit di tiap status), `surat-keluar-setujui-sheet`, `surat-keluar-tolak-sheet`, `surat-keluar-void-sheet`, `surat-pratinjau-pdf`, `template-surat-list`, `template-surat-form`; `dokumen-list` ★ (tab Semua/Perlu TTD saya/Selesai), `dokumen-baru-1-unggah`, `-2-penandatangan`, `-3-mulai-ttd` (konfirmasi), `dokumen-detail` ★, `tanda-tangan-sheet`, `tolak-ttd-sheet`, `audit-log` ★, `audit-detail-sheet`, `verifikasi-publik-sah`, `verifikasi-publik-tidak-sah`, `verifikasi-publik-tidak-dikenal` (+ "Cek keaslian berkas" lokal).

### F5 — Layar: modul masjid
`jadwal-agenda` ★ (HP: strip minggu + daftar harian; desktop: grid bulan), `jadwal-form` (+ varian galat bentrok inline), `jadwal-ganti-petugas`, `jadwal-rekap`, `kajian-list`, `kajian-detail` (poster, materi, absensi jamaah stepper besar), `kajian-form`; `kas-list` ★ (ringkasan lengket, transaksi per hari dengan saldo setelahnya, dua tombol bawah "+ Pemasukan / − Pengeluaran"), `kas-form-pemasukan`, `kas-form-pengeluaran`, `kas-laporan` ★ (harian/bulanan/Ramadan + pratinjau + unduh PDF), `donatur-list`, `donatur-detail`, `donatur-form`, `donasi-list` (tab Semua/Menunggu konfirmasi/Rutin), `donasi-form` (toggle "Hamba Allah"), `donasi-konfirmasi-sheet`, `donasi-rutin-form`, `kwitansi-pratinjau`.

### F6 — Layar: pengaturan & website publik
`pengaturan-hub`, `pengaturan-profil`, `pengaturan-kop`, `pengaturan-penomoran` (contoh nomor langsung, rentang Ramadan, zona waktu), `pengaturan-modul`, `pengaturan-pengguna` ★ (+ `pengaturan-pengguna-form`, `pengaturan-sandi-sementara-dialog`), `pengaturan-situs`, `halaman-editor` (Markdown tulis/pratinjau); `publik-beranda` ★, `publik-halaman` ★, `publik-struktur`, `publik-jadwal`, `publik-kajian`, `publik-laporan-kas` ★ (saldo, batang per kategori, daftar tanpa nama donatur), `publik-tidak-tersedia`.
Perbarui `COVERAGE.md` sehingga **setiap layar di F3–F6 terdaftar**, lalu laporkan layar yang belum ada.

### F7 — Penutup & handoff
1. Isi `README.md` final: struktur folder, daftar layer & jumlah komponen, sintaks Design Component yang dipakai, daftar keputusan desain, cara mengekspor.
2. Pastikan semua artboard terdaftar di `canvas.json` dengan nama bermakna, dan susun kanvas menjadi baris per layer/kelompok (judul `title1` per baris).
3. Verifikasi diri dan laporkan: (a) tidak ada warna/ukuran di luar A4 (cari hex asing), (b) tidak ada komponen yang mengimpor ke atas, (c) semua layar F3–F6 ada, (d) tidak ada scroll horizontal di 390px pada semua layar HP, (e) setiap komponen punya `$preview` dan terdaftar di `COMPONENTS.md`.
4. Tulis **catatan handoff** di `README.md`: urutan layar dan alur navigasi utama, komponen mana yang dipakai di layar mana, dan hal yang sengaja belum didesain.

---

## C. Setelah ekspor (bukan bagian prompt Claude Design)
Simpan ekspor di `design/export/`, jalankan `specs/05a-design-import.md` (menulis konverter `.dc.html` → TSX berdasarkan sintaks nyata hasil ekspor, membuktikannya dengan perbandingan render, lalu menghasilkan `apps/web/src/components/ui/<layer>/`). Pilihan lain: jalur resmi **"Hand off to Claude Code"** (tempel tautan desain di Claude Code dalam repo ini dan minta mengimplementasikan komponennya) — keluarannya tetap harus lolos aturan di `specs/05a`.
