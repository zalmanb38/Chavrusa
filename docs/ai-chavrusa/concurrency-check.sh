#!/bin/sh
# Spending-ceiling concurrency check against a THROWAWAY Postgres (never production).
# Expects a database with auth.users, roles anon/authenticated/service_role and
# supabase/migrations/0065_ai_chavrusa.sql applied. Usage: PSQL="psql -h /tmp/pgd -p 5441 -U postgres" sh concurrency-check.sh
# 40 members call ai_chavrusa_reserve at once, 1000 micro-USD each, cap 10000:
# exactly 10 must be granted and the ledger total must equal the cap.
P="${PSQL:-psql} -q -t -A postgres"
$P -c "delete from ai_chavrusa_usage" -c "delete from auth.users" -c "insert into auth.users select gen_random_uuid() from generate_series(1,40)" -c "insert into ai_chavrusa_consent select id from auth.users"
for id in $($P -c "select id from auth.users"); do
  ( $P -c "set role service_role" -c "select ai_chavrusa_reserve('$id',1000,10,30,10000)" > "/tmp/ai_conc_$id.txt" 2>&1 ) &
done
wait
granted=$(cat /tmp/ai_conc_*.txt | grep -c '"id"'); rm -f /tmp/ai_conc_*.txt
total=$($P -c "select coalesce(sum(cost_micros),0) from ai_chavrusa_usage")
echo "granted=$granted total=$total"
[ "$granted" = 10 ] && [ "$total" = 10000 ] && echo "CONCURRENCY CHECK PASSED" || { echo "CONCURRENCY CHECK FAILED"; exit 1; }
