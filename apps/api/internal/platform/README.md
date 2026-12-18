# Platform — cara pakai untuk modul domain

Rujukan wajib agent 06–12. Contoh lengkap yang dikompilasi: `internal/platform/example_module.go` (`//go:build example`; `go vet -tags example ./internal/platform/`).

**Alur modul:** `handler` (decode body hasil generate, `auth.FromContext`, `httpx.OK/Created/List/NoContent/Fail`) → `service` (aturan bisnis, `d.Tx`) → `repository` (sqlc; setiap query memuat `org_id`). Rute hanya lewat `api.HandlerWithOptions` di `module.go`. Otorisasi (`x-permission`, `x-module`) sudah dilakukan middleware global; modul cukup cek tingkat objek.

## Identitas
`c, _ := auth.FromContext(r.Context())` → `c.UserID`, `c.OrgID`, `c.Role`. Selalu filter query dengan `c.OrgID`. Endpoint `public` tidak punya claims; org ditentukan dari slug dan modul diperiksa handler sendiri (`d.Modules.Enabled`).

## Transaksi + audit
```go
err := d.Tx(ctx, func(tx pgx.Tx, q *db.Queries) error {
    row, err := q.CreateThing(ctx, ...)
    if err != nil { return err }
    return audit.Record(ctx, tx, audit.Entry{Action: audit.Create, EntityType: "thing", EntityID: row.ID,
        Summary: "Membuat thing", Changes: audit.Diff(old, row)})
})
```
Setiap tulis WAJIB memanggil `audit.Record` dalam tx yang sama. Jangan menaruh rahasia di `Changes`.

## Error
Kembalikan `*httpx.AppError` (`httpx.NotFound/Conflict/Validation/InvalidState/Forbidden/...`); `httpx.Fail` memetakan juga `pgx.ErrNoRows`→404 dan unique-violation→409; sisanya 500 tanpa bocor detail.

## Penomoran surat (`seq`)
Di dalam tx yang sama dengan render/penyimpanan: `n, _ := seq.Next(ctx, tx, orgID, seq.ScopeKey(scope,"letters_out",code), seq.PeriodKey(reset, t))` lalu `seq.FormatNumber(format, n, seq.NumberCtx{Code, OrgShort, Date})`. Rollback = nomor tidak terpakai.

## PDF (`pdf`)
`d.PDF.HTMLToPDF(ctx, pdf.LetterLayout(org, kopLines, logo, sanitize.HTML(body)), pdf.Options{PageSize:"A4"})`; `pdf.Merge`, `pdf.QRPNG`, `pdf.Watermark`. Maks 2 render bersamaan, timeout 20 dtk. HTML dari klien wajib lewat `sanitize.HTML`.

## Berkas (`files.Service`)
`files.NewService(d)`: `Upload` (klien: validasi izin/ukuran/tipe-dari-isi per purpose), `Save(ctx, tx, q, SaveInput)` (berkas buatan sistem: `letter_pdf`, `document_signed`, `receipt`), `Open`, `OpenPublic`. Tabel aturan per purpose ada di `modules/files/rules.go` (izin tulis/baca, mime, ukuran); purpose baru → tambah di sana. URL: `files.URL(f)`.

## Notifikasi (`notify`)
`notify.Create(ctx, tx, notify.Notification{OrgID, UserID, Type, Title, Body, Link})` di tx pemanggil. Push dipasang 11 lewat `notify.OnCreate`.

## Modul opsional
Operasi ber-`x-module: masjid` otomatis 404 `MODULE_DISABLED` saat mati. `d.Modules.Enabled(ctx, orgID, "masjid")` untuk cek manual; `Invalidate(orgID)` setelah mengubah flag.

## Tes (`testutil`)
Tes memakai paket eksternal (`package x_test`, hindari siklus impor). Tiap `NewTestEnv(t)` membuat skema Postgres terisolasi berisi semua migrasi + org `al-hikmah` (modul masjid ON); aman paralel.
```go
env := testutil.NewTestEnv(t)
c, u := env.LoginAs("sekretaris")          // user + sesi (cookie & CSRF otomatis)
resp := c.POST("/things", map[string]any{"name": "x"})   // path tanpa /api/v1
testutil.AssertProblem(t, c.GET("/things/"+id), 404, "NOT_FOUND")
c.Multipart("POST", "/files", map[string]string{"purpose": "document"}, "a.pdf", "application/pdf", data)
```
Org lain: `env.CreateOrg("org-b")`, `env.CreateUserIn(orgB, "anggota")`. Saat modul selesai, hapus tag-nya dari `pendingTags` di `internal/app/server/server_test.go`; `TestRBACMatrixMatchesWeb` (skip sampai `apps/web/src/lib/permissions.ts` ada) wajib diaktifkan 05-core.

## Dependensi modul yang diizinkan
Aturan umum: modul tidak saling impor. Pengecualian terdaftar:
- `lettersout` (09) → `documents`: hanya `documents.Service` (`NewService(d)`: `CreateForLetterOut`, `Cancel`) dan `documents.RegisterCompletionHook` / `RegisterDeclinedHook` (+ tipe `documents.Document`, `CreateForLetterOutInput`).
- `donors` (12) → `kas`: hanya `kas.Service` (`kas.NewService(d)`: `CreateFromDonation`, `UpdateFromDonation`, `DeleteFromDonation`; menerima `pgx.Tx` pemanggil (+ `kas.DonationCash`, atau `orgID, donationID` untuk Delete), jadi kas dan donasi satu transaksi DB).
- Semua modul → `files` (`files.NewService(d)`: `Save`, `Open`, `URL`) dan `platform/*`.

### Memakai API dokumen dari modul lain
```go
svc := documents.NewService(d)
// dalam d.Tx(ctx, func(tx pgx.Tx, q *db.Queries) error { ... })
doc, err := svc.CreateForLetterOut(ctx, tx, documents.CreateForLetterOutInput{
    OrgID: c.OrgID, CreatedBy: c.UserID, LetterOutID: id, Title: subject, FileID: pdfFile.ID, SignerIDs: signerIDs})
err = svc.Cancel(ctx, tx, doc.ID, "alasan void") // butuh claims di ctx; tidak memanggil hook

// di Register/init modul (sekali):
documents.RegisterCompletionHook(func(ctx context.Context, tx pgx.Tx, doc documents.Document) error {
    // jalan di transaksi penandatangan terakhir; error = seluruh sign dibatalkan
    return markLetterPublished(ctx, tx, doc)
})
documents.RegisterDeclinedHook(func(ctx context.Context, tx pgx.Tx, doc documents.Document) error { return nil })
```
Hook dipanggil hanya untuk `sign` terakhir / `decline` lewat API; `Cancel` tidak memanggil hook. Dokumen hasil `CreateForLetterOut` langsung `signing` + terkunci, `kind=letter_out`.
