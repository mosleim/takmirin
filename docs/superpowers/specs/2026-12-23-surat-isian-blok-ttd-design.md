# Surat keluar: isian khusus, blok tata letak, penandatangan otomatis

Tanggal: 2026-12-23. Status: disetujui 2026-12-23.

## Maksud

Membuat surat dari template cukup dengan mengisi formulir. Pemakai tidak perlu
mengedit titik-titik di isi surat, merapikan tata letak, atau mengetik nama
pengurus.

## Di luar cakupan

- Gambar tanda tangan digital di badan surat (tetap di Lembar Pengesahan).
- Kertas F4, kop per template, format nomor per template, penerima/lampiran
  bawaan, contoh template bawaan.
- Mengubah template yang sudah ada secara otomatis.

## Pendekatan yang dipertimbangkan

| Bagian | Dipilih | Tidak dipilih, dan alasannya |
|---|---|---|
| Isian | Daftar isian didefinisikan di template | Deteksi otomatis dari `{{nama}}`: tanpa jenis tanggal/jam dan tanda wajib |
| Tata letak | Blok siap sisip berupa tabel nyata | Placeholder blok yang dirender server: tidak bisa diedit dan tidak terlihat di editor |
| Penandatangan | Nama dari jabatan di struktur takmir | Dari penandatangan digital: perlu akun tertaut ke anggota |

## 1. Isian khusus

Di form template ada daftar isian, paling banyak 20. Tiap isian punya:

- label (1 sampai 80 huruf), misalnya "Acara";
- jenis: teks, teks panjang, tanggal, atau jam;
- wajib atau tidak;
- kunci `[a-z0-9_]{1,40}`, dibuat dari label, unik per template, tidak berubah
  saat label diganti.

Di isi surat ditulis `{{isian.acara}}`. Tombol "Sisipkan" menyediakannya.

Cetakan: tanggal menjadi "Jumat, 25 Desember 2026" (nama hari ikut), jam menjadi
"19.30", teks panjang mempertahankan baris baru. Semua nilai di-escape.

Saat surat dibuat, **definisi isian disalin ke surat** bersama nilainya. Perubahan
atau penghapusan template tidak mengubah surat yang sudah ada. Mengganti template
pada draf menyalin definisi baru; nilai dengan kunci yang sama dipertahankan.

Draf boleh belum lengkap. Isian wajib diperiksa saat surat diajukan. Di pratinjau,
isian yang kosong tampil sebagai "……".

Data: `letter_templates.fields` (jsonb), `letters_out.fields` dan
`letters_out.field_values` (jsonb). Migrasi 000014.

## 2. Blok tata letak

Tombol "Sisipkan blok" di editor:

| Blok | Isi |
|---|---|
| Kepala surat | Kiri: Nomor, Lampiran, Perihal. Kanan: tanggal dan "Kepada Yth." |
| Baris label | Tiga kolom: label, ":", isi |
| Tabel tanpa garis | Dua kolom bebas |
| Tanda tangan | 1, 2, atau 3 kolom (lihat bagian 3) |

Blok adalah tabel biasa dengan atribut `data-layout` (`kepala`, `baris`, `polos`,
`ttd`). Hanya atribut itu, dengan empat nilai itu, yang ditambahkan ke daftar
izin sanitizer. Lebar kolom ditentukan CSS per jenis blok. Tabel tanpa atribut
tetap bergaris seperti sekarang. Editor menampilkan garis putus-putus sebagai
bantuan; PDF tidak bergaris.

Kepala surat memuat `{{nomor}}`, sehingga kepala otomatis yang lama tidak
ditambahkan lagi.

## 3. Penandatangan otomatis

Menyisipkan blok tanda tangan: pilih jabatan untuk tiap kolom dari daftar jabatan
periode aktif. Editor mengisi teks jabatan (boleh diubah, misalnya "Ketua DKM"),
tiga baris kosong untuk tanda tangan basah, dan `{{nama:Ketua}}`.

`{{nama:Jabatan}}` diganti nama pemegang jabatan itu di periode aktif:

- jabatan dicocokkan tanpa membedakan huruf besar/kecil;
- bila lebih dari satu pemegang, dipakai urutan pertama di struktur;
- pemegang boleh anggota atau nama luar;
- bila jabatan tidak ada atau kosong, pratinjau menulis "(Ketua: belum terisi)",
  dan pengajuan serta persetujuan ditolak dengan menyebut jabatannya.

PDF resmi dibuat dan disimpan saat surat disetujui, sehingga pergantian pengurus
tidak mengubah surat lama. Orang yang namanya dicetak tidak perlu punya akun.

Nama tercetak bisa berbeda dari akun yang menyetujui secara digital. Itu
disengaja: pilihan penandatangan digital di form surat tidak berubah.

## Perbaikan yang ikut

Draf yang template-nya sudah dihapus saat ini gagal disimpan, karena form
mengirim `template_id` di setiap simpan. Server akan menerima `template_id` yang
tidak berubah.

## Batasan

- Kontrak di `packages/openapi/openapi.yaml`, lalu `make generate`.
- UI Indonesia, lebar 360px tanpa gulir horizontal.
- Setiap tulis diaudit; setiap query difilter `org_id`.
- Branch `feat/surat-isian-blok`, ditumpuk di atas `feat/multi-domain`, dibuat
  setelah multi-domain selesai.

## Diserahkan ke pembuat

Bentuk kontrol daftar isian, ikon dan letak tombol sisip, lebar kolom tiap blok,
dan teks pesan galat.
