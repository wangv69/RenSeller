# Main and frontend integration

The main checkout on `feat/frontend` integrates main at `390f19b` and the
reporting/OpenRouter reviewer work through `1238e2e`. The worktree originally
isolated that work while this checkout had an unfinished merge. Application code
and configuration no longer depend on the worktree.

## Structure and behavior

- `App.tsx` connects navigation, session changes and feature components.
- `features/listings/` owns listing loading, category normalization, submission,
  deletion, smart search, realtime subscriptions, saved items and purchases.
- `features/messages/` retains conversation history and reporting integration.
- `features/profiles/` supplies shared history types and the seller profile.
- `features/reports/` owns reporting, independent administrator review and account
  standing. Administrator account management and manual listing moderation remain.

Main's persisted favorites, purchase history, demo wallet, reservation, receipt,
cancellation, ratings, seller profiles, smart search and realtime listing updates
are retained. Public browsing requires approval; owners can see their own pending,
rejected and removed submissions in profile history. Reserved or sold listings
cannot be deleted. Transaction foreign keys preserve purchase records.

The reviewer system prompt is `POLICY` in `backend/app/moderation_agent.py`.
It reviews untrusted listing text/photos, auto-approves only explicit approval at
confidence >= 0.95, and leaves uncertain or failed reviews to an administrator.
Provider/model details and confidence are recorded in `listing_agent_reviews`;
the moderation screen displays `agent_review_reason` for pending listings.

## Database deployment

For missing-function errors in Accounts, User reports or profile standing, use the
[Supabase RPC setup checks](SUPABASE_MISSING_RPCS.md) to identify the affected
project, missing migration and schema-cache refresh step.

No hosted database was changed by this integration. The isolated tests supply
synthetic base auth/listing/storage/message tables; a hosted Supabase project
must already have its base marketplace schema and Realtime publication.

Migration numbers from the two histories collided. Main's published
`202611130001_listing_delete.sql` and `202611130002_purchases.sql` retain their
numbers. The frontend account migrations now have unique versions:

| Previously named | Current file |
| --- | --- |
| `202611130001_account_groups.sql` | `202611160001_account_groups.sql` |
| `202611130002_protect_admin_groups.sql` | `202611160002_protect_admin_groups.sql` |

For a fresh schema, apply migrations in filename order. The new
`202611170003_marketplace_accounts.sql` supplies profiles and private favorites
that main referenced without creating them. The reports and agent migrations
follow the purchasing migration. Finally,
`202611290002_purchase_moderation.sql` adds a reservation guard against unapproved
listings and inactive buyers/sellers, grants participant history reads, removes
direct history writes and dangerous default table privileges, and refreshes the
PostgREST schema cache.

For an existing project, inspect `supabase_migrations.schema_migrations` and the
actual definitions before deploying. If the old account migration versions were
already recorded/applied, reconcile the history with the verified definitions
before marking the renamed versions applied. Do not replay their non-idempotent
DDL or blindly repair a version that might represent main's other migration.
Already-applied main purchasing and listing migrations must remain recorded.
This repository change cannot establish which manual SQL was run on the hosted
project. See `USER_GROUPS.md` for administrator setup and recovery.

## Reviewer configuration

Use the ignored `.env.local` in the **repository root**, alongside `compose.yaml`:

```dotenv
OPENROUTER_API_KEY=your-key
MODERATION_MODEL=google/gemini-2.5-flash-lite
SUPABASE_URL=https://your-project.supabase.co
MODERATION_DATABASE_URL=postgresql://dedicated-worker-login:password@host/database
```

The model must support images and structured output. The database login must be
granted membership in `listing_agent`, as described in
`ASSIGNED_ISSUES_2026-11-28.md`. Browser roles cannot run its privileged functions.
The API key alone does not configure database access or deploy the migrations.

After schema/login configuration, start the worker from the repository root:

```powershell
docker compose --env-file .env.local --profile moderation up -d --build moderation-worker
```

Smart search and schedule upload now share the same `OPENROUTER_API_KEY` and
choose their model with `OPENROUTER_MODEL` (default `google/gemini-2.5-flash-lite`,
which must accept images, PDFs and structured output). No
server key belongs in frontend environment variables. The worker has not been
started against the hosted database during this integration.

## Verification evidence

Incoming UI characterization tests were run against the existing modular app
before porting main behavior: missing realtime callbacks, restored favorites,
wallet, seller profiles, purchase controls/history and smart search failed.
The combined migration tests first failed for duplicate versions and missing
profile/favorite prerequisites. With those supplied, tests reproduced purchases
of unapproved listings/banned sellers and unreadable purchase history. Eight
permission cases then reproduced TRUNCATE privileges under Supabase-style default
grants. These failures were observed before the corresponding SQL fixes.

Additional account regressions cover failures, duplicate actions and late
responses after sign-out. A failing completed-purchase test reproduced the
account refresh clearing the success notice; the reset now happens only when the
account changes. Owner-history tests separately failed for missing private
submissions and incorrect review labels before those fixes. Suites were rerun
after moving the incoming listing and seller-profile code into feature modules.

Hosted migration history, live database/provider review, actual two-account
realtime delivery and browser layout remain separate deployment checks. Existing
frontend branch gaps stay included in coverage; no thresholds were lowered.

Host and Docker checks passed 272 frontend tests and 296 backend tests. Frontend
lint, build and formatting passed. Backend statement/branch coverage is 100%; host
frontend line coverage is 97.35% and branch coverage is 88.59%. The final build
retains the existing bundle-size warning; it is not a failed build.

The initial GitHub backend job exposed a runner-only PostgreSQL startup failure.
Two Linux regression cases confirmed both fixtures relied on the system Unix
socket directory. Fixtures now use only loopback TCP and print startup diagnostics.
The empty Unix socket setting is documented in the
[PostgreSQL connection settings](https://www.postgresql.org/docs/18/runtime-config-connection.html#GUC-UNIX-SOCKET-DIRECTORIES).
No application database connection or hosted setting was changed.

## Purchasing ownership audit

Purchasing was already supplied by the other team in PR #42 and merged into main.
The latest `feat/purchasing` commit `5d1d0a8` adds the admin payment toggle and
physical pickup but is not on main. It was inspected after refreshing the remote;
that unmerged feature was not copied into this PR. The new frontend modules
extract main's existing purchase behavior to meet the repository structure rules.
They do not implement a separate payment system.

The integration initially redefined `start_purchase`; that duplicate was removed.
The moderation migration now installs only a listing-reservation guard and table
permission repairs. The team's purchase RPC signatures, wallet logic, messages
and transaction handling stay theirs. Main's
`202611180001_fake_wallet_transactions.sql` is byte-for-byte unchanged.

The team's pending migration already owns version `202611290001`; ours now uses
`202611290002`. A regression first reproduced that collision. Three additional
SQL cases then reproduced reservations of pending/rejected/removed listings
through a separate privileged RPC, before adding the shared reservation guard.
The version check also permits the team's actual migration when it is merged.

An additional disposable local database check applied the team's exact
`202611290001_fake_money_setting.sql` from `5d1d0a8`, replacing the RPCs after our
guard was installed. Physical purchase/receipt left wallets unchanged; physical
cancellation restored availability without a refund; demo purchase/receipt still
debited and credited wallets; unreviewed reservations remained blocked. This
checked SQL compatibility, not the unmerged settings UI. The team migration was
used as test input only and is not added to our production migrations.

After the purchasing cleanup, all 302 backend tests passed on Windows and in Docker,
with 100% statement/branch coverage.
