#!/usr/bin/env bash
# Memeriksa teks PDF artefak e2e (e2e/artifacts/pdf/*.pdf) dengan pdftotext (image tools). Tiap <nama>.expect.txt
# berisi satu string per baris yang wajib ada pada teks PDF; baris berawalan "!" = wajib TIDAK ada.
set -uo pipefail
cd "$(dirname "$0")/artifacts/pdf" 2>/dev/null || { echo "check-pdfs: tidak ada artefak PDF"; exit 1; }
fail=0; n=0
for pdf in *.pdf; do
  [ -e "$pdf" ] || { echo "check-pdfs: tidak ada PDF"; exit 1; }
  n=$((n+1))
  text=$(pdftotext -layout "$pdf" - 2>/dev/null | tr -s ' \n' ' ')
  [ -n "$text" ] || { echo "GAGAL $pdf: teks kosong"; fail=1; continue; }
  exp="${pdf%.pdf}.expect.txt"
  [ -f "$exp" ] || continue
  while IFS= read -r want; do
    [ -n "$want" ] || continue
    if [ "${want:0:1}" = "!" ]; then
      w="${want:1}"; if printf '%s' "$text" | grep -qF -- "$w"; then echo "GAGAL $pdf: memuat \"$w\" (seharusnya tidak)"; fail=1; fi
    else
      if ! printf '%s' "$text" | grep -qF -- "$want"; then echo "GAGAL $pdf: tidak memuat \"$want\""; fail=1; fi
    fi
  done < "$exp"
done
[ $fail -eq 0 ] && echo "check-pdfs: $n PDF ok"
exit $fail
