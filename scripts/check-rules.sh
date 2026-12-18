#!/usr/bin/env bash
# Aturan keras otomatis (00-OVERVIEW §6, CLAUDE.md). Exit 1 bila ada pelanggaran.
# Dijalankan di image tools oleh `make check` (butuh bash, grep, find, perl).
set -uo pipefail
cd "$(dirname "$0")/.."

fail=0
violation() { echo "PELANGGARAN [$1] $2"; fail=1; }

WEB=apps/web/src
# berkas web non-test (test boleh memakai fetch)
web_files() { find "$WEB" -type f \( -name '*.ts' -o -name '*.tsx' \) ! -name '*.test.ts' ! -name '*.test.tsx' ! -path "$WEB/test/*" 2>/dev/null; }

# 1. fetch/XMLHttpRequest/axios hanya di api-mutator.ts
while IFS= read -r f; do
  [ "$f" = "$WEB/lib/api-mutator.ts" ] && continue
  if out=$(grep -nE '(^|[^A-Za-z0-9_$])(fetch\(|XMLHttpRequest|axios)' "$f"); then
    while IFS= read -r l; do violation 1 "$f:$l  -> fetch/XMLHttpRequest/axios hanya boleh di src/lib/api-mutator.ts"; done <<<"$out"
  fi
done < <(web_files)

# 2. library state terlarang & createContext (semua berkas di src, termasuk test; daftar putih kosong)
while IFS= read -r f; do
  if out=$(grep -nE "from[[:space:]]+['\"](zustand|redux|@reduxjs/toolkit|react-redux|jotai|recoil|mobx|mobx-react)(['\"/])|require\(['\"](zustand|redux|@reduxjs/toolkit|jotai|recoil|mobx)['\"]\)|createContext" "$f"); then
    while IFS= read -r l; do violation 2 "$f:$l  -> library state / createContext dilarang (OVERVIEW §6)"; done <<<"$out"
  fi
done < <(find "$WEB" -type f \( -name '*.ts' -o -name '*.tsx' \) ! -path "$WEB/lib/api-generated/*" 2>/dev/null)

# 3. impor api-generated hanya dari src/hooks/** dan src/lib/**
while IFS= read -r f; do
  case "$f" in "$WEB"/hooks/*|"$WEB"/lib/*) continue ;; esac
  if out=$(grep -nE "['\"](@/lib/api-generated|(\.\./)+lib/api-generated|\./api-generated)" "$f"); then
    while IFS= read -r l; do violation 3 "$f:$l  -> impor api-generated hanya dari src/hooks/** atau src/lib/**"; done <<<"$out"
  fi
done < <(find "$WEB" -type f \( -name '*.ts' -o -name '*.tsx' \) 2>/dev/null)

# 4. route chi hanya lewat paket api hasil generate
MODS=apps/api/internal/modules
if [ -d "$MODS" ]; then
  while IFS= read -r f; do
    case "$f" in */api/api.gen.go) continue ;; esac
    if out=$(grep -nE '\b(r|router|mux|rt|mx)\.(Get|Post|Put|Patch|Delete|Handle|HandleFunc|Method|MethodFunc|Mount|Route)\(|\bhttp\.Handle(Func)?\(' "$f"); then
      while IFS= read -r l; do violation 4 "$f:$l  -> rute harus lewat api.HandlerWithOptions (paket hasil generate)"; done <<<"$out"
    fi
  done < <(find "$MODS" -type f -name '*.go' ! -name '*_test.go')
fi

# 5. query sqlc wajib memuat org_id (kecuali tabel organizations / anotasi rules:allow-no-org)
shopt -s nullglob
for f in packages/db/queries/*.sql; do
  perl -0777 -e '
    my ($file) = @ARGV; open(my $h, "<", $file) or die; local $/; my $s = <$h>; close $h;
    my $bad = 0;
    for my $stmt (split /;/, $s) {
      next unless $stmt =~ /\S/;
      next if $stmt =~ /rules:allow-no-org/;
      (my $code = $stmt) =~ s/--[^\n]*//g;
      my @tables;
      while ($code =~ /\b(?:FROM|JOIN|UPDATE|INSERT\s+INTO)\s+(?:ONLY\s+)?("?[a-zA-Z_][a-zA-Z0-9_.]*"?)/gi) {
        my $t = lc $1; my $pre = substr($code, 0, $-[0]);
        next if $pre =~ /(DISTINCT|FOR|ON)\s*$/i;            # IS DISTINCT FROM, FOR UPDATE, ON UPDATE
        next if $t =~ /^(skip|nowait|of|locked|set|share|no)$/;
        push @tables, $t;
      }
      next unless grep { $_ ne "organizations" } @tables;
      next if $code =~ /\borg_id\b/i;
      my ($name) = $stmt =~ /--\s*name:\s*(\w+)/;
      print "PELANGGARAN [5] $file: statement " . ($name // "(tanpa nama)") . " tidak memuat org_id (tambahkan filter org_id atau komentar `-- rules:allow-no-org <alasan>`)\n"; $bad = 1;
    }
    exit($bad);
  ' "$f" || fail=1
done

# 6. CREATE TABLE wajib org_id & deleted_at
NODEL=" $(tr -s '[:space:]' ' ' < scripts/rules-no-deleted-at.txt 2>/dev/null) "
for f in packages/db/migrations/*.up.sql; do
  perl -0777 -e '
    my ($file, $nodel) = @ARGV; open(my $h, "<", $file) or die; local $/; my $s = <$h>; close $h;
    $s =~ s/--[^\n]*//g;
    my $bad = 0;
    while ($s =~ /CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?(?:public\.)?"?([a-zA-Z_][a-zA-Z0-9_]*)"?\s*\(/gi) {
      my $name = lc $1; my $start = pos($s); my $depth = 1; my $i = $start;
      while ($i < length($s) && $depth > 0) { my $c = substr($s, $i, 1); $depth++ if $c eq "("; $depth-- if $c eq ")"; $i++; }
      my $body = substr($s, $start, $i - $start - 1);
      if ($name ne "organizations" && $body !~ /\borg_id\b/i) { print "PELANGGARAN [6] $file: tabel $name tanpa kolom org_id\n"; $bad = 1; }
      if ($nodel !~ / \Q$name\E / && $body !~ /\bdeleted_at\b/i) { print "PELANGGARAN [6] $file: tabel $name tanpa kolom deleted_at (atau daftarkan di scripts/rules-no-deleted-at.txt)\n"; $bad = 1; }
    }
    exit($bad);
  ' "$f" "$NODEL" || fail=1
done

if [ "$fail" = 0 ]; then echo "check-rules: ok"; else echo "check-rules: GAGAL"; fi
exit "$fail"
