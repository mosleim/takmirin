# Satu organisasi per subdomain, dengan pendaftaran mandiri

Status: disetujui pemilik. Tanggal: 2026-12-23.

## Maksud

Orang bisa memasang Takmirin di server sendiri, atau, bila tidak mau merawat server, memakai server bersama. Di server bersama tiap organisasi punya alamat `namaorg.mosleim.com` dan bisa mendaftar sendiri.

(Bagian "kenapa" ini bacaan dari permintaan pemilik; koreksi bila keliru.)

## Tujuan, bukan tujuan, anti-tujuan

**Tujuan**
- Satu kode, satu image. Setelan domain induk kosong = satu domain, perilaku sama persis seperti sekarang.
- Lupa sandi lewat email.
- Domain induk diisi = tiap organisasi dilayani di `<slug>.<domain induk>`.
- Halaman depan terpisah di `takmirin.mosleim.com` dengan pendaftaran mandiri; organisasi langsung aktif setelah email admin diverifikasi.

**Bukan tujuan (tahap ini)**
- Tagihan, kuota, paket.
- Domain milik organisasi sendiri (mis. `masjidanda.org`).
- Panel pengelola server di web.
- Satu akun untuk beberapa organisasi.

**Anti-tujuan**
- Data atau login satu organisasi terlihat dari alamat organisasi lain.
- Salah ketik alamat membawa orang ke organisasi lain.
- Pemasang satu domain dipaksa memiliki akun Resend, Turnstile, atau DNS wildcard.

## Batasan
- Aturan proyek di `CLAUDE.md` berlaku (kontrak hanya di `openapi.yaml`, audit, `org_id`, mobile 360px, Indonesia).
- Sertifikat HTTPS gratis Cloudflare hanya satu tingkat subdomain, karena itu organisasi ada di `*.mosleim.com`, bukan `*.takmirin.mosleim.com`.
- Resend paket gratis: 100 email/hari, 3.000/bulan (sumber pihak ketiga, cek ulang).
- Repo publik: jangan menaruh rahasia atau detail server di dalamnya.

## Pendekatan yang dipertimbangkan

**Distribusi.** (1) Satu kode dengan setelan domain induk: perawatan ringan, orang lain juga bisa menyalakan mode multi. (2) Kode multi domain di repo privat: eksklusif, tetapi dua versi harus disamakan terus. **Dipilih pemilik: 1.**

**Halaman depan dan pendaftaran.**
- A. Di dalam aplikasi yang sama: satu rilis, tetapi mengubah halaman depan berarti merilis aplikasi.
- B. Halaman depan terpisah yang memanggil API pendaftaran di aplikasi: tampilan bebas diubah, tetapi ada dua hal yang dirilis.
- C. Satu instalasi per organisasi: isolasi penuh, boros memori, perlu alat provisioning.

**Dipilih pemilik: B.** (Saran semula A.)

## Desain

### Tahap 1: organisasi dari nama domain

Setelan baru `BASE_DOMAIN` (mis. `mosleim.com`). Kosong = mode satu domain.

Dalam mode multi:
- Organisasi dibaca dari header `Host`: tepat satu label di depan `BASE_DOMAIN`, sama dengan slug. `X-Forwarded-Host` tidak dipercaya.
- Login memakai organisasi dari host. Kunci pembatas laju login menyertakan organisasi.
- `GET /public/default-site` mengembalikan organisasi dari host.
- `/public/{orgSlug}/...` dengan slug yang berbeda dari host dibalas 404.
- Sesi yang `org_id`-nya berbeda dari organisasi host dibalas 401.
- Host tanpa organisasi: endpoint yang butuh organisasi membalas 404 dengan kode baru `ORG_NOT_FOUND`; web menampilkan halaman "Organisasi tidak ditemukan". Tidak ada jatuh ke `DEFAULT_ORG_SLUG`.
- Health check, endpoint pendaftaran, dan aset statis tidak bergantung pada host.
- Tautan dan QR verifikasi dokumen: `https://<slug>.<BASE_DOMAIN>/verifikasi/<kode>`, skema dan port mengikuti `PUBLIC_BASE_URL`. Dokumen yang sudah terbit tidak berubah.
- `DEFAULT_ORG_SLUG` hanya dipakai `bootstrap`.

Sebelum menyalakan mode multi pada instalasi yang sudah berisi data, slug organisasinya harus sama dengan subdomain yang sudah dipakai.

### Tahap 2: API pendaftaran

Aktif hanya bila `SIGNUP_ORIGIN` (mis. `https://takmirin.mosleim.com`) diisi; selain itu 404. Bila diisi tetapi `BASE_DOMAIN`, `RESEND_API_KEY`, atau `MAIL_FROM` kosong, server menolak start.

Endpoint publik (modul baru `signup`):
- cek ketersediaan alamat;
- daftar: nama organisasi, jenis (umum/masjid), alamat, nama admin, email, sandi (minimal 12 karakter);
- verifikasi: menukar token dari email, disertai sandi yang diisi saat mendaftar.

CORS hanya untuk `SIGNUP_ORIGIN`, tanpa cookie.

Alur:
1. Daftar menyimpan permintaan (hash sandi, hash token) selama 24 jam dan menahan alamatnya. Belum ada organisasi.
2. Resend mengirim tautan ke `SIGNUP_ORIGIN/verifikasi?token=...`. Halaman itu meminta kata sandi yang diisi saat mendaftar dan baru memverifikasi setelah tombol ditekan, supaya pemindai email tidak mengaktifkan sendiri. Email memberi tahu bahwa sandi akan diminta lagi. Bila pengiriman gagal, permintaan dihapus dan alamat dilepas.
3. Verifikasi lebih dulu mencocokkan sandi: orang lain yang tahu email dan alamat bisa mendaftar ulang dengan sandinya sendiri, dan tanpa pemeriksaan ini pemilik kotak surat yang mengeklik tautan terbaru akan mengaktifkan akun bersandi orang itu. Sandi salah: 422 pada `password`, tidak ada yang dibuat, token tetap berlaku. Sandi cocok: verifikasi membuat organisasi, pengaturan, dan `super_admin` dalam satu transaksi dengan audit (logika yang sama dengan `bootstrap`), lalu mengembalikan alamat login organisasi. Token sekali pakai.

Alamat: 3 sampai 40 karakter `a-z 0-9 -`, tidak diawali atau diakhiri `-`, tidak berawalan `xn--`. Terlarang: daftar bawaan (`www`, `api`, `app`, `admin`, `mail`) ditambah `RESERVED_SLUGS` dari setelan.

Penyalahgunaan: Turnstile (`TURNSTILE_SECRET_KEY`, dilewati bila kosong), batas laju per IP, batas pendaftaran harian di bawah kuota Resend, pembersihan permintaan kedaluwarsa oleh worker.

Pengelola server mendapat subperintah untuk melihat daftar organisasi dan menonaktifkan satu organisasi (alamatnya menjadi "tidak ditemukan", sesinya ditolak). *Usulan saya: tanpa ini, pendaftar spam hanya bisa diurus lewat SQL.*

Catatan untuk pembangun: tabel permintaan pendaftaran belum punya `org_id`, jadi ini pengecualian sadar atas aturan filter `org_id` dan audit sebelum organisasi ada.

### Tahap 3: halaman depan

`apps/landing` di repo yang sama: situs statis (Vite + React), di luar image aplikasi, dipasang di Cloudflare. Domain induk dan kunci situs Turnstile dari setelan build; repo tidak memuat nilai milik server tertentu.

Isi: perkenalan singkat dan fitur, tautan pasang sendiri, formulir daftar, layar "cek email", halaman verifikasi dengan tautan ke alamat organisasi. Mobile-first 360px. Tampilan dikerjakan sebagai tugas `claude-design`.

API berada di host yang sama dengan halaman depan dan hanya dibedakan jalurnya (`/api/*`): permintaan `/api/*` diteruskan ke aplikasi, sisanya dilayani aset statis. Tidak ada nama host khusus untuk API.

### Lupa sandi

Aktif bila `RESEND_API_KEY` dan `MAIL_FROM` diisi, di mode satu domain maupun multi; bila kosong, endpoint 404 dan tautan "Lupa sandi" tidak tampil. *Usulan saya: pemasang sendiri juga bisa memakainya, tanpa diwajibkan.*

- Dari halaman login organisasi: isi email. Jawabannya selalu sama, terdaftar atau tidak.
- Tautan berlaku 1 jam, sekali pakai, mengarah ke alamat organisasi itu (dibangun dari setelan, bukan dari header `Host`).
- Sandi baru (minimal 12 karakter) mencabut semua sesi pengguna itu dan dicatat di audit.
- Batas laju per IP dan per email, supaya kuota Resend tidak habis.
- Dikerjakan setelah pengirim email tahap 2 ada.

### Operasional server bersama
- DNS wildcard `*.mosleim.com` ke tunnel. Rekaman khusus yang sudah ada tetap menang. Aturan wildcard di tunnel diletakkan setelah aturan khusus.
- Akibat wildcard: subdomain yang tidak terdaftar menampilkan "Organisasi tidak ditemukan".
- Subdomain baru untuk keperluan lain harus ditambahkan ke `RESERVED_SLUGS` sebelum didaftarkan orang.
- Verifikasi domain pengirim di Resend.
- `TRUSTED_PROXY` harus benar agar batas laju bekerja.

## Pengujian
- Mode satu domain: tes yang ada tetap lulus tanpa diubah.
- Isolasi: login, sesi, dan endpoint publik organisasi A ditolak di host B; host tak dikenal tidak pernah jatuh ke organisasi lain.
- Pendaftaran: token kedaluwarsa atau terpakai, alamat terlarang atau ditahan, dua pendaftar berebut alamat, pengiriman email gagal (pengirim email palsu di tes).
- E2E: daftar, verifikasi, login di subdomain baru.

## Urutan
Tahap 1, 2, 3 masing-masing bisa dirilis sendiri; lupa sandi menyusul setelah tahap 2. Setelah tahap 1, organisasi baru masih perlu dibuat manual.

## Diserahkan ke pembangun
Nama endpoint dan kolom, isi email, angka batas laju, susunan visual halaman depan, rincian subperintah pengelola.
