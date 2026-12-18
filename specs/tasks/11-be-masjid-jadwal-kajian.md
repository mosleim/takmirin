---
id: 11-be
executor: sonnet
butuh: [04, 05-core, 06-be]
status: TODO
selesai:
---
# 11-be — MASJID: JADWAL, KAJIAN, NOTIFIKASI, WORKER, PUSH — backend + hooks

**Eksekutor:** Sonnet 5.5 (Claude Code) · **Butuh:** 04, 05-core, 06-be (semua `DONE`) · **Referensi:** `specs/00-OVERVIEW.md`, `apps/api/internal/platform/README.md`, tugas 03 (masjid_schedules, masjid_schedule_changes, masjid_kajian, masjid_kajian_materials, notifications, push_subscriptions), tugas 02 (tag `schedule`, `kajian`, `notifications`). **Dipakai oleh:** `12-be` (worker & push)

## Cara kerja (single-shot)
Baca `CLAUDE.md`, `specs/00-OVERVIEW.md`, `specs/tasks/README.md` (protokol), lalu file ini. Pastikan semua "Butuh" berstatus `DONE` (`make tasks`); bila tidak, berhenti dan laporkan. Kerjakan semuanya dalam satu sesi tanpa bertanya balik: bila ada yang ambigu pilih opsi paling konservatif dan catat di "Laporan akhir". Selesai hanya bila semua kriteria penerimaan lulus; ubah `status` di front-matter menjadi `DONE` (atau `PARTIAL` + daftar yang gagal) dan isi "Laporan akhir".

## Kepemilikan
Backend: `apps/api/internal/modules/{schedule,kajian,notifications}/**` (kecuali `api/api.gen.go`), `apps/api/internal/platform/{worker,push}/**`, `packages/db/queries/{schedule,kajian,notifications}.sql`, tambahan di `apps/api/cmd/server/main.go` hanya untuk menjalankan worker.
Web (non-visual): `apps/web/src/hooks/{useSchedules,useKajian,useNotifications,usePushSubscription,usePublicMasjid}.ts` (+ tes). Boleh menyesuaikan `apps/web/src/sw.ts` hanya bila handler push dari `05-core` perlu penyesuaian (catat).

Jangan mengubah path di luar daftar ini. Bila bug nyata di path milik tugas lain menghalangi, perbaiki seminimal mungkin dan catat di "Laporan akhir".

## Backend

### platform/worker
`worker.Register(Job{Name, Every time.Duration, Run func(ctx, now) error})` dan `worker.Start(ctx, deps)`: satu goroutine ticker per job; sebelum menjalankan job ambil `pg_try_advisory_lock(hashtext(job.Name))` pada koneksi khusus (lepas setelah selesai) sehingga hanya satu instance api yang menjalankannya; panic ditangkap & di-log; tiap eksekusi dicatat log (durasi/error). Dapat dimatikan dengan env `WORKER_ENABLED=false` (test memanggil `Run` langsung).

### platform/push
`push.Send(ctx, sub, payload)` memakai `webpush-go` dengan VAPID dari env (bila kosong: buat pasangan kunci sekali saat start di dev dan log peringatan; produksi wajib). `notify.OnCreate` hook (dari 04) → untuk setiap notifikasi baru kirim push ke seluruh `push_subscriptions` aktif user tersebut dalam goroutine terbatas (timeout 5 dtk); status 404/410 dari push service → soft delete langganan. Payload `{title, body, url}` (kompatibel dengan `sw.ts` 05).

### notifications
`listNotifications` (pagination, `unread_only`, urut terbaru), `markNotificationRead`, `markAllNotificationsRead`, `getPushPublicKey`, `subscribePush` (upsert per `endpoint`), `unsubscribePush`. Hanya milik user sendiri.

### schedule (`x-module: masjid`)
- Slot jadwal: `{starts_at, ends_at, kind, prayer, member_id | assignee_name, topic?, notes}`. Validasi: `ends_at > starts_at`; salah satu petugas terisi; `member_id` harus anggota aktif org.
- **Cegah bentrok** (dalam transaksi + `pg_advisory_xact_lock(hashtext(org_id||tanggal_lokal))`): (a) slot `(starts_at, kind, prayer)` sudah terisi → 409 `SCHEDULE_CONFLICT` (`detail` menyebut petugas yang sudah ada); (b) `member_id` sama punya jadwal lain dengan `prayer` **berbeda** yang rentang waktunya beririsan → 409 `SCHEDULE_CONFLICT`. Imam+khatib orang yang sama pada `prayer` yang sama diperbolehkan. `409` menyertakan `errors[]` dengan `conflict_schedule_id`.
- `swapScheduleAssignee`: ganti petugas dengan alasan; validasi bentrok yang sama untuk petugas baru; tulis `masjid_schedule_changes`, reset `h1_notified_at=null` bila jadwal belum lewat; notifikasi ke petugas lama ("Jadwal Anda dialihkan") dan baru; audit `swap`.
- `listSchedules` (`from,to` wajib maks 62 hari, `kind`, `member_id`), `getScheduleRecap?month=YYYY-MM` (zona org): per anggota/petugas jumlah imam, khatib, total, plus jumlah slot kosong **tidak** dihitung. `getPublicSchedules?month` (tanpa kontak; petugas luar tampil `assignee_name`).
- **Job H-1** (`Every: 15m`): untuk tiap org dengan modul `masjid` aktif, bila jam lokal ≥ 16:00: jadwal `scheduled` yang mulai **besok (tanggal lokal)** dengan `h1_notified_at is null`, petugas anggota yang punya akun user aktif → `notify.Create` ("Besok: Imam Dzuhur — 12.00", `link=/jadwal`), isi `h1_notified_at`. Idempoten (uji menjalankan job dua kali).

### kajian (`x-module: masjid`)
CRUD kajian (`title, speaker_name, category, starts_at, ends_at?, location, description`, status; filter `from,to,status,q`), `uploadKajianPoster` (gambar ≤ 3 MB → resize maks 1280 px; `purpose=poster`, `is_public=true` agar tampil di halaman publik), materi `addKajianMaterial` (pdf/jpg/png/pptx ≤ 20 MB, maks 20, judul wajib; materi **tidak** publik) & `removeKajianMaterial`, `setKajianAttendance` (`attendance_count ≥ 0`, hanya boleh bila `starts_at ≤ sekarang`, menandai status `done`). `getPublicKajian` (mendatang + 20 terakhir selesai, tanpa materi; poster via `getPublicFile`).

## Hooks web (bagian non-visual dari fitur ini; milik tugas ini, bukan tugas `-ui`)
- File: `useSchedules`, `useKajian`, `useNotifications`, `usePushSubscription`, `usePublicMasjid`.
- `useNotifications({unread_only})`: dipakai lonceng `TopBar` dengan `refetchInterval` 60 dtk & `refetchOnWindowFocus`.
- `usePushSubscription` (tanpa context): status izin notifikasi (`unsupported|denied|default|granted`), `ios-needs-install` bila iOS Safari belum dipasang ke Layar Utama; `enable()` → `Notification.requestPermission()` → `pushManager.subscribe({applicationServerKey: <getPushPublicKey>})` → `subscribePush`; `disable()` → `unsubscribePush`. Tes dengan mock `PushManager`.
- `usePublicMasjid`: jadwal & kajian publik (`getPublicSchedules`, `getPublicKajian`) untuk halaman publik dan `PublicHomeWidgets`.

Aturan hook: tiap hook membungkus hook Orval dari `@/lib/api-generated` (hanya `src/hooks/*` yang boleh mengimpornya), menambah invalidasi kunci query terkait, toast sukses/gagal (`ApiError.detail`) bila mutasi, dan penamaan domain. Tanpa context/store global. Setiap hook punya tes Vitest + MSW (handler dari tipe Orval): kunci query, invalidasi setelah mutasi, penerjemahan parameter, jalur galat. Tugas `-ui` memakai hook ini apa adanya.

## Kriteria penerimaan
1. `make test-api`: bentrok (a) dan (b) terdeteksi dan kasus imam+khatib sama pada prayer sama lolos; dua request paralel membuat slot yang sama → tepat satu sukses (uji 20 paralel); swap menulis riwayat & notifikasi; job H-1 membuat notifikasi tepat sekali (jalankan 2×; uji batas jam 15:59/16:00 dengan jam palsu `now` yang disuntikkan); modul OFF → 404 `MODULE_DISABLED` untuk semua operasi `schedule`/`kajian` & publiknya; absensi sebelum acara → 409; RBAC per role; isolasi org; zona waktu: jadwal 23:30 WIB dihitung tanggal lokal yang benar pada rekap & H-1; worker advisory lock (dua instance → satu eksekusi); push: 410 menghapus langganan (server push palsu); `TestRoutesMatchSpec` tidak lagi mengecualikan `schedule`, `kajian`, `notifications`.
2. `make test-web`: tes hook (MSW), `usePushSubscription` dengan mock `PushManager` (semua status), polling `useNotifications`.
3. `make verify` (tanpa e2e) hijau.
4. Catatan keterbatasan push di iOS ditulis di Laporan akhir (`14-qa` memindahkannya ke `docs/OPERATIONS.md`).

## Laporan akhir (diisi agent saat selesai)

- Status akhir: <!-- DONE | PARTIAL; samakan dengan front-matter -->
- Tanggal:
- Bukti (perintah → ringkasan hasil; satu baris per kriteria penerimaan):
- Deviasi / keputusan konservatif yang diambil:
- Perubahan di luar Kepemilikan (file, alasan):
- Yang gagal / belum selesai (wajib bila PARTIAL):
