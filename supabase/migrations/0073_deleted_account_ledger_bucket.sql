-- 0073: a private Storage bucket that holds the deleted-account ledger.
--
-- Why Storage and not a table: the ledger exists so that a database restore can never quietly bring a deleted
-- member back. A table inside the database would be rolled back by the very restore it guards against. Storage
-- files are not part of a database dump or restore, so the ledger survives it. (Download a copy with
-- scripts/reconcile-deleted-accounts.mjs --export as part of each backup; see docs/operations/restore-reconciliation.md.)
--
-- One small JSON file per deleted account, named <account id>.json, written by the server with the service role
-- BEFORE the account is deleted. It holds only { v, id, started_at, completed_at }: no name, email or profile data.
--
-- Access: the bucket is private and NO storage.objects policy is created for it, so the anon and authenticated
-- roles can neither list nor read nor write it. Only the service role (server code and the operator's script)
-- can. Additive: nothing existing is changed or removed.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'deleted-account-ledger',
  'deleted-account-ledger',
  false,
  2048,
  array['application/json']
)
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;
