# Missing Supabase functions

The website at `localhost:8080` connects to the Supabase project configured by
`VITE_SUPABASE_URL` in `frontend/.env.local`. Rebuilding Docker updates the app;
it does not apply migrations to that project. No hosted database was changed by
the pagination fix, and no migration definitions needed rewriting.

## Check the affected project

Open that project's Supabase SQL Editor and run this metadata-only query:

```sql
select
  to_regprocedure('public.is_listing_admin()') as moderation_access,
  to_regprocedure('public.list_account_groups(text,integer)') as accounts,
  to_regprocedure('public.list_user_reports(integer)') as reports,
  to_regprocedure('public.get_account_standing(uuid)') as account_standing;
```

`NULL` means the function with that signature is missing. This query reads no
student records and changes nothing. If a function exists but the API cannot find
it, check its input names too:

```sql
select p.proname, p.proargnames[1:p.pronargs] as input_names
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname in ('list_account_groups', 'list_user_reports', 'get_account_standing');
```

Expected inputs are `{query_text,page_offset}`, `{page_offset}` and
`{target_user_id}`, respectively. The RPC calls use named arguments.

## Apply missing migrations

The repository already contains the required functions and authenticated grants:

| Page or feature | SQL file |
| --- | --- |
| Base listing moderation and `is_listing_admin` | [202611060001_listing_moderation.sql](../supabase/migrations/202611060001_listing_moderation.sql) |
| Account search and administration | [202611160001_account_groups.sql](../supabase/migrations/202611160001_account_groups.sql), then [202611160002_protect_admin_groups.sql](../supabase/migrations/202611160002_protect_admin_groups.sql) |
| Profiles and persisted favorites | [202611170003_marketplace_accounts.sql](../supabase/migrations/202611170003_marketplace_accounts.sql) |
| User reports **and profile account standing** | [202611280001_user_reports.sql](../supabase/migrations/202611280001_user_reports.sql) |
| Reviewer tables and `agent_review_reason` on listing moderation | [202611280002_listing_agent.sql](../supabase/migrations/202611280002_listing_agent.sql) |
| Purchase/moderation permission integration | [202611290002_purchase_moderation.sql](../supabase/migrations/202611290002_purchase_moderation.sql) |

For the screenshot's missing `list_user_reports(page_offset)`, apply the complete
`202611280001_user_reports.sql` file if it has not already been applied. It also
defines `get_account_standing`, `report_user` and `review_user_report`. Its
`is_listing_admin` prerequisite comes from the earlier moderation migration.

Run unapplied files in filename order, preserving the existing messaging, listing
and purchasing migrations between them. Use complete files, including their
transaction and permission statements. These migrations assume the project's
existing base marketplace/auth/storage schema; the test fixtures are not a
production setup script.

Do not replay migrations that already created their tables, policies or functions.
The base moderation migration also puts existing listings into pending review.
For an existing installation, compare the actual definitions and recorded history
first. The account migrations had conflicting old filenames; see the
[history mapping](MAIN_INTEGRATION_2026-11-29.md#database-deployment) before using
CLI history repair or `db push`. If SQL was applied manually, its presence in the
database and its presence in migration history can differ.

## Refresh the API schema

After the required functions exist, run:

```sql
NOTIFY pgrst, 'reload schema';
```

This is the [Supabase schema-cache refresh command](https://supabase.com/kb/troubleshooting/refresh-postgrest-schema).
It refreshes the API's metadata; it cannot create a missing function. Re-run the
metadata check, then use Refresh accounts / Refresh reports or reload the profile.
If the query says the functions exist but the same missing-function error remains,
verify that the browser and SQL Editor are using the same Supabase project.

Keep changes tracked through the team's
[migration workflow](https://supabase.com/docs/guides/deployment/database-migrations).
The OpenRouter worker's database login and runtime setup are separate from these
browser RPCs; adding the provider key does not install their schema.
