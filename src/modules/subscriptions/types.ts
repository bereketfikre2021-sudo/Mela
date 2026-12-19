/**
 * Subscription types — Phase 11 Stage 2 + Account Architecture.
 */

/** Legacy per-business plan (kept for backward compat with existing subscription rows). */
export type SubscriptionPlan = 'free' | 'premium'

/** Account-level plan — governs how many businesses the owner can have active.
 *  Single-plan model: 'premium' is the only purchasable plan. 'standard' is
 *  the internal free/trial tier, and 'pro' survives only as a legacy label
 *  for accounts grandfathered before the single-plan simplification. */
export type AccountPlan = 'standard' | 'pro' | 'premium'

/** All billing cycles supported. */
export type BillingCycle = 'monthly' | 'quarterly' | 'biannual' | 'yearly'

/** Maximum business workspaces per account plan (excluding Personal). */
export const ACCOUNT_PLAN_BUSINESS_LIMITS: Record<AccountPlan, number> = {
  standard: 1,
  pro:      2,
  premium:  3,
}

/**
 * Monthly-equivalent and full prices in ETB.
 * quarterly = 3 months, biannual = 6 months.
 * Single source of truth synced with DB seeds in 0061.
 */
export const ACCOUNT_PLAN_PRICES: Record<AccountPlan, Record<BillingCycle, number>> = {
  standard: { monthly: 500,  quarterly: 1350, biannual: 2500,  yearly: 5000  },
  pro:      { monthly: 800,  quarterly: 2160, biannual: 4000,  yearly: 8000  },
  premium:  { monthly: 1200, quarterly: 3240, biannual: 6000,  yearly: 12000 },
}

/**
 * Trial policy (single-plan model):
 * - Every new account gets one 30-day free trial of full Premium features.
 * - The account-level trial date is authoritative — per-business rows cannot
 *   extend it, and creating a new business never mints a fresh trial.
 * - During trial the FEATURES are unlocked (unlimited products, sales, etc.)
 *   but the BUSINESS SLOT count stays at 1, so trial users cannot stock up on
 *   workspaces they would lose after the trial.
 * - Trial expiry → 3-day grace → hard paywall. The only paid plan is Premium.
 */
export const TRIAL_BUSINESS_LIMIT = 1

/** Public billing option returned by get_active_billing_options() RPC. */
export interface BillingOptionPublic {
  id:              string
  name:            string
  duration_months: number
  price_etb:       number
  is_featured:     boolean
  display_order:   number
  badge_text:      string | null
}

export type SubscriptionStatus =
  | 'active'
  | 'pending_payment'
  | 'grace'
  | 'expired'
  | 'cancelled'

export interface Subscription {
  id: string
  business_id: string
  owner_id: string
  plan: SubscriptionPlan
  status: SubscriptionStatus
  trial_ends_at: string | null
  current_period_start: string | null
  current_period_end: string | null
  grace_ends_at: string | null
  cancelled_at: string | null
  created_at: string
  updated_at: string
}

export interface PlanLimits {
  plan: SubscriptionPlan
  max_products: number
  max_sales_per_month: number
  max_customers: number
  max_suppliers: number
  max_purchases_per_month: number
  inventory_history_days: number
  advanced_reports: boolean
  updated_at: string
}

export interface PaymentSubmission {
  id: string
  business_id: string
  owner_id: string
  plan: 'premium'
  billing_cycle: 'monthly' | 'yearly'
  amount_etb: number
  payment_method: string
  transaction_reference: string
  screenshot_url: string | null
  status: 'pending' | 'approved' | 'rejected'
  submitted_at: string
  reviewed_at: string | null
  reviewer_notes: string | null
  chapa_tx_ref: string | null
  created_at: string
  updated_at: string
}

export interface PaymentSubmissionInput {
  plan: 'premium'
  billing_cycle?: string
  billing_option_id?: string
  amount_etb: number
  payment_method: string
  transaction_reference: string
  screenshot_url?: string | null
}

// ── Account-level subscription ────────────────────────────────────────────────

export interface AccountSubscription {
  id: string
  owner_id: string
  plan: AccountPlan
  status: SubscriptionStatus
  trial_ends_at: string | null
  current_period_start: string | null
  current_period_end: string | null
  grace_ends_at: string | null
  billing_cycle: 'monthly' | 'yearly' | null
  created_at: string
  updated_at: string
}

/** Billing option for the account-level subscription (Standard/Pro/Premium × any cycle). */
export interface AccountBillingOption {
  id: string
  plan: AccountPlan
  billing_cycle: BillingCycle
  price_etb: number
  is_featured: boolean
  display_order: number
  badge_text: string | null
}

// ── Fund transfers ─────────────────────────────────────────────────────────────

export interface FundTransfer {
  id: string
  business_id: string
  business_name: string
  personal_workspace_id: string
  amount: number
  currency: string
  source_account: string | null
  destination_account: string | null
  transfer_date: string   // date string YYYY-MM-DD
  note: string | null
  status: 'completed' | 'reversed'
  reversal_of: string | null
  created_at: string
}

export interface FundTransferInput {
  business_id: string
  amount: number
  transfer_date?: string
  note?: string | null
  source_account?: string | null
  destination_account?: string | null
  idempotency_key?: string
}
