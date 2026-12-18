#!/usr/bin/env sh
# Salin kontrak ke paket spec (di-embed oleh backend).
set -eu
cd "$(dirname "$0")/.."
mkdir -p apps/api/internal/spec
cp packages/openapi/openapi.yaml apps/api/internal/spec/openapi.yaml
echo "spec disalin ke apps/api/internal/spec/openapi.yaml"
