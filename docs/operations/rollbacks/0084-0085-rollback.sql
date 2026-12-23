-- Rollback for 0084 (push_subscriptions) and 0085 (channel_bindings). Needs Zalman's approval.
-- Data loss: every push device and channel binding is deleted (members re-link). Consent evidence in
-- channel_binding_events is also deleted: export it first if a lawyer needs it.
begin;
drop table if exists public.channel_binding_events;
drop table if exists public.channel_bindings;
drop function if exists public.limit_pending_bindings();
drop table if exists public.push_subscriptions;
drop function if exists public.limit_push_subscriptions();
commit;
