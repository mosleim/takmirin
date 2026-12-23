# Kontrak API (`openapi.yaml`)

Satu-satunya sumber kebenaran API (OpenAPI 3.0.3, 160 operasi). Kode server (`apps/api/internal/modules/<tag>/api`) dan hook web (`apps/web/src/lib/api-generated`) dihasilkan darinya; jangan diedit tangan.

## Menambah endpoint
1. Tambahkan operasi di `paths` pada path yang sesuai. Wajib: `operationId` (camelCase, unik), tepat satu `tags` (daftar tag di overview §4), `x-permission` (`public` | `authenticated` | salah satu dari 29 permission), `summary` (Indonesia). Modul masjid (`schedule, kajian, kas, donors`) wajib `x-module: masjid`. Operasi publik: `security: []` dan path berawalan `/public/`.
2. Respons: sukses `{data}` (list `{data, meta}`) lewat pembungkus `<Nama>Response` / `<Nama>ListResponse`; error lewat `$ref: '#/components/responses/<Unauthorized|Forbidden|NotFound|Conflict|ValidationError|...>'` (`application/problem+json`). Operasi non-publik wajib punya `401`.
3. Request body: `additionalProperties: false`, `maxLength`/`minimum`/`pattern` untuk validasi; semua `id` `format: uuid`; enum sebagai schema bernama.
4. Jumlah operasi berubah: ubah `EXPECTED_OPS` di `scripts/check-spec.sh` (default 160) dan catat di tugas yang bersangkutan.
5. Jalankan `make spec-lint spec-check generate`, lalu commit hasil generate.
