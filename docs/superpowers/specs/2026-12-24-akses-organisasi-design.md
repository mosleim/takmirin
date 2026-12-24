# Akses organisasi lewat API platform

Status: aturan dan kontrak disetujui pemilik (tahap 3 layanan berbayar). Tanggal: 2026-12-24.

## Maksud
Pengelola layanan bisa membatasi organisasi tanpa menyentuh database aplikasi: memberi peringatan, menjadikan
hanya baca, atau menonaktifkan. Aplikasi hanya menyimpan dan menegakkan status; ia tidak menghitung tanggal.
Pemasangan tanpa `PLATFORM_API_SECRET` selalu `full`, sehingga tidak perlu setelan tambahan.

## Kontrak
- `GET /api/v1/platform/organizations`: tiap baris menambah `access` (`full|warning|readonly|blocked`) dan
  `access_until` (waktu atau `null`).
- `PUT /api/v1/platform/organizations/{slug}/access` dengan `{"access","until","pay_url"}` → 200
  `{"data":{"slug","access","until","pay_url"}}`; 401, 404, 422. Autentikasi dan penolakan `CF-Connecting-IP`
  sama dengan API platform lain.

| `access` | Perilaku |
|---|---|
| `full` | normal |
| `warning` | normal; semua pengguna melihat peringatan "menjadi hanya baca pada `until`" dengan tautan `pay_url` |
| `readonly` | permintaan yang mengubah data: 403 `ORG_READONLY`, kecuali masuk, keluar, segarkan sesi, ganti/lupa/atur sandi. Baca, unduh, dan situs publik tetap jalan. Peringatan tampil |
| `blocked` | masuk dan semua API organisasi: 403 `ORG_BLOCKED` (sesi berjalan juga); situs publik tidak tampil |

## Pendekatan
| Pilihan | Untung | Rugi | Keputusan |
|---|---|---|---|
| Satu middleware setelah penentuan organisasi | satu tempat; operasi baru otomatis ikut terbatasi | satu query per permintaan | **dipilih** |
| Pemeriksaan di tiap service | tanpa query tambahan untuk baca | mudah terlewat pada modul baru | ditolak |
| Disimpan di klaim token | tanpa query | baru berlaku sesudah token disegarkan | ditolak |

## Keputusan pembangun
- Kolom `access`, `access_until`, `access_pay_url` di `organizations`.
- Berkas dan verifikasi publik milik organisasi `blocked` juga tidak dilayani lewat host tanpa organisasi (404).
- Organisasi permintaan: `{orgSlug}` di path, lalu sesi, lalu host, lalu `DEFAULT_ORG_SLUG` (mode satu domain).
- Dikecualikan dari pembatasan: `/health`, `/auth/csrf`, `/auth/config`, `/auth/logout`, API platform, pendaftaran.
- `pay_url` kosong atau `http`/`https` dengan host; selain itu 422.
- Perubahan akses dicatat di audit log (tanpa aktor); kiriman yang sama tidak menulis apa pun.
- Peringatan dibawa `GET /auth/me` (`access`). Saat hanya baca, web tidak menandai notifikasi terbaca.

## Bukan tujuan
Menghitung masa aktif, menagih, mengirim pengingat (tugas pengelola layanan). Menyembunyikan tombol tulis satu per
satu saat hanya baca: server yang menolak, pesannya tampil. Menghentikan pekerjaan latar organisasi.
