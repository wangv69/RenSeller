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

## Newer purchasing contract

The user's November 30 metadata checks found the purchasing team's
`start_purchase(bigint,boolean)` and `marketplace_settings` already installed.
The one-argument `start_purchase(bigint)` was absent by design. The newer SQL
comes from `feat/purchasing` at `5d1d0a8`; it is not replaced by this branch's
moderation guard. Do not replay the older wallet migration to restore that RPC.

Checkout now reads the singleton `fake_money_enabled` setting and sends both
`p_listing_id` and `p_fake_money_enabled`. False means arrange pickup and pay in
person; true means the demo wallet flow. Failed/unknown settings block
confirmation. A `PT409` payment-mode change reloads the terms and requires another
explicit confirmation instead of automatically retrying the purchase.

The user reported successfully applying the reports, listing-agent and
purchase-moderation migrations. The history table was absent, so this is not
evidence that CLI migration history is reconciled. Capture/compare the existing
manual schema before future bulk deployment, including the purchasing team's
already-installed migration. Live two-account purchasing remains a separate
verification step.

## Reviewer connection

Installing the reviewer SQL does not start the worker. Create a dedicated login
in SQL Editor, replacing the password placeholder:

```sql
CREATE ROLE renseller_reviewer LOGIN PASSWORD 'REPLACE_WITH_A_NEW_STRONG_PASSWORD';
GRANT listing_agent TO renseller_reviewer;
GRANT CONNECT ON DATABASE postgres TO renseller_reviewer;
```

Use Connect > Session pooler and configure the ignored root `.env.local`:

```dotenv
MODERATION_DATABASE_URL=postgresql://renseller_reviewer.PROJECT_REF:URL_ENCODED_WORKER_PASSWORD@POOLER_HOST:5432/postgres?sslmode=require
```

The password belongs to this new database login. Match `SUPABASE_URL` to the
frontend project and keep the OpenRouter key and connection string server-side.
See [custom roles](https://supabase.com/docs/guides/database/postgres/roles) and
[connection options](https://supabase.com/docs/guides/database/connecting-to-postgres).
After valid credentials are supplied, start only the worker:

```sh
docker compose --env-file .env.local --profile moderation up -d --build --no-deps moderation-worker
```

The worker polls immediately and then every 60 seconds. Check worker logs and
the moderation queue; schema installation alone does not prove a live LLM review.

Runtime check on November 30: after the user created the dedicated login and
saved its password locally, a TLS connection succeeded and verified inherited
reviewer-role, queue and review-function permissions. The local moderation worker
was then started and its first batch logged `Reviewed 7 listings.` This count
includes both approvals and referrals for administrator review; it does not by
itself establish that every provider request succeeded. Credentials remain in
the ignored root `.env.local` and are not included in Git.
