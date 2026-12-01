# Assigned issue audit and implementation

GitHub was queried on November 28, 2026. The authenticated account is `SathR12`.
The old `SathR12/RenSeller` remote redirects to `wangv69/RenSeller`.
Remote branches were refreshed before comparing their contents and recent history.

| Issue | Verified prior state | Implementation here |
| --- | --- | --- |
| [#25 Reporting User](https://github.com/wangv69/RenSeller/issues/25) | Open; no reporting implementation on main, frontend, purchasing, or AI branches. Comment requests admin review and three strikes. | Reporting from listings and conversations; private reports; independent admin review; visible account standing; account ban after three upheld reports. The user explicitly chose account bans instead of IP blocking. |
| [#26 Agent Moderation System](https://github.com/wangv69/RenSeller/issues/26) | Open. `feat/frontend` has human moderation, not an automated reviewer. | Trusted OpenRouter worker reviews text and photos, auto-approves clear results at confidence >= 0.95, and leaves all other results pending for an admin with an explanation. |
| [#47 Manually approving listings??](https://github.com/wangv69/RenSeller/issues/47) | Open, no description or comments. Human moderation exists only on frontend. | User clarified: automatically approve clear listings and send uncertain ones to admins. Implemented together with #26. |
| [#23 Add user groups](https://github.com/wangv69/RenSeller/issues/23) | Closed, implemented in `be5dbd0` and extended in `d8396f5` on frontend. | Preserved. |
| [#21 Message Seller](https://github.com/wangv69/RenSeller/issues/21) | Closed, implemented in `2f56fd5` and subsequent commits. | Preserved. |

Other recent work was not duplicated: `main` at `390f19b` merges purchasing PR #42;
`feat/purchasing` is at `c8a9426`; `feat/ai` at `d3f80c5` adds sold counts after
conversation ordering (`b7c98c5`), course IDs (`6ac3dee`), schedule matching
(`ffda627`) and profile lookup repairs (`f3596e7`). Those changes do not implement
reporting or automatic moderation. Issues #35/#36/#37 are already closed.

## Original branch boundary (historical)

Work is isolated on `fix/assigned-issues-25-26-47`, based on `origin/feat/frontend`
at `cdd3373`, under `.worktrees/assigned-issues`. This preserves the existing
uncommitted merge in the original checkout. It uses the componentized listing and
message features and the existing database-enforced moderation/admin system.

This branch does not integrate unrelated purchasing, schedule, smart-search or
profile work from the other branches. Integration into main must preserve those
features and reconcile the existing migration version collisions between main
and frontend (for example, both have different `202611130001_*` migrations).
Do not blindly apply all files from both histories as one migration chain.

## Tests-first evidence

- Reporting SQL tests failed with `UndefinedFunction: public.report_user` before
  the reporting migration was added. UI tests failed for missing components and
  then missing accessible reporting controls before those were implemented.
- Agent database tests failed because the `listing_agent` role did not exist.
  Provider and worker tests failed importing the absent modules before implementation.
- A regression reproduced a banned account purchasing through a `SECURITY DEFINER`
  RPC despite RLS. Write triggers now enforce account eligibility as well.
- Regression tests reproduced replacement/deletion of a referenced listing photo,
  cross-account photo references, and a report request surviving sign-out before
  adding the storage restrictions and session-keyed report form.
- A provider-contract regression used the documented REST `steps/model_output`
  response rather than the SDK-only `output_text` helper before correcting parsing.
- Focused suites were rerun after implementation/refactoring. See final validation
  results in `TESTING.md`; hosted deployment and real provider quality are separate.

## Runtime setup

The work is now integrated into the main checkout on `feat/frontend`. See
[main integration](MAIN_INTEGRATION_2026-11-29.md) for the combined migration order
and migration-history reconciliation before applying any hosted SQL.

1. On the componentized frontend schema, apply existing moderation, account-group,
   protected-admin and listing-repair migrations first. Then apply
   `202611280001_user_reports.sql` and `202611280002_listing_agent.sql` in order.
2. Supply a dedicated database login for the worker and grant it membership in
   `listing_agent`. That role is `NOLOGIN` and can execute only the queue/review
   functions; browser roles, including admins, cannot run the agent functions.
   Use the hosting provider's secret manager for the login password. The worker
   switches into this limited role inside each database transaction.
3. Copy `.env.example` to the git-ignored `.env.local` in the repository root.
   Set server-side `MODERATION_DATABASE_URL`, `SUPABASE_URL`, and
   `OPENROUTER_API_KEY` there. The key goes only to OpenRouter's HTTPS endpoint.
   `MODERATION_MODEL` defaults to `google/gemini-2.5-flash-lite`; override it with
   another OpenRouter model ID that supports images and structured JSON output.
   No API key belongs in a `VITE_*` variable or frontend build. `GEMINI_API_KEY`
   is no longer used. A text-only model cannot review listing photos.
4. From the repository root, start
   `docker compose --env-file .env.local --profile moderation up -d --build moderation-worker`.
   The worker processes at most ten listings per pass and waits 60 seconds between
   passes. Without configuration it fails explicitly. A one-pass alternative is
   `python backend/moderate_listings.py` with `DATABASE_URL` set to the dedicated login.
5. Stop automation with `docker compose --env-file .env.local --profile moderation stop moderation-worker`.
   Listings continue to await human approval. Administrators retain approval,
   rejection and removal controls.

The provider contract follows OpenRouter's [structured output documentation](https://openrouter.ai/docs/guides/features/structured-outputs),
[image input documentation](https://openrouter.ai/docs/guides/overview/multimodal/image-understanding),
and [Chat Completions reference](https://openrouter.ai/docs/api/api-reference/chat/create-a-chat-completion).
Requests use Bearer authentication, a strict JSON schema, compatible-provider
routing, a 512-token output limit, bounded HTTP timeouts, photo downloads and responses;
no account identity, email fields or report content is added to the listing
payload. Provider data retention follows the OpenRouter/account/provider settings;
this integration does not claim zero retention. A model's confidence is a routing
signal, not a calibrated safety guarantee. Validate the configured model on
synthetic acceptance examples before enabling it on hosted listings.

Provider failures and uncertain decisions are recorded once and remain pending;
they are not repeatedly retried at provider expense. An admin can decide them
immediately. Pending results, row edits, deletion, previous human decisions,
duplicate workers and banned sellers cannot be overwritten by stale agent output.
Browser users cannot change a referenced photo until the listing is deleted,
which preserves normal delete-then-photo-cleanup behavior. Trusted storage/service
administrators can bypass storage RLS and must preserve that immutability rule.

Malformed, refused, truncated, oversized, or tool-call responses always require
human review. Duplicate or extra verdict fields are rejected locally even if a
provider does not enforce the requested schema. Authentication, credit, rate-limit,
and server errors never auto-approve a listing and do not expose the key in logs.

## Three-strike operation

Reports do not issue strikes. Only a currently eligible administrator, who is
neither the reporter nor the target, can uphold/dismiss a pending report. Decisions
include a reason and timestamp and cannot be repeated. Reviews serialize against
the target account before counting strikes. The third upheld report sets
`auth.users.banned_until` at least 100 years ahead, using a finite timestamp that
Auth clients can serialize. Existing tokens cannot write marketplace data
or use privileged purchase mutation functions on the protected tables; banned
sellers' listings are hidden. Reports and evidence remain private to their
reporter and current administrators. Standing exposes only the strike count and
ban flag to signed-in students, including a banned user viewing their own status.

Only the Supabase project owner should perform an exceptional ban reversal or
correct an erroneous upheld report through controlled SQL; the app exposes no
unaudited strike-reset control. Verify messaging, purchases and storage against
the actual merged/hosted schema before deployment. New marketplace tables need
the same eligibility restrictions.

No hosted migrations, production account mutations, real student calls, GitHub
issue closures, or external comments were made during local implementation.

On November 29, the OpenRouter integration passed 256 backend/database and 176
frontend tests on the host and in both required Docker services. A live smoke
test with the configured key submitted one synthetic textbook listing and received
HTTP 200 with a valid approval verdict (0.98 confidence). It accessed no database.
The hosted worker and live photo review remain unverified; configure the database
login and migrations above before starting automatic approval on real listings.
