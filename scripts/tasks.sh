#!/usr/bin/env bash
# Status & antrean tugas agent. Sumber kebenaran: front-matter tiap specs/tasks/*.md
# Pemakaian: scripts/tasks.sh [list|next [sonnet|claude-design]|check]
set -euo pipefail
cd "$(dirname "$0")/.."
DIR=specs/tasks
fm() { awk -v k="$2" 'NR==1&&$0!="---"{exit} NR>1&&$0=="---"{exit} index($0,k":")==1{sub(k":[ ]*","");print;exit}' "$1"; }
ids() { for f in "$DIR"/[0-9]*.md; do fm "$f" id; done; }
status_of() { for f in "$DIR"/[0-9]*.md; do [ "$(fm "$f" id)" = "$1" ] && { fm "$f" status; return; }; done; }
deps_of() { fm "$1" butuh | tr -d '[],' ; }
case "${1:-list}" in
  list)
    printf '%-9s %-14s %-9s %s\n' ID EKSEKUTOR STATUS BUTUH
    for f in "$DIR"/[0-9]*.md; do printf '%-9s %-14s %-9s %s\n' "$(fm "$f" id)" "$(fm "$f" executor)" "$(fm "$f" status)" "$(fm "$f" butuh)"; done ;;
  next)
    want="${2:-}"
    for f in "$DIR"/[0-9]*.md; do
      [ "$(fm "$f" status)" = TODO ] || continue
      [ -z "$want" ] || [ "$(fm "$f" executor)" = "$want" ] || continue
      ok=1; for d in $(deps_of "$f"); do [ "$(status_of "$d")" = DONE ] || ok=0; done
      [ $ok = 1 ] && { echo "$f"; exit 0; }
    done; echo "(tidak ada tugas siap)"; exit 1 ;;
  check)
    bad=0; seen=""
    for f in "$DIR"/[0-9]*.md; do
      id=$(fm "$f" id); ex=$(fm "$f" executor); st=$(fm "$f" status)
      [ -n "$id" ] || { echo "$f: id kosong"; bad=1; }
      case "$ex" in sonnet|claude-design) ;; *) echo "$f: executor tidak valid ($ex)"; bad=1;; esac
      case "$st" in TODO|IN_PROGRESS|DONE|PARTIAL) ;; *) echo "$f: status tidak valid ($st)"; bad=1;; esac
      case " $seen " in *" $id "*) echo "$f: id ganda $id"; bad=1;; esac; seen="$seen $id"
    done
    for f in "$DIR"/[0-9]*.md; do for d in $(deps_of "$f"); do
      case " $seen " in *" $d "*) ;; *) echo "$f: butuh id tak dikenal $d"; bad=1;; esac; done; done
    # tugas DONE wajib punya bukti & semua dependensinya DONE
    for f in "$DIR"/[0-9]*.md; do [ "$(fm "$f" status)" = DONE ] || continue
      for d in $(deps_of "$f"); do [ "$(status_of "$d")" = DONE ] || { echo "$f: DONE padahal $d belum DONE"; bad=1; }; done
      awk '/^- Bukti/{f=1; sub(/^- Bukti[^:]*:/,""); if ($0 ~ /[[:alnum:]]/) ok=1; next} f&&/^- /{f=0} f&&/[[:alnum:]]/{ok=1} END{exit !ok}' "$f" || { echo "$f: DONE tanpa bukti"; bad=1; }
    done
    [ $bad = 0 ] && echo "ok: $(echo $seen | wc -w) tugas valid" || exit 1 ;;
  *) echo "pakai: $0 [list|next [executor]|check]"; exit 2 ;;
esac
