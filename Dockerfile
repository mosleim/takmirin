# syntax=docker/dockerfile:1
# Image tunggal Takmirin: API Go + aset web (SPA/PWA) + Chromium untuk PDF. TANPA database: Postgres eksternal (DATABASE_URL).
# Build konteks = root repo.  docker build -t takmirin:local --build-arg VERSION=1.2.3 .
# Multi-arch: stage web & go berjalan di platform build (BUILDPLATFORM) dan melintas-kompilasi ke TARGETARCH.

FROM --platform=$BUILDPLATFORM node:22-bookworm-slim AS web
ARG VITE_DEFAULT_ORG_SLUG=
ENV VITE_DEFAULT_ORG_SLUG=${VITE_DEFAULT_ORG_SLUG}
RUN npm install -g pnpm@9.15.0
WORKDIR /src
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml ./
COPY apps/web/package.json apps/web/
RUN pnpm install --frozen-lockfile
COPY apps/web apps/web
COPY packages/openapi packages/openapi
RUN pnpm --filter web build

FROM --platform=$BUILDPLATFORM golang:1.23-bookworm AS api
ARG TARGETOS TARGETARCH
ARG VERSION=dev
ENV GOTOOLCHAIN=local CGO_ENABLED=0 GOOS=$TARGETOS GOARCH=$TARGETARCH
WORKDIR /src/apps/api
COPY apps/api/go.mod apps/api/go.sum ./
RUN go mod download
COPY apps/api/ ./
# Hanya server (migrate/bootstrap/healthcheck adalah subcommand-nya). Biner seed (akun demo) TIDAK ikut image.
RUN go build -trimpath -ldflags "-s -w -X main.version=${VERSION}" -o /out/server ./cmd/server

FROM debian:bookworm-slim
ARG VERSION=dev
ARG REVISION=unknown
LABEL org.opencontainers.image.title="Takmirin" \
      org.opencontainers.image.description="Manajemen organisasi dan masjid (Go API + React PWA dalam satu image; Postgres eksternal)" \
      org.opencontainers.image.source="https://github.com/mosleim/takmirin" \
      org.opencontainers.image.licenses="AGPL-3.0-only" \
      org.opencontainers.image.version="${VERSION}" \
      org.opencontainers.image.revision="${REVISION}"
RUN apt-get update && apt-get install -y --no-install-recommends \
      chromium fonts-liberation fonts-noto-core ca-certificates tzdata \
    && rm -rf /var/lib/apt/lists/* \
    && useradd -r -u 10001 -m app && mkdir -p /data/storage && chown app /data/storage
COPY --from=api /out/server /usr/local/bin/server
COPY --from=web /src/apps/web/dist /app/web
COPY packages/db/migrations /app/migrations
COPY LICENSE THIRD_PARTY_NOTICES.md /usr/share/doc/takmirin/
USER app
ENV APP_ENV=production CHROME_BIN=/usr/bin/chromium STORAGE_DIR=/data/storage TZ=Asia/Jakarta \
    WEB_DIR=/app/web MIGRATIONS_DIR=/app/migrations HTTP_ADDR=:8080
VOLUME /data/storage
EXPOSE 8080
HEALTHCHECK --interval=15s --timeout=5s --start-period=20s --retries=5 CMD ["server", "healthcheck"]
ENTRYPOINT ["server"]
CMD ["serve"]
