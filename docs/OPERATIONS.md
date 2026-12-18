# Operasi Takmirin

Panduan menjalankan Takmirin di produksi. Untuk pengembangan lokal lihat `README.md`.

## 1. Variabel lingkungan
Dibaca dari `.env` (dev: `docker-compose.yml`) atau berkas `ENV_FILE` (prod). Contoh siap pakai: `.env.example` (dev) dan `docs/samples/env.prod.example` (prod, hanya contoh).

| Variabel | Wajib di produksi | Keterangan |
|---|---|---|
| `APP_ENV` | ya (`production`) | `dev`/kosong = mode dev (kunci VAPID sementara, seed diizinkan); `test` untuk tes |
| `DATABASE_URL` | ya | `postgres://user:sandi@db:5432/takmirin?sslmode=disable` |
| `POSTGRES_USER` / `POSTGRES_PASSWORD` / `POSTGRES_DB` | ya | untuk kontainer `db`; samakan dengan `DATABASE_URL` |
| `JWT_SECRET` | ya | rahasia penandatangan JWT akses; acak, >= 32 byte (`openssl rand -hex 32`). Api menolak start bila kosong di luar dev |
| `COOKIE_SECURE` | ya (`true`) | cookie `Secure`; wajib `true` di belakang HTTPS |
| `PUBLIC_BASE_URL` | ya | URL publik `https://...` (dipakai tautan/QR verifikasi dan pembuat tautan) |
| `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` | **ya** | api **gagal start** di luar dev/test bila kosong. Lihat bagian 2 |
| `VAPID_SUBJECT` | disarankan | `mailto:` kontak admin untuk push service |
| `TRUSTED_PROXY` | **ya** di belakang proxy | IP/CIDR (pisah koma) proxy yang boleh dipercaya header `X-Real-IP`/`X-Forwarded-For`. Di compose prod, nginx web adalah proxy: isi subnet jaringan Docker, mis. `172.16.0.0/12`. Kosong = header diabaikan sehingga semua klien tampak berasal dari IP nginx dan pembatas laju login (5 gagal/menit per IP+email) menjadi per-proxy, bukan per-klien |
| `STORAGE_DIR` | tidak (`/data/storage`) | direktori berkas (volume `storage`) |
| `CHROME_BIN` | tidak (`/usr/bin/chromium`) | Chromium untuk render PDF |
| `DEFAULT_ORG_SLUG` | tidak (`al-hikmah`) | slug organisasi bawaan |
| `HTTP_ADDR` | tidak (`:8080`) | alamat dengar api |
| `WORKER_ENABLED` | tidak | `false` mematikan worker (pengingat jadwal, donasi rutin) di proses ini |
| `TZ` | tidak (`Asia/Jakarta`) | zona waktu proses; zona organisasi diatur di pengaturan |
| `ENV_FILE`, `WEB_PORT` | tidak | hanya compose prod: berkas env dan port host web (default `.env`, `80`) |
| `SEED_ALLOW_NON_DEV` | jangan | `make seed` / `cmd/seed` menolak jalan bila `APP_ENV` bukan `dev`; `=1` memaksa (akun demo berkata sandi publik: jangan di produksi) |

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

## 3. Menjalankan produksi
Arsitektur: `web` (nginx, statis + proxy `/api/` ke `api`), `api` (Go + Chromium), `db` (PostgreSQL 16), volume `pgdata` dan `storage`. TLS **tidak** diakhiri di compose: taruh reverse proxy TLS (Caddy, nginx, Traefik, Cloudflare Tunnel) di depan port `WEB_PORT`.

```bash
cp docs/samples/env.prod.example .env      # ubah semua nilai GANTI, APP_ENV=production, COOKIE_SECURE=true
make build                                  # = docker compose -f docker-compose.prod.yml build
docker compose -f docker-compose.prod.yml up -d
```
Ringkasan tindakan awal:
1. **Migrasi** (compose prod tidak menjalankan migrasi sendiri; sebelum dimigrasi worker mencatat galat "relation ... does not exist" dan login belum bisa; terverifikasi pada uji asap 14-qa). Dari repo, dengan image tools menuju jaringan prod:
   ```bash
   docker compose --profile tools build tools
   docker run --rm --network takmirin-prod_default -v "$PWD":/workspace -w /workspace \
     -e DATABASE_URL="postgres://USER:SANDI@db:5432/takmirin?sslmode=disable" takmirin/tools:latest \
     scripts/migrate.sh DATABASE_URL up
   ```
2. **Organisasi pertama**: `make seed` **tidak** boleh dipakai di produksi (akun demo berkata sandi publik). Buat organisasi/pengguna awal lewat SQL (`organizations`, `organization_settings`, `users` dengan hash Argon2id) atau jalankan seed sekali di lingkungan staging lalu ubah sandi; setelah itu kelola pengguna lewat menu Pengguna.
3. **Reverse proxy** (contoh Caddy): `takmirin.example.org { reverse_proxy 127.0.0.1:8081 }`. Teruskan `X-Forwarded-For`/`X-Forwarded-Proto`; set `TRUSTED_PROXY` ke subnet yang memuat alamat nginx web **dan** sumber proxy bila api terjangkau langsung dari proxy tersebut. Nginx web sudah menyetel `sw.js` dan `manifest.webmanifest` `Cache-Control: no-cache` serta `/assets/` immutable; jangan menimpa header itu di proxy depan (service worker tidak akan memperbarui diri).
4. **Uji asap**: `curl -s http://127.0.0.1:$WEB_PORT/api/v1/health` -> `{"data":{"db":"ok",...}}`; `/login` terbuka; `curl -sI .../sw.js | grep -i cache-control` -> `no-cache`.

Pembaruan versi: `git pull && make build && docker compose -f docker-compose.prod.yml up -d` lalu jalankan migrasi (langkah 1). Pengguna menerima toast "Versi baru tersedia" di PWA; tidak ada reload otomatis.

## 4. Backup dan pemulihan
Dua hal yang harus dicadangkan bersama: basis data **dan** volume berkas (PDF surat, TTD, lampiran). Simpan keduanya dari saat yang sama.
```bash
# DB
docker compose -f docker-compose.prod.yml exec -T db sh -c 'pg_dump -U "$POSTGRES_USER" -Fc "$POSTGRES_DB"' > takmirin-$(date +%F).dump
# Volume storage
docker run --rm -v takmirin-prod_storage:/data -v "$PWD":/backup alpine tar czf /backup/storage-$(date +%F).tgz -C /data .
# Pulihkan
docker compose -f docker-compose.prod.yml exec -T db sh -c 'pg_restore -U "$POSTGRES_USER" -d "$POSTGRES_DB" --clean --if-exists' < takmirin-YYYY-MM-DD.dump
docker run --rm -v takmirin-prod_storage:/data -v "$PWD":/backup alpine tar xzf /backup/storage-YYYY-MM-DD.tgz -C /data
```
Jadwalkan harian (cron) dan uji pemulihan berkala di mesin lain. Hash berkas (`file_sha256`/`signed_sha256`) pada tabel `documents` memungkinkan memeriksa bahwa berkas hasil pulih utuh.

## 5. Catatan keamanan
- `JWT_SECRET`: acak panjang, jangan sama dengan contoh, jangan di-commit; mengganti nilainya memutus semua sesi akses (refresh token tetap ada di DB).
- `COOKIE_SECURE=true` + HTTPS wajib; cookie `access_token`/`refresh_token` httpOnly `SameSite=Lax`, `csrf_token` terbaca skrip (double-submit).
- Kata sandi: Argon2id; pembatas laju login 5 gagal/menit per IP+email (butuh `TRUSTED_PROXY` benar).
- Akun demo (`*@alhikmah.test`, sandi `Password123!`) hanya untuk dev/QA; seed menolak berjalan di luar `APP_ENV=dev`.
- Isi surat dari klien disanitasi (`sanitize.HTML`) sebelum dirender ke PDF; halaman publik memakai Markdown tersanitasi tanpa HTML mentah.
- Berkas hanya dapat diunduh lewat `/files/{id}` berotorisasi (kecuali berkas publik terdaftar); isolasi antar-organisasi lewat `org_id` pada setiap query.
- Backup berisi data pribadi anggota/donatur: enkripsi dan batasi aksesnya.

## 6. Batasan yang diketahui
1. **Konkurensi persetujuan surat keluar.** `approve` menahan satu koneksi DB dan kunci penomoran selama render PDF Chromium (~1 detik per surat); render dibatasi 2 bersamaan (timeout 20 dtk) dan request punya batas 30 dtk. Uji e2e 30 persetujuan paralel lulus (~25 dtk total, nomor unik dan kontigu), tetapi burst > ~35 persetujuan pada satu organisasi dapat memicu 500/timeout 30 dtk karena antrean render dan kolam koneksi (`pgxpool` bawaan `max(4, CPU)`). Praktik: setujui surat bertahap; satu organisasi jarang menyetujui puluhan surat sekaligus. Penomoran tetap aman (rollback = tanpa nomor bolong), pengguna cukup mengulang.
2. **Privasi pihak ketiga di halaman publik.** Gambar Markdown eksternal pada halaman situs publik dimuat dari domain asalnya (browser pengunjung menghubungi domain itu) dan UI memuat font Google (Google Fonts); keduanya membocorkan IP pengunjung ke pihak ketiga. Mitigasi: host gambar sendiri lewat unggah berkas dan sematkan font secara lokal bila privasi pengunjung krusial.
3. **Tanpa email/WhatsApp.** Notifikasi hanya in-app + Web Push (lihat catatan iOS).
4. **Satu organisasi per pengguna**, tanpa fitur lintas-organisasi; multi-org hanya "siap" di level data (`org_id`).
5. **Satu instance api** untuk worker lebih aman; beberapa instance diperbolehkan (kunci advisory mencegah pekerjaan ganda) tetapi cache modul/`me` tidak dibagi.
6. **Penyimpanan berkas di disk lokal** (volume Docker); tanpa S3. Skala ke beberapa host membutuhkan volume bersama.
7. **Seed**: kas manual berjumlah 62 transaksi (termasuk `saldo_awal`) + 30 dari donasi (dokumentasi tugas 13-be menulis 61; yang benar 62).
8. **Validasi multipart**: tipe berkas bagian multipart harus terdaftar di `internal/platform/httpx/oapi_validator.go` (PDF, PNG, JPEG, WebP, CSV, XLS, PPTX, DOCX, XLSX); tipe lain ditolak 422 sebelum pemeriksaan isi. Pemeriksaan sebenarnya memakai isi berkas (415 bila tak diizinkan).
9. **Aplikasi bukan sumber tanda tangan berkekuatan hukum tertentu**: TTD visual + Lembar Pengesahan (hash + QR) adalah bukti keutuhan dokumen, bukan sertifikat elektronik tersertifikasi.
