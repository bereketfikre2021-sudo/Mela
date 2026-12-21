/**
 * Admin data access.
 *
 * ALL queries go through adminSupabase — a separate client instance that
 * sends `x-admin-client: true` header. The RLS is_admin() policies check
 * this header, so admin SELECT policies NEVER fire when the same user is
 * browsing the customer-facing app (which uses the shared `supabase` client
 * without the header).
 *
 * This is the correct fix for the data-leak issue where an admin user saw
 * all customers' data in the customer app.
 */
import { adminSupabase as db } from './adminSupabase'
import type {
  AdminBusiness, AdminPaymentSubmission, AdminPlanLimits,
  AdminStaffMember, AdminSubscription, SiteSetting,
  BillingOption, BillingOptionInput,
  AccountSubscriptionAdmin, AdminBusinessWithStatus,
} from './types'

// ── Billing Options (legacy subscription_billing_options) ───────────────────

export async function getBillingOptions(): Result<BillingOption[]> {
  if (!db) return noClient()
  const { data, error } = await db
    .from('subscription_billing_options')
    .select('*')
    .order('display_order', { ascending: true })
  if (error) return { data: null, error: { message: error.message } }
  return { data: data as BillingOption[], error: null }
}

export async function createBillingOption(input: BillingOptionInput): Result<BillingOption> {
  if (!db) return noClient()
  const { data, error } = await db
    .from('subscription_billing_options')
    .insert(input)
    .select('*')
    .single()
  if (error) return { data: null, error: { message: error.message } }
  return { data: data as BillingOption, error: null }
}

export async function updateBillingOption(id: string, patch: Partial<BillingOptionInput>): Result<BillingOption> {
  if (!db) return noClient()
  const { data, error } = await db
    .from('subscription_billing_options')
    .update(patch)
    .eq('id', id)
    .select('*')
    .single()
  if (error) return { data: null, error: { message: error.message } }
  return { data: data as BillingOption, error: null }
}

export async function deleteBillingOption(id: string): Promise<{ error: { message: string } | null }> {
  if (!db) return { error: { message: 'Not configured' } }
  const { count } = await db
    .from('payment_submissions')
    .select('id', { count: 'exact', head: true })
    .eq('billing_option_id', id)
    .eq('status', 'approved')
  if ((count ?? 0) > 0) {
    return { error: { message: 'Cannot delete: this option has active subscriptions attached.' } }
  }
  const { error } = await db
    .from('subscription_billing_options')
    .delete()
    .eq('id', id)
  return { error: error ? { message: error.message } : null }
}

// ── Account Billing Options (account_billing_options) ────────────────────────

export interface AccountBillingOptionAdmin {
  id: string
  plan: 'standard' | 'pro' | 'premium'
  billing_cycle: 'monthly' | 'quarterly' | 'biannual' | 'yearly'
  price_etb: number
  is_active: boolean
  is_featured: boolean
  display_order: number
  badge_text: string | null
  created_at: string
  updated_at: string
}

export async function getAccountBillingOptions(): Result<AccountBillingOptionAdmin[]> {
  if (!db) return noClient()
  const { data, error } = await db
    .from('account_billing_options')
    .select('*')
    .order('display_order', { ascending: true })
  if (error) return { data: null, error: { message: error.message } }
  return { data: data as AccountBillingOptionAdmin[], error: null }
}

export async function updateAccountBillingOption(
  id: string,
  patch: Partial<Pick<AccountBillingOptionAdmin, 'price_etb' | 'is_active' | 'is_featured' | 'badge_text' | 'display_order'>>
): Result<void> {
  if (!db) return noClient()
  const { error } = await db
    .from('account_billing_options')
    .update({ ...patch, updated_at: new Date().toISOString() })
    .eq('id', id)
  if (error) return { data: null, error: { message: error.message } }
  return { data: undefined, error: null }
}

export async function createAccountBillingOption(
  input: Pick<AccountBillingOptionAdmin, 'plan' | 'billing_cycle' | 'price_etb' | 'badge_text' | 'is_active' | 'is_featured' | 'display_order'>
): Result<AccountBillingOptionAdmin> {
  if (!db) return noClient()
  const { data, error } = await db
    .from('account_billing_options')
    .insert(input)
    .select('*')
    .single()
  if (error) return { data: null, error: { message: error.message } }
  return { data: data as AccountBillingOptionAdmin, error: null }
}

export async function deleteAccountBillingOption(id: string): Promise<{ error: { message: string } | null }> {
  if (!db) return { error: { message: 'Supabase not configured' } }
  const { error } = await db
    .from('account_billing_options')
    .delete()
    .eq('id', id)
  return { error: error ? { message: error.message } : null }
}

type Result<T> = Promise<{ data: T; error: null } | { data: null; error: { message: string } }>

function noClient() { return { data: null, error: { message: 'Supabase not configured' } } as const }

// ── Businesses ────────────────────────────────────────────────────────────────

export async function getAllBusinesses(search?: string): Result<AdminBusiness[]> {
  if (!db) return noClient()
  let q = db.from('businesses').select('*').order('created_at', { ascending: false }).limit(500)
  if (search) q = q.ilike('name', `%${search}%`)
  const { data, error } = await q
  if (error) return { data: null, error: { message: error.message } }
  return { data: data as AdminBusiness[], error: null }
}

export async function getBusiness(ownerId: string): Result<AdminBusiness> {
  if (!db) return noClient()
  // Use maybeSingle + take first — owner may have multiple businesses
  const { data, error } = await db
    .from('businesses').select('*').eq('owner_id', ownerId)
    .order('created_at', { ascending: true }).limit(1).maybeSingle()
  if (error) return { data: null, error: { message: error.message } }
  if (!data) return { data: null, error: { message: 'No business found for this owner.' } }
  return { data: data as AdminBusiness, error: null }
}

export async function getBusinessById(businessId: string): Result<AdminBusiness> {
  if (!db) return noClient()
  const { data, error } = await db.from('businesses').select('*').eq('id', businessId).maybeSingle()
  if (error) return { data: null, error: { message: error.message } }
  if (!data) return { data: null, error: { message: 'Business not found.' } }
  return { data: data as AdminBusiness, error: null }
}

export async function adminUpdateBusiness(
  id: string,
  patch: Partial<Pick<AdminBusiness, 'name' | 'owner_name' | 'phone' | 'closing_time' | 'language' | 'type'>>
): Result<AdminBusiness> {
  if (!db) return noClient()
  // Update first, then fetch separately — avoids maybeSingle() returning null
  // when the admin UPDATE policy exists but the chained SELECT sees a different context
  const { error: updateError } = await db.from('businesses').update(patch).eq('id', id)
  if (updateError) return { data: null, error: { message: updateError.message } }
  const { data, error: fetchError } = await db.from('businesses').select('*').eq('id', id).maybeSingle()
  if (fetchError) return { data: null, error: { message: fetchError.message } }
  if (!data) return { data: null, error: { message: 'Business not found.' } }
  return { data: data as AdminBusiness, error: null }
}

export async function adminCreateProduct(
  ownerId: string,
  businessId: string,
  input: { name: string; selling_price: number; cost_price: number | null; stock_quantity: number; unit: string; category: string | null }
): Result<AdminProduct> {
  if (!db) return noClient()
  const { data, error } = await db.from('products').insert({
    ...input, owner_id: ownerId, business_id: businessId, sku: null, image_url: null, barcode: null,
  }).select('*').single()
  if (error) return { data: null, error: { message: error.message } }
  return { data: data as AdminProduct, error: null }
}

export async function getSalesForOwner(ownerId: string): Result<{ today: number; total: number; todayCount: number; totalCount: number }> {
  if (!db) return noClient()
  const todayStart = new Date(); todayStart.setHours(0,0,0,0)
  const [allRes, todayRes] = await Promise.all([
    db.from('sales').select('total').eq('owner_id', ownerId).eq('payment_status', 'paid'),
    db.from('sales').select('total').eq('owner_id', ownerId).eq('payment_status', 'paid').gte('sold_at', todayStart.toISOString()),
  ])
  const total      = (allRes.data   ?? []).reduce((s: number, r: { total: number }) => s + r.total, 0)
  const today      = (todayRes.data ?? []).reduce((s: number, r: { total: number }) => s + r.total, 0)
  return { data: { today, total, todayCount: todayRes.data?.length ?? 0, totalCount: allRes.data?.length ?? 0 }, error: null }
}

export async function getExpensesForOwner(ownerId: string): Result<{ today: number; total: number }> {
  if (!db) return noClient()
  const todayStart = new Date(); todayStart.setHours(0,0,0,0)
  const [allRes, todayRes] = await Promise.all([
    db.from('expenses').select('amount').eq('owner_id', ownerId),
    db.from('expenses').select('amount').eq('owner_id', ownerId).gte('expense_date', todayStart.toISOString().slice(0,10)),
  ])
  const total = (allRes.data   ?? []).reduce((s: number, r: { amount: number }) => s + r.amount, 0)
  const today = (todayRes.data ?? []).reduce((s: number, r: { amount: number }) => s + r.amount, 0)
  return { data: { today, total }, error: null }
}

// ── Subscriptions ─────────────────────────────────────────────────────────────

export async function getAllSubscriptions(): Result<AdminSubscription[]> {
  if (!db) return noClient()
  const { data, error } = await db
    .from('subscriptions').select('*').order('updated_at', { ascending: false }).limit(500)
  if (error) return { data: null, error: { message: error.message } }
  return { data: data as AdminSubscription[], error: null }
}

export async function getSubscriptionForOwner(ownerId: string): Result<AdminSubscription | null> {
  if (!db) return noClient()
  // Read from account_subscriptions (new account-level table)
  const { data, error } = await db
    .from('account_subscriptions')
    .select('*')
    .eq('owner_id', ownerId)
    .maybeSingle()
  if (error) return { data: null, error: { message: error.message } }
  // Map to AdminSubscription shape so the existing UI still works
  if (!data) return { data: null, error: null }
  return {
    data: {
      id:                   data.id,
      owner_id:             data.owner_id,
      business_id:          null,
      plan:                 data.plan,
      status:               data.status,
      billing_cycle:        data.billing_cycle ?? 'monthly',
      current_period_start: data.current_period_start,
      current_period_end:   data.current_period_end,
      trial_ends_at:        data.trial_ends_at,
      grace_ends_at:        data.grace_ends_at,
      cancelled_at:         data.cancelled_at ?? null,
      updated_at:           data.updated_at,
    } as AdminSubscription,
    error: null,
  }
}

export async function overrideSubscription(
  id: string,
  patch: Partial<Pick<AdminSubscription, 'plan' | 'status' | 'current_period_end' | 'grace_ends_at'>>
): Result<void> {
  if (!db) return noClient()
  const { error } = await db.from('subscriptions').update(patch).eq('id', id)
  if (error) return { data: null, error: { message: error.message } }
  return { data: undefined, error: null }
}

// ── Payment submissions ───────────────────────────────────────────────────────

export async function getAllPaymentSubmissions(
  status?: 'pending' | 'approved' | 'rejected'
): Result<AdminPaymentSubmission[]> {
  if (!db) return noClient()
  let q = db.from('payment_submissions').select('*').order('submitted_at', { ascending: false }).limit(200)
  if (status) q = q.eq('status', status)
  const { data, error } = await q
  if (error) return { data: null, error: { message: error.message } }
  return { data: data as AdminPaymentSubmission[], error: null }
}

export async function getPaymentSubmission(id: string): Result<AdminPaymentSubmission> {
  if (!db) return noClient()
  const { data, error } = await db.from('payment_submissions').select('*').eq('id', id).single()
  if (error) return { data: null, error: { message: error.message } }
  return { data: data as AdminPaymentSubmission, error: null }
}

export async function approvePayment(submission: AdminPaymentSubmission): Result<void> {
  if (!db) return noClient()

  // Use the new account-level activation RPC if account_billing_option_id is set
  if (submission.account_billing_option_id) {
    const { error } = await db.rpc('activate_account_subscription', {
      p_owner_id:              submission.owner_id,
      p_plan:                  submission.account_plan ?? submission.plan,
      p_billing_cycle:         submission.billing_cycle ?? 'monthly',
      p_payment_submission_id: submission.id,
    })
    if (!error) return { data: undefined, error: null }
    // Fall through to legacy if new RPC fails
    console.warn('[approvePayment] activate_account_subscription failed, falling back:', error.message)
  }

  // Legacy per-business activation (old submissions without account_billing_option_id)
  if (submission.billing_option_id) {
    const { error } = await db.rpc('activate_subscription', {
      p_business_id:           submission.business_id,
      p_billing_option_id:     submission.billing_option_id,
      p_payment_submission_id: submission.id,
    })
    if (!error) return { data: undefined, error: null }
  }

  // Final legacy fallback
  const { error } = await db.rpc('activate_subscription', {
    p_business_id:           submission.business_id,
    p_plan:                  submission.plan,
    p_billing_cycle:         submission.billing_cycle ?? 'monthly',
    p_payment_submission_id: submission.id,
  })
  if (error) return { data: null, error: { message: error.message } }
  return { data: undefined, error: null }
}

export async function rejectPayment(id: string, notes?: string): Result<void> {
  if (!db) return noClient()
  const { error } = await db.rpc('reject_payment_submission', {
    p_submission_id:  id,
    p_reviewer_notes: notes ?? null,
  })
  if (error) return { data: null, error: { message: error.message } }
  return { data: undefined, error: null }
}

// ── Plan limits ───────────────────────────────────────────────────────────────

export async function getPlanLimits(): Result<AdminPlanLimits[]> {
  if (!db) return noClient()
  const { data, error } = await db.from('plan_limits').select('*').order('plan')
  if (error) return { data: null, error: { message: error.message } }
  return { data: data as AdminPlanLimits[], error: null }
}

export async function updatePlanLimits(
  plan: string,
  patch: Partial<Omit<AdminPlanLimits, 'plan' | 'updated_at'>>
): Result<void> {
  if (!db) return noClient()
  const { error } = await db.from('plan_limits').update(patch).eq('plan', plan)
  if (error) return { data: null, error: { message: error.message } }
  return { data: undefined, error: null }
}

// ── Site settings ─────────────────────────────────────────────────────────────

export async function getSiteSettings(): Result<SiteSetting[]> {
  if (!db) return noClient()
  const { data, error } = await db.from('site_settings').select('*').order('key')
  if (error) return { data: null, error: { message: error.message } }
  return { data: data as SiteSetting[], error: null }
}

export async function updateSiteSetting(key: string, value: string): Result<void> {
  if (!db) return noClient()
  const { error } = await db
    .from('site_settings')
    .upsert({ key, value, updated_at: new Date().toISOString() }, { onConflict: 'key' })
  if (error) return { data: null, error: { message: error.message } }
  return { data: undefined, error: null }
}

// ── Staff members ─────────────────────────────────────────────────────────────

export async function getAllStaff(ownerId?: string): Result<AdminStaffMember[]> {
  if (!db) return noClient()
  let q = db.from('staff_members').select('*').order('created_at', { ascending: false }).limit(500)
  if (ownerId) q = q.eq('owner_id', ownerId)
  const { data, error } = await q
  if (error) return { data: null, error: { message: error.message } }
  return { data: data as AdminStaffMember[], error: null }
}

// ── Activity log ──────────────────────────────────────────────────────────────

export async function getActivityLog(ownerId?: string, limit = 100) {
  if (!db) return noClient()
  let q = db.from('activity_log').select('*').order('created_at', { ascending: false }).limit(limit)
  if (ownerId) q = q.eq('owner_id', ownerId)
  const { data, error } = await q
  if (error) return { data: null, error: { message: error.message } }
  return { data: data ?? [], error: null }
}

// ── Dashboard stats ───────────────────────────────────────────────────────────

export async function getDashboardStats() {
  if (!db) return noClient()
  const [biz, subs, pending] = await Promise.all([
    db.from('businesses').select('id', { count: 'exact', head: true }),
    db.from('subscriptions').select('id', { count: 'exact', head: true }).eq('plan', 'premium'),
    db.from('payment_submissions').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
  ])
  return {
    data: {
      totalBusinesses:      biz.count     ?? 0,
      premiumSubscriptions: subs.count    ?? 0,
      pendingPayments:      pending.count ?? 0,
    },
    error: null,
  }
}

// ── Products (admin management) ──────────────────────────────────────────────

export interface AdminProduct {
  id: string; owner_id: string; name: string; sku: string | null
  selling_price: number; cost_price: number | null; stock_quantity: number
  unit: string; category: string | null; image_url: string | null
  barcode: string | null; created_at: string; updated_at: string
}

export async function getProductsForOwner(ownerId: string): Result<AdminProduct[]> {
  if (!db) return noClient()
  // Filter selling_price > 0 to exclude app-preset template products (price = 0 = unconfigured)
  const { data, error } = await db
    .from('products').select('*').eq('owner_id', ownerId).gt('selling_price', 0)
    .order('sort_order', { ascending: true }).order('created_at', { ascending: false }).limit(500)
  if (error) return { data: null, error: { message: error.message } }
  return { data: data as AdminProduct[], error: null }
}

export async function adminUpdateProduct(id: string, patch: Partial<AdminProduct>): Result<AdminProduct> {
  if (!db) return noClient()
  const { error: updateError } = await db.from('products').update(patch).eq('id', id)
  if (updateError) return { data: null, error: { message: updateError.message } }
  const { data, error: fetchError } = await db.from('products').select('*').eq('id', id).maybeSingle()
  if (fetchError) return { data: null, error: { message: fetchError.message } }
  if (!data) return { data: null, error: { message: 'Product not found.' } }
  return { data: data as AdminProduct, error: null }
}

export async function adminDeleteProduct(id: string): Promise<{ error: { message: string } | null }> {
  if (!db) return { error: { message: 'Not configured' } }
  const { error } = await db.from('products').delete().eq('id', id)
  return { error: error ? { message: error.message } : null }
}

// ── Subscription: grant / extend ─────────────────────────────────────────────

export async function grantSubscription(
  businessId: string,
  durationDays: number,
): Promise<{ error: { message: string } | null }> {
  if (!db) return { error: { message: 'Not configured' } }
  const { error } = await db.rpc('admin_grant_subscription', {
    p_business_id:  businessId,
    p_duration_days: durationDays,
  })
  return { error: error ? { message: error.message } : null }
}

export async function getBusinessesForOwner(ownerId: string): Result<AdminBusiness[]> {
  if (!db) return noClient()
  const { data, error } = await db.from('businesses').select('*').eq('owner_id', ownerId).order('created_at', { ascending: true })
  if (error) return { data: null, error: { message: error.message } }
  return { data: data as AdminBusiness[], error: null }
}

/** Fetch all users from admin_users table (has email) joined with their first business info */
export interface AdminUserRow {
  user_id:       string
  email:         string
  owner_name:    string
  phone:         string
  plan:          string
  plan_status:   string
  business_count: number
  business_types: string[]
  joined_at:     string
  businesses:    AdminBusiness[]
}

export async function getAllAdminUserRows(): Promise<{ data: AdminUserRow[] | null; error: { message: string } | null }> {
  if (!db) return { data: null, error: { message: 'Not configured' } }

  // Query businesses to get all owners (every real user has at least one business)
  // Join with account_subscriptions for the new plan tier
  const [bizRes, acctSubRes, emailRes] = await Promise.all([
    db.from('businesses').select('*').order('created_at', { ascending: true }).limit(5000),
    db.from('account_subscriptions').select('owner_id, plan, status').limit(5000),
    db.rpc('admin_get_user_emails').then(r => r),
  ])

  if (bizRes.error) return { data: null, error: { message: bizRes.error.message } }

  const allBiz: AdminBusiness[] = (bizRes.data ?? []) as AdminBusiness[]
  const acctSubs = acctSubRes.data ?? []
  // Email RPC returns jsonb array — may fail if migration not yet applied, degrade gracefully
  const emailRows: { user_id: string; email: string }[] = (() => {
    if (emailRes.error || !emailRes.data) return []
    if (Array.isArray(emailRes.data)) return emailRes.data as { user_id: string; email: string }[]
    return []
  })()

  // Build maps
  const bizByOwner: Record<string, AdminBusiness[]> = {}
  for (const b of allBiz) {
    if (!bizByOwner[b.owner_id]) bizByOwner[b.owner_id] = []
    bizByOwner[b.owner_id].push(b)
  }

  const acctSubByOwner: Record<string, { plan: string; status: string }> = {}
  for (const s of acctSubs) {
    acctSubByOwner[s.owner_id] = { plan: s.plan, status: s.status }
  }

  const emailByOwner: Record<string, string> = {}
  for (const u of emailRows) {
    emailByOwner[u.user_id] = u.email ?? ''
  }

  // Build one row per unique owner_id found in businesses
  const rows: AdminUserRow[] = []
  const seen = new Set<string>()

  for (const b of allBiz) {
    const oid = b.owner_id
    if (seen.has(oid)) continue
    seen.add(oid)

    const ownerBiz = bizByOwner[oid] ?? []
    const acctSub  = acctSubByOwner[oid]

    // Use the first NON-personal business for name/phone — the personal workspace
    // has phone='' and owner_name='User' which wipes out the real contact details.
    // Fall back to any business (including personal) if the user has no non-personal one.
    const nonPersonal = ownerBiz.filter(x => x.type !== 'personal')
    const profileBiz  = nonPersonal.length > 0 ? nonPersonal[0] : b

    rows.push({
      user_id:        oid,
      email:          emailByOwner[oid] ?? '',
      owner_name:     profileBiz.owner_name ?? '—',
      phone:          profileBiz.phone && profileBiz.phone.trim().length > 0
                        ? profileBiz.phone
                        : '—',
      plan:           acctSub?.plan ?? 'standard',
      plan_status:    acctSub?.status ?? 'active',
      business_count: ownerBiz.filter(x => x.type !== 'personal').length,
      business_types: [...new Set(ownerBiz.filter(x => x.type !== 'personal').map(x => x.type))],
      joined_at:      b.created_at,
      businesses:     ownerBiz,
    })
  }

  // Sort newest first
  rows.sort((a, b) => new Date(b.joined_at).getTime() - new Date(a.joined_at).getTime())

  return { data: rows, error: null }
}

// ── Account-level subscriptions ───────────────────────────────────────────────

/** Fetch the account_subscriptions row for a user. */
export async function getAccountSubscriptionForOwner(
  ownerId: string
): Result<AccountSubscriptionAdmin | null> {
  if (!db) return noClient()
  const { data, error } = await db
    .from('account_subscriptions')
    .select('*')
    .eq('owner_id', ownerId)
    .maybeSingle()
  if (error) return { data: null, error: { message: error.message } }
  return { data: data as AccountSubscriptionAdmin | null, error: null }
}

/** Activate or change the account-level subscription for a user (admin use). */
export async function activateAccountSubscriptionAdmin(
  ownerId: string,
  plan: 'standard' | 'pro' | 'premium',
  billingCycle: 'monthly' | 'quarterly' | 'biannual' | 'yearly',
  durationDays?: number
): Promise<{ error: { message: string } | null }> {
  if (!db) return { error: { message: 'Not configured' } }

  const cycleDays: Record<string, number> = {
    monthly: 30, quarterly: 90, biannual: 180, yearly: 365,
  }
  const days = durationDays ?? cycleDays[billingCycle] ?? 30
  const periodEnd = new Date()
  periodEnd.setDate(periodEnd.getDate() + days)

  const { error } = await db
    .from('account_subscriptions')
    .upsert({
      owner_id:             ownerId,
      plan,
      status:               'active',
      billing_cycle:        billingCycle,
      current_period_start: new Date().toISOString(),
      current_period_end:   periodEnd.toISOString(),
      trial_ends_at:        null,
      grace_ends_at:        null,
      updated_at:           new Date().toISOString(),
    }, { onConflict: 'owner_id' })

  return { error: error ? { message: error.message } : null }
}

/** Extend account subscription by N days. */
export async function extendAccountSubscription(
  ownerId: string,
  extraDays: number
): Promise<{ error: { message: string } | null }> {
  if (!db) return { error: { message: 'Not configured' } }

  // Fetch current expiry first
  const { data: existing } = await db
    .from('account_subscriptions')
    .select('current_period_end, status')
    .eq('owner_id', ownerId)
    .maybeSingle()

  const baseDate = existing?.current_period_end
    ? new Date(existing.current_period_end)
    : new Date()

  if (baseDate < new Date()) baseDate.setTime(new Date().getTime()) // if expired, extend from now
  baseDate.setDate(baseDate.getDate() + extraDays)

  const { error } = await db
    .from('account_subscriptions')
    .update({
      current_period_end: baseDate.toISOString(),
      status:             'active',
      grace_ends_at:      null,
      updated_at:         new Date().toISOString(),
    })
    .eq('owner_id', ownerId)

  return { error: error ? { message: error.message } : null }
}

/** Get all businesses for an owner including is_active flag. */
export async function getBusinessesWithStatusForOwner(ownerId: string): Result<AdminBusinessWithStatus[]> {
  if (!db) return noClient()
  const { data, error } = await db
    .from('businesses')
    .select('id, name, type, subtype, owner_id, is_active, created_at')
    .eq('owner_id', ownerId)
    .order('created_at', { ascending: true })
  if (error) return { data: null, error: { message: error.message } }
  return { data: data as AdminBusinessWithStatus[], error: null }
}