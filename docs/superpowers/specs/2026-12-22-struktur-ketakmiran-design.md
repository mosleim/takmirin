# Rancangan: struktur ketakmiran masjid

Status: menunggu persetujuan. Mockup tampilan (privat): https://claude.ai/artifact/9FH36bS7XCjfrBtkJMPgxr

## Maksud
Struktur di aplikasi harus bisa memuat susunan ketakmiran masjid apa adanya: dewan (Pelindung, Pengawas, Penasehat, Pembina), pengurus harian, dan seksi-seksi, lalu menampilkannya sebagai bagan hirarki di web.

## Tujuan
1. Jabatan punya kelompok: `dewan`, `harian`, `seksi`.
2. Pemegang jabatan boleh anggota **atau** nama saja (mis. "Kepala KUA Kecamatan ..."), tanpa membuat data anggota.
3. Pemegang punya urutan dan keterangan (mis. "Ketua RW 04").
4. Desktop: bagan hirarki. Ponsel: daftar berkelompok, tanpa scroll horizontal.

## Bukan tujuan
- Mengimpor berkas susunan (PDF/Word). Data diisi lewat layar aplikasi.
- Cetak atau ekspor bagan.
- Mengubah aturan periode: tanggal akhir tetap wajib dan diisi pengguna.
- Mengubah modul anggota.

## Pendekatan
- **A (dipilih):** penetapan jabatan menyimpan `member_id` atau `holder_name`. Daftar anggota tetap bersih; pola yang sama sudah dipakai jadwal imam/khatib (`member_id` / `assignee_name`). Biayanya: query bagan internal dan publik, kontrak, dan UI harus menerima pemegang tanpa anggota.
- **B (ditolak):** jabatan luar disimpan sebagai "anggota luar". Perubahan struktur lebih kecil, tetapi daftar, hitungan, pencarian, dan impor anggota harus menyaringnya; yang terlewat muncul sebagai jamaah.

## Data
- `positions.category text NOT NULL DEFAULT 'harian'`, nilai `dewan|harian|seksi`. Jabatan lama menjadi `harian`, jadi bagan yang ada tidak berubah.
- `position_assignments`:
  - `member_id` menjadi boleh kosong; tambah `holder_name text`.
  - CHECK: tepat satu dari `member_id`, `holder_name` terisi.
  - tambah `note text NOT NULL DEFAULT ''` dan `sort_order int NOT NULL DEFAULT 0`.
  - index unik parsial untuk `(position_id, lower(holder_name))` yang masih terbuka.
- Data lama diberi `sort_order` mengikuti urutan tampil sekarang (tanggal mulai, nama).

## API (`packages/openapi/openapi.yaml`)
- `Position`, `PublicPosition`, request buat/ubah jabatan: `category` (default `harian`).
- `PositionHolder`: `member_id` nullable; `full_name` diisi dari anggota atau `holder_name`; tambah `note`, `sort_order`.
- `PublicHolder`: tambah `note`. Tetap tanpa data kontak.
- `CreateAssignmentRequest`: `member_id` atau `holder_name` (tepat satu), `note`, `sort_order` (kosong = paling akhir).
- `UpdateAssignmentRequest`: tambah `note`, `sort_order`, `holder_name` (hanya untuk penetapan nama saja).
- `Assignment`: `member_id` nullable; tambah `holder_name`, `note`, `sort_order`.
- Ganti anggota <-> nama saja: hapus lalu tambah, bukan ubah.
- Nama ganda yang masih aktif di jabatan yang sama: 409, sama seperti anggota.
- Urutan pemegang: `sort_order`, lalu tanggal mulai, lalu nama.
- Izin, filter `org_id`, dan `audit.Record` mengikuti aturan yang ada.

## Tampilan
- **Bagan desktop (`lg` ke atas):**
  - Blok dewan di atas, disusun menurut `parent_id` (akar = baris teratas, anaknya berjajar), garis putus-putus.
  - Blok harian di bawahnya, pohon menurut `parent_id`, garis utuh.
  - Semua jabatan seksi berjajar di satu baris di bawah blok harian; baris turun bila tidak muat.
  - Organisasi tanpa dewan atau seksi hanya melihat blok harian.
- **Ponsel:** daftar berkelompok Dewan / Pengurus harian / Seksi, dengan chip saring di layar kelola. Nama bernomor bila lebih dari satu.
- **Form:** jabatan mendapat pilihan kelompok. Tambah pemegang mendapat pilihan "Anggota / Jabatan luar", keterangan, urutan.
- **Halaman publik:** memakai susunan yang sama tanpa tombol kelola. (Keputusan saya: di desktop halaman publik juga memakai bagan; mockup hanya memperlihatkan versi ponselnya.)
- Keterangan garis (utuh = komando, putus-putus = nasihat) tampil di bawah bagan.

## Pengujian
- API: nama saja (buat, ubah, ganda, keduanya/tidak ada terisi), urutan, `category`, bagan publik, isolasi `org_id`, anggota tidak bertambah.
- Migrasi: naik dan turun; turun gagal dengan pesan jelas bila masih ada penetapan nama saja.
- Web: bagan tiga kelompok, organisasi hanya-harian, form dua mode, 360px tanpa overflow (`make shot`).
- `make check`, `make test`, `make generate-check`.

## Diserahkan ke pelaksana
Nama komponen, pemecahan tugas, dan detail CSS garis bagan.
