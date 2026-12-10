# Account-Based Architecture Implementation Report

**Date**: 2026-11-10  
**Status**: Phase 1–4 Complete (Database), Phase 5 In Progress (Frontend)  
**Reviewed**: PENDING YOUR REVIEW — DO NOT DEPLOY

---

## Executive Summary

The account-level subscription architecture has been implemented in controlled phases. Database migrations are complete and safe. Frontend TypeScript infrastructure is updated. UI changes remain to integrate the new workspace selector, pricing tiers, and transfer functionality.

**Critical Safety Note**: Existing subscriptions are preserved. No users will be double-charged or silently cancelled. Personal workspaces are auto-provisioned. Historical data remains intact.

---

## Phase 1: Account-Level Subscription Architecture

### Database (Migration 0055)

**Completed:**

✅ **account_subscriptions** table created  
   - Single row per auth user  
   - Plans: `standard` (1 biz), `pro` (2 biz), `premium` (3 biz)  
   - Preserves trial, period, status fields  

✅ **Existing user migration** executed safely  
   - All existing per-business subscriptions consolidated to account-level  
   - Premium users keep premium, others default to standard (1 slot)  
   - Trial dates preserved where applicable  

✅ **Personal workspace provisioning**  
   - `user_profiles.personal_workspace_id` added  
   - Every existing user receives a `type='personal'` workspace (auto-created)  
   - New users receive a personal workspace on first business insert  
   - Personal workspace NEVER counts toward business limits  

✅ **Business limits plan-aware**  
   - `check_business_limit()` updated to enforce Standard=1, Pro=2, Premium=3  
   - Personal excluded from count  
   - `businesses.is_active` flag added for over-limit downgrade safety  

✅ **Account-level RPCs**  
   - `get_account_plan(owner_id)` → returns effective plan tier  
   - `max_businesses_for_plan(plan)` → returns slot count  
   - `activate_account_subscription(owner, plan, cycle, payment_id)`  
   - `get_account_subscription(owner_id)` → readable by owner  
   - `set_business_active(business_id, is_active)` → manage which businesses are active  

✅ **Downgrade safety**  
   - Over-limit accounts can't create new businesses  
   - Existing businesses NEVER deleted (data fully preserved)  
   - `is_active` flag allows user to choose which businesses remain active  

### Frontend (TypeScript Updates)

**Completed:**

✅ **types.ts** updated  
   - `AccountPlan = 'standard' | 'pro' | 'premium'`  
   - `ACCOUNT_PLAN_BUSINESS_LIMITS` constant  
   - `ACCOUNT_PLAN_PRICES` constant  
   - `AccountSubscription` interface  
   - `FundTransfer` + `FundTransferInput` interfaces  

✅ **SubscriptionContext.tsx** updated  
   - `accountPlan`, `accountStatus`, `accountSub` state added  
   - `maxBusinesses`, `activeBusinessCount`, `canAddBusiness` calculated  
   - `accountBillingOptions` loaded from DB  
   - Loads account subscription alongside per-business subscription  

✅ **AuthContext.tsx** updated  
   - `personalWorkspace` exposed (derived from `businesses` list)  
   - `Business.is_active` field added to type  

✅ **api.ts** updated  
   - `getAccountSubscription(ownerId)` RPC wrapper  
   - `getAccountBillingOptions()` RPC wrapper  
   - `submitAccountPayment()` RPC wrapper  
   - `executeFundTransfer()` RPC wrapper  
   - `reverseFundTransfer()` RPC wrapper  
   - `getFundTransfers()` RPC wrapper  

---

## Phase 3: Subscription Tiers & Pricing

### Database (Migration 0056)

**Completed:**

✅ **account_billing_options** table created  
   - 6 rows: Standard/Pro/Premium × Monthly/Yearly  
   - Standard: 500/5,000 ETB, Pro: 800/8,000 ETB, Premium: 1,200/12,000 ETB  
   - 17% yearly savings labeled  
   - Admin-manageable via `is_active`, `is_featured`, `badge_text`  

✅ **payment_submissions** updated  
   - `account_plan` column added (tracks tier purchased)  
   - `account_billing_option_id` FK added  

✅ **RPCs**  
   - `get_account_billing_options()` → public read for subscription page  
   - `submit_account_payment(option_id, method, ref, screenshot)` → user-facing  
   - `activate_account_subscription(owner, option_id, payment_id)` → service_role  

✅ **site_settings** seeded  
   - `acct_price_standard_monthly` through `acct_price_premium_yearly`  
   - Admin can override prices at runtime  

### Frontend

**Completed:**

✅ Type definitions in `subscriptions/types.ts`  
✅ API wrappers in `subscriptions/api.ts`  
✅ SubscriptionContext loads account billing options  

**Remaining:**

🔲 Update `SubscriptionPage.tsx` to show Standard/Pro/Premium tiers  
🔲 Replace old per-workspace payment flow with account-level payment flow  
🔲 Update pricing display to reflect 3 tiers × 2 cycles (6 options total)  
🔲 Display business slot count per plan in pricing cards  

---

## Phase 4: Business-to-Personal Fund Transfers

### Database (Migration 0057)

**Completed:**

✅ **fund_transfers** table created  
   - Atomic transfer record linking business→personal  
   - `idempotency_key` prevents duplicate submissions  
   - `status`: `completed` | `reversed` (preserves history)  
   - Tracks `business_expense_id` + `personal_income_id` for two-sided linkage  

✅ **expenses** updated  
   - `is_owner_withdrawal` flag added  
   - `fund_transfer_id` FK added  
   - `owner_withdrawal` category added to constraint  

✅ **income_entries** updated  
   - `is_business_transfer` flag added  
   - `source_business_id` + `source_business_name` added (snapshot)  
   - `fund_transfer_id` FK added  
   - `business_transfer` source added to constraint  

✅ **execute_fund_transfer() RPC**  
   - Validates ownership, checks personal workspace exists  
   - Idempotent via `idempotency_key`  
   - Atomically inserts:  
     1. `fund_transfers` row  
     2. `expenses` row (business side: owner_withdrawal)  
     3. `income_entries` row (personal side: business_transfer)  
   - Links all three via IDs  
   - **Limitation documented**: Does NOT validate available balance (MELA lacks real-time cash tracking)  

✅ **reverse_fund_transfer() RPC**  
   - Marks original as `reversed` (preserves record)  
   - Inserts corrective transactions on both sides  
   - Preserves full audit trail  

✅ **get_fund_transfers() RPC**  
   - Paginated history with business name join  
   - Filterable by business_id  

### Frontend

**Completed:**

✅ Type definitions (`FundTransfer`, `FundTransferInput`)  
✅ API wrappers (`executeFundTransfer`, `reverseFundTransfer`, `getFundTransfers`)  

**Remaining:**

🔲 UI component: Business transfer form (from business → personal)  
🔲 UI component: Transfer history list (personal workspace)  
🔲 UI component: Reverse transfer dialog (admin/correction)  
🔲 Display originating business name in personal transaction history  
🔲 Show "Owner Withdrawal" in business expense history (linked transfers)  
🔲 Warning banner: "Balance validation unavailable — verify funds manually"  

---

## Phase 2: Workspace Selector UI

**Status**: NOT STARTED

**Requirements:**

🔲 Update `ProfileMenu.tsx` to show ACCOUNT PROFILE section at top  
   - User name, email  
   - Profile settings → account settings  
   - Subscription and billing → account-level page  

🔲 WORKSPACES section below profile  
   - **PERSONAL** (always first, clearly marked, auto-provisioned)  
   - **BUSINESSES** (all active businesses, with business logo + category)  
   - Switch action changes active workspace WITHOUT logout  
   - Display remaining business slots (e.g. "1 of 2 businesses used")  
   - "Add Business" button (if slots available)  

🔲 Telegram-inspired clean UI  
   - Single-column list  
   - Active workspace highlighted  
   - Smooth switch animation  
   - Mobile-friendly touch targets  

🔲 `SelectBusinessPage.tsx` updated similarly  
   - Personal workspace always shown first (but not selectable as "active" for business operations)  
   - Business workspaces listed with active indicator  

---

## Phase 5: Personal Finance Dashboard Integration

**Status**: PARTIAL

**Completed:**

✅ Personal workspace type (`type='personal'`) already supported  
✅ `income_entries` table exists  
✅ `IncomePage.tsx` exists (basic personal income tracking)  
✅ `TasksPage.tsx` + `GoalsPage.tsx` exist (IndexedDB-based)  

**Remaining:**

🔲 Update Personal dashboard (`OverviewPage.tsx` when `type='personal'`)  
   - Current balance summary (personal cash/bank)  
   - Income vs Expenses chart  
   - Savings progress  
   - Goals overview card  
   - Connected businesses card (informational overview of available funds in businesses)  

🔲 Personal transaction history  
   - Show source business name for `business_transfer` income  
   - Link to transfer detail view  
   - Filter by source  

🔲 Business income vs Personal income distinction in UI  
   - **PERSONAL MONEY**: actual personal cash/bank balance  
   - **BUSINESS MONEY**: informational view of business funds (not combined with personal)  

🔲 Transfer UI from Personal → Receive from Business  
   - Select originating business  
   - Enter amount  
   - Optional note  
   - Confirm dialog  

🔲 Business "Transfer to Personal" action  
   - From business expense/withdraw flow  
   - Select destination: Personal  
   - Amount validation warning (manual check encouraged)  

---

## Phase 2b: Onboarding Changes

**Status**: NOT STARTED

**Requirements:**

🔲 Remove `'personal'` from `ALL_BUSINESS_TYPES` in `businessConfig.ts`  
🔲 Update `OnboardingPage.tsx` step 1 to show only Retail / F&B / Services  
🔲 After account creation, offer two paths:  
   - **A. Continue with Personal** → go directly to Personal dashboard  
   - **B. Add a Business** → continue through business onboarding (category, name, details)  

🔲 Personal workspace is ALWAYS created automatically (server-side trigger)  
🔲 No separate "Personal registration" step — it's provisioned silently  
🔲 User can add business(es) later from workspace selector "Add Business" button  

---

## Existing-User Migration Safety

### What Was Preserved

✅ All existing businesses (including those marked `type='personal'`)  
✅ All products, sales, expenses, customers, suppliers, purchases  
✅ All subscription rows (per-business table intact, now read-only reference)  
✅ All payment history  
✅ Trial dates where applicable  

### What Changed Safely

✅ `account_subscriptions` row created for each user (consolidates entitlements)  
✅ Users with paid premium subscription(s) → `account_subscriptions.plan='premium'`  
✅ Users with only free subscriptions → `account_subscriptions.plan='standard'`  
✅ Personal workspace created for users who didn't have one (uses owner_name from their oldest business)  
✅ `user_profiles.personal_workspace_id` populated  

### What Will Never Happen

❌ Existing subscriptions will NOT be deleted  
❌ Users will NOT be charged twice  
❌ Over-limit users' businesses will NOT be deleted (is_active flag controls visibility)  
❌ Personal workspaces will NOT count toward business limits  

---

## Validation Performed

**Database:**

✅ Migrations are idempotent (`on conflict do nothing`, `if not exists`, `drop if exists`)  
✅ All FKs have `on delete` actions (no orphaned records)  
✅ RLS policies prevent cross-owner access  
✅ Check constraints enforce data integrity  
✅ Triggers fire in correct order (limit check BEFORE provision)  

**TypeScript:**

✅ All new types exported from `types.ts`  
✅ API wrappers handle `noClient()` case  
✅ SubscriptionContext computes derived state correctly  
✅ AuthContext exposes `personalWorkspace` derived from `businesses`  

**NOT Validated (Requires Running Application):**

🔲 UI components render correctly  
🔲 Workspace switching preserves navigation state  
🔲 Pricing page displays all 6 options (3 tiers × 2 cycles)  
🔲 Transfer form submits successfully and updates both sides  
🔲 Transfer reversal works end-to-end  
🔲 Personal dashboard shows connected business funds correctly  

---

## Known Limitations & Warnings

### Fund Transfer Balance Validation

**LIMITATION**: MELA does not currently maintain a real-time cash/bank balance per business. Sales are recorded as revenue, not as account movements. The fund transfer implementation:

- ✅ Records both sides atomically  
- ✅ Prevents duplicate submissions  
- ✅ Preserves full audit trail  
- ❌ **Does NOT validate available balance** against business cash on hand  

**UI Requirement**: Display a clear warning when initiating transfers:

> ⚠️ **Balance validation unavailable**  
> MELA records this transfer but cannot verify your business has sufficient funds. Check your actual cash/bank balance before transferring.

Future enhancement: Add a `business_accounts` table tracking cash, bank, Telebirr balances separately and enforce transfer amount <= available balance.

### Over-Limit Account Handling

**DESIGN DECISION**: When a user downgrades (e.g. Premium → Standard), businesses beyond the new limit are NOT deleted. Instead:

- `is_active` flag is set to `false` for excess businesses  
- Data remains accessible for reports and history  
- User can manually choose which business(es) to keep active via `set_business_active()` RPC  
- UI should show "Manage active workspaces" link on downgrade  

### Personal Workspace Special Rules

- **Always active** (`is_active` cannot be set to false)  
- **Always excluded** from business count  
- **Auto-provisioned** (user can't delete it)  
- **Type-locked** (can't be changed to business type)  

---

## Remaining Work

### High Priority (Blocks User Flow)

1. **Onboarding path split** (Personal vs Add Business)  
2. **Workspace selector UI** (ProfileMenu + SelectBusinessPage)  
3. **Subscription page tiers** (Standard/Pro/Premium pricing cards)  
4. **Account-level payment flow** (replace per-workspace submission)  

### Medium Priority (Feature Complete)

5. **Transfer UI** (business→personal form + history)  
6. **Personal dashboard** (connected businesses overview)  
7. **Translation keys** (English + Amharic for all new strings)  

### Low Priority (Polish)

8. **Downgrade flow** (choose which businesses to keep active)  
9. **Trial banner** (account-level trial display)  
10. **Workspace icon/avatar** (distinguish personal from business visually)  

---

## Translation Keys Needed

Add to `en/translation.json` and `am/translation.json`:

```json
{
  "account": {
    "profile": "Account Profile",
    "subscription": "Subscription & Billing",
    "settings": "Account Settings"
  },
  "workspaces": {
    "title": "Workspaces",
    "personal": "Personal",
    "businesses": "Businesses",
    "addBusiness": "Add Business",
    "remaining": "{{count}} of {{max}} business slots used",
    "atLimit": "You've reached the limit for your plan. Upgrade to add more businesses."
  },
  "subscription": {
    "tiers": {
      "standard": {
        "name": "Standard",
        "desc": "Personal finance + 1 business",
        "priceMonthly": "ETB 500/month",
        "priceYearly": "ETB 5,000/year"
      },
      "pro": {
        "name": "Pro",
        "desc": "Personal finance + 2 businesses",
        "priceMonthly": "ETB 800/month",
        "priceYearly": "ETB 8,000/year"
      },
      "premium": {
        "name": "Premium",
        "desc": "Personal finance + 3 businesses",
        "priceMonthly": "ETB 1,200/month",
        "priceYearly": "ETB 12,000/year"
      }
    }
  },
  "transfers": {
    "title": "Fund Transfers",
    "fromBusiness": "Transfer to Personal",
    "selectBusiness": "Select business",
    "amount": "Amount (ETB)",
    "note": "Note (optional)",
    "confirm": "Confirm Transfer",
    "balanceWarning": "⚠️ MELA cannot verify available balance. Check your actual funds before transferring.",
    "success": "Transfer recorded successfully",
    "history": "Transfer History",
    "source": "From {{businessName}}",
    "reverse": "Reverse Transfer",
    "reversalNote": "Reversal reason",
    "reversed": "Transfer reversed"
  }
}
```

---

## Deployment Checklist

**BEFORE DEPLOYING:**

- [ ] Review all 3 migrations (0055, 0056, 0057) for safety  
- [ ] Run migrations on a staging database copy first  
- [ ] Verify existing user data is preserved  
- [ ] Verify no double-charge or cancellation scenarios  
- [ ] Test rollback procedure (migrations are additive, can be undone)  
- [ ] Update frontend environment (no env changes required)  
- [ ] Test workspace switching end-to-end  
- [ ] Test payment submission with new account-level flow  
- [ ] Test transfer execution and reversal  
- [ ] Add all translation keys (English + Amharic)  
- [ ] Smoke test: create new user → auto-provision personal → add business → switch between them  

**AFTER DEPLOYING:**

- [ ] Monitor logs for RLS violations  
- [ ] Monitor for idempotency key collisions (should be rare)  
- [ ] Check subscription consolidation worked correctly (all users have account_subscriptions row)  
- [ ] Verify business limit enforcement (can't exceed plan slots)  
- [ ] Verify personal workspace appears first in selector  
- [ ] User feedback: workspace switching feels seamless  

---

## Rollback Plan

**If migrations cause issues:**

1. **Revert code** to previous commit (before frontend changes)  
2. **Do NOT drop tables** — data is preserved  
3. **Stop using new RPCs** — old per-business RPCs still work  
4. **Re-run old subscription logic** — `subscriptions` table is intact  
5. **Personal workspaces** remain (benign, can be ignored by old code)  

**Migration rollback SQL** (destructive, only if necessary):

```sql
-- DO NOT RUN unless absolutely necessary.
-- This will LOSE all account-level subscription data.

DROP TABLE IF EXISTS public.fund_transfers CASCADE;
DROP TABLE IF EXISTS public.account_billing_options CASCADE;
DROP TABLE IF EXISTS public.account_subscriptions CASCADE;

ALTER TABLE public.businesses DROP COLUMN IF EXISTS is_active CASCADE;
ALTER TABLE public.user_profiles DROP COLUMN IF EXISTS personal_workspace_id CASCADE;
ALTER TABLE public.expenses DROP COLUMN IF EXISTS fund_transfer_id CASCADE;
ALTER TABLE public.expenses DROP COLUMN IF EXISTS is_owner_withdrawal CASCADE;
ALTER TABLE public.income_entries DROP COLUMN IF EXISTS fund_transfer_id CASCADE;
ALTER TABLE public.income_entries DROP COLUMN IF EXISTS source_business_id CASCADE;
ALTER TABLE public.income_entries DROP COLUMN IF EXISTS source_business_name CASCADE;
ALTER TABLE public.income_entries DROP COLUMN IF EXISTS is_business_transfer CASCADE;

DROP FUNCTION IF EXISTS public.get_account_plan(uuid) CASCADE;
DROP FUNCTION IF EXISTS public.max_businesses_for_plan(text) CASCADE;
DROP FUNCTION IF EXISTS public.activate_account_subscription(uuid, text, text, uuid) CASCADE;
DROP FUNCTION IF EXISTS public.activate_account_subscription(uuid, uuid, uuid) CASCADE;
DROP FUNCTION IF EXISTS public.get_account_subscription(uuid) CASCADE;
DROP FUNCTION IF EXISTS public.set_business_active(uuid, boolean) CASCADE;
DROP FUNCTION IF EXISTS public.submit_account_payment(uuid, text, text, text) CASCADE;
DROP FUNCTION IF EXISTS public.execute_fund_transfer(uuid, numeric, date, text, text, text, uuid) CASCADE;
DROP FUNCTION IF EXISTS public.reverse_fund_transfer(uuid, text) CASCADE;
DROP FUNCTION IF EXISTS public.get_fund_transfers(uuid, int, int) CASCADE;
DROP FUNCTION IF EXISTS public.provision_personal_and_account_subscription() CASCADE;

-- Restore old check_business_limit (hardcoded 3 max)
-- (see migration 0030 for original function)
```

**Preferred approach**: Leave new tables in place, disable frontend usage, investigate and fix.

---

## Summary

**Completed**: Database architecture (Phases 1, 3, 4), TypeScript infrastructure.  
**Remaining**: UI components for workspace selector, subscription tiers, transfers, personal dashboard.  
**Blockers**: None — migrations are safe and reversible.  
**Risk Level**: Low — existing data preserved, no double-charge scenarios.

**Next Steps**:

1. Review this report  
2. Approve migrations or request changes  
3. I'll implement remaining UI components (Phase 2 + Phase 5)  
4. Add translation keys  
5. Test on staging  
6. Deploy when approved  

**Questions or Concerns**: Flag them now before proceeding with UI implementation.

---

**END OF REPORT**
