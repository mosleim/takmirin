# Operasi Takmirin

Panduan menjalankan Takmirin di produksi. Untuk pengembangan lokal lihat [`DEVELOPMENT.md`](DEVELOPMENT.md).

## 1. Variabel lingkungan
Dibaca dari `.env` (dev: `docker-compose.yml`) atau berkas `ENV_FILE` (prod: `docker-compose.prod.yml`, image tunggal `ghcr.io/mosleim/takmirin`). Contoh siap pakai: `.env.example` (dev) dan `docs/samples/env.prod.example` (prod, hanya contoh).

| Variabel | Wajib di produksi | Keterangan |
|---|---|---|
| `APP_ENV` | ya (`production`) | `dev`/kosong = mode dev (kunci VAPID sementara, seed diizinkan); `test` untuk tes |
| `DATABASE_URL` | ya | `postgres://user:sandi@db:5432/takmirin?sslmode=disable` |
| `POSTGRES_USER` / `POSTGRES_PASSWORD` / `POSTGRES_DB` | ya | untuk kontainer `db`; samakan dengan `DATABASE_URL` |
| `JWT_SECRET` | ya | rahasia penandatangan JWT akses; acak, >= 32 karakter (`openssl rand -hex 32`). App menolak start bila kosong, < 32 karakter, atau berisi placeholder (GANTI/CHANGE-ME/EXAMPLE) di luar dev/test |
| `COOKIE_SECURE` | ya (`true`) | cookie `Secure`; wajib `true` di belakang HTTPS |
| `PUBLIC_BASE_URL` | ya | URL publik `https://...` (dipakai tautan/QR verifikasi dan pembuat tautan, termasuk tautan atur ulang sandi di email: **harus benar** di mode satu domain; bila `BASE_DOMAIN` diisi hanya skema dan port-nya yang dipakai) |
| `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` | **ya** | app **gagal start** di luar dev/test bila kosong atau berisi placeholder. Lihat bagian 2 |
| `VAPID_SUBJECT` | disarankan | `mailto:` kontak admin untuk push service |
| `TRUSTED_PROXY` | **ya** di belakang proxy | IP/CIDR (pisah koma) proxy yang boleh dipercaya header `X-Forwarded-For`/`X-Real-IP`. Proxy itu **wajib menyetel atau menambahkan `X-Forwarded-For`** (Caddy dan cloudflared sudah; nginx: `proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;`): IP klien diambil dari entri paling kanan yang bukan proxy tepercaya, dan `X-Real-IP` hanya dipakai bila `X-Forwarded-For` tidak ada sama sekali. Isi IP/CIDR reverse proxy Anda (Caddy/nginx/Traefik; di jaringan Docker mis. `172.16.0.0/12`); tanpa proxy biarkan kosong. Kosong di belakang proxy = semua klien tampak berasal dari IP proxy dan pembatas laju login (5 gagal/menit per IP+organisasi+email) menjadi per-proxy, bukan per-klien |
| `STORAGE_DIR` | tidak (`/data/storage`) | direktori berkas (volume `storage`) |
| `CHROME_BIN` | tidak (`/usr/bin/chromium`) | Chromium untuk render PDF |
| `DEFAULT_ORG_SLUG` | disarankan (`organisasi`) | slug organisasi yang dipakai login dan situs publik `/p/<slug>`; pengunjung tanpa sesi di `/` melihat beranda situs publik organisasi ini (ke `/login` bila situs publiknya dimatikan); `bootstrap` membuat organisasi dengan slug ini. Bila `BASE_DOMAIN` diisi hanya dipakai `bootstrap` |
| `BASE_DOMAIN` | tidak (kosong) | kosong = satu domain. Diisi (hanya nama domain, mis. `example.org`; tanpa skema, port, atau path) = tiap organisasi dilayani di `<slug>.<BASE_DOMAIN>`. Lihat bagian 4 |
| `RESEND_API_KEY` / `MAIL_FROM` | tidak | email keluar lewat Resend. Harus diisi **keduanya**; salah satu saja = email mati (peringatan di log saat start). Lihat bagian 5 |
| `SIGNUP_ORIGIN` | tidak (kosong) | kosong = pendaftaran mandiri mati. Diisi = origin halaman depan (`skema://host`, tanpa path); butuh `BASE_DOMAIN`, `RESEND_API_KEY`, `MAIL_FROM`, kalau tidak server menolak start |
| `TURNSTILE_SECRET_KEY` | **ya** bila `SIGNUP_ORIGIN` diisi di server publik | rahasia Cloudflare Turnstile. Kosong = pendaftaran diterima tanpa pemeriksaan anti-bot (peringatan di log saat start) |
| `PLATFORM_API_SECRET` | tidak (kosong) | kosong = API pengelola layanan mati (404). Diisi (min. 32 karakter, `openssl rand -hex 32`) = `GET /api/v1/platform/organizations/{slug}` dengan `Authorization: Bearer <rahasia>` membalas id, alamat, nama, jenis, dan waktu dibuat. `GET /api/v1/platform/organizations` menambah jumlah pengguna, dan `.../{slug}/users` memuat **nama, email, peran, status aktif, dan waktu masuk terakhir** setiap pengguna (tanpa kata sandi). Isi data organisasi lain tidak ada. `PUT .../{slug}/access` mengatur akses organisasi (`full`, `warning`, `readonly` = tulis ditolak `ORG_READONLY`, `blocked` = semua ditolak `ORG_BLOCKED` dan situs publik tidak tampil); ini satu-satunya operasi platform yang mengubah data. Permintaan yang membawa header `CF-Connecting-IP` (lewat tunnel Cloudflare) selalu 404; panggil lewat jaringan lokal/Docker. Di belakang proxy lain, batasi sendiri `/api/v1/platform/*`. Server self-host biasa tidak membutuhkannya |
| `RESERVED_SLUGS` | tidak | alamat tambahan yang tidak boleh didaftarkan, dipisah koma. Lihat bagian 5 |
| `SIGNUP_DAILY_LIMIT` | tidak (`50`) | batas pendaftaran seluruh server per 24 jam; jaga di bawah kuota kirim Resend |
| `AUTO_MIGRATE` | tidak | `true` = terapkan migrasi saat start (kunci advisory Postgres; aman bila beberapa instans start bersamaan) |
| `MIGRATIONS_DIR` / `WEB_DIR` | tidak | sudah diset di image (`/app/migrations`, `/app/web`); jangan ubah kecuali membangun image sendiri |
| `BOOTSTRAP_ORG_NAME`, `BOOTSTRAP_ADMIN_EMAIL`, `BOOTSTRAP_ADMIN_PASSWORD` | hanya untuk `bootstrap` | opsional `BOOTSTRAP_ADMIN_NAME`, `BOOTSTRAP_ORG_KIND` (`umum`\|`masjid`). Sandi >= 12 karakter; berikan lewat `run -e`, jangan simpan di `.env` |
| `HTTP_ADDR` | tidak (`:8080`) | alamat dengar api |
| `WORKER_ENABLED` | tidak | `false` mematikan worker (pengingat jadwal, donasi rutin) di proses ini |
| `TZ` | tidak (`Asia/Jakarta`) | zona waktu proses; zona organisasi diatur di pengaturan |
| `ENV_FILE`, `APP_PORT`, `TAKMIRIN_TAG`, `TAKMIRIN_IMAGE` | tidak | hanya compose prod: berkas env (default `.env`), port host (`8080`), tag image (`latest`), nama image (`ghcr.io/mosleim/takmirin`) |
| `SEED_ALLOW_NON_DEV` | jangan | hanya dev: `make seed` menolak jalan bila `APP_ENV` bukan `dev`. Biner seed tidak ikut image |

## 2. Kunci VAPID (Web Push)
Satu pasangan kunci per deployment; **ganti kunci = semua langganan push lama tidak berlaku**. Buat dengan `openssl` (tersedia di image tools):

```bash
docker compose --profile tools run --rm tools sh -c '
  openssl ecparam -name prime256v1 -genkey -noout -out /tmp/v.pem 2>/dev/null
  echo "VAPID_PRIVATE_KEY=$(openssl ec -in /tmp/v.pem -outform DER 2>/dev/null | tail -c +8 | head -c 32 | basenc --base64url -w0 | tr -d "=\n")"
  echo "VAPID_PUBLIC_KEY=$(openssl ec -in /tmp/v.pem -pubout -outform DER 2>/dev/null | tail -c 65 | basenc --base64url -w0 | tr -d "=\n")"
  rm /tmp/v.pem'
```
Salin kedua baris ke `.env` produksi (kunci publik 87 karakter, privat 43 karakter, base64url tanpa padding). Simpan salinannya bersama rahasia lain.

### Catatan push di iOS
Web Push di iOS/iPadOS hanya bekerja pada iOS >= 16.4 dan **hanya setelah aplikasi dipasang ke Layar Utama** (PWA standalone); di tab Safari biasa `PushManager` tidak tersedia dan aplikasi menampilkan petunjuk "Pasang aplikasi ke Layar Utama dulu". Izin harus diminta lewat gestur pengguna (tombol "Aktifkan notifikasi"). Langganan hilang bila PWA dihapus atau izin dicabut (push service membalas 404/410 sehingga server menghapus langganan itu). Push membutuhkan HTTPS. Pengiriman bersifat best-effort; notifikasi in-app (tabel `notifications`) tetap sumber kebenaran.

## 3. Menjalankan produksi (image tunggal)
Arsitektur: satu image `ghcr.io/mosleim/takmirin` (`app`: Go API + aset web + Chromium; pekerja latar satu proses, `WORKER_ENABLED`) dan Postgres (`db`, **di luar image**; di compose memakai `postgres:16-alpine` dengan volume `pgdata`; berkas di volume `storage`). Tanpa nginx. TLS **tidak** diakhiri aplikasi: taruh reverse proxy (Caddy, nginx, Traefik, Cloudflare Tunnel) di depan `APP_PORT` bila perlu HTTPS (cookie `Secure` dan push butuh HTTPS).

```bash
cp docs/samples/env.prod.example .env      # ganti semua GANTI-..., APP_ENV=production, COOKIE_SECURE=true
export TAKMIRIN_TAG=1.0.0                  # pin versi
docker compose -f docker-compose.prod.yml up -d
```
1. **Migrasi**: `AUTO_MIGRATE=true` (contoh env) menerapkannya saat start. Manual: `docker compose -f docker-compose.prod.yml run --rm app migrate`. Biner membaca `/app/migrations` (disalin dari `packages/db/migrations` saat build); tabel versi `schema_migrations` sama dengan `make migrate` di dev.
2. **Organisasi dan admin pertama**: seed demo tidak ada di image. Jalankan sekali:
   ```bash
   read -rs -p "Sandi admin: " BOOTSTRAP_ADMIN_PASSWORD; echo; export BOOTSTRAP_ADMIN_PASSWORD   # jangan lewat argumen: terlihat di ps/riwayat
   docker compose -f docker-compose.prod.yml run --rm -e BOOTSTRAP_ORG_NAME="Nama Org" \
     -e BOOTSTRAP_ADMIN_EMAIL=admin@contoh.org -e BOOTSTRAP_ADMIN_PASSWORD app bootstrap; unset BOOTSTRAP_ADMIN_PASSWORD
   ```
   Membuat organisasi (slug = `DEFAULT_ORG_SLUG`) dan satu `super_admin` dalam satu transaksi dengan catatan audit; **hanya bila tabel `users` kosong** (kedua kali = no-op). Sandi tidak dicatat di log. Setelah masuk, ganti sandi dan buat pengguna lain lewat menu Pengguna.
3. **Reverse proxy** (contoh Caddy): `takmirin.example.org { reverse_proxy 127.0.0.1:8080 }`. Set `TRUSTED_PROXY` ke IP/CIDR proxy (alamat sumber koneksi proxy ke kontainer; di Docker biasanya subnet bridge, mis. `172.16.0.0/12`). Aplikasi sendiri menyetel `Cache-Control: no-cache` untuk `index.html`, `sw.js`, `manifest.webmanifest`, `offline.html` dan `immutable` untuk `/assets/*`; jangan menimpa header itu di proxy (service worker tidak akan memperbarui diri).
4. **Uji asap**: `curl -s http://127.0.0.1:8080/api/v1/health` -> `{"data":{"db":"ok",...,"version":"<tag>"}}`; `/login` terbuka; `curl -sI .../sw.js | grep -i cache-control` -> `no-cache`. Dari repo: `make image-smoke` menjalankan semuanya terhadap image lokal + Postgres.

Pembaruan versi: ubah `TAKMIRIN_TAG`, `docker compose -f docker-compose.prod.yml pull && ... up -d` (cadangkan DB dulu; migrasi hanya maju, rollback = tag lama + pulihkan cadangan). Pengguna menerima toast "Versi baru tersedia" di PWA; tidak ada reload otomatis. Healthcheck kontainer memakai `server healthcheck` (GET `/api/v1/health`).

### Rilis (maintainer)
`git tag v1.2.3 && git push origin v1.2.3` memicu `.github/workflows/release.yml`: build multi-arch (amd64+arm64), push ke GHCR (`1.2.3`, `1.2`, `1`, `latest`; pra-rilis hanya tag penuh), lalu GitHub Release dengan catatan otomatis. Hanya `GITHUB_TOKEN` (job image: `packages: write`; job release: `contents: write`). Sekali setelah rilis pertama, ubah visibilitas paket ke **Public** (Package settings) agar dapat ditarik tanpa login. CI (`ci.yml`) pada push/PR ke `main` menjalankan `make check`, `make test-web test-landing`, dan `make image-smoke` tanpa secret. Disarankan: proteksi tag `v*` (Settings > Rules) agar hanya maintainer dapat membuatnya.

## 4. Mode banyak domain
Dengan `BASE_DOMAIN=example.org`, organisasi ber-slug `masjid-a` dilayani di `masjid-a.example.org`. Organisasi ditentukan dari header `Host` (`X-Forwarded-Host` tidak dipercaya): login, sesi, dan situs publik organisasi lain ditolak; host tanpa organisasi terdaftar (termasuk `example.org` sendiri dan subdomain bertingkat) menampilkan "Organisasi tidak ditemukan" dan tidak pernah jatuh ke `DEFAULT_ORG_SLUG`. Health check tidak bergantung pada host. Verifikasi dokumen dan berkas publik hanya dibuka di host organisasi pemiliknya (host organisasi lain mendapat 404) atau di host tanpa organisasi, mis. domain lama pada QR yang sudah tercetak. Tautan dan QR verifikasi dokumen baru memakai `<skema>://<slug>.<BASE_DOMAIN>/verifikasi/<kode>`; dokumen yang sudah terbit tidak berubah.

**Sebelum menyalakannya pada instalasi yang sudah berisi data**, slug tiap organisasi harus sama dengan subdomain yang akan dipakainya (periksa dengan `server org list`; bila berbeda, ubah `organizations.slug` lewat SQL). Saat mengganti slug, ubah juga `DEFAULT_ORG_SLUG` ke slug baru pada saat yang sama (lalu restart aplikasi); tautan lama `/p/<slug-lama>` berhenti berfungsi. Bila QR dokumen yang sudah terbit memuat domain lama, domain itu harus tetap mengarah ke aplikasi.

**DNS, sertifikat, proxy**
- Arahkan DNS wildcard `*.example.org` ke server atau tunnel. Rekaman khusus yang sudah ada tetap menang atas wildcard.
- Sertifikat TLS harus mencakup `*.example.org` (wildcard hanya satu tingkat).
- Di tunnel atau reverse proxy, letakkan aturan nama khusus **di atas** aturan wildcard.
- Proxy/tunnel **wajib meneruskan header `Host` asli** ke aplikasi (jangan diganti dengan alamat upstream). nginx: `proxy_set_header Host $host;`; Caddy meneruskannya secara bawaan; di Cloudflare Tunnel jangan mengisi `httpHostHeader`.

**Mengelola organisasi** (subperintah biner `server`, hanya butuh `DATABASE_URL`):
```bash
docker compose -f docker-compose.prod.yml run --rm app org list              # organisasi aktif
docker compose -f docker-compose.prod.yml run --rm app org disable <slug>
```
`disable` dimaksudkan untuk mode banyak domain: alamat organisasi menjadi "tidak ditemukan", sesinya ditolak, dan pekerja latar tidak lagi memprosesnya; data tidak dihapus. Di mode satu domain sesi yang sudah ada milik organisasi nonaktif **tetap berfungsi**, jadi jangan mengandalkannya untuk memutus akses. Verifikasi dokumen dan berkas publik organisasi nonaktif juga tidak dapat dibuka (404), di kedua mode. Tidak ada subperintah `enable`; pulihkan lewat SQL:
```bash
docker compose -f docker-compose.prod.yml exec db sh -c 'psql -U "$POSTGRES_USER" "$POSTGRES_DB" -c "UPDATE organizations SET deleted_at = NULL WHERE slug = '\''<slug>'\''"'
```
`bootstrap` hanya membuat organisasi pertama; organisasi berikutnya dibuat lewat pendaftaran mandiri (bagian 5).

## 5. Email, lupa sandi, dan pendaftaran mandiri
Kedua fitur opsional dan mati secara bawaan. Instalasi satu domain tidak wajib punya Resend atau Turnstile.

### Email (Resend)
1. Di Resend, tambahkan domain pengirim lalu pasang rekaman DNS yang diminta sampai domain berstatus **terverifikasi**. Tanpa itu pengiriman ditolak.
2. Isi `RESEND_API_KEY` dan `MAIL_FROM` (alamat pada domain tersebut) lalu restart. Simpan kunci hanya di `.env` server.

Email lupa sandi dikirim di latar belakang: kegagalan kirim tidak tampak di layar pengguna, periksa log server. Email verifikasi pendaftaran dikirim saat itu juga: bila gagal, pendaftar mendapat pesan galat, permintaannya dihapus (alamat lepas lagi), dan ia bisa mencoba ulang; sebabnya ada di log server.

### Lupa sandi
Aktif bila email disetel: halaman masuk menampilkan "Lupa sandi?" (`/lupa-sandi`). Tautan di email menuju `<alamat organisasi>/atur-sandi?token=...`, dibangun dari `PUBLIC_BASE_URL` (mode satu domain) atau `<slug>.<BASE_DOMAIN>` (mode banyak domain), tidak pernah dari header `Host`. Jawaban selalu sama, email terdaftar atau tidak. Tautan berlaku 1 jam, sekali pakai, dan hanya yang terakhir diminta; memakainya mengakhiri semua sesi pengguna. Batas: 10 permintaan per jam per IP, 3 email per jam per alamat di tiap organisasi, dan 30 email per organisasi dalam 24 jam bergulir (permintaan di atas batas dijawab sama, tanpa email). Batas per alamat sengaja tidak lintas organisasi agar organisasi lain tidak bisa memblokir pemulihan sandi seseorang. Perhitungkan batas harian ini terhadap kuota kirim Resend bila banyak organisasi.

### Pendaftaran mandiri
Butuh `BASE_DOMAIN`, email, dan `SIGNUP_ORIGIN`. Repo dan image ini **tidak menyertakan halaman depan** (formulir daftar): Anda membuatnya sendiri dan memasangnya di `SIGNUP_ORIGIN`. Ia memanggil `/api/v1/public/signup*` (kontrak di `packages/openapi/openapi.yaml`) dan menyediakan halaman `/verifikasi` yang mengirim token dari tautan email. Cara termudah: di host itu `/api/*` diteruskan ke aplikasi, sisanya ke halaman Anda. Bila halaman depan memanggil API di origin lain, hanya `SIGNUP_ORIGIN` yang diizinkan lintas origin. Tautan verifikasi di email menuju `<SIGNUP_ORIGIN>/verifikasi?token=...`, berlaku 24 jam, sekali pakai; organisasi baru dibuat saat verifikasi. Email itu hanya memuat alamat email penerima, alamat organisasi, dan tautan; nama organisasi dan nama admin sengaja tidak dimuat karena ditulis peminta yang belum terverifikasi. Permintaan kedaluwarsa dibersihkan pekerja latar (`WORKER_ENABLED`).

**Routing halaman depan di Cloudflare** (mis. host `daftar.example.org`, aplikasi di balik Cloudflare Tunnel):
- Host halaman depan **tidak boleh** host yang sudah tercetak di QR dokumen terbit (tautan `/verifikasi/<kode>`), mis. host aplikasi lama dari masa satu domain. Rute tanpa Worker untuk `/verifikasi/*` tidak cukup, karena `/assets/*` milik halaman aplikasi tetap mengenai Worker.
- Aktifkan **Always Use HTTPS** (SSL/TLS > Edge Certificates): formulir daftar mengirim kata sandi.
- Host itu harus punya rekaman DNS ber-proxy yang menuju tunnel (rekaman wildcard `*.example.org` sudah cukup), dan tunnel harus meneruskan host itu ke aplikasi.
- Buat dua rute Workers di zona: `daftar.example.org/*` ke Worker halaman depan, dan `daftar.example.org/api/*` **tanpa Worker** (*None*). Rute yang lebih spesifik menang, sehingga `/api/*` sampai ke aplikasi.
- Jangan memakai *Custom Domain* Worker untuk host ini: Custom Domain mengarahkan semua jalur ke Worker dan tidak menyisakan origin untuk `/api/*`.

Sebelum membukanya di server publik:
- **Isi `TURNSTILE_SECRET_KEY`.** Ini satu-satunya penahan nyata terhadap pendaftaran otomatis; batas per IP, per email, dan `SIGNUP_DAILY_LIMIT` hanya membatasi kerusakan (dan kuota harian yang habis menutup pendaftaran bagi semua orang). Halaman depan harus memasang widget dengan site key pasangannya.
- **Isi `RESERVED_SLUGS`** dengan setiap subdomain lain yang sudah dipakai, mis. `RESERVED_SLUGS=blog,status`. Bawaan yang sudah terlarang: `www api app admin mail signup files default-site`; bila `SIGNUP_ORIGIN` berbentuk `<label>.<BASE_DOMAIN>`, label itu ikut terlarang otomatis. Terutama di server bersama, tanpa ini orang bisa mendaftarkan nama yang menabrak atau meniru layanan lain.
- Pastikan `TRUSTED_PROXY` benar dan proxy menyetel/menambahkan `X-Forwarded-For`, kalau tidak batas per IP berlaku untuk semua orang sekaligus.

## 6. Backup dan pemulihan
Dua hal yang harus dicadangkan bersama: basis data **dan** volume berkas (PDF surat, TTD, lampiran). Simpan keduanya dari saat yang sama.
```bash
# DB
docker compose -f docker-compose.prod.yml exec -T db sh -c 'pg_dump -U "$POSTGRES_USER" -Fc "$POSTGRES_DB"' > takmirin-$(date +%F).dump
# Volume storage
docker run --rm -v takmirin_storage:/data -v "$PWD":/backup alpine tar czf /backup/storage-$(date +%F).tgz -C /data .
# Pulihkan
docker compose -f docker-compose.prod.yml exec -T db sh -c 'pg_restore -U "$POSTGRES_USER" -d "$POSTGRES_DB" --clean --if-exists' < takmirin-YYYY-MM-DD.dump
docker run --rm -v takmirin_storage:/data -v "$PWD":/backup alpine tar xzf /backup/storage-YYYY-MM-DD.tgz -C /data
```
Jadwalkan harian (cron) dan uji pemulihan berkala di mesin lain. Hash berkas (`file_sha256`/`signed_sha256`) pada tabel `documents` memungkinkan memeriksa bahwa berkas hasil pulih utuh.

## 7. Catatan keamanan
- `JWT_SECRET`: acak panjang, jangan sama dengan contoh, jangan di-commit; mengganti nilainya memutus semua sesi akses (refresh token tetap ada di DB).
- `COOKIE_SECURE=true` + HTTPS wajib; cookie `access_token`/`refresh_token` httpOnly `SameSite=Lax`, `csrf_token` terbaca skrip (double-submit).
- Kata sandi: Argon2id; pembatas laju login 5 gagal/menit per IP+organisasi+email (butuh `TRUSTED_PROXY` benar).
- Akun demo (`*@alhikmah.test`, sandi `Password123!`) hanya untuk dev/QA; seed menolak berjalan di luar `APP_ENV=dev`.
- Isi surat dari klien disanitasi (`sanitize.HTML`) sebelum dirender ke PDF; halaman publik memakai Markdown tersanitasi tanpa HTML mentah.
- Berkas hanya dapat diunduh lewat `/files/{id}` berotorisasi (kecuali berkas publik terdaftar); isolasi antar-organisasi lewat `org_id` pada setiap query.
- Backup berisi data pribadi anggota/donatur: enkripsi dan batasi aksesnya.

## 8. Batasan yang diketahui
1. **Konkurensi persetujuan surat keluar.** `approve` menahan satu koneksi DB dan kunci penomoran selama render PDF Chromium (~1 detik per surat); render dibatasi 2 bersamaan (timeout 20 dtk) dan request punya batas 30 dtk. Uji e2e 30 persetujuan paralel lulus (~25 dtk total, nomor unik dan kontigu), tetapi burst > ~35 persetujuan pada satu organisasi dapat memicu 500/timeout 30 dtk karena antrean render dan kolam koneksi (`pgxpool` bawaan `max(4, CPU)`). Praktik: setujui surat bertahap; satu organisasi jarang menyetujui puluhan surat sekaligus. Penomoran tetap aman (rollback = tanpa nomor bolong), pengguna cukup mengulang.
2. **Privasi pihak ketiga di halaman publik.** Gambar Markdown eksternal pada halaman situs publik dimuat dari domain asalnya (browser pengunjung menghubungi domain itu) dan UI memuat font Google (Google Fonts); keduanya membocorkan IP pengunjung ke pihak ketiga. Mitigasi: host gambar sendiri lewat unggah berkas dan sematkan font secara lokal bila privasi pengunjung krusial.
3. **Tanpa notifikasi email/WhatsApp.** Email hanya untuk lupa sandi dan verifikasi pendaftaran (bagian 5); notifikasi hanya in-app + Web Push (lihat catatan iOS).
4. **Satu organisasi per pengguna**, tanpa fitur lintas-organisasi. Banyak organisasi dalam satu instalasi dilayani per subdomain (bagian 4).
5. **Satu instance api** untuk worker lebih aman; beberapa instance diperbolehkan (kunci advisory mencegah pekerjaan ganda) tetapi cache modul/`me` tidak dibagi.
6. **Penyimpanan berkas di disk lokal** (volume Docker); tanpa S3. Skala ke beberapa host membutuhkan volume bersama.
7. **Seed**: kas manual berjumlah 62 transaksi (termasuk `saldo_awal`) + 30 dari donasi (dokumentasi tugas 13-be menulis 61; yang benar 62).
8. **Validasi multipart**: tipe berkas bagian multipart harus terdaftar di `internal/platform/httpx/oapi_validator.go` (PDF, PNG, JPEG, WebP, CSV, XLS, PPTX, DOCX, XLSX); tipe lain ditolak 422 sebelum pemeriksaan isi. Pemeriksaan sebenarnya memakai isi berkas (415 bila tak diizinkan).
9. **Aplikasi bukan sumber tanda tangan berkekuatan hukum tertentu**: TTD visual + Lembar Pengesahan (hash + QR) adalah bukti keutuhan dokumen, bukan sertifikat elektronik tersertifikasi.
