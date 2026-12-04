-- Four nameless cards for the signed-out Browse wall.
--
-- The wall could only ever show counts, so its preview was a grid of
-- subjects — which is the same grid the homepage already carries. This
-- gives a visitor the shape of a real Browse row instead: what somebody
-- learns, roughly where they are, and when they are free, with nothing
-- on the card that names them.
--
-- What is deliberately NOT returned, and why:
--
--   id, name, username, photo   nothing that identifies or lets a row be
--                               followed back to a person.
--   neighborhood                the one piece of the address that, with
--                               a subject beside it, is a name to
--                               anybody local. City and region are
--                               returned: they are what a signed-in
--                               Browse or Suggested row already shows,
--                               and Zalman's call (3 Dec) was that a
--                               country on its own tells a visitor
--                               nothing worth reading.
--   availability, blurb         free text. People write their shul, their
--                               seder and their phone number in these,
--                               and no amount of coarsening fixes that.
--   age_range                   narrow enough to single somebody out in a
--                               small pool, and not what a visitor is
--                               deciding on.
--
-- Languages are returned. They are the one field here that is close to
-- uniform across the community — almost every row says the same two
-- things — so they carry nearly no information about who a row is, and
-- the card the preview imitates has a Language box on it.
--
-- The population is exactly the one a signed-in visitor sees on Browse:
-- active, looking, named, not suspended. Somebody who switched
-- themselves off Browse is off this too.
--
-- The order is random per call, so no row is "the first member" and
-- repeat visits don't build a stable list. `limit` is capped in the
-- function rather than trusted from the caller.
--
-- Safe to re-run.

-- `session_length` is declared text because that is what the column is:
-- `save_profile` writes it as `coalesce(p_profile->>'session_length',
-- '')`, so a member who left it blank has an empty string rather than a
-- null. Declaring it integer here is what the first version of this file
-- did, and Postgres type-checks a SQL-bodied function at creation, so it
-- could not be created at all (42P13). Casting in the body would be worse
-- than wrong: `''::integer` raises, so the function would create and then
-- fail on the first blank profile. The page reads the text and decides.
--
-- The returned columns changed on 3 Dec (city and region added), and
-- Postgres will not replace a function whose OUT columns differ, so the
-- old one is dropped first. Harmless where it does not exist.
drop function if exists public.browse_preview_cards(integer);

create function public.browse_preview_cards(wanted integer default 4)
returns table (
  topics text[],
  level text,
  city text,
  region text,
  country text,
  preference text,
  frequency text,
  time_of_day text,
  session_length text,
  languages text[],
  study_languages text[]
)
language sql
stable
security definer
set search_path = public
as $$
  select p.topics, p.level, p.city, p.region, p.country, p.preference, p.frequency,
         p.time_of_day, p.session_length, p.languages, p.study_languages
  from public.profiles p
  where p.is_active
    and p.is_looking
    and p.name <> ''
    and not p.suspended
  order by random()
  limit least(greatest(coalesce(wanted, 4), 1), 8)
$$;

grant execute on function public.browse_preview_cards(integer) to anon, authenticated;
