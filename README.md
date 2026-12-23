# Takmirin

[![Lisensi: AGPL-3.0-only](https://img.shields.io/badge/lisensi-AGPL--3.0--only-blue.svg)](LICENSE) `SPDX-License-Identifier: AGPL-3.0-only`

> **EN (ringkas):** Takmirin is a modular organization-management app (incoming/outgoing letters, documents with e-signatures, members/structure, public site, optional mosque module). It ships as **one Docker image** (Go API + built React PWA + Chromium for PDF) at `ghcr.io/mosleim/takmirin`; PostgreSQL is an external dependency (`DATABASE_URL`). See [Self-hosting](#self-hosting) below (Indonesian). UI and docs are in Indonesian.

## Tidak mau repot? Daftar saja: Rp30.000 per bulan

**https://takmirin.mosleim.com**

**Pembayaran:** transfer Rp30.000 ke **BCA 0391593042** a.n. Muhammad Bukhori Muslim, lalu kirim bukti transfer dan alamat organisasi Anda ke takmirin@mosleim.com.

Daftar, klik tautan di email, lalu langsung dipakai. Tanpa sewa server, tanpa mengatur domain, DNS, atau sertifikat, tanpa mengurus pembaruan dan cadangan data.

Memasang sendiri berarti menyewa server, membeli domain, dan merawatnya. Biayanya pada akhirnya tetap lebih mahal daripada Rp30.000 per bulan, belum termasuk waktu Anda. Panduan pasang sendiri tetap tersedia di bawah bagi yang menginginkannya.

---

Aplikasi manajemen organisasi modular (surat masuk/keluar, dokumen & tanda tangan elektronik, struktur & anggota, website publik) dengan modul opsional **masjid** (jadwal imam/khatib, kajian, kas, donatur/donasi). Backend Go + frontend React PWA, mobile-first (360 px), UI berbahasa Indonesia.

## Self-hosting
Takmirin dirilis sebagai **satu image Docker** `ghcr.io/mosleim/takmirin` (linux/amd64 dan linux/arm64): API, aplikasi web (PWA), dan Chromium untuk PDF. **Database tidak ada di dalam image**; compose di bawah sudah menyertakan PostgreSQL 16.

### Spesifikasi minimal server
| Kebutuhan | Minimal | Disarankan |
|---|---|---|
| Prosesor | 1 vCPU, 64-bit (amd64 atau arm64) | 2 vCPU |
| Memori | 1 GB | 2 GB |
| Disk | 10 GB | 20 GB atau lebih, sesuai banyaknya berkas yang diunggah |
| Sistem | Linux dengan Docker Engine dan plugin `compose` | Debian atau Ubuntu LTS |

Saat menganggur, aplikasi dan database hanya memakai puluhan MB. Memori paling banyak terpakai saat Chromium membuat PDF. Image aplikasi sekitar 1,2 GB dan image database sekitar 0,4 GB.

Selain server, Anda memerlukan:
- **Domain** (mis. `takmir.example.org`) dan **HTTPS**. Tanpa HTTPS, login hanya bekerja di `localhost` dan notifikasi tidak bisa dipakai.
- **Akun Resend** (opsional) bila ingin fitur "Lupa sandi".

### Domain, DNS, dan HTTPS
Pilih salah satu.

**A. Server punya IP publik (Caddy, sertifikat otomatis)**
1. Di pengelola DNS domain Anda, buat rekaman **A**: nama `takmir`, isi IP publik server (tambahkan **AAAA** bila punya IPv6).
2. Buka port **80** dan **443** di firewall server.
3. Pasang [Caddy](https://caddyserver.com/docs/install), isi `/etc/caddy/Caddyfile`, lalu `sudo systemctl reload caddy`:
   ```
   takmir.example.org {
       reverse_proxy 127.0.0.1:8080
   }
   ```

**B. Server tanpa IP publik, mis. di rumah atau kantor (Cloudflare Tunnel)**
1. Pindahkan DNS domain ke Cloudflare (paket gratis cukup).
2. Di dasbor Cloudflare: **Zero Trust > Networks > Tunnels > Create a tunnel**, lalu jalankan perintah pemasangan `cloudflared` yang ditampilkan di server Anda.
3. Tambahkan **Public hostname** `takmir.example.org` dengan layanan `http://localhost:8080`. Rekaman DNS dibuat otomatis, dan tidak ada port yang perlu dibuka.

Untuk keduanya, isi di `.env`:
```bash
PUBLIC_BASE_URL=https://takmir.example.org
COOKIE_SECURE=true
TRUSTED_PROXY=127.0.0.1/32,172.16.0.0/12
APP_PORT=127.0.0.1:8080   # aplikasi hanya bisa dicapai lewat proxy
```

### Mulai cepat (Docker Compose + Postgres)
Prasyarat: Docker dengan plugin `compose`.
```bash
mkdir takmirin && cd takmirin
curl -fsSLO https://raw.githubusercontent.com/mosleim/takmirin/main/docker-compose.prod.yml
curl -fsSL  https://raw.githubusercontent.com/mosleim/takmirin/main/docs/samples/env.prod.example -o .env
# 1) Edit .env: ganti semua nilai GANTI-..., isi PUBLIC_BASE_URL, DEFAULT_ORG_SLUG, dan nilai proxy di atas
#    JWT_SECRET:   openssl rand -hex 32
#    Sandi database (samakan di POSTGRES_PASSWORD dan DATABASE_URL):  openssl rand -hex 24
#    VAPID_PRIVATE_KEY dan VAPID_PUBLIC_KEY (kunci notifikasi), jalankan:
openssl ecparam -name prime256v1 -genkey -noout -out v.pem
echo "VAPID_PRIVATE_KEY=$(openssl ec -in v.pem -outform DER 2>/dev/null | tail -c +8 | head -c 32 | basenc --base64url -w0 | tr -d '=')"
echo "VAPID_PUBLIC_KEY=$(openssl ec -in v.pem -pubout -outform DER 2>/dev/null | tail -c 65 | basenc --base64url -w0 | tr -d '=')"
rm v.pem
# 2) Pin versi (disarankan) lalu jalankan; AUTO_MIGRATE=true menerapkan migrasi saat start
export TAKMIRIN_TAG=0.3.0
docker compose -f docker-compose.prod.yml up -d
# 3) Buat organisasi + super_admin pertama (hanya jalan bila belum ada pengguna; sandi tidak dicatat di log)
#    Sandi dibaca dari variabel shell (bukan argumen) agar tidak muncul di `ps`/riwayat shell:
read -rs -p "Sandi admin (min 12 karakter): " BOOTSTRAP_ADMIN_PASSWORD; echo; export BOOTSTRAP_ADMIN_PASSWORD
docker compose -f docker-compose.prod.yml run --rm \
  -e BOOTSTRAP_ORG_NAME="Nama Organisasi Anda" \
  -e BOOTSTRAP_ADMIN_EMAIL=admin@contoh.org \
  -e BOOTSTRAP_ADMIN_PASSWORD \
  app bootstrap
unset BOOTSTRAP_ADMIN_PASSWORD
```
Buka `http://localhost:8080` (port: `APP_PORT`; tanpa HTTPS, cookie `Secure` hanya diterima browser untuk `localhost` - untuk uji lewat alamat lain tanpa HTTPS set `COOKIE_SECURE=false` sementara, jangan di produksi) dan masuk dengan email/sandi tadi; segera ganti sandi di menu profil dan buat pengguna lain lewat menu Pengguna. Tanpa `AUTO_MIGRATE=true`, jalankan migrasi manual: `docker compose -f docker-compose.prod.yml run --rm app migrate`.

Subcommand biner `server` (ENTRYPOINT image): `serve` (bawaan), `migrate`, `bootstrap`, `healthcheck`. Biner dan akun demo/seed **tidak** ada di image.

### Variabel lingkungan
| Variabel | Wajib | Keterangan |
|---|---|---|
| `DATABASE_URL` | ya | `postgres://user:sandi@host:5432/db?sslmode=disable` (Postgres eksternal) |
| `JWT_SECRET` | ya | acak >= 32 karakter; app menolak start bila kosong, pendek, atau placeholder |
| `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` | ya | kunci Web Push; ditolak bila kosong/placeholder |
| `COOKIE_SECURE` | ya (`true`) | wajib `true` di belakang HTTPS |
| `PUBLIC_BASE_URL` | ya | URL publik `https://...` |
| `DEFAULT_ORG_SLUG` | disarankan | slug organisasi untuk login, situs publik `/p/<slug>`, dan beranda `/` tanpa sesi (default `organisasi`) |
| `TRUSTED_PROXY` | bila di belakang proxy | IP/CIDR reverse proxy yang dipercaya untuk `X-Forwarded-For`; proxy **wajib menyetel atau menambahkan** header itu |
| `RESEND_API_KEY` / `MAIL_FROM` | opsional | email keluar ("Lupa sandi"); isi keduanya, salah satu saja = email mati |
| `AUTO_MIGRATE` | opsional | `true` = migrasi saat start |
| `WORKER_ENABLED` | opsional | `false` mematikan pekerja latar (pengingat, donasi rutin) |
| `POSTGRES_USER/PASSWORD/DB` | compose | untuk kontainer Postgres bawaan compose |
| `BOOTSTRAP_ORG_NAME`, `BOOTSTRAP_ADMIN_EMAIL`, `BOOTSTRAP_ADMIN_PASSWORD` | saat `bootstrap` | opsional: `BOOTSTRAP_ADMIN_NAME`, `BOOTSTRAP_ORG_KIND=umum\|masjid` |

Daftar lengkap, VAPID, backup, dan catatan keamanan: [`docs/OPERATIONS.md`](docs/OPERATIONS.md).

### Upgrade dan rollback
```bash
export TAKMIRIN_TAG=0.4.0            # versi baru
docker compose -f docker-compose.prod.yml pull && docker compose -f docker-compose.prod.yml up -d   # AUTO_MIGRATE menerapkan migrasi
```
**Cadangkan database sebelum upgrade** (lihat OPERATIONS). Migrasi hanya maju: rollback = pasang kembali tag lama **dan** pulihkan cadangan DB sebelum upgrade (image lama tidak selalu cocok dengan skema yang lebih baru). Tag tersedia: `X.Y.Z` (disarankan), `X.Y`, `X`, `latest` (rilis stabil terbaru); pra-rilis (`X.Y.Z-rc.1`) hanya bertag penuh.

### Cadangan data
Cadangkan database dan berkas unggahan secara berkala:
```bash
docker compose -f docker-compose.prod.yml exec -T db sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc' > takmirin-db.dump
docker compose -f docker-compose.prod.yml exec -T app tar czf - -C /data/storage . > takmirin-berkas.tar.gz
```
Cara memulihkan ada di [`docs/OPERATIONS.md`](docs/OPERATIONS.md). Bila memakai nginx sebagai proxy, setel `proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;` dan jangan menimpa header cache `sw.js`/`index.html`.

### Catatan iOS push
Web Push di iOS hanya bekerja setelah aplikasi dipasang ke Layar Utama (iOS >= 16.4) dan butuh HTTPS.

### Memverifikasi image
```bash
docker buildx imagetools inspect ghcr.io/mosleim/takmirin:1.0.0    # digest, platform, atestasi provenance/SBOM
docker inspect ghcr.io/mosleim/takmirin:1.0.0 --format '{{ index .Config.Labels "org.opencontainers.image.revision" }}'   # commit sumber
```
Pakai digest (`image@sha256:...`) pada compose bila ingin pin tak-berubah.

## Dokumentasi
- [`docs/OPERATIONS.md`](docs/OPERATIONS.md): semua variabel lingkungan, cadangan dan pemulihan, keamanan, batasan.
- [`docs/DEVELOPMENT.md`](docs/DEVELOPMENT.md): untuk pengembang.

## Lisensi
Takmirin dirilis di bawah **GNU Affero General Public License v3.0 saja** (`AGPL-3.0-only`); teks lengkap ada di [`LICENSE`](LICENSE). Copyright (C) 2026 mosleim.

Ringkas untuk self-hosting: Anda boleh memakai dan memodifikasi Takmirin untuk organisasi Anda. Bila Anda menawarkan versi yang dimodifikasi kepada pengguna lewat jaringan, lisensi mewajibkan Anda menyediakan kode sumber versi tersebut kepada pengguna itu, di bawah lisensi yang sama. Ini bukan nasihat hukum; syarat yang mengikat hanyalah teks `LICENSE`. Lisensi dependensi pihak ketiga: [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md).

> **EN:** Licensed under the GNU AGPL v3.0 only (`AGPL-3.0-only`); see [`LICENSE`](LICENSE).
