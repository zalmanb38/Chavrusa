-- Removes 0080 and every total it holds. Unset ATTRIBUTION_START on the site first.
drop function if exists public.attribution_report();
drop function if exists public.attribution_add_registration(uuid, text, timestamptz);
drop function if exists public.attribution_add_visit(text, text, text);
drop function if exists private.attribution_tidy();
drop table if exists public.attribution_visits, public.attribution_registrations, public.attribution_counted, public.attribution_limit;
