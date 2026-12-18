---
id: 02
executor: sonnet
butuh: [01]
status: DONE
selesai: 2026-12-18
---
# 02 — CONTRACT (openapi.yaml lengkap)

**Eksekutor:** Sonnet 5.5 (Claude Code) · **Butuh:** 01 (semua `DONE`) · **Referensi:** `specs/00-OVERVIEW.md` (§2, §5, §7), nama field dari bagian "Model data" di tugas `03` (`specs/tasks/03-database.md`)

## Cara kerja (single-shot)
Baca `CLAUDE.md`, `specs/00-OVERVIEW.md`, `specs/tasks/README.md` (protokol), lalu file ini. Pastikan semua "Butuh" berstatus `DONE` (`make tasks`); bila tidak, berhenti dan laporkan. Kerjakan semuanya dalam satu sesi tanpa bertanya balik: bila ada yang ambigu pilih opsi paling konservatif dan catat di "Laporan akhir". Selesai hanya bila semua kriteria penerimaan lulus; ubah `status` di front-matter menjadi `DONE` (atau `PARTIAL` + daftar yang gagal) dan isi "Laporan akhir".

## Kepemilikan
`packages/openapi/**`, `scripts/check-spec.sh`, bagian `spec-lint`/`spec-check` di Makefile, `.redocly.yaml`. Setelah selesai: `make generate` (membuat paket `api` untuk tiap tag dan hook Orval; modul stub dari 01 masih boleh kosong — `go build` harus tetap lulus karena modul stub tidak memakai paket `api` sampai agent masing-masing).

Jangan mengubah path di luar daftar ini. Bila bug nyata di path milik tugas lain menghalangi, perbaiki seminimal mungkin dan catat di "Laporan akhir".

## Tujuan
Menghasilkan `packages/openapi/openapi.yaml` yang lengkap dan final untuk **seluruh** produk, sehingga agent 04–13 hanya mengimplementasikan, tidak mendesain ulang API. Kontrak adalah satu-satunya sumber kebenaran.

## Aturan penulisan
1. OpenAPI **3.0.3**, satu file. `servers: [{url: /api/v1}]`. Security global `cookieAuth`; operasi publik `security: []`.
2. Setiap operasi: `operationId` **persis** dari tabel di bawah, satu `tags` (nama tag modul), `x-permission`, `x-module: masjid` bila relevan, `summary` bahasa Indonesia, respons sukses dan respons error (`401`,`403` bila tidak publik, `404` bila ada `{id}`, `409` bila ada aturan status, `422` bila ada body/query, semuanya `application/problem+json` via `$ref` ke `components/responses`).
3. Respons sukses dibungkus `{data: <Schema>}`; list `{data: [<Schema>], meta: Meta}`. Buat schema pembungkus yang dapat dipakai ulang, bukan inline. Respons file: `application/pdf`, `text/csv`, atau `application/octet-stream` dengan `format: binary`.
4. Semua `id` `format: uuid`. Enum didefinisikan sebagai schema bernama. Field nullable ditulis `nullable: true`. `additionalProperties: false` pada request body. Panjang string (`maxLength`), `minimum/maximum`, dan `pattern` wajib untuk validasi (email, tanggal, telepon `^[0-9+][0-9 -]{5,19}$`).
5. Parameter reusable di `components/parameters`: `Page`, `Limit`, `Q`, `Sort`, `IdPath`, `OrgSlug`.
6. Upload memakai `multipart/form-data` dengan properti `file` (`format: binary`) dan field metadata.
7. Request & response schema memakai nama field di `specs/tasks/03-database.md` (snake_case); tambahkan field turunan yang disebut di tabel (mis. `balance_after`, `photo_url`, `positions`). Jangan membocorkan `password_hash`, `storage_key`, `deleted_at`, `token_hash`.
8. `scripts/check-spec.sh` (dijalankan `make spec-check`, memakai `yq`+`jq`) harus gagal bila: ada operasi tanpa `operationId`/`tags`/`x-permission`; `operationId` duplikat; `x-permission` bukan salah satu dari `public`, `authenticated`, atau 29 permission di overview §7; operasi masjid tanpa `x-module: masjid`; tag tidak ada di daftar §4 overview; operasi non-publik tanpa respons 401; list tanpa `meta`; path berawalan `/public/` tanpa `x-permission: public`.
9. Tulis juga `packages/openapi/README.md` singkat (cara menambah endpoint).

## Daftar operasi (FINAL — nama tidak boleh diubah)
Notasi: `perm` = `x-permission`. `—` = publik. `auth` = `authenticated`.

### tag `health`
| Method Path | operationId | perm |
|---|---|---|
| GET /health | getHealth | — |

### tag `auth`
| Method Path | operationId | perm | Catatan |
|---|---|---|---|
| GET /auth/csrf | getCsrf | — | set cookie `csrf_token`, body `{data:{ok:true}}` |
| POST /auth/login | login | — | body `{email,password}` → `{data: Me}`; set cookie |
| POST /auth/refresh | refreshSession | — | cookie refresh; rotasi |
| POST /auth/logout | logout | auth | revoke family; hapus cookie |
| GET /auth/me | getMe | auth | `Me`: user + `permissions[]` + `org{id,name,short_name,slug,logo_url}` + `enabled_modules[]` |
| POST /auth/change-password | changePassword | auth | `{current_password,new_password}` (min 8) |

### tag `users`
| Method Path | operationId | perm |
|---|---|---|
| GET /users | listUsers | users:manage |
| POST /users | createUser | users:manage |
| GET /users/{id} | getUser | users:manage |
| PATCH /users/{id} | updateUser | users:manage |
| DELETE /users/{id} | deleteUser | users:manage |
| POST /users/{id}/reset-password | resetUserPassword | users:manage |
| PATCH /users/me | updateMyProfile | auth |

`createUser`: `email, full_name, role, password, member_id?`. `resetUserPassword` mengembalikan `{data:{temporary_password}}`.

### tag `organization`
| Method Path | operationId | perm |
|---|---|---|
| GET /organization | getOrganization | org:read |
| PATCH /organization | updateOrganization | org:write |
| PUT /organization/logo | uploadOrganizationLogo | org:write |
| GET /organization/settings | getOrganizationSettings | org:read |
| PATCH /organization/settings | updateOrganizationSettings | org:write |
| POST /organization/settings/numbering-preview | previewLetterNumbering | org:write |
| GET /organization/modules | listModules | auth |
| PUT /organization/modules/{key} | setModuleEnabled | org:write |

### tag `files`
| Method Path | operationId | perm |
|---|---|---|
| POST /files | uploadFile | auth (izin per `purpose` dicek handler) |
| GET /files/{id} | downloadFile | auth |
| DELETE /files/{id} | deleteFile | auth |
| GET /public/files/{id} | getPublicFile | — (hanya `is_public`) |

### tag `structure`
| Method Path | operationId | perm |
|---|---|---|
| GET /periods | listPeriods | structure:read |
| POST /periods | createPeriod | structure:write |
| GET /periods/{id} | getPeriod | structure:read |
| PATCH /periods/{id} | updatePeriod | structure:write |
| DELETE /periods/{id} | deletePeriod | structure:write |
| POST /periods/{id}/activate | activatePeriod | structure:write |
| GET /positions | listPositions | structure:read | query `period_id`, `tree` (bool) |
| POST /positions | createPosition | structure:write |
| GET /positions/{id} | getPosition | structure:read |
| PATCH /positions/{id} | updatePosition | structure:write |
| DELETE /positions/{id} | deletePosition | structure:write |
| POST /positions/{id}/assignments | createAssignment | structure:write |
| PATCH /assignments/{id} | updateAssignment | structure:write |
| DELETE /assignments/{id} | deleteAssignment | structure:write |
| GET /org-chart | getOrgChart | structure:read | query `period_id` (default aktif) → pohon jabatan + pemegang |

### tag `members`
| Method Path | operationId | perm |
|---|---|---|
| GET /members | listMembers | members:read |
| POST /members | createMember | members:write |
| GET /members/{id} | getMember | members:read |
| PATCH /members/{id} | updateMember | members:write |
| DELETE /members/{id} | deleteMember | members:write |
| PUT /members/{id}/photo | uploadMemberPhoto | members:write |
| GET /members/import/template | downloadMemberImportTemplate | members:import (`text/csv`) |
| POST /members/import/preview | previewMemberImport | members:import (multipart `file`) |
| POST /members/import/commit | commitMemberImport | members:import (`{import_token}`) |

Schema `Member` dan `MemberLimited` (untuk role anggota) dibedakan; `listMembers`/`getMember` mengembalikan `oneOf` — gunakan `Member` dengan field sensitif opsional dan jelaskan di `description` bahwa server mengosongkannya.

### tag `lettersin`
| Method Path | operationId | perm |
|---|---|---|
| GET /letters-in | listLettersIn | letters_in:read |
| POST /letters-in | createLetterIn | letters_in:write |
| GET /letters-in/{id} | getLetterIn | letters_in:read |
| PATCH /letters-in/{id} | updateLetterIn | letters_in:write |
| DELETE /letters-in/{id} | deleteLetterIn | letters_in:write |
| PATCH /letters-in/{id}/status | setLetterInStatus | letters_in:write |
| POST /letters-in/{id}/attachments | addLetterInAttachment | letters_in:write |
| DELETE /letters-in/{id}/attachments/{file_id} | removeLetterInAttachment | letters_in:write |
| GET /letters-in/{id}/dispositions | listDispositions | letters_in:read |
| POST /letters-in/{id}/dispositions | createDisposition | letters_in:dispose |
| PATCH /dispositions/{id} | updateDispositionStatus | auth (penerima atau `letters_in:dispose`) |
| GET /dispositions/mine | listMyDispositions | auth |

### tag `documents`
| Method Path | operationId | perm |
|---|---|---|
| GET /documents | listDocuments | documents:read (query `scope`: `all`/`awaiting_my_signature`/`signed`) |
| POST /documents | createDocument | documents:write (multipart: `file`,`title`,`category`) |
| GET /documents/{id} | getDocument | documents:read |
| DELETE /documents/{id} | deleteDocument | documents:write (hanya status draft) |
| PUT /documents/{id}/signers | setDocumentSigners | documents:write |
| POST /documents/{id}/start-signing | startDocumentSigning | documents:write |
| POST /documents/{id}/sign | signDocument | documents:sign |
| POST /documents/{id}/decline | declineDocument | documents:sign |
| GET /documents/{id}/file | downloadDocumentFile | documents:read |
| GET /documents/{id}/signed-file | downloadSignedDocumentFile | documents:read |
| GET /documents/{id}/signatures | listDocumentSignatures | documents:read |
| GET /signers/candidates | listSignerCandidates | documents:write |
| PUT /users/me/signature | uploadMySignature | documents:sign |
| GET /users/me/signature | getMySignature | documents:sign |
| GET /public/verify/{code} | verifyDocument | — |

### tag `audit`
| Method Path | operationId | perm | Catatan |
|---|---|---|---|
| GET /audit-logs | listAuditLogs | audit:read | filter `entity_type, entity_id, actor_user_id, action, from, to` |

### tag `lettersout`
| Method Path | operationId | perm |
|---|---|---|
| GET /letter-templates | listLetterTemplates | letters_out:read |
| POST /letter-templates | createLetterTemplate | letters_out:write |
| GET /letter-templates/{id} | getLetterTemplate | letters_out:read |
| PATCH /letter-templates/{id} | updateLetterTemplate | letters_out:write |
| DELETE /letter-templates/{id} | deleteLetterTemplate | letters_out:write |
| GET /letters-out | listLettersOut | letters_out:read |
| POST /letters-out | createLetterOut | letters_out:write |
| GET /letters-out/{id} | getLetterOut | letters_out:read |
| PATCH /letters-out/{id} | updateLetterOut | letters_out:write (hanya `draft`) |
| DELETE /letters-out/{id} | deleteLetterOut | letters_out:write (hanya `draft`) |
| POST /letters-out/{id}/submit | submitLetterOut | letters_out:write (`draft→review`) |
| POST /letters-out/{id}/approve | approveLetterOut | letters_out:review (`review→signing`, alokasi nomor) |
| POST /letters-out/{id}/reject | rejectLetterOut | letters_out:review (`review→draft`, `{note}` wajib) |
| POST /letters-out/{id}/void | voidLetterOut | letters_out:void (`signing→void`, `{reason}` wajib) |
| GET /letters-out/{id}/preview | previewLetterOutPdf | letters_out:read (PDF draf bertanda air) |
| GET /letters-out/{id}/pdf | downloadLetterOutPdf | letters_out:read (PDF bernomor / hasil TTD) |

### tag `site`
| Method Path | operationId | perm |
|---|---|---|
| GET /pages | listPages | pages:write |
| POST /pages | createPage | pages:write |
| GET /pages/{id} | getPage | pages:write |
| PATCH /pages/{id} | updatePage | pages:write |
| DELETE /pages/{id} | deletePage | pages:write |
| GET /public/{orgSlug}/site | getPublicSite | — (profil org, nav, modul aktif, daftar halaman terbit) |
| GET /public/{orgSlug}/pages/{slug} | getPublicPage | — |
| GET /public/{orgSlug}/org-chart | getPublicOrgChart | — (periode aktif; tanpa kontak pribadi) |

### tag `schedule` (`x-module: masjid`)
| Method Path | operationId | perm |
|---|---|---|
| GET /masjid/schedules | listSchedules | schedule:read (query `from,to,kind,member_id`) |
| POST /masjid/schedules | createSchedule | schedule:write |
| GET /masjid/schedules/recap | getScheduleRecap | schedule:read (query `month=YYYY-MM`) |
| GET /masjid/schedules/{id} | getSchedule | schedule:read |
| PATCH /masjid/schedules/{id} | updateSchedule | schedule:write |
| DELETE /masjid/schedules/{id} | deleteSchedule | schedule:write |
| POST /masjid/schedules/{id}/swap | swapScheduleAssignee | schedule:write (`{new_member_id? new_assignee_name?, reason}`) |
| GET /public/{orgSlug}/masjid/schedules | getPublicSchedules | — (query `month`) |

### tag `kajian` (`x-module: masjid`)
| Method Path | operationId | perm |
|---|---|---|
| GET /masjid/kajian | listKajian | kajian:read |
| POST /masjid/kajian | createKajian | kajian:write |
| GET /masjid/kajian/{id} | getKajian | kajian:read |
| PATCH /masjid/kajian/{id} | updateKajian | kajian:write |
| DELETE /masjid/kajian/{id} | deleteKajian | kajian:write |
| PUT /masjid/kajian/{id}/poster | uploadKajianPoster | kajian:write |
| POST /masjid/kajian/{id}/materials | addKajianMaterial | kajian:write |
| DELETE /masjid/kajian/{id}/materials/{file_id} | removeKajianMaterial | kajian:write |
| PUT /masjid/kajian/{id}/attendance | setKajianAttendance | kajian:write (`{attendance_count, attendance_notes?}`) |
| GET /public/{orgSlug}/masjid/kajian | getPublicKajian | — |

### tag `notifications`
| Method Path | operationId | perm |
|---|---|---|
| GET /notifications | listNotifications | auth (query `unread_only`) |
| POST /notifications/{id}/read | markNotificationRead | auth |
| POST /notifications/read-all | markAllNotificationsRead | auth |
| GET /push/public-key | getPushPublicKey | auth |
| POST /push/subscriptions | subscribePush | auth |
| DELETE /push/subscriptions | unsubscribePush | auth (body `{endpoint}`) |

### tag `kas` (`x-module: masjid`)
| Method Path | operationId | perm |
|---|---|---|
| GET /masjid/cash/transactions | listCashTransactions | kas:read (query `from,to,type,category,q`; setiap item punya `balance_after`) |
| POST /masjid/cash/transactions | createCashTransaction | kas:write |
| GET /masjid/cash/transactions/{id} | getCashTransaction | kas:read |
| PATCH /masjid/cash/transactions/{id} | updateCashTransaction | kas:write |
| DELETE /masjid/cash/transactions/{id} | deleteCashTransaction | kas:write |
| GET /masjid/cash/summary | getCashSummary | kas:read (saldo saat ini, total masuk/keluar bulan ini) |
| GET /masjid/cash/reports | getCashReport | kas:report (`period=daily|monthly|ramadan`, `date|month|year`) |
| GET /masjid/cash/reports/pdf | downloadCashReportPdf | kas:report |
| GET /public/{orgSlug}/masjid/cash | getPublicCashReport | — (hanya bila `masjid_cash_public=true`, else 404) |

Enum kategori: masuk `infaq_jumat, donasi, zakat, wakaf, saldo_awal, lainnya`; keluar `operasional, listrik_air, kebersihan, honor, kegiatan, pembangunan, sosial, lainnya`.

### tag `donors` (`x-module: masjid`)
| Method Path | operationId | perm |
|---|---|---|
| GET /masjid/donors | listDonors | donors:read |
| POST /masjid/donors | createDonor | donors:write |
| GET /masjid/donors/{id} | getDonor | donors:read |
| PATCH /masjid/donors/{id} | updateDonor | donors:write |
| DELETE /masjid/donors/{id} | deleteDonor | donors:write |
| GET /masjid/donations | listDonations | donors:read |
| POST /masjid/donations | createDonation | donors:write |
| GET /masjid/donations/{id} | getDonation | donors:read |
| PATCH /masjid/donations/{id} | updateDonation | donors:write |
| DELETE /masjid/donations/{id} | deleteDonation | donors:write |
| POST /masjid/donations/{id}/confirm | confirmDonation | donors:write (`pending→received`) |
| POST /masjid/donations/{id}/cancel | cancelDonation | donors:write |
| GET /masjid/donations/{id}/receipt | downloadDonationReceipt | donors:write (PDF) |
| GET /masjid/donation-plans | listDonationPlans | donors:read |
| POST /masjid/donation-plans | createDonationPlan | donors:write |
| PATCH /masjid/donation-plans/{id} | updateDonationPlan | donors:write |
| DELETE /masjid/donation-plans/{id} | deleteDonationPlan | donors:write |

### tag `dashboard`
| Method Path | operationId | perm | Catatan |
|---|---|---|---|
| GET /dashboard | getDashboard | auth | `DashboardData`: semua blok opsional, server hanya mengisi sesuai permission & modul: `letters_in_new`, `letters_out_pending_review`, `my_pending_signatures`, `my_pending_dispositions`, `upcoming_schedules[]`, `upcoming_kajian[]`, `cash_balance`, `recent_activity[]` |

## Kriteria penerimaan
1. `make spec-lint` dan `make spec-check` hijau; `spec-check` terbukti gagal pada 3 pelanggaran sengaja (operationId duplikat, `x-permission` ngawur, operasi masjid tanpa `x-module`) lalu dibatalkan.
2. Jumlah operasi di spec = **153** (jumlah baris tabel di atas; skrip `spec-check` menghitung dan membandingkan; cantumkan di "Laporan akhir").
3. `make generate` sukses; `make generate-check` hijau setelah commit hasil generate; `go build ./...` dan `pnpm --filter web build` lulus.
4. Hook Orval bernama sesuai `operationId` (contoh `useListMembers`, `useCreateLetterOut`, `useGetCashSummary`) ada di `src/lib/api-generated/<tag>/`.
5. Satu schema contoh per tag diperiksa manual: field mengikuti tugas 03 (`specs/tasks/03-database.md`), tidak ada field rahasia.

## Laporan akhir (diisi agent saat selesai)

- Status akhir: DONE
- Tanggal: 2026-12-18
- Bukti:
  1. `make spec-lint` -> "Your API description is valid"; `make spec-check` -> "check-spec: ok (153 operasi)". Tiga pelanggaran sengaja (salinan di tmp, sudah dihapus) gagal sesuai harapan: operationId duplikat -> "operationId duplikat: getUser"; x-permission ngawur -> "x-permission tidak dikenal: ngawur:perm"; x-module masjid dihapus -> "operasi masjid tanpa x-module: masjid".
  2. Jumlah operasi = 153 (spec-check membandingkan dengan EXPECTED_OPS=153).
  3. `make generate` sukses (18 paket api, hook Orval); `go build ./...` + `go vet ./...` OK; `pnpm --filter web build` (tsc + vite), `lint`, `test` (7 lulus) OK; `make generate-check` hijau setelah commit.
  4. Hook ada di `apps/web/src/lib/api-generated/<tag>/`: mis. `useCreateLetterOut` (lettersout), `useGetCashSummary` (kas), `useListMembers` (members).
  5. Skema contoh per tag mengikuti tugas 03 (snake_case, enum bernama); tidak ada `password_hash`, `storage_key`, `deleted_at`, `token_hash` di spec (grep).
- Deviasi / keputusan konservatif yang diambil:
  - `redocly.yaml`: rule `no-ambiguous-paths` dimatikan (`/public/files/{id}` vs `/public/{orgSlug}/...` memang disengaja).
  - Semua respons array (termasuk `listModules`, `listDocumentSignatures`, `listSignerCandidates`, `getPublicKajian`) memakai `{data, meta}` + param page/limit/q/sort agar seragam dengan aturan "list wajib meta".
  - `Member`: field sensitif opsional; `VerifyResult.valid=false` tetap 200; `refreshSession` mengembalikan `OkResult`; `logout`, `changePassword`, DELETE, `unsubscribePush` -> 204; `subscribePush` -> 201.
  - Bentuk field turunan yang tidak dirinci di tugas (Me, DashboardData blok, CashReport, ScheduleRecap, MemberImportPreview, PublicSite, VerifyResult, dll.) dirancang konservatif; agent modul boleh menyesuaikan lewat perubahan kecil di kontrak.
  - `scripts/check-spec.sh` menerima argumen path spec opsional (dipakai untuk uji negatif) dan env `EXPECTED_OPS`.
- Perubahan di luar Kepemilikan (file, alasan):
  - `apps/api/go.mod`, `apps/api/go.sum`: `go get github.com/oapi-codegen/runtime@v1.1.1` + `go mod tidy` (kode generate membutuhkannya; dicatat di `docs/VERSIONS.md`).
  - `apps/web/src/lib/api-mutator.ts`: tambah `responseType?` opsional di `MutatorConfig` (Orval memancarkannya untuk respons biner; tanpa ini `tsc` gagal).
  - `docs/VERSIONS.md`: satu baris untuk dependensi runtime di atas.
- Yang gagal / belum selesai (wajib bila PARTIAL): -
