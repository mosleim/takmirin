#!/usr/bin/env sh
# oapi-codegen per tag -> apps/api/internal/modules/<tag>/api/api.gen.go (idempoten).
# Dijalankan di dalam image tools (butuh yq + oapi-codegen).
set -eu
cd "$(dirname "$0")/.."
SPEC=packages/openapi/openapi.yaml
MODS=apps/api/internal/modules
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

# tag yang benar-benar punya operasi
USED="$(yq -r '.paths[][].tags[]' "$SPEC" | sort -u)"

for tag in $USED; do
  mkdir -p "$MODS/$tag/api"
  cat > "$TMP/$tag.yaml" <<CFG
package: api
generate:
  chi-server: true
  models: true
output-options:
  include-tags: [$tag]
output: $MODS/$tag/api/api.gen.go
CFG
  oapi-codegen -config "$TMP/$tag.yaml" "$SPEC"
  echo "generated: $tag"
done

# hapus keluaran tag yang sudah tidak ada operasinya
for f in "$MODS"/*/api/api.gen.go; do
  [ -e "$f" ] || continue
  tag="$(basename "$(dirname "$(dirname "$f")")")"
  case " $(echo $USED) " in
    *" $tag "*) ;;
    *) rm -f "$f"; rmdir "$(dirname "$f")" 2>/dev/null || true; echo "removed: $tag" ;;
  esac
done
