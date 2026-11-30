/**
 * Subscription data access — Phase 11 Stage 2.
 *
 * Thin wrappers over the shared Supabase anon-key client.
 * All queries are owner-scoped by RLS (owner_id = auth.uid()).
 * The client is null when env vars are not configured; each function
 * returns a clear error in that case.
 */
import { supabase } from '../../lib/supabase'
import type {
  BillingOptionPublic,
  PaymentSubmission,
  PaymentSubmissionInput,
  PlanLimits,
  Subscription,
  SubscriptionPlan,
} from './types'

type Result<T> = Promise<{ data: T; error: null } | { data: null; error: { message: string } }>

function noClient(): { data: null; error: { message: string } } {
  return { data: null, error: { message: 'Supabase is not configured.' } }
}

/**
 * Fetch the subscriptions row for the given business_id.
 * Returns null data (not error) if no row is found.
 */
export async function getSubscription(businessId: string): Result<Subscription | null> {
  if (!supabase) return noClient()
  const { data, error } = await supabase
    .from('subscriptions')
    .select('*')
    .eq('business_id', businessId)
    .maybeSingle()
  if (error) return { data: null, error: { message: error.message } }
  return { data: (data as Subscription) ?? null, error: null }
}

/** Fetch the plan_limits row for the given plan. */
export async function getPlanLimits(plan: SubscriptionPlan): Result<PlanLimits> {
  if (!supabase) return noClient()
  const { data, error } = await supabase
    .from('plan_limits')
    .select('*')
    .eq('plan', plan)
    .single()
  if (error) return { data: null, error: { message: error.message } }
  return { data: data as PlanLimits, error: null }
}

/**
 * Fetch payment_submissions for the current user (owner_id = auth.uid()),
 * ordered by submitted_at DESC, limited to 50 rows.
 * Uses owner_id not business_id — business_id doesn't exist on this table.
 */
export async function getPaymentHistory(_businessId: string): Result<PaymentSubmission[]> {
  if (!supabase) return noClient()
  const { data, error } = await supabase
    .from('payment_submissions')
    .select('id, plan, billing_cycle, amount_etb, payment_method, transaction_reference, status, submitted_at, reviewed_at, reviewer_notes, screenshot_url, created_at, updated_at')
    .order('submitted_at', { ascending: false })
    .limit(50)
  if (error) return { data: null, error: { message: error.message } }
  return { data: (data as PaymentSubmission[]) ?? [], error: null }
}

/** Insert a new payment_submissions row. */
export async function submitPayment(
  _businessId: string,
  ownerId: string,
  input: PaymentSubmissionInput
): Result<PaymentSubmission> {
  if (!supabase) return noClient()
  // Build only the columns that exist on the table.
  // business_id does NOT exist on payment_submissions — owner_id + RLS is enough.
  const row: Record<string, unknown> = {
    owner_id:              ownerId,
    plan:                  input.plan,
    amount_etb:            input.amount_etb,
    payment_method:        input.payment_method,
    transaction_reference: input.transaction_reference,
    screenshot_url:        input.screenshot_url ?? null,
  }
  // Send billing_option_id when provided (new flow); fall back to billing_cycle for old admin compat
  if (input.billing_option_id) {
    row.billing_option_id = input.billing_option_id
    row.quoted_price_etb  = input.amount_etb
  } else {
    // Normalise legacy billing_cycle to one of the two allowed values
    const cycle = (input.billing_cycle ?? 'monthly').toLowerCase()
    row.billing_cycle = cycle.startsWith('year') ? 'yearly' : 'monthly'
  }
  const { data, error } = await supabase
    .from('payment_submissions')
    .insert(row)
    .select('id, plan, billing_cycle, amount_etb, payment_method, transaction_reference, status, submitted_at, reviewed_at, reviewer_notes, screenshot_url, created_at, updated_at')
    .single()
  if (error) return { data: null, error: { message: error.message } }
  return { data: data as PaymentSubmission, error: null }
}

/** Fetch all site_settings rows (public read for authenticated users). */
export async function getSiteSettingsPublic(): Promise<Record<string, string>> {
  if (!supabase) return {}
  const { data } = await supabase.from('site_settings').select('key, value')
  if (!data) return {}
  return Object.fromEntries(data.map((r: { key: string; value: string }) => [r.key, r.value]))
}

/** Fetch active billing options via the public RPC. */
export async function getActiveBillingOptions(): Promise<BillingOptionPublic[]> {
  if (!supabase) return []
  const { data } = await supabase.rpc('get_active_billing_options')
  return (data as BillingOptionPublic[]) ?? []
}
