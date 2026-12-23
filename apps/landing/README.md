# Halaman depan Takmirin

Situs statis (Vite + React): perkenalan, formulir daftar, dan halaman `/verifikasi`. Dipasang terpisah dari
aplikasi, sebagai aset statis Cloudflare Workers, di **host yang sama** dengan jalur API-nya: `/api/*` diteruskan ke
aplikasi, sisanya dilayani dari `dist/`.

## Setelan build

Lihat `.env.example`. Nilainya tertanam di hasil build.

| Variabel | Wajib | Keterangan |
|---|---|---|
| `VITE_BASE_DOMAIN` | ya | sama dengan `BASE_DOMAIN` di aplikasi; build gagal bila kosong |
| `VITE_API_BASE` | tidak | kosong = `/api/*` di host yang sama. Isi origin hanya bila API ada di host lain |
| `VITE_TURNSTILE_SITE_KEY` | di server publik | pasangan `TURNSTILE_SECRET_KEY` di aplikasi |
| `VITE_REPO_URL` | tidak | tautan "Pasang di server sendiri" |

Kunci Turnstile harus berpasangan: isi keduanya atau tidak sama sekali. Site key tanpa secret = token tidak
diperiksa; secret tanpa site key = semua pendaftaran ditolak. Daftarkan host halaman depan pada widget Turnstile.

## Setelan di aplikasi

- `SIGNUP_ORIGIN` harus sama persis dengan origin halaman depan (`https://host`, tanpa path). Ia menyalakan
  pendaftaran dan dipakai untuk tautan verifikasi di email.
- `BASE_DOMAIN`, `RESEND_API_KEY`, `MAIL_FROM`, `TURNSTILE_SECRET_KEY`, `RESERVED_SLUGS`: `docs/OPERATIONS.md` bagian 5.

## Perintah

Semua lewat Docker, dari akar repo.

```bash
make test-landing

# Sekali pada clone baru (dan setelah dependensi berubah): volume node_modules halaman depan masih kosong.
# `make .env` membuat .env dari .env.example bila belum ada.
make .env
docker compose --profile tools run --rm tools pnpm install --prefer-offline

# Dev server di http://localhost:5174; /api diteruskan ke VITE_API_PROXY (bawaan di bawah: service api).
docker compose --profile tools run --rm -p 5174:5174 -e VITE_API_PROXY=http://api:8080 \
  -e VITE_BASE_DOMAIN=localhost tools pnpm --filter landing dev --host 0.0.0.0 --port 5174

# Build produksi ke apps/landing/dist
docker compose --profile tools run --rm -e VITE_BASE_DOMAIN=example.org tools pnpm --filter landing build
```

Volume `node_modules` halaman depan dibuat dari image perkakas: setelah memperbarui repo, jalankan
`make tools-image` sekali bila `pnpm install` ditolak karena izin.

## Memasang di Cloudflare

Workers Builds (repo tersambung), atau jalankan perintah yang sama di CI sendiri:

| Setelan | Nilai |
|---|---|
| Root directory | akar repo (workspace pnpm) |
| Build command | `pnpm --filter landing build` |
| Deploy command | `npx wrangler deploy --config apps/landing/wrangler.jsonc` |
| Variabel build | `VITE_*` di atas, `NODE_VERSION=22` |

Nama Worker di dashboard harus sama dengan `name` di `wrangler.jsonc`.

### Routing: `/api/*` ke aplikasi, sisanya ke Worker

**Pilih host yang belum pernah dipakai dokumen.** Host halaman depan tidak boleh host yang sudah tercetak di QR
dokumen terbit (tautan `/verifikasi/<kode>`), mis. host aplikasi lama dari masa satu domain: tautan itu akan jatuh
ke Worker. Rute tanpa Worker untuk `/verifikasi/*` tidak cukup, karena `/assets/*` milik halaman aplikasi tetap
mengenai Worker.

Contoh host `daftar.example.org`:

1. Rekaman DNS **ber-proxy** untuk host itu menuju Cloudflare Tunnel aplikasi (wildcard `*.example.org` sudah
   cukup), dan aturan tunnel meneruskan host itu ke aplikasi.
2. Rute Workers `daftar.example.org/*` ke Worker ini.
3. Rute Workers `daftar.example.org/api/*` dengan Worker **None**.

Menurut [dokumentasi Workers Routes](https://developers.cloudflare.com/workers/configuration/routing/routes/),
pola paling spesifik menang dan rute tanpa Worker membatalkan pola yang lebih umum, sehingga `/api/*` diteruskan ke
origin (tunnel). Jangan memakai
[Custom Domain](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/): semua jalur
diarahkan ke Worker.

Aktifkan juga **Always Use HTTPS** (SSL/TLS > Edge Certificates) di zona: formulir daftar mengirim kata sandi,
jadi halaman depan tidak boleh dilayani lewat HTTP.

Setelah dipasang, periksa `https://<host>/api/v1/health`: jawabannya harus JSON dari aplikasi, bukan halaman HTML.
Alamat `*.workers.dev` tidak bisa dipakai mendaftar (tidak ada `/api` di sana).
