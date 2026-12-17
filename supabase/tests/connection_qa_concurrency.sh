#!/usr/bin/env bash
# CONNECTION-QA-01: simultaneous opposite-direction requests, on a THROWAWAY
# Postgres only. Usage: connection_qa_concurrency.sh "<psql args to the DB>"
# e.g.  ./connection_qa_concurrency.sh "-h /tmp -p 5439 -U pg qa_conc"
# Expects the full migration chain, the auth/storage shim and (to see the
# invariant hold) the PROPOSED one-live-request-per-pair index applied.
# Without the index both inserts succeed, which is today's behaviour.
set -u
P="psql $1 -q -At"
A=00000000-0000-0000-0000-0000000000a1; B=00000000-0000-0000-0000-0000000000b2
$P -c "insert into auth.users(id,email,raw_user_meta_data) values ('$A','a@x','{\"age_confirmed\":true}'),('$B','b@x','{\"age_confirmed\":true}')"
# Session 1 inserts A->B and holds its transaction open; session 2 inserts B->A meanwhile.
( $P -c "begin; insert into public.connect_requests(requester_id,recipient_id) values ('$A','$B'); select pg_sleep(3); commit;" >/tmp/conc1.out 2>&1 ) &
sleep 1
$P -c "insert into public.connect_requests(requester_id,recipient_id) values ('$B','$A')" >/tmp/conc2.out 2>&1
wait
echo "session 2: $(tr '\n' ' ' </tmp/conc2.out)"
n=$($P -c "select count(*) from public.connect_requests where status in ('pending','accepted')")
echo "live rows for the pair: $n"
[ "$n" = "1" ] && echo PASS || echo "FAIL (expected 1; the invariant is not applied)"
