/**
 * SubscriptionContext — Phase 11 Stage 2 + Account Architecture.
 *
 * Provides plan entitlements and usage-based can* helpers to the whole app.
 * The DB enforces limits atomically; these helpers are UI-only feedback.
 *
 * Account-level entitlements (how many businesses) come from account_subscriptions.
 * Per-workspace entitlements (products, sales, etc.) come from the existing
 * per-business subscriptions table, preserved for backward compat.
 */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'

import { supabase } from '../../lib/supabase'
import { useAuth } from '../auth/AuthContext'
import { getAccountBillingOptions, getAccountSubscription, getPlanLimits, getSubscription } from './api'
import type {
  AccountBillingOption,
  AccountPlan,
  AccountSubscription,
  PlanLimits,
  SubscriptionPlan,
  SubscriptionStatus,
} from './types'
import { ACCOUNT_PLAN_BUSINESS_LIMITS as BISLIMITS, TRIAL_BUSINESS_LIMIT } from './types'

// ── Usage counts ──────────────────────────────────────────────────────────────

export interface UsageCounts {
  products: number
  customers: number
  suppliers: number
  salesThisMonth: number
  purchasesThisMonth: number
}

const DEFAULT_USAGE: UsageCounts = {
  products: 0,
  customers: 0,
  suppliers: 0,
  salesThisMonth: 0,
  purchasesThisMonth: 0,
}

// ── Context value ─────────────────────────────────────────────────────────────

export interface SubscriptionContextValue {
  plan: SubscriptionPlan
  status: SubscriptionStatus | null
  isActive: boolean
  limits: PlanLimits | null
  loading: boolean
  refresh: () => Promise<void>
  canAddProduct: () => boolean
  canAddCustomer: () => boolean
  canAddSupplier: () => boolean
  canAddSaleThisMonth: () => boolean
  canAddPurchaseThisMonth: () => boolean
  hasAdvancedReports: boolean
  usageCounts: UsageCounts
  // ── Trial ────────────────────────────────────────────────────────────────
  isInTrial: boolean        // trial running and not yet expired
  trialDaysLeft: number     // 0 when expired
  trialExpired: boolean     // trial ended AND no paid subscription
  isBlocked: boolean        // trial+grace both expired, no paid plan → hard block
  // ── Account-level subscription ────────────────────────────────────────────
  accountPlan: AccountPlan
  accountStatus: SubscriptionStatus | null
  accountSub: AccountSubscription | null
  maxBusinesses: number          // max non-personal workspaces for current account plan
  activeBusinessCount: number    // current non-personal workspaces (for limit display)
  canAddBusiness: boolean        // accountPlan allows at least one more business
  accountBillingOptions: AccountBillingOption[]
  accountIsInTrial: boolean      // trial running and not yet expired
  accountTrialDaysLeft: number   // days remaining in trial (0 when not in trial)
}

const SAFE_DEFAULTS: SubscriptionContextValue = {
  plan: 'free',
  status: null,
  isActive: false,
  limits: null,
  loading: false,
  refresh: async () => { /* no-op */ },
  canAddProduct: () => true,
  canAddCustomer: () => true,
  canAddSupplier: () => true,
  canAddSaleThisMonth: () => true,
  canAddPurchaseThisMonth: () => true,
  hasAdvancedReports: false,
  usageCounts: DEFAULT_USAGE,
  isInTrial: false,
  trialDaysLeft: 0,
  trialExpired: false,
  isBlocked: false,
  accountPlan: 'standard',
  accountStatus: null,
  accountSub: null,
  maxBusinesses: 1,
  activeBusinessCount: 0,
  canAddBusiness: true,
  accountBillingOptions: [],
  accountIsInTrial: false,
  accountTrialDaysLeft: 0,
}

const SubscriptionContext = createContext<SubscriptionContextValue>(SAFE_DEFAULTS)

export function useSubscription(): SubscriptionContextValue {
  return useContext(SubscriptionContext)
}

// ── Helpers ───────────────────────────────────────────────────────────────────

/** ISO string for midnight on the first day of the current month (UTC). */
function startOfCurrentMonth(): string {
  const now = new Date()
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString()
}

/** ISO string for midnight on the first day of the next month (UTC). */
function endOfCurrentMonth(): string {
  const now = new Date()
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1)).toISOString()
}

/** Fetch a simple count for a table. Returns 0 on error (optimistic). */
async function fetchTableCount(table: string, businessId?: string): Promise<number> {
  if (!supabase) return 0
  let q = supabase.from(table).select('id', { count: 'exact', head: true })
  if (businessId) q = q.eq('business_id', businessId)
  const { count } = await q
  return count ?? 0
}

async function fetchMonthlyCount(
  table: string,
  startOfMonth: string,
  endOfMonth: string,
  businessId?: string
): Promise<number> {
  if (!supabase) return 0
  let q = supabase
    .from(table)
    .select('id', { count: 'exact', head: true })
    .gte('created_at', startOfMonth)
    .lt('created_at', endOfMonth)
  if (businessId) q = q.eq('business_id', businessId)
  const { count } = await q
  return count ?? 0
}

// ── Provider ──────────────────────────────────────────────────────────────────

export function SubscriptionProvider({ children }: { children: ReactNode }) {
  const { status: authStatus, user, activeBusiness, businesses } = useAuth()

  const [plan, setPlan] = useState<SubscriptionPlan>('free')
  const [status, setStatus] = useState<SubscriptionStatus | null>(null)
  const [limits, setLimits] = useState<PlanLimits | null>(null)
  const [usage, setUsage] = useState<UsageCounts>(DEFAULT_USAGE)
  const [loading, setLoading] = useState(false)
  const [trialEndsAt, setTrialEndsAt] = useState<string | null>(null)
  // Legacy per-business paid window (mirrors account_subscriptions columns)
  const [periodEndsAt, setPeriodEndsAt] = useState<string | null>(null)
  const [graceEndsAt, setGraceEndsAt] = useState<string | null>(null)

  // Account-level subscription state
  const [accountSub, setAccountSub] = useState<AccountSubscription | null>(null)
  const [accountBillingOptions, setAccountBillingOptions] = useState<AccountBillingOption[]>([])

  // NOTE: supabase availability is checked inside each effect/callback below.
  // We must NOT return early here — that would violate React's Rules of Hooks
  // by placing hooks after a conditional return.

  const load = useCallback(async (businessId: string, userId: string) => {
    // No-op when Supabase is not configured (design-system preview, tests, etc.)
    if (!supabase) return
    setLoading(true)
    try {
      // 1. Fetch per-business subscription (backward compat for workspace feature limits)
      const { data: sub, error: subErr } = await getSubscription(businessId)
      if (subErr) {
        setPlan('free')
        setStatus(null)
        setLimits(null)
        setUsage(DEFAULT_USAGE)
        return
      }

      const resolvedPlan: SubscriptionPlan = sub?.plan ?? 'free'
      const resolvedStatus: SubscriptionStatus | null = sub?.status ?? null
      setPlan(resolvedPlan)
      setStatus(resolvedStatus)
      setTrialEndsAt(sub?.trial_ends_at ?? null)
      setPeriodEndsAt(sub?.current_period_end ?? null)
      setGraceEndsAt(sub?.grace_ends_at ?? null)

      // 2. Fetch plan limits
      const { data: planData } = await getPlanLimits(resolvedPlan)
      setLimits(planData)

      // 3. Fetch usage counts
      const startOfMonth = startOfCurrentMonth()
      const endOfMonth = endOfCurrentMonth()
      const [products, customers, suppliers, salesThisMonth, purchasesThisMonth] =
        await Promise.all([
          fetchTableCount('products', businessId),
          fetchTableCount('customers', businessId),
          fetchTableCount('suppliers', businessId),
          fetchMonthlyCount('sales', startOfMonth, endOfMonth, businessId),
          fetchMonthlyCount('purchases', startOfMonth, endOfMonth, businessId),
        ])
      setUsage({ products, customers, suppliers, salesThisMonth, purchasesThisMonth })

      // 4. Fetch account-level subscription
      const { data: acctSub } = await getAccountSubscription(userId)
      setAccountSub(acctSub)
    } finally {
      setLoading(false)
    }
  }, [])

  // Load billing options — called on mount and whenever refresh() is triggered
  const loadBillingOptions = useCallback(async () => {
    if (!supabase) return
    const opts = await getAccountBillingOptions()
    setAccountBillingOptions(opts)
  }, [])

  useEffect(() => {
    loadBillingOptions()
  }, [loadBillingOptions])

  // Load on mount and whenever the active business changes
  useEffect(() => {
    if (authStatus === 'authenticated' && user && activeBusiness) {
      void load(activeBusiness.id, user.id)
    } else if (authStatus === 'unauthenticated') {
      setPlan('free')
      setStatus(null)
      setLimits(null)
      setUsage(DEFAULT_USAGE)
      setTrialEndsAt(null)
      setPeriodEndsAt(null)
      setGraceEndsAt(null)
      setAccountSub(null)
      setLoading(false)
    }
  }, [authStatus, user, activeBusiness, load])

  const refresh = useCallback(async () => {
    if (activeBusiness && user) await load(activeBusiness.id, user.id)
    await loadBillingOptions()
  }, [activeBusiness, user, load, loadBillingOptions])

  // isActive: paid premium AND still inside its paid window.
  // Check BOTH the per-business subscription AND the account-level subscription
  // so users who subscribed via the new account system get full access even if
  // the per-business row hasn't been updated yet.
  // The paid window honours current_period_end plus a grace window
  // (explicit grace_ends_at, or 3 days after the period end) so a single
  // approved payment can never grant premium forever.
  const now = Date.now()
  const paidWindowOpen = (periodEndIso: string | null, graceEndIso: string | null): boolean => {
    if (!periodEndIso) return false // rows without a period are never treated as paid
    const grace = graceEndIso
      ? new Date(graceEndIso).getTime()
      : new Date(periodEndIso).getTime() + 3 * 24 * 60 * 60 * 1000
    return grace > now
  }

  const accountSubIsActive = !!accountSub && (
    accountSub.status === 'active' || accountSub.status === 'grace'
  ) && accountSub.plan !== 'standard'
    && paidWindowOpen(accountSub.current_period_end, accountSub.grace_ends_at)

  const isActive = accountSubIsActive ||
    (plan === 'premium' && (status === 'active' || status === 'grace')
      && paidWindowOpen(periodEndsAt, graceEndsAt))

  // ── Trial calculations (must come before can* helpers) ───────────────────
  const trialEnd  = trialEndsAt ? new Date(trialEndsAt).getTime() : 0
  // Account-level trial is authoritative when the account row exists;
  // legacy per-business rows can no longer extend the trial.
  const acctTrialEnd = accountSub?.trial_ends_at ? new Date(accountSub.trial_ends_at).getTime() : 0
  const effectiveTrialEnd = acctTrialEnd > 0 ? acctTrialEnd : trialEnd
  const isInTrial     = effectiveTrialEnd > 0 && now < effectiveTrialEnd
  const trialDaysLeft = isInTrial ? Math.ceil((effectiveTrialEnd - now) / (24 * 60 * 60 * 1000)) : 0
  // Access window that applies when not on an active paid plan: the trial end
  // for trialing users, or the (now lapsed) paid period end for ex-payers.
  // Both get the same 3-day grace before the hard paywall, matching the DB.
  const acctPaidEnd   = accountSub?.current_period_end ? new Date(accountSub.current_period_end).getTime() : 0
  const legacyPaidEnd = periodEndsAt ? new Date(periodEndsAt).getTime() : 0
  const paidEnd = Math.max(acctPaidEnd, legacyPaidEnd)
  const accessEnd     = paidEnd > effectiveTrialEnd ? paidEnd : effectiveTrialEnd
  const accessGraceEnd = accessEnd + 3 * 24 * 60 * 60 * 1000
  const trialExpired  = accessEnd > 0 && now >= accessEnd && !isActive
  const isBlocked     = trialExpired && now >= accessGraceEnd

  // can* helpers — bypass ALL limits during trial or on paid premium
  // The DB enforces atomically; these are UI-only pre-checks
  const canAddProduct = useCallback((): boolean => {
    if (isInTrial || isActive) return true   // trial/premium = unlimited
    if (!limits) return true
    return usage.products < limits.max_products
  }, [isInTrial, isActive, limits, usage.products])

  const canAddCustomer = useCallback((): boolean => {
    if (isInTrial || isActive) return true
    if (!limits) return true
    return usage.customers < limits.max_customers
  }, [isInTrial, isActive, limits, usage.customers])

  const canAddSupplier = useCallback((): boolean => {
    if (isInTrial || isActive) return true
    if (!limits) return true
    return usage.suppliers < limits.max_suppliers
  }, [isInTrial, isActive, limits, usage.suppliers])

  const canAddSaleThisMonth = useCallback((): boolean => {
    if (isInTrial || isActive) return true
    if (!limits) return true
    return usage.salesThisMonth < limits.max_sales_per_month
  }, [isInTrial, isActive, limits, usage.salesThisMonth])

  const canAddPurchaseThisMonth = useCallback((): boolean => {
    if (isInTrial || isActive) return true
    if (!limits) return true
    return usage.purchasesThisMonth < limits.max_purchases_per_month
  }, [isInTrial, isActive, limits, usage.purchasesThisMonth])

  const hasAdvancedReports = (isInTrial || isActive) ? true : (limits?.advanced_reports ?? false)

  // ── Account-level entitlements ─────────────────────────────────────────────
  const accountPlan: AccountPlan = (() => {
    if (!accountSub) return 'standard'
    const trialEndTime = accountSub.trial_ends_at ? new Date(accountSub.trial_ends_at).getTime() : 0
    const inTrial = trialEndTime > now
    // During trial: show the user's stored plan label (for display), but
    // maxBusinesses will use TRIAL_BUSINESS_LIMIT (1) so they can't create
    // 3 businesses in trial and expect to keep them when they pay.
    // After trial: use the actual paid plan if active/grace, else standard.
    if (inTrial) return accountSub.plan  // display the plan they're trialing
    if (accountSub.status === 'active' || accountSub.status === 'grace') return accountSub.plan
    return 'standard'
  })()
  const accountIsInTrial = (() => {
    if (!accountSub?.trial_ends_at) return false
    return new Date(accountSub.trial_ends_at).getTime() > now
  })()
  const accountStatus = accountSub?.status ?? null
  // During trial: cap at TRIAL_BUSINESS_LIMIT (1) so trial doesn't grant 3 slots
  const maxBusinesses = accountIsInTrial
    ? TRIAL_BUSINESS_LIMIT
    : BISLIMITS[accountPlan]
  // Count active non-personal businesses from the businesses array
  const activeBusinessCount = (businesses ?? []).filter(
    b => b.type !== 'personal' && (b as { is_active?: boolean }).is_active !== false
  ).length
  const canAddBusiness = activeBusinessCount < maxBusinesses

  const value = useMemo<SubscriptionContextValue>(
    () => ({
      plan,
      status,
      isActive,
      limits,
      loading,
      refresh,
      canAddProduct,
      canAddCustomer,
      canAddSupplier,
      canAddSaleThisMonth,
      canAddPurchaseThisMonth,
      hasAdvancedReports,
      usageCounts: usage,
      isInTrial,
      trialDaysLeft,
      trialExpired,
      isBlocked,
      accountPlan,
      accountStatus,
      accountSub,
      maxBusinesses,
      activeBusinessCount,
      canAddBusiness,
      accountBillingOptions,
      accountIsInTrial,
      accountTrialDaysLeft: accountIsInTrial
        ? Math.ceil((new Date(accountSub!.trial_ends_at!).getTime() - now) / 86400000)
        : 0,
    }),
    [
      plan, status, isActive, limits, loading, refresh,
      canAddProduct, canAddCustomer, canAddSupplier,
      canAddSaleThisMonth, canAddPurchaseThisMonth,
      hasAdvancedReports, usage,
      isInTrial, trialDaysLeft, trialExpired, isBlocked,
      accountPlan, accountStatus, accountSub,
      maxBusinesses, activeBusinessCount, canAddBusiness, accountBillingOptions,
      accountIsInTrial,
    ]
  )

  return (
    <SubscriptionContext.Provider value={supabase ? value : SAFE_DEFAULTS}>
      {children}
    </SubscriptionContext.Provider>
  )
}
