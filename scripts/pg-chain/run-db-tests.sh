#!/usr/bin/env bash
# Runs every supabase/tests/*.sql behaviour/probe file against a THROWAWAY Postgres built from the repo's full migration chain
# plus scripts/pg-chain/shim.sql (Supabase roles/auth/storage stand-ins). Each test gets a fresh copy of the migrated template database.
# A test passes when psql exits 0 and prints no line starting with FAIL. NEVER point this at a real database: it creates and drops its own cluster.
# Usage: scripts/pg-chain/run-db-tests.sh [test-name-substring ...]    (env: W=work dir, PORT=5445)
set -uo pipefail
REPO="$(cd "$(dirname "$0")/../.." && pwd)"
BIN=$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1); [ -z "$BIN" ] && { echo "postgres binaries not found"; exit 2; }
W=${W:-/tmp/pgdbtests}; PORT=${PORT:-5445}
AS="bash -c"; [ "$(id -u)" = 0 ] && AS="su pgtest -s /bin/bash -c"   # initdb refuses to run as root; CI runs unprivileged
run() { $AS "$1"; }
rm -rf "$W"; mkdir -p "$W"; [ "$(id -u)" = 0 ] && { chown pgtest "$W"; chmod a+rx "$W"; }
cp "$REPO"/scripts/pg-chain/shim.sql "$W/shim.sql"; mkdir "$W/m" "$W/t"; cp "$REPO"/supabase/migrations/*.sql "$W/m/"; cp "$REPO"/supabase/tests/*.sql "$REPO"/scripts/pg-chain/db-probe-*.sql "$W/t/"
[ "$(id -u)" = 0 ] && chown -R pgtest "$W" && chmod -R a+rX "$W"
run "$BIN/initdb -D $W/d -U postgres --auth=trust >/dev/null"
run "$BIN/pg_ctl -D $W/d -o '-k /tmp -p $PORT -c listen_addresses=' -l $W/log -w start >/dev/null"
trap 'run "$BIN/pg_ctl -D $W/d -m immediate stop >/dev/null" || true' EXIT
P="$BIN/psql -h /tmp -p $PORT -U postgres -q"
run "$P postgres -c 'create database tpl'" >/dev/null
run "$P -v ON_ERROR_STOP=1 -c \"alter database tpl set search_path to public, extensions\" tpl" >/dev/null
run "$P -v ON_ERROR_STOP=1 -f $W/shim.sql tpl" >/dev/null 2>"$W/err" || { echo "shim failed"; head "$W/err"; exit 2; }
for f in $(ls "$W/m"); do run "$P -v ON_ERROR_STOP=1 -f $W/m/$f tpl" >/dev/null 2>"$W/err" || { echo "migration $f failed"; head -5 "$W/err"; exit 2; }; done
echo "== chain applied: $(ls $W/m | wc -l) migrations"
pass=0; fail=0; stale=0; failed=()
STALE=$(grep -v "^#" "$REPO/scripts/pg-chain/stale-db-tests.txt" 2>/dev/null | awk '{print $1}')
for t in $(ls "$W/t"); do
  n=${t%.sql}; if [ "$#" -gt 0 ]; then ok=0; for a in "$@"; do [[ "$n" == *"$a"* ]] && ok=1; done; [ $ok = 0 ] && continue; fi
  if echo "$STALE" | grep -qx "$n"; then echo "STALE $n (known out of date, see stale-db-tests.txt; not counted)"; stale=$((stale+1)); continue; fi
  run "$P postgres -c 'drop database if exists t1' -c 'create database t1 template tpl'" >/dev/null 2>&1
  run "$P -v after_0054=1 -f $W/t/$t t1 > $W/out.$n 2>&1"; rc=$?
  if [ $rc -eq 0 ] && ! grep -qE '^(psql:.*)?FAIL|ERROR:  .*FAIL' "$W/out.$n"; then echo "PASS $n"; pass=$((pass+1)); else echo "FAIL $n (exit $rc)"; grep -E 'FAIL|ERROR' "$W/out.$n" | head -3 | sed 's/^/     /'; fail=$((fail+1)); failed+=("$n"); fi
done
echo "== $pass passed, $fail failed, $stale stale (listed in stale-db-tests.txt)"; [ $fail -eq 0 ]
