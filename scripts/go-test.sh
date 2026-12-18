#!/usr/bin/env sh
# go test ./... -race -count=1 di apps/api. Bila ThreadSanitizer tidak jalan di host/kernel
# (mis. arm64 dengan VMA 39-bit) -race dilewati dengan peringatan, bukan gagal.
set -eu
cd "$(dirname "$0")/../apps/api"
probe="$(mktemp -d)"
printf 'package main\nfunc main() {}\n' > "$probe/m.go"
if (cd "$probe" && go run -race m.go >/dev/null 2>&1); then
  race="-race"
else
  echo "PERINGATAN: -race tidak didukung di mesin ini; menjalankan tanpa -race"
  race=""
fi
rm -rf "$probe"
# shellcheck disable=SC2086
exec go test ./... $race -count=1 "$@"
