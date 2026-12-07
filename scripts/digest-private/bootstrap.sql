-- Synthetic Supabase platform prerequisites for vanilla PostgreSQL.
create role anon;
create role authenticated;
create role service_role bypassrls;
create role authenticator login noinherit;
grant anon, authenticated, service_role to authenticator;
create role supabase_auth_admin login;
create schema auth authorization supabase_auth_admin;
create schema extensions;
create extension if not exists "uuid-ossp" with schema extensions;
create extension if not exists pgcrypto with schema extensions;
alter role supabase_auth_admin set search_path to auth, public, extensions;
alter database postgres set search_path to public, extensions;
grant usage on schema auth, extensions, public to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
create function auth.uid() returns uuid language sql stable as $$
  select (nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'sub')::uuid
$$ returns null on null input;
create function auth.role() returns text language sql stable as $$
  select nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'role'
$$;
-- Migration 0019 registers an unused photo bucket. No Storage API runs.
create schema storage;
create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
