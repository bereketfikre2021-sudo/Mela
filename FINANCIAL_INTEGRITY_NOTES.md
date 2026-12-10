# Financial Integrity Analysis — Fund Transfers & Account Subscriptions

**Validation scope**: static code and SQL analysis of migrations 0055–0058 and the
frontend financial paths. No live database was available in this environment; all
behavioral claims below are derived from the SQL and TypeScript as written, and must
be confirmed on staging before deploy (see "Required staging tests").

## Transfer execution (`execute_fund_transfer` RPC, migration 0057)

**Atomicity.** The business expense row, the personal income row, and the
`fund_transfers` row are all inserted inside one PL/pgSQL function body. PL/pgSQL
runs in the caller's transaction, so all three inserts commit together or none do.

**Idempotency.** `fund_transfers.idempotency_key` has a UNIQUE index. A second call
with the same key finds the existing row and returns it with `already_exists: true`
without creating duplicates. The frontend passes a fresh `crypto.randomUUID()` per
submission, so retries of the same logical action must reuse the same key at the
call site (the current FundTransferPage generates one key per submit click).

**Linkage.** `fund_transfers.business_expense_id` and `fund_transfers.personal_income_id`
point at the two transaction rows; both rows carry `fund_transfer_id` back. The
personal income row also snapshots `source_business_id` and `source_business_name`
so history remains readable even if the business is later renamed or deleted
(business delete is `on delete restrict` on fund_transfers, so a business with
transfer history cannot be hard-deleted).

## Owner withdrawal isolation

- `expenses.category = 'owner_withdrawal'` is excluded at query level by
  `.neq('category', 'owner_withdrawal')` in `financials.ts` (dashboard) and
  `reportData.ts` (reports).
- A JS-level guard in the `reportData.ts` category aggregation is a second layer.
- Owner withdrawals therefore never affect: operating expenses, gross/net profit,
  expense summaries, or expense category breakdowns.
- COGS, inventory valuation, and the F1 profit formula are untouched — transfers
  never touch `sales`, `sale_items`, or `products`.

## Transfer reversal (`reverse_fund_transfer` RPC)

- The original `fund_transfers` row is marked `status='reversed'` — never deleted.
- A corrective income entry is inserted on the business side (cancels the withdrawal).
- A corrective expense entry is inserted on the personal side (cancels the income).
- Both originals remain for audit; the reversal row links via `reversal_of`.
- **Double-counting check**: the corrective entries use `source='other'` (income) and
  `category='other'` (expense), which are NOT excluded by the owner_withdrawal
  filter — correct, because they must appear in reports to cancel the originals.
  Net effect of transfer + reversal on each side is zero.
- Reversal is rejected if the transfer is already reversed.

## Multiple businesses → one Personal workspace

Each transfer is independent: its own `fund_transfers` row, its own business
expense, its own personal income entry. The personal workspace accumulates
`business_transfer` income entries from all businesses; `get_fund_transfers` and the
personal income list show `business_name` per entry. No cross-business contamination
is possible because every query is scoped by `owner_id` + `fund_transfer_id`.

## Personal balance calculation

Personal balance (income minus expenses) uses `income_entries` (all sources,
including `business_transfer`) minus personal `expenses`. Business revenue never
enters this figure automatically — only explicit transfers appear as
`business_transfer` income.

## Balance validation limitation (known, by design)

MELA does not maintain a real-time cash/bank balance per business. The transfer RPC
does not and cannot verify available funds. The UI shows a warning banner on the
transfer form. This is documented, not hidden.

## Subscription entitlement mapping (migration 0055)

- Old `premium` + `active`/`grace` → account `plan='premium'` (3 business slots).
- Everything else → `plan='standard'` (1 slot).
- `pro` is NEVER auto-assigned — only explicit admin action or paid upgrade.
- Trial dates preserved; no user is charged again or cancelled.
- A `RAISE NOTICE` DO block logs post-migration plan counts for verification.
- Personal workspace: never counted toward business limits, cannot be deactivated
  (`set_business_active` raises), cannot be deleted (API guard + DB restrict),
  and is unique per owner (migration 0058 partial unique index).

## Required staging tests

**Prepared but NOT executed** — the development environment has no database
access beyond an anon key (all cross-user queries are RLS-blocked; no
service-role key, no Postgres connection, no Supabase CLI), and the project
in `.env` does not yet have migrations 0055–0058 applied.

The full executable kit is in `staging/`:

- `01_precheck_0058.sql` — duplicate personal + stale pointer precheck
- `02_legacy_mapping_audit.sql` — wrong-downgrade and phantom-pro detection
- `03_scenarios.sql` — limit, uniqueness, and category scenarios (SQL level)
- `rpc_tests.mjs` — authenticated transfer/reversal/RLS scenarios
- `README.md` — runbook, prerequisites, PASS/FAIL mapping for all 10 items

These must be executed on a staging project before deploy.

1. Create test user with 2 businesses; execute transfer; verify both rows + link.
2. Retry same idempotency key; verify no duplicate.
3. Reverse the transfer; verify both sides corrected, originals preserved.
4. Verify profit reports exclude the `owner_withdrawal` expense.
5. Verify personal balance includes only the transfer income, not business revenue.
6. Transfer from 2 different businesses; verify separate, correctly attributed entries.
7. Attempt to create a second personal workspace; verify unique index blocks it.
8. Attempt `set_business_active(personal_id, false)`; verify RPC raises.
9. Attempt downgrade with more active businesses than the target plan allows;
   verify wizard validation and RPC limit enforcement.
10. Verify Standard/Pro/Premium users can create 1/2/3 businesses respectively
    and are blocked at the limit.

## Remaining known limitations

1. No available-balance validation on transfers (manual verification required).
2. Plan billing changes on downgrade take effect at period end; the wizard only
   manages workspace active status. Admin can force-change via the account
   subscription panel.
3. Reversal corrective entries use generic `other` categories — visible in reports
   as ordinary transactions. A dedicated `transfer_reversal` category would be
   clearer but requires another migration; deferred.
4. Legacy per-business `subscriptions` rows remain for workspace feature limits
   (products, sales caps) during the transition. Account plan governs business
   count only — the two systems do not conflict because they control different
   entitlements.
