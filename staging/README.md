# MELA Staging Verification Kit

Executes the 10 scenarios from `FINANCIAL_INTEGRITY_NOTES.md` plus the
migration-0058 precheck and the legacy subscription mapping audit.

**Status: PREPARED, NOT EXECUTED.** The development environment has only the
anon/publishable key; no service-role key, no direct Postgres connection, and
no `psql`/`supabase` CLI. The live Supabase project in `.env` does not yet
have migrations 0055–0058 applied (verified: `account_subscriptions`,
`account_billing_options`, `fund_transfers` tables and all new RPCs return
404). Nothing below has been run against a database.

**2026-11 patch — two migration defects fixed after a live staging failure:**

1. `0055` section 4 (personal provisioning DO block) ran while the legacy
   `check_business_limit()` from migration 0030 was still active. That old
   trigger caps ALL businesses at 3 with no Personal exemption, so every
   owner already holding 3 workspaces failed their Personal insert
   (`P0001: You can register a maximum of 3 businesses per account`).
   Fixed: the legacy trigger is suspended during provisioning and restored
   afterwards, with an exception handler so it is re-enabled even on error.
2. `0057` expenses category constraint omitted `taxes_fees`, a live frontend
   category; the `ADD CONSTRAINT` would have failed on any existing row
   using it. Fixed: category included, plus a diagnostic query in comments.

After the failed run, execute `00_state_check.sql` first to see whether
anything committed, then re-run the patched 0055 (idempotent).

## Prerequisites

1. A STAGING Supabase project (never production) with migrations 0001–0054
   already applied, or a fresh project with the full chain.
2. One of: service_role key + SQL editor, direct Postgres connection
   (`DATABASE_URL` + psql), or the Supabase CLI.
3. A disposable test user on staging (sign up in the staging app; confirm
   email; complete onboarding choosing "Add a Business"; optionally add a
   second business for scenario R8).

## Execution order

| Step | File | Requires | Validates |
|---|---|---|---|
| 0 | `00_state_check.sql` | SQL access | What (if anything) committed from the failed 0055 |
| 1 | Re-apply patched `0055_account_subscription_architecture.sql` | SQL access | Note the `RAISE NOTICE` plan counts |
| 2 | `02_legacy_mapping_audit.sql` | SQL access | No wrong downgrades; no phantom 'pro'; trials preserved |
| 3 | `01_precheck_0058.sql` | SQL access | 0 duplicate personal workspaces; 0 stale pointers |
| 4 | Apply `0056`, `0057`, `0058` | SQL access | — |
| 5 | `03_scenarios.sql` | SQL access, test owner | S5, S6 (limits), duplicate-personal block, withdrawal category |
| 6 | `rpc_tests.mjs` | anon key + test user credentials | R1–R4, R8, R9 (transfers, idempotency, reversal, RLS) |
| 7 | App UI walk-through | staging app | S7 report exclusion, S10 user-visible flows, mobile/desktop |

Run the RPC tests:

```
node staging/rpc_tests.mjs <STAGING_URL> <ANON_KEY> <TEST_EMAIL> <TEST_PASSWORD>
```

Each RPC test prints PASS/FAIL with the HTTP status and payload — paste actual
errors into the final report.

## Scenario → test mapping

| # | Scenario | Where |
|---|---|---|
| S1 | Transfer + linked records | `rpc_tests.mjs` R1, R1b |
| S2 | Duplicate submission / idempotency | `rpc_tests.mjs` R2 |
| S3 | Reversal net-zero | `rpc_tests.mjs` R3, R3b, R3c |
| S4 | Personal uniqueness + protection | `03_scenarios.sql` (unique index), `rpc_tests.mjs` R4 |
| S5 | Business limits per plan | `03_scenarios.sql` |
| S6 | Personal excluded from limits | `03_scenarios.sql` |
| S7 | Owner withdrawals excluded from reports | App UI (query filter is JS — verify dashboard & reports show no owner_withdrawal in expenses after creating a transfer) |
| S8 | Multiple businesses → one Personal | `rpc_tests.mjs` R8, R8b |
| S9 | RLS / admin authorization | `rpc_tests.mjs` R9 (anon); admin actions via staging admin panel with a non-admin user (expect denial) |
| S10 | Migration order + rollback safety | Apply 0055–0058 in order on staging; verify app boots and users log in; rollback SQL is in `ACCOUNT_SUBSCRIPTION_IMPLEMENTATION_REPORT.md` |

## Data cleanup

The cleanup script is at the bottom of `03_scenarios.sql`. Delete transfer-
linked rows first (`on delete restrict`), then businesses, then the test
user's profile rows, then remove the auth user via the staging dashboard.
