#!/usr/bin/env sh
# Membuat ikon PWA + splash iOS dari apps/web/public/icons/source.svg (sharp-cli, image tools).
# Pakai: docker compose --profile tools run --rm tools scripts/make-icons.sh   (hasil PNG di-commit)
set -eu
cd "$(dirname "$0")/.."
DIR=apps/web/public/icons
SRC=$DIR/source.svg
BG='#0f766e'

png() { # png <ukuran> <keluaran>
  sharp -i "$SRC" -o "$2" -f png --density 300 resize "$1" "$1"
}

png 192 "$DIR/icon-192.png"
png 512 "$DIR/icon-512.png"
png 512 "$DIR/icon-512-maskable.png" # sumber penuh-bleed, glyph di dalam zona aman 80%
png 180 "$DIR/apple-touch-icon.png"

splash() { # splash <lebar> <tinggi>
  w=$1 h=$2
  tb=$(((h - 320) / 2)) lr=$(((w - 320) / 2))
  sharp -i "$SRC" -o "$DIR/splash-${w}x${h}.png" -f png --density 300 resize 320 320 -- extend "$tb" "$tb" "$lr" "$lr" --background "$BG"
}
splash 750 1334   # iPhone SE / 8
splash 1170 2532  # iPhone 12-14
splash 1284 2778  # iPhone Pro Max
echo "make-icons: ok"
