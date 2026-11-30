-- An off switch for the emails about somebody's own requests.
--
-- A member could already choose email, text or both, and could already
-- turn the weekly "people have joined" email off. What they could not do
-- was stop the site emailing them every time a request, a session time or
-- a message arrived — the channel setting moves those emails, it does not
-- end them, and email is also the fallback when a text cannot be sent.
--
-- So one column. On notification_preferences for the reason 0034 gave
-- when it created that table: profiles is readable by every signed-in
-- member, and how somebody chooses to be contacted is nobody else's
-- business.
--
-- Default true, and a missing row still means every email is on, so every
-- existing member keeps exactly what they have today.
--
-- Safe to re-run.

alter table public.notification_preferences
  add column if not exists activity_emails boolean not null default true;

comment on column public.notification_preferences.activity_emails is
  'Email about this member''s own requests, chavrusas and messages. False means no such email at all, including the fallback when a text fails. Texts are governed by channel, not by this.';
