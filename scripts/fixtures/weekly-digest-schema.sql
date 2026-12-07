-- Only for a freshly created, empty, disposable PostgreSQL database.
create role anon;
create role authenticated;
create role service_role;
create schema auth;
create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,deleted_at timestamptz,banned_until timestamptz);
create table public.profiles(id uuid primary key,languages text[] default '{en}',
  preference text default 'remote',topics text[],created_at timestamptz default now(),is_active boolean default true,
  is_looking boolean default true,suspended boolean default false,name text default 'Synthetic',
  phone_verified boolean default true);
create table public.blocks(blocker_id uuid,blocked_id uuid);
create table public.notification_preferences(id uuid primary key,activity_emails boolean default true);
create table public.age_confirmations(user_id uuid primary key);
