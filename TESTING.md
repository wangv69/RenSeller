# Testing RenSeller

Follow the red/green/refactor workflow in [AGENTS.md](AGENTS.md). Existing behavior is covered with characterization tests; the blank/non-finite listing price regression was reproduced with failing tests before fixing validation.

## OpenRouter reviewer integration (November 29, 2026)

The existing reviewer now calls OpenRouter Chat Completions with server-side
`OPENROUTER_API_KEY`. `MODERATION_MODEL` defaults to
`google/gemini-2.5-flash-lite` and can select another image/structured-output model.
See [worker setup](docs/ASSIGNED_ISSUES_2026-11-28.md#runtime-setup) for the
git-ignored `.env.local` file and the explicit Compose `--env-file` command.

RED evidence: the OpenRouter request/default-model/photo/runner tests failed
because production still required `GEMINI_API_KEY` and used Gemini's envelope.
Duplicate/extra verdict fields and an oversized response were initially
auto-approved; focused regression tests reproduced all three before adding
local validation. An overlong model name reached the worker queue before the
configuration guard was added. A Compose check with a synthetic key failed
because the key was not forwarded to the worker; it now passes and checks that
the key is absent from frontend/backend service environments.

Tests cover the documented OpenRouter envelope, Bearer auth, text/photo input,
strict JSON output, 512-token budget, configuration/defaults, confidence
boundaries, rejected/refused/truncated responses, malformed/duplicate/extra
fields, response-size limits, image validation, authentication/credit/rate-limit
errors, and credential-safe failures. Real disposable PostgreSQL round trips
exercise the actual provider parser and worker with synthetic HTTP responses:
approval publishes, uncertainty/errors stay pending, the selected model is
audited, and connections close. Parsing was extracted after the first green run.

Host checks passed: 256 backend/database tests with 100% Python statement/branch
coverage; 176 frontend tests, lint, build, and formatting. Both required Docker
services also passed: 176 frontend tests/coverage/lint/build and all 256 backend
tests with 100% Python coverage and PostgreSQL checks required. Coverage thresholds
and unimported-module inclusion are unchanged. Frontend callback/guard gaps remain
listed below.

A single live OpenRouter smoke test used the configured key with a synthetic
textbook listing, no photo or student identity, and no database access. It returned
HTTP 200 and a valid `approve` verdict at confidence 0.98. This verifies the live
connection and parsing, not moderation accuracy or live image handling. The worker
has not been started against hosted listings; hosted deployment remains unverified.

## Assigned reporting and moderation issues (November 28, 2026)

See the [issue audit and runtime setup](docs/ASSIGNED_ISSUES_2026-11-28.md) for
the live branch/commit comparison, tests-first evidence, migration prerequisites,
and worker configuration for #25, #26 and #47. These changes are isolated in
`fix/assigned-issues-25-26-47`; the unfinished merge in the original checkout is
preserved. Main's purchasing/AI migrations are not implicitly merged here.

The database tests cover private reporting, invalid inputs and boundaries,
independent admin review, duplicate/stale decisions, three-strike account bans,
simultaneous reviews, stale JWTs and privileged purchase mutation functions.
Agent tests cover clear/uncertain decisions, actual worker/database round trips,
browser-role denial, confidence boundaries, deleted/edited/manually reviewed
listings, banned sellers, immutable referenced photos and normal owner cleanup.
Provider tests use synthetic HTTP responses, including photos, malformed replies,
unconfigured workers, unreadable images, and network failures. No provider key or
real student data is required. The worker retries database failures and stops
cleanly; missing configuration fails explicitly.

The frontend exercises reporting from listing details and conversations, profile
standing, admin review and pagination, failures/retry, loading/disabled states,
sign-out cancellation and subscription/request cleanup. The combined smoke test
checks report submission through queue visibility and forbids self-review; its
in-memory service is not evidence of real Supabase authorization.

Test concurrency is capped at four jsdom workers. Full multi-screen integration
tests and the 500-message pagination test have a 15-second execution budget on
shared Windows/WSL/Docker runners. Assertions, isolation, coverage inclusion and
coverage thresholds are retained. Run expensive host and Docker suites separately
on memory-constrained machines to avoid resource-driven timeouts.

Verified checks for this implementation:

| Check | Result |
| --- | --- |
| Locked frontend dependencies (`npm --prefix frontend ci`) | Passed |
| Host frontend coverage | 176 passed; 97.59% lines, 94.91% statements, 89.61% branches |
| Host frontend lint, production build and `format:check` | Passed |
| Backend dev dependencies in a local Windows virtual environment | Installed |
| Host backend coverage, including isolated PostgreSQL | 227 passed; 100% statements/branches |
| Docker `frontend-tests` service (coverage, lint, build) | 176 passed; coverage gates passed |
| Docker `backend-tests` service (including required PostgreSQL checks) | 227 passed; 100% statements/branches |

The Windows Python 3.10 virtual environment used pytest 8.4.2 after pytest 9.2.0
failed during collection; the declared dependency range was unchanged. Docker's
Python 3.12 suite passed with pytest 9.2.0. The existing FastAPI/Starlette test-client
deprecation warning remains. Initial parallel runs exposed resource timeouts;
the final native frontend run passed after the scoped timing adjustments.

Remaining uncovered report UI branches include unusual thrown values, missing
configuration, duplicate invocation before rerender and late responses during
cancellation. They remain included in coverage. Hosted migration execution,
storage-service integration, actual OpenRouter decisions and real browser layout are
unverified. The optional worker service was recognized by Compose configuration;
it was not started against a hosted database.

## Run locally

```sh
npm --prefix frontend ci
npm --prefix frontend run test:coverage
npm --prefix frontend run lint
npm --prefix frontend run build
python -m venv .venv
# Activate .venv, then:
python -m pip install -r backend/requirements-dev.txt
python -m pytest
```

Windows: use `npm.cmd` if needed and `.venv\Scripts\python.exe -m pytest` without activation. For interactive frontend development use `npm --prefix frontend run test:watch`.

## Refactored feature locations and UI checks

`App.tsx` coordinates navigation and shared state. Marketplace components, listing submission,
row mapping, and loading live in `frontend/src/features/listings/`. Message history/subscription
handling, message merging, and the thread UI live in `frontend/src/features/messages/`.
The backend database diagnostic route lives in `backend/app/api/diagnostics.py`.

The merge of `origin/main` at `73da2bd` keeps multi-category selection and owner
deletion in the extracted listing components. `listing.ts` is the shared model
and category normalizer: it accepts native arrays, legacy single-category text,
PostgreSQL array literals, and JSON array strings. Cards, details, saved listings,
and moderation display the same category labels. Marketplace category buttons
toggle independently; selling requires at least one selection and submits all
selected categories in canonical order. Pending submissions still require admin
approval. `App.tsx` remains focused on navigation and shared state.

Regression tests failed before the merge adaptations for multi-category filtering,
legacy category display/search, category validation/submission, saved/moderation
labels, missing-seller actions, and directory lookups containing null seller IDs.
The combined UI test follows submission through approval, filtering, saving, and
owner deletion. The synthetic service implements deletion for this flow; it does
not enforce RLS. `test_listing_categories.py` characterizes the same JSON payload
against both text and text-array category columns in disposable PostgreSQL, with
approval and cross-account reads, without changing the hosted schema.

Browser automation was attempted for this merge but stopped because the computer
use service could not determine the active browser URL safely. Browser layout and
hosted Supabase behavior remain unverified; passing UI integration tests does not
establish those results.

Use `npm --prefix frontend run format` after editing frontend source, and
`npm --prefix frontend run format:check` to check its formatting.

`App.integration.test.tsx` mounts the actual feature components together with a synthetic
Supabase boundary. It covers listing-to-message navigation and sending, saved listings in the
profile, submission followed by approval, and regular-user moderation visibility. This fixture
does not implement or verify Supabase authorization; the PostgreSQL tests cover listing permissions.

For a local browser check without credentials or production writes:

```sh
npm --prefix frontend run dev -- --config vite.smoke.config.ts
```

Open `http://127.0.0.1:5174/`. This separate configuration uses an in-memory demo account and
synthetic listings. Reloading resets them. Normal development and production builds use the real
Supabase client. Check search/category/reset, condition/price filters, favorites, details, selling,
profile navigation, messages, moderation, and sign-out. Stop the server before `npm ci` on Windows
to avoid locking native dependencies. A running fixture server alone is not a completed browser check.

Regression tests reproduced these failures before their production fixes: View all left filters
active; Filter had no handler; rejected listing requests produced no recoverable error;
pending listing fields and close controls stayed enabled; a late listing response fetched sellers
after unmount; sign-out left the selling form visible; database diagnostic failures leaked resources;
and malformed email/profile claims crashed or returned a malformed username. Existing draft/photo
cleanup, detail clicks, and repeated-message/subscription behavior gained characterization tests
before the corresponding component and hook extractions.

## Required Docker checks

Always run both suites inside Docker as well as the host checks:

```sh
docker compose -f compose.test.yaml run --rm frontend-tests
docker compose -f compose.test.yaml run --rm backend-tests
```

These isolated containers copy source into temporary working directories, install dependencies, and run without production secrets or database access. The frontend container also runs lint and build. Tests do not write to the host source mount. Report Docker failures or unavailable Docker explicitly; local success does not replace Docker validation.

## Covered behaviors

- App: listing rendering, search/category filters, favorites/details, pending submission, approved-only marketplace queries, admin-only moderation navigation/removal refresh, invalid prices, authentication requirement, insert failures, session/message navigation, missing configuration
- Moderation: review queues/details/photos, approval/rejection/removal confirmation, reasons, validation, loading, errors/retry, stale queue cleanup, duplicate submission guards, request abortion on unmount
- Listing database integration: disposable local PostgreSQL with actual moderation migration, RLS and cross-account access, default pending for existing/new listings, public visibility, direct-write denial, audit integrity, input boundaries, stale decisions, revoked/ineligible admins. See [user groups](docs/USER_GROUPS.md) for setup and deployment.
- Auth: sessions, sign-in, sign-up, RPI domain validation, metadata, duplicate accounts, password mismatches, reset email/redirects, expired recovery links, password updates, recovery events, network/service errors, sign-out, subscription cleanup
- Messages: existing-conversation inbox, name search for registered students, no-match results, selecting a recipient without sending, incoming conversations and latest-message ordering, member directory empty/error states, conversation isolation, suggestions, send/keyboard behavior, saved drafts, retry IDs, ambiguous insert confirmation, history errors, pagination, realtime callbacks, reconnect status, focus refresh, subscription cleanup
- Supabase client: configured and unconfigured initialization
- Photo drafts: authenticated image submission, upload limits, provider errors, editable fields, comparable prices, photo replacement, and canceled requests
- Backend: all current routes, database success/failure, readiness, connection setup, authentication configuration, JWT failures and validation parameters, RPI email enforcement, profile fallback, JWKS caching

GitHub Actions runs frontend coverage, lint, build, and backend coverage on pushes and pull requests. Coverage gates are frontend 85% lines, 80% statements/branches, 75% functions; backend 100% statements/branches. These are initial minimums, not a definition of sufficient testing. Do not lower them; raise them as missing cases gain tests.

## Remaining integration work

### Owner deletion and public listing visibility

See [SQL listing repairs](docs/SQL_LISTING_FIXES.md) for deployment order and the
failing-test-first evidence for issues #35/#36. New PostgreSQL checks cover owner
deletion in every moderation state, non-owner/admin/anonymous denial, preserved
audit events, and upgrades from restrictive owner-only SELECT/ALL policies.
Frontend regressions cover optional seller-directory failures and confirmed
owner deletion, retries, loading, request cleanup, photo cleanup failures, and
removal from marketplace/favorites. The two new migrations must be applied to
the hosted project; passing isolated tests does not establish hosted deployment.
Remaining deletion guard branches include duplicate handler invocation before
rerender and cancellation during photo cleanup. These are included in coverage,
not excluded to satisfy thresholds.

The admin Users screen is covered by UI tests and actual PostgreSQL integration checks in
`test_account_groups.py`: current-admin directory access, default groups, literal search,
pagination, promotion, forbidden self/other-admin demotion, metadata preservation, eligibility,
stale decisions, audit permissions, and rejection of concurrent demotions. New regressions reproduced allowed admin demotions
before the protective follow-up migration. A database test verifies project-owner recovery when
no admins remain, followed by promotion of a collaborator. Directory and mutation
tests failed for missing RPCs before the migration was implemented; UI and navigation tests
failed before the corresponding components and controls existed. Apply
`supabase/migrations/202611160001_account_groups.sql` and then
`supabase/migrations/202611160002_protect_admin_groups.sql` after the listing moderation migration.
See `docs/USER_GROUPS.md` for first-admin setup. Hosted migration deployment and browser checks
remain unverified. Remaining Users branches include cancellation races and unusual thrown values.

The unit suites use synthetic fixtures and mock service boundaries. Listing moderation also has real isolated PostgreSQL migration/RLS checks; messaging migrations/RLS remain unverified. The suites do not prove actual email delivery, hosted redirects, JWT signature verification against a deployed JWKS endpoint, hosted PostgREST integration, two-account realtime delivery, or browser layout. The React entrypoint is excluded from unit coverage because it only mounts the application; include it in future browser smoke tests.

Before changing SQL policies, run isolated Supabase integration checks for anonymous access, non-RPI users, participant-only reads, sender spoofing, self-messaging, nonmember recipients, immutable messages, and body limits (blank, 1, 2000, 2001 characters). Verify directory synchronization for confirmation, ban/deletion and metadata changes. Never run destructive fixtures against production.

Frontend coverage reports remaining callback/guard branches, including loading/duplicate submission races, delayed responses after unmount, some modal interactions, and periodic polling. These remain explicit gaps; passing tests do not mean every possible behavior is covered. Open `frontend/coverage/index.html` for exact uncovered lines after running coverage.


## Main integration on November 29

See [main integration evidence and deployment](docs/MAIN_INTEGRATION_2026-11-29.md)
for tests-first failures, preserved incoming features, unique migration versions,
root reviewer configuration and hosted deployment limits. Backend validation passed
296 tests on Windows and in Docker, with 100% statement and branch coverage.
Frontend validation passed 272 tests on Windows and in Docker, with 97.35% lines,
95.01% statements, 94.65% functions and 88.59% branches on the host. Frontend lint,
production build and formatting passed. Seller-profile sales/saved/self-detail
rendering and remaining callback/error guards are still included in coverage and
partly uncovered; see the generated report for exact lines. The final CSS merge
keeps both branches' rules once, rather than duplicating the base styles.

### GitHub runner database startup

The first merged Actions run passed frontend checks but failed PostgreSQL startup
before backend SQL assertions. A focused Linux regression then failed for both
disposable fixtures because `unix_socket_directories` was `/var/run/postgresql`.
Both fixtures now explicitly disable Unix sockets and use loopback TCP; startup
failures also print the disposable server log. This leaves hosted connections
and production database code unchanged. The regression exercises actual server
configuration rather than mocking subprocess arguments.

### Purchasing-team ownership check

See the main-integration document for the refreshed branch audit and compatibility
check against `feat/purchasing` at `5d1d0a8`. The duplicate purchase RPC override was
removed. A version-collision regression and three privileged-reservation
regressions failed before the respective fixes. The team's original purchasing
migration is unchanged; the guard also works with its pending physical/demo SQL.
Frontend behavior and its validated 272 tests are unchanged by this cleanup.

After the purchasing cleanup, all 302 backend tests passed on Windows and in Docker,
with 100% statement/branch coverage.

## Marketplace layout regressions on November 29

A screenshot exposed a bare demo-wallet amount above the hero, Smart search outside
the header, and mojibake in the campus copy. Focused UI tests reproduced the
misplaced control, floating balance, malformed checkmarks and listing action
characters before their fixes. A separate regression reproduced the clear-price
button rendering a question mark instead of a close symbol.

Smart search now renders into the shared header while its filter handling remains
in the listing feature. The homepage no longer renders the wallet amount; profile
labels it as a demo wallet and purchase confirmation retains the existing balance.
The header/search controls wrap for narrower screens. Purchasing RPCs and payment
behavior were not changed.

All 278 frontend tests passed on the host with coverage enabled. The browser tool
could not verify the current Windows Edge URL and stopped computer use, so live
visual inspection was unavailable; unit checks do not establish browser layout.

The full required checks passed: 278 frontend tests on host/Docker, 302 backend
tests on host/Docker, frontend dependency installation, lint, production builds
and formatting. Backend coverage stays 100%; host frontend line coverage is
97.36% and branch coverage is 88.59%. The local frontend image was rebuilt.


## Account layout and navigation on November 30

The account directory now uses compact rows with aligned search controls. Profile
uses a centered content column and a separate account-overview component, with
avatar, identity, demo wallet and standing arranged for desktop and mobile.
Shared feedback notices give account, listing, moderation, report and authentication
messages consistent error, success and loading styles. Failed directory/queue
requests no longer display a misleading empty-results message.

Regressions were observed before production edits: six browser cases reproduced
oversized account/profile sections, unequal search-control heights and a displaced
avatar. Further assertions reproduced wrapped picture captions and misaligned tab
counts. Six integration cases reproduced Profile/home links being blocked by an
active admin page, and an Auth case reproduced the profile trigger doing nothing.
Shared-notice tests initially failed because the component did not exist; three
page tests reproduced simultaneous error and empty states. Finally, browser checks
reproduced the brand link scrolling below the header and the reports button being
hidden on mobile. Each was rerun after its fix.

Run the isolated browser checks with:

```sh
npm --prefix frontend ci
cd frontend
npx playwright install --with-deps chromium
npm run test:layout
```

Or run from the repository root:

```sh
docker compose -f compose.test.yaml run --rm layout-tests
```

The eight Chromium cases cover 1280px desktop and 390px mobile layouts, direct
Profile/home navigation from each admin page, search alignment, compact rows,
profile centering, healthy/failed standing and retry. They assert actual DOM
geometry and accessible behavior rather than screenshot equality. Screenshots
are exported to ignored `.layout-artifacts/` in Docker or `frontend/test-results/`
on the host. CI also runs these checks. The fixture server uses a separate Vite
configuration and synthetic service client, never loads the real project env,
and blocks external browser requests. Screenshot review used these fixtures;
it does not establish live hosted RPC availability or repair missing migrations.

Validation passed 293 frontend unit/integration tests with coverage enabled on
Windows and in Docker, plus all eight browser checks in Docker. Frontend host
coverage is 97.39% lines, 95.06% statements, 94.69% functions and 88.92% branches.
Uncovered callback/error guards remain included in coverage; inspect the generated
report for exact lines. Dependency installation, lint, production build and
format checking passed. All 302 backend tests also passed on Windows and in
Docker with 100% statement/branch coverage; no backend or migration behavior
changed in this layout follow-up.


### Shared home navigation follow-up

Removed page-level Back to listings buttons from Profile, seller profiles, Users,
listing moderation and report review. All five use the persistent RenSeller home
link. Removed obsolete page back-callback props and spacing rules; the empty saved
list Browse listings action and dialog/conversation controls retain their purpose.
Five new integration regressions first failed because the redundant buttons were
present, then passed after removal. The existing workflow tests now return through
the shared brand. Desktop/mobile browser cases also cover seller-page navigation
and assert that these duplicate buttons are absent.

The final frontend suite passes 298 tests on Windows and in Docker, with host
coverage of 97.47% lines, 95.13% statements, 94.94% functions and 89.01% branches.
All eight browser checks, dependency installation, lint, build and format checking
pass. No backend or SQL changes were needed; the 302-test host/Docker backend
validation above still applies.


### Consistent pagination and Supabase setup guidance

Report pagination originally rendered adjacent text buttons, unlike the account
directory's bordered controls. A new shared Pagination component gives both pages
the same navigation landmark, page number, button spacing, disabled states and
mobile grid. Initial component/page tests failed because the component and grouped
navigation were absent. Four real browser regressions then failed because the
report buttons were only 29px high. The first fix exposed mobile wrapping in two
cases; the responsive grid fixed it without relaxing the geometry assertions.

All 302 frontend tests passed with coverage on Windows and in Docker. Host coverage
is 97.39% lines, 95.05% statements, 94.94% functions and 88.98% branches; existing
uncovered callback/error guards remain included. The 12 desktop/mobile browser
checks pass, including empty/error report pagination and screenshots reviewed at
both sizes. Dependency installation, lint, production build and formatting passed.
All 302 backend tests passed again on host/Docker with 100% statement/branch
coverage and isolated database migration checks.

No migration behavior changed. [Missing RPC setup guidance](docs/SUPABASE_MISSING_RPCS.md)
maps the reports/account-standing/account-directory errors to existing migrations,
provides metadata-only checks, and documents the PostgREST cache refresh. These
checks do not establish which migrations are deployed to the hosted project;
no production database was contacted or modified.

### Website style audit

See [the November 30 style audit](docs/UI_STYLE_AUDIT_2026-11-30.md) for the pages
reviewed, observed failing geometry tests, consistent form/action styles and
conversation-report alignment checks. The browser suite now has 40 cases across
desktop/mobile; frontend/backend suites retain 302 tests each on host/Docker.

### Shared footer removal

Removed the promotional footer, duplicate logo and copyright strip from the
shared app shell, along with its unused desktop/mobile styles. A focused
integration regression failed on the existing footer before removal, then passed
while navigating home, Profile and all three admin pages through the header.
The browser navigation checks also assert that no footer is rendered. Final
validation passes 303 frontend tests and 302 backend tests on host/Docker, plus
all 40 desktop/mobile browser checks, lint, build and formatting.
Photo-draft unit tests use synthetic inputs and mock AI providers. A phone-sized
browser smoke test can verify scrolling, file selection and editing with mock
services. Test the native camera picker, HEIC decoding and a live provider request
separately on staging.

The merge regression tests first reproduced the missing photo controls,
missing group-admin toggle, and checkout that stayed on demo terms after
the payment setting changed. The combined PostgreSQL fixture exercises
both the payment RPCs and the moderation restriction on reservations.

The merge audit reproduced an external image fallback, a wallet balance
shown without wallet data, and an ignored development proxy override.
Regression tests check the local photo empty state, preserve a real zero
balance, and load the Vite configuration with and without a proxy override.

The listing description tests first reproduced a missing form field, a
missing SQL column, an AI response rejected for including a description,
and missing description text in the moderation request and queue.

The single-photo regression first found two file inputs in the sell form.
It now checks that the picker feeds the preview, AI request, and listing upload.

The AI merge checks first reproduced a missing seller description in the
review queue, a photo fallback calling a removed Smart Search helper, and
errors on malformed OpenRouter replies. The merged checks cover review panel
focus and placement, seller descriptions, and provider fallback with default
and overridden models. Compose configuration was inspected using
`.env.example`. AI provider calls in tests are mocked.

Before implementation, the photo endpoint tests returned 404, the form had no
camera or gallery controls for drafting, and a 320 px headless-browser check
found that the dialog extended beyond the viewport. The replacement and resize
regression tests then reproduced stale suggested fields and early posting while
a large photo was being selected.
