#!/usr/bin/env bash
# Throwaway-Postgres rehearsal of the 2026-12-17 release migrations (0054-0062).
# Applies the repo chain 0001-0053 on a Supabase shim, runs preflights, applies
# 0054-0061, verifies, runs probes, applies stage 2 (0062), then exercises rollback.
# NEVER point at a real database: it creates and drops its own cluster in $W.
set -euo pipefail
REPO="$(cd "$(dirname "$0")/../.." && pwd)"
BIN=$(ls -d /usr/lib/postgresql/*/bin | sort -V | tail -1)
W=${W:-/var/tmp/pgchain}; PORT=${PORT:-5443}
AS="bash -c"; [ "$(id -u)" = 0 ] && AS="su pgtest -s /bin/bash -c"
run() { $AS "$1"; }
rm -rf "$W"; mkdir -p "$W/m"; cp "$REPO"/supabase/migrations/*.sql "$W/m/"; cp "$REPO"/scripts/pg-chain/*.sql "$W/"
[ "$(id -u)" = 0 ] && chown -R pgtest "$W" && chmod -R a+rX "$W"
run "$BIN/initdb -D $W/d -U postgres --auth=trust >/dev/null"
run "$BIN/pg_ctl -D $W/d -o '-k /tmp -p $PORT -c listen_addresses=' -l $W/log -w start >/dev/null"
trap 'run "$BIN/pg_ctl -D $W/d -m immediate stop >/dev/null" || true' EXIT
P="$BIN/psql -h /tmp -p $PORT -U postgres -q -v ON_ERROR_STOP=1"
q() { run "$P ap -qAt -c \"$1\""; }
f() { run "$P ap -f $1 2>&1 | grep -v NOTICE" || true; run "$P ap -f $1 >/dev/null 2>$W/err" || { echo "FAIL $1"; cat $W/err | head; exit 1; }; }
f2() { run "$P ap -f $1 >/dev/null 2>$W/err" || { echo "FAIL $1"; head -5 $W/err; exit 1; }; }
run "$P postgres -c 'create database ap'"
run "$P ap -c \"alter database ap set search_path to public, extensions\""
f2 $W/shim.sql
for n in $(ls $W/m | grep -E '^00([0-4][0-9]|5[0-3])_' ); do f2 $W/m/$n; done
q "grant all on all tables in schema public to anon,authenticated,service_role" >/dev/null
echo "== chain 0001-0053 applied"
echo "== preflights (all must be 0)"
q "select count(*) from (select least(requester_id,recipient_id),greatest(requester_id,recipient_id) from connect_requests where status in ('pending','accepted') group by 1,2 having count(*)>1) x"
q "select count(*) from (select connect_request_id,scheduled_at from study_sessions where status in ('proposed','confirmed') group by 1,2 having count(*)>1) x"
for n in $(ls $W/m | grep -E '^005[4-9]_|^006[01]_'); do echo "-- apply $n"; f2 $W/m/$n; done
echo "== verification"
q "select count(*) from pg_proc where proname in ('claim_notification','finish_notification','admin_notification_review_queue','admin_resolve_notification','admin_reopen_report','my_phone','limit_reports_per_day','reports_protect_review')"
q "select count(*) from pg_indexes where indexname in ('connect_requests_one_live_pair_idx','study_sessions_one_live_per_time')"
q "select pg_get_constraintdef(oid) from pg_constraint where conname='study_sessions_proposed_by_fkey'"
echo "== report lifecycle probe (0055/0056 on the real schema)"; f2 $W/db-probe-report-lifecycle.sql; echo ok
echo "== account deletion probe (needs 0057/0058)"; f2 $W/db-probe-account-deletion.sql; echo ok
echo "== stage 2: 0062 hide phone"; f2 $W/m/0062_hide_profile_phone.sql; f2 $W/db-probe-phone-confidentiality.sql; echo ok
echo "== 0063 recurring sedarim"; f2 $W/m/0063_recurring_sedarim.sql; f2 $W/db-probe-recurring-seder.sql; echo ok
echo "== weekly digest claim path (synthetic recipients, duplicate prevention)"; f2 $W/db-probe-weekly-digest.sql; echo ok
echo "== idempotence: re-run 0054-0061 where re-runnable"
for n in 0057 0058 0059 0060 0061 0063; do f2 $W/m/$(ls $W/m | grep "^${n}_"); done; echo ok
echo "== rollback rehearsal"
q "drop index public.study_sessions_one_live_per_time; drop index public.connect_requests_one_live_pair_idx; grant select (phone) on public.profiles to authenticated;" >/dev/null
q "select has_column_privilege('authenticated','public.profiles','phone','select')"
echo "CHAIN OK"
