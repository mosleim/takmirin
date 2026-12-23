#!/usr/bin/env bash
# Uji asap image tunggal + Postgres (compose prod). Pemakaian: scripts/smoke-image.sh [image:tag]   (default takmirin:local)
# Hanya butuh docker (curl dijalankan dalam kontainer). Membuat env sementara dengan rahasia acak; tidak memakai rahasia asli.
set -euo pipefail
cd "$(dirname "$0")/.."
IMG="${1:-takmirin:local}"
CURL_IMG=curlimages/curl:8.11.1
export TAKMIRIN_IMAGE="${IMG%:*}" TAKMIRIN_TAG="${IMG##*:}"
PROJECT=takmirin-smoke
ENVF="$(mktemp)"; export ENV_FILE="$ENVF"
rnd() { head -c "$1" /dev/urandom | od -An -vtx1 | tr -d ' \n'; }
PGPASS="$(rnd 12)"
sed -e "s/GANTI-sandi-db-kuat/$PGPASS/g" -e "s/GANTI-hasil-openssl-rand-hex-32/$(rnd 32)/" \
    -e "s/GANTI-kunci-publik-vapid/$(rnd 40)/" -e "s/GANTI-kunci-privat-vapid/$(rnd 24)/" \
    -e "s#^TRUSTED_PROXY=.*#TRUSTED_PROXY=172.16.0.0/12#" docs/samples/env.prod.example > "$ENVF"
DC=(docker compose -p "$PROJECT" -f docker-compose.prod.yml)
down() { "${DC[@]}" down -v --remove-orphans >/dev/null 2>&1 || true; }
trap 'down; rm -f "$ENVF"' EXIT
down

fail=0
ok() { echo "  ok   $1"; }
bad() { echo "  GAGAL $1"; fail=1; }
check() { local d="$1"; shift; if "$@" >/dev/null 2>&1; then ok "$d"; else bad "$d"; fi; }

echo "== menaikkan app + postgres dari $IMG"
"${DC[@]}" up -d --wait --wait-timeout 120
NET="${PROJECT}_default"
c() { docker run --rm --network "$NET" "$CURL_IMG" -s "$@"; }
BASE=http://app:8080
VER="$(docker inspect --format '{{ index .Config.Labels "org.opencontainers.image.version" }}' "$IMG")"

has()  { if grep -qiE -- "$2" <<<"$3"; then ok "$1"; else bad "$1"; fi; }  # has "desk" "regex" "teks"
hasnt(){ if grep -qiE -- "$2" <<<"$3"; then bad "$1"; else ok "$1"; fi; }
hdr() { c -i -o /dev/null -D - "$BASE$1" | tr -d '\r'; }                    # hanya header respons GET

echo "== aplikasi & migrasi"
H="$(c "$BASE/api/v1/health")"; echo "  $H"
has "health db ok" '"db":"ok"' "$H"
has "health version = label image ($VER)" "\"version\":\"$VER\"" "$H"
ORGS="$("${DC[@]}" exec -T db sh -c 'psql -U "$POSTGRES_USER" "$POSTGRES_DB" -tAc "select count(*) from organizations"' | tr -d '[:space:]')"
[ "$ORGS" = 0 ] && ok "migrasi diterapkan (tabel organizations ada, kosong)" || bad "migrasi: organizations=$ORGS"

echo "== web statis & SPA fallback"
L="$(hdr /login)"
has "/login 200" '^HTTP/[0-9.]+ 200' "$L"
has "/login html" '^content-type: text/html' "$L"
has "/login no-cache" '^cache-control: no-cache' "$L"
has "/sw.js no-cache" '^cache-control: no-cache' "$(hdr /sw.js)"
M="$(hdr /manifest.webmanifest)"
has "/manifest.webmanifest no-cache" '^cache-control: no-cache' "$M"
has "/manifest.webmanifest tipe manifest" '^content-type: application/manifest\+json' "$M"
has "/offline.html no-cache" '^cache-control: no-cache' "$(hdr /offline.html)"
ASSET="$(c "$BASE/" | grep -o '/assets/[^"]*\.js' | head -1)"
has "$ASSET immutable" '^cache-control: public, max-age=31536000, immutable' "$(hdr "$ASSET")"
has "/p/<slug> fallback SPA (200 + index.html)" '<div id="root"' "$(c "$BASE/p/organisasi")"
hasnt "/assets/ tanpa listing direktori" 'index of' "$(c "$BASE/assets/")"
has "/assets/hilang.js = 404" '^HTTP/[0-9.]+ 404' "$(hdr /assets/hilang.js)"
A="$(hdr /api/v1/tidak-ada)"
has "/api tak dikenal = 404" '^HTTP/[0-9.]+ 404' "$A"
has "/api tak dikenal = JSON (bukan index.html)" '^content-type: application/(problem\+)?json' "$A"

echo "== image"
[ "$("${DC[@]}" exec -T app id -u | tr -d '\r')" = 10001 ] && ok "proses non-root (uid 10001)" || bad "bukan non-root"
if "${DC[@]}" exec -T app sh -c 'command -v seed' >/dev/null 2>&1; then bad "biner seed ada di image"; else ok "biner seed tidak ada"; fi
check "chromium dapat mencetak PDF" "${DC[@]}" exec -T app sh -c 'chromium --headless --no-sandbox --disable-gpu --print-to-pdf=/tmp/t.pdf about:blank && test -s /tmp/t.pdf'
check "subcommand healthcheck" "${DC[@]}" exec -T app server healthcheck
STATUS="$(docker inspect --format '{{.State.Health.Status}}' "$("${DC[@]}" ps -q app)")"
[ "$STATUS" = healthy ] && ok "HEALTHCHECK = healthy" || bad "HEALTHCHECK = $STATUS"

echo "== bootstrap admin pertama"
PW="$(rnd 10)"
bs() { "${DC[@]}" run --rm -T -e BOOTSTRAP_ORG_NAME="Organisasi Uji" -e BOOTSTRAP_ADMIN_EMAIL=admin@smoke.test -e BOOTSTRAP_ADMIN_PASSWORD="$PW" app bootstrap; }
OUT1="$(bs 2>&1)"; has "bootstrap membuat super_admin" 'bootstrap selesai' "$OUT1"
hasnt "log bootstrap tidak memuat sandi" "$PW" "$OUT1"
has "bootstrap kedua no-op" 'bootstrap dilewati' "$(bs 2>&1)"
SA="$("${DC[@]}" exec -T db sh -c 'psql -U "$POSTGRES_USER" "$POSTGRES_DB" -tAc "select count(*) from users where role = '"'"'super_admin'"'"'"' | tr -d '[:space:]')"
[ "$SA" = 1 ] && ok "tepat 1 super_admin" || bad "super_admin=$SA"
LOGIN="$(c -X POST -H 'Content-Type: application/json' -d "{\"email\":\"admin@smoke.test\",\"password\":\"$PW\"}" -o /dev/null -w '%{http_code}' "$BASE/api/v1/auth/login")"
[ "$LOGIN" = 200 ] && ok "login admin hasil bootstrap = 200" || bad "login = $LOGIN"

echo "== mode banyak domain (BASE_DOMAIN)"
down
printf '\nBASE_DOMAIN=induk.test\nDEFAULT_ORG_SLUG=org-a\n' >> "$ENVF"
"${DC[@]}" up -d --wait --wait-timeout 120
has "health tanpa host khusus = 200" '^HTTP/[0-9.]+ 200' "$(hdr /api/v1/health)"
has "bootstrap org-a" 'bootstrap selesai' "$(bs 2>&1)"
site() { c -H "Host: $1" "$BASE/api/v1/public/default-site"; }
has "org-a.induk.test -> org-a" '"org_slug":"org-a"' "$(site org-a.induk.test)"
has "lain.induk.test = ORG_NOT_FOUND" 'ORG_NOT_FOUND' "$(site lain.induk.test)"
has "server org list memuat org-a" 'org-a' "$("${DC[@]}" run --rm -T app org list 2>&1)"

[ $fail = 0 ] && echo "SMOKE: SEMUA LULUS" || { echo "SMOKE: ADA YANG GAGAL"; "${DC[@]}" logs --tail=40 app; exit 1; }
