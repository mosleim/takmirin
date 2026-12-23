#!/usr/bin/env sh
# Lint kontrak OpenAPI (aturan 02 §8). Pakai: scripts/check-spec.sh [path-spec]
# Butuh yq + jq (image tools). Exit 1 bila ada pelanggaran.
# EXPECTED_OPS = jumlah operasi final; naikkan bila kontrak menambah endpoint (dan catat di tugas).
set -eu
cd "$(dirname "$0")/.."
SPEC="${1:-packages/openapi/openapi.yaml}"
EXPECTED_OPS="${EXPECTED_OPS:-161}"

PERMS="users:manage org:read org:write structure:read structure:write members:read members:write members:import letters_in:read letters_in:write letters_in:dispose letters_out:read letters_out:write letters_out:review letters_out:void documents:read documents:write documents:sign audit:read pages:write schedule:read schedule:write kajian:read kajian:write kas:read kas:write kas:report donors:read donors:write"
TAGS="health auth users organization files structure members lettersin documents audit lettersout site schedule kajian notifications kas donors dashboard signup platform"
MASJID="schedule kajian kas donors"

yq -o=json '.' "$SPEC" > "${TMPDIR:-/tmp}/spec.$$.json"
trap 'rm -f "${TMPDIR:-/tmp}/spec.$$.json"' EXIT

out="$(jq -r --arg perms "$PERMS" --arg tags "$TAGS" --arg masjid "$MASJID" --argjson expected "$EXPECTED_OPS" '
  . as $root
  | ($perms | split(" ")) as $P | ($tags | split(" ")) as $T | ($masjid | split(" ")) as $M
  | [ .paths | to_entries[] | .key as $path | .value | to_entries[]
      | select(.key | IN("get","put","post","patch","delete"))
      | {path: $path, method: (.key | ascii_upcase), op: .value} ] as $ops
  | def id: "\(.method) \(.path)";
    def target($op): ($op.responses["200"] // $op.responses["201"] // null);
    def schema_of($r): ($r.content["application/json"].schema // null);
    def resolve($s): if ($s | type) == "object" and ($s | has("$ref")) then $root.components.schemas[($s["$ref"] | split("/") | last)] else $s end;
    ($ops | length) as $n
  | (if $n != $expected then "jumlah operasi \($n) != \($expected)" else empty end),
    ($ops[] | select(.op.operationId == null) | "\(id): tanpa operationId"),
    ($ops[] | select((.op.tags | length) != 1) | "\(id): harus tepat satu tag"),
    ($ops[] | select(.op["x-permission"] == null) | "\(id): tanpa x-permission"),
    ($ops | map(.op.operationId) | map(select(. != null)) | group_by(.) | .[] | select(length > 1) | "operationId duplikat: \(.[0])"),
    ($ops[] | select(.op["x-permission"] != null and ((.op["x-permission"]) as $x | (["public","authenticated"] + $P) | index($x) | not)) | "\(id): x-permission tidak dikenal: \(.op["x-permission"])"),
    ($ops[] | select(.op.tags != null and (.op.tags[0] as $t | ($T | index($t)) == null)) | "\(id): tag tidak ada di daftar: \(.op.tags[0])"),
    ($ops[] | select(.op.tags != null and (.op.tags[0] as $t | ($M | index($t)) != null) and .op["x-module"] != "masjid") | "\(id): operasi masjid tanpa x-module: masjid"),
    ($ops[] | select(.op["x-permission"] != "public" and .op["x-permission"] != null and (.op.responses["401"] == null)) | "\(id): operasi non-publik tanpa respons 401"),
    ($ops[] | select(.path | startswith("/public/")) | select(.op["x-permission"] != "public") | "\(id): path /public/ harus x-permission: public"),
    ($ops[] | select(.op["x-permission"] == "public" and ((.op.security // null) != [])) | "\(id): operasi publik harus security: []"),
    ($ops[] | . as $o | target($o.op) as $r | select($r != null) | resolve(schema_of($r)) as $s
        | select($s != null and (($s.properties.data.type // "") == "array") and ($s.properties.meta == null)) | "\(id): list tanpa meta")
' "${TMPDIR:-/tmp}/spec.$$.json")"

if [ -n "$out" ]; then
  echo "$out" | sed 's/^/PELANGGARAN spec: /'
  exit 1
fi
echo "check-spec: ok ($(jq '[.paths[][] | select(type=="object" and has("operationId"))] | length' "${TMPDIR:-/tmp}/spec.$$.json") operasi)"
