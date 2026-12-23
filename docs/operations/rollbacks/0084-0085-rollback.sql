-- Rollback for 0084 (push_subscriptions) and 0085 (channel_bindings). Needs Zalman's approval.
-- Data loss: every push device and channel binding is deleted (members re-link). Consent evidence in
-- channel_binding_events is also deleted: export it first if a lawyer needs it.
begin;
drop function if exists public.find_active_binding(text, text);
drop function if exists public.verify_channel_binding(uuid, text, text);
drop function if exists public.unlink_channel_binding(uuid, uuid, text);
drop function if exists public.purge_channel_binding_events(int);
drop function if exists public.request_binding_code(uuid, text, text, text, text);
drop table if exists public.channel_binding_events;
drop table if exists public.channel_bindings;
drop function if exists public.limit_pending_bindings();
drop function if exists public.register_push_device(uuid, text, text, text, text, text, text);
drop function if exists public.purge_push_subscriptions(int, int);
drop table if exists public.push_subscriptions;
drop function if exists public.limit_push_subscriptions();
commit;
