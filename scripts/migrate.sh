#!/usr/bin/env sh
# Pemakaian: scripts/migrate.sh <NAMA_VAR_URL> <perintah migrate...>   (di image tools)
# Contoh:    scripts/migrate.sh DATABASE_URL up
# golang-migrate gagal bila folder migrasi kosong; di sini dilewati dengan pesan.
set -eu
cd "$(dirname "$0")/.."
var="$1"; shift
eval "url=\${$var:-}"
[ -n "$url" ] || { echo "env $var kosong"; exit 1; }
if ! ls packages/db/migrations/*.up.sql >/dev/null 2>&1; then
  echo "migrate: belum ada berkas migrasi (diisi tugas 03)"; exit 0
fi
exec migrate -path packages/db/migrations -database "$url" "$@"
