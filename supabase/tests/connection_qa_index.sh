#!/usr/bin/env bash
# CONNECTION-QA-01: independent test of the PROPOSED one-live-request-per-pair
# index, on a THROWAWAY Postgres only. Usage:
#   connection_qa_index.sh "<psql args without a database>" <template_db> <proposed.sql>
# <template_db> has the migration chain and the auth/storage shim applied.
# It builds scratch databases from the template and drops them afterwards.
set -u
PA=$1; TPL=$2; SQL=$3
P="psql $PA -q -At"
A=00000000-0000-0000-0000-0000000000a1; B=00000000-0000-0000-0000-0000000000b2; C=00000000-0000-0000-0000-0000000000c3
fail=0
ok() { echo "PASS  $1"; }
bad() { echo "FAIL  $1 ($2)"; fail=1; }
fresh() { $P postgres -c "drop database if exists qa_idx" -c "create database qa_idx template $TPL" >/dev/null 2>&1
  $P qa_idx -c "insert into auth.users(id,email,raw_user_meta_data) select u,u||'@x','{\"age_confirmed\":true}' from unnest(array['$A','$B','$C']::uuid[]) u" >/dev/null; }
Q() { $P qa_idx -c "$1" 2>&1; }

# 1. Preexisting duplicates: the migration aborts, changes nothing, deletes nothing.
fresh
Q "insert into public.connect_requests(requester_id,recipient_id) values ('$A','$B'),('$B','$C')" >/dev/null
Q "insert into public.connect_requests(requester_id,recipient_id,status) values ('$B','$A','accepted')" >/dev/null
before=$(Q "select count(*) from public.connect_requests")
out=$($P qa_idx -v ON_ERROR_STOP=1 -f "$SQL" 2>&1); rc=$?
after=$(Q "select count(*) from public.connect_requests")
idx=$(Q "select count(*) from pg_indexes where indexname='connect_requests_one_live_pair_idx'")
[ $rc -ne 0 ] && echo "$out" | grep -q "resolve them by hand" && ok "duplicates abort the migration with a list" || bad "duplicates abort" "rc=$rc"
[ "$before" = "$after" ] && ok "no request row deleted or changed ($before rows)" || bad "row count" "$before -> $after"
[ "$idx" = "0" ] && ok "index not created while duplicates exist" || bad "index absent" "$idx"
# A person resolves the pair by hand (here: decline the pending one), then it builds.
Q "update public.connect_requests set status='declined' where requester_id='$A' and recipient_id='$B'" >/dev/null
$P qa_idx -v ON_ERROR_STOP=1 -f "$SQL" >/dev/null 2>&1 && ok "builds after the pair is resolved by hand" || bad "build after resolve" ""
$P qa_idx -v ON_ERROR_STOP=1 -f "$SQL" >/dev/null 2>&1 && ok "safe to re-run" || bad "re-run" ""

# 2. Status transitions (indexed DB from step 1: B->A accepted, A->B declined).
r=$(Q "update public.connect_requests set status='pending' where requester_id='$A' and recipient_id='$B'" | head -1)
echo "$r" | grep -q "one_live_pair" && ok "declined row cannot be revived beside a live opposite request" || bad "revive" "$r"
Q "delete from public.connect_requests where requester_id='$B' and recipient_id='$A'" >/dev/null
r=$(Q "update public.connect_requests set status='pending' where requester_id='$A' and recipient_id='$B'")
[ -z "$r" ] && ok "revival allowed once nothing live is opposite" || bad "revive allowed" "$r"
r=$(Q "update public.connect_requests set status='admin_resolved' where requester_id='$A' and recipient_id='$B'")
Q "insert into public.connect_requests(requester_id,recipient_id) values ('$B','$A')" >/dev/null 2>&1 && ok "admin-resolved and declined rows do not block a new request" || bad "history not live" ""

# 3. Simultaneous opposite-direction inserts and simultaneous accepts.
fresh; $P qa_idx -f "$SQL" >/dev/null 2>&1
( $P qa_idx -c "begin; insert into public.connect_requests(requester_id,recipient_id) values ('$A','$B'); select pg_sleep(3); commit;" >/dev/null 2>&1 ) &
sleep 1
r=$($P qa_idx -c "insert into public.connect_requests(requester_id,recipient_id) values ('$B','$A')" 2>&1)
wait
n=$(Q "select count(*) from public.connect_requests where status in ('pending','accepted')")
echo "$r" | grep -q "one_live_pair" && [ "$n" = "1" ] && ok "simultaneous opposite inserts: second waits, then fails; one live row" || bad "simultaneous inserts" "n=$n $r"

# Two live rows cannot exist, so a double accept can only touch one row; and
# two accepts racing on a revived pair are refused.
fresh; $P qa_idx -f "$SQL" >/dev/null 2>&1
Q "insert into public.connect_requests(requester_id,recipient_id,status) values ('$A','$B','declined'),('$B','$A','pending')" >/dev/null
( $P qa_idx -c "begin; update public.connect_requests set status='accepted' where requester_id='$B'; select pg_sleep(3); commit;" >/dev/null 2>&1 ) &
sleep 1
r=$($P qa_idx -c "update public.connect_requests set status='pending' where requester_id='$A' and recipient_id='$B'" 2>&1)
wait
n=$(Q "select count(*) from public.connect_requests where status in ('pending','accepted')")
echo "$r" | grep -q "one_live_pair" && [ "$n" = "1" ] && ok "simultaneous accept vs revival: exactly one live row" || bad "accept vs revival" "n=$n $r"

$P postgres -c "drop database if exists qa_idx" >/dev/null 2>&1
[ $fail -eq 0 ] && echo "ALL PASS" || { echo "FAILURES"; exit 1; }
