# Build konteks = root repo (docker-compose.prod.yml). Bukan distroless: butuh Chromium untuk PDF.
FROM golang:1.23-bookworm AS build
ENV GOTOOLCHAIN=local CGO_ENABLED=0
WORKDIR /src/apps/api
COPY apps/api/go.mod apps/api/go.sum ./
RUN go mod download
COPY apps/api/ ./
ARG VERSION=dev
RUN go build -trimpath -ldflags "-s -w -X main.version=${VERSION}" -o /out/server ./cmd/server \
    && go build -trimpath -ldflags "-s -w" -o /out/seed ./cmd/seed

FROM debian:bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends \
      chromium fonts-liberation fonts-noto-core ca-certificates tzdata \
    && rm -rf /var/lib/apt/lists/* \
    && useradd -r -u 10001 -m app && mkdir -p /data/storage && chown app /data/storage
COPY --from=build /out/server /out/seed /usr/local/bin/
USER app
ENV APP_ENV=production CHROME_BIN=/usr/bin/chromium STORAGE_DIR=/data/storage TZ=Asia/Jakarta
EXPOSE 8080
CMD ["server"]
