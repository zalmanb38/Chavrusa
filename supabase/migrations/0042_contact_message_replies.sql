-- Replying to a contact-form message from the admin panel.
--
-- Until now a message could only be marked handled; the actual answer
-- happened in whatever mail client picked up the notification, leaving no
-- record on the site of what was said. These two changes keep the answer
-- with the message.

-- 1. Spam ------------------------------------------------------------------
-- Cold sales outreach arrives through a public contact form sooner or
-- later. Marking it spam rather than handled keeps it out of the queue
-- and out of the "awaiting a reply" count without deleting it, so a
-- wrongly flagged message can still be recovered.
alter table public.contact_messages
  add column if not exists spam boolean not null default false;

-- 2. Replies ---------------------------------------------------------------
create table if not exists public.contact_message_replies (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null
    references public.contact_messages(id) on delete cascade,
  body text not null,
  -- Which admin answered. Kept for the same reason reports record their
  -- reviewer: once there is more than one admin, an answer sent in the
  -- site's name should not be anonymous.
  sent_by uuid references public.profiles(id) on delete set null,
  -- False when Resend refused or was unreachable. The reply is stored
  -- either way, so the panel can say plainly that the email did not go
  -- out instead of showing an answer the sender never received.
  email_sent boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists contact_message_replies_message_idx
  on public.contact_message_replies (message_id, created_at);
create index if not exists contact_message_replies_sent_by_idx
  on public.contact_message_replies (sent_by);

alter table public.contact_message_replies enable row level security;

-- No insert policy on purpose, matching contact_messages: replies are
-- written by the API route with the service role, so no path exists that
-- stores a reply without attempting to send it.
drop policy if exists "Admins can view contact replies"
  on public.contact_message_replies;
create policy "Admins can view contact replies"
  on public.contact_message_replies for select
  to authenticated
  using (public.is_admin());

drop policy if exists "Admins can delete contact replies"
  on public.contact_message_replies;
create policy "Admins can delete contact replies"
  on public.contact_message_replies for delete
  to authenticated
  using (public.is_admin());
