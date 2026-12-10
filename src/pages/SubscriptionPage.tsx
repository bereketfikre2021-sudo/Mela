/**
 * SubscriptionPage — Account-level 3-tier pricing (Standard / Pro / Premium).
 *
 * Sections:
 *   1. Current plan card        — shows accountPlan from SubscriptionContext
 *   2. Pricing table            — 3-tier × Monthly/Yearly toggle
 *   3. Payment submission form  — shown when upgrading
 *   4. Payment history table
 */
import { useEffect, useRef, useState } from 'react'
import { Check, Copy, CreditCard, Upload } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '../design-system/Button'
import { EmptyState } from '../design-system/EmptyState'
import { Skeleton } from '../design-system/LoadingState'
import { useNotification } from '../design-system/Notification'
import { StatusBadge } from '../design-system/StatusBadge'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../design-system/Table'
import { useAuth } from '../modules/auth/AuthContext'
import { getPaymentHistory, submitAccountPayment, getSiteSettingsPublic, setBusinessActive } from '../modules/subscriptions/api'
import { useSubscription } from '../modules/subscriptions/SubscriptionContext'
import { ACCOUNT_PLAN_PRICES, ACCOUNT_PLAN_BUSINESS_LIMITS } from '../modules/subscriptions/types'
import type { AccountBillingOption, AccountPlan, PaymentSubmission } from '../modules/subscriptions/types'

// ── Helpers ───────────────────────────────────────────────────────────────────

function fmtDate(iso: string) {
  return new Date(iso).toLocaleDateString('en-ET', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  })
}

// ── Plan meta ─────────────────────────────────────────────────────────────────

interface PlanMeta {
  plan: AccountPlan
  label: string
  businessDesc: string
  badge?: string
}

const PLAN_META: PlanMeta[] = [
  { plan: 'standard', label: 'Standard', businessDesc: 'Personal + 1 Business' },
  { plan: 'pro',      label: 'Pro',      businessDesc: 'Personal + 2 Businesses', badge: 'Most popular' },
  { plan: 'premium',  label: 'Premium',  businessDesc: 'Personal + 3 Businesses' },
]

const PLAN_ORDER: AccountPlan[] = ['standard', 'pro', 'premium']

// ── Payment status badge ──────────────────────────────────────────────────────

function PaymentStatusBadge({ status }: { status: 'pending' | 'approved' | 'rejected' }) {
  const { t } = useTranslation()
  const tone =
    status === 'approved' ? 'success' : status === 'rejected' ? 'danger' : 'warning'
  return (
    <StatusBadge tone={tone} dot>
      {t(`subscription.history.paymentStatus.${status}`)}
    </StatusBadge>
  )
}

// ── Page ──────────────────────────────────────────────────────────────────────

export function SubscriptionPage() {
  const { t } = useTranslation()
  const { user, activeBusiness, businesses, refreshProfile } = useAuth()
  const {
    accountPlan,
    accountStatus,
    accountBillingOptions,
    loading: subLoading,
    refresh,
  } = useSubscription()
  const { notify } = useNotification()

  // Billing cycle toggle shared across all plan cards
  const [billingCycle, setBillingCycle] = useState<'monthly' | 'yearly'>('monthly')

  // Which plan the user clicked "Upgrade" on
  const [upgradingPlan, setUpgradingPlan] = useState<AccountPlan | null>(null)

  // Downgrade wizard state
  const [downgradingTo,       setDowngradingTo]       = useState<AccountPlan | null>(null)
  const [downgradeSelections, setDowngradeSelections] = useState<Record<string, boolean>>({})
  const [downgradeSubmitting, setDowngradeSubmitting] = useState(false)
  const [downgradeMsg,        setDowngradeMsg]        = useState('')

  // Payment form state
  const [paymentMethod, setPaymentMethod] = useState<'telebirr' | 'cbe_birr' | 'bank_transfer'>('telebirr')
  const [submitting,    setSubmitting]    = useState(false)
  const [screenshot,    setScreenshot]    = useState<File | null>(null)
  const [screenshotPreview, setScreenshotPreview] = useState<string | null>(null)
  const [screenshotError,   setScreenshotError]   = useState('')
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [copiedKey,  setCopiedKey]  = useState<string | null>(null)

  // Payment methods loaded from site_settings
  const [paymentMethods, setPaymentMethods] = useState<Array<{
    id: string; label: string; holder: string; number: string; extra: string;
    enabled: boolean; imageUrl: string;
  }>>([
    { id: 'telebirr',      label: 'Telebirr',     holder: 'Bereket Fikre', number: '', extra: '',                            enabled: true, imageUrl: '' },
    { id: 'cbe_birr',      label: 'CBE Birr',     holder: 'Bereket Fikre', number: '', extra: '',                            enabled: true, imageUrl: '' },
    { id: 'bank_transfer', label: 'Bank Transfer', holder: 'Bereket Fikre', number: '', extra: 'Commercial Bank of Ethiopia', enabled: true, imageUrl: '' },
  ])

  // Payment history
  const [history,        setHistory]       = useState<PaymentSubmission[]>([])
  const [historyLoading, setHistoryLoading] = useState(false)
  const [historyError,   setHistoryError]  = useState('')

  useEffect(() => {
    getSiteSettingsPublic().then(settings => {
      if (settings.payment_methods_json) {
        try {
          const methods = JSON.parse(settings.payment_methods_json)
          if (Array.isArray(methods) && methods.length > 0) setPaymentMethods(methods)
        } catch { /* use defaults */ }
      }
    })
  }, [])

  useEffect(() => {
    if (!user) return
    setHistoryLoading(true)
    void getPaymentHistory(activeBusiness?.id ?? '').then(({ data, error }) => {
      setHistoryLoading(false)
      if (error) {
        setHistoryError(t('notification.error.desc'))
        return
      }
      setHistory(data ?? [])
    })
  }, [activeBusiness, user])

  async function copyToClipboard(text: string, key: string) {
    try {
      await navigator.clipboard.writeText(text)
      setCopiedKey(key)
      setTimeout(() => setCopiedKey(null), 2000)
    } catch { /* silent */ }
  }

  // Find the billing option row for a given plan + cycle
  function findOption(plan: AccountPlan, cycle: 'monthly' | 'yearly'): AccountBillingOption | undefined {
    return accountBillingOptions.find(o => o.plan === plan && o.billing_cycle === cycle)
  }

  // Price to display — live from DB if available, fallback to hardcoded constant
  function displayPrice(plan: AccountPlan): number {
    const opt = findOption(plan, billingCycle)
    if (opt) return opt.price_etb
    return ACCOUNT_PLAN_PRICES[plan][billingCycle]
  }

  function handleClickUpgrade(plan: AccountPlan) {
    setUpgradingPlan(plan)
    setScreenshot(null)
    setScreenshotPreview(null)
    setScreenshotError('')
  }

  // ── Downgrade wizard ─────────────────────────────────────────────────────
  // Opens the workspace-selection wizard for a lower-tier plan. Pre-selects
  // the first N active businesses (N = the target plan's slot count) so the
  // user starts from a valid selection and adjusts from there.
  function handleClickDowngrade(plan: AccountPlan) {
    const newMax = ACCOUNT_PLAN_BUSINESS_LIMITS[plan]
    const nonPersonal = businesses.filter(b => b.type !== 'personal' && b.is_active !== false)
    const initial: Record<string, boolean> = {}
    nonPersonal.forEach((b, i) => { initial[b.id] = i < newMax })
    setDowngradeSelections(initial)
    setDowngradingTo(plan)
    setDowngradeMsg('')
  }

  async function handleConfirmDowngrade() {
    if (!downgradingTo) return
    const newMax = ACCOUNT_PLAN_BUSINESS_LIMITS[downgradingTo]
    const activeCount = Object.values(downgradeSelections).filter(Boolean).length
    if (activeCount > newMax) {
      setDowngradeMsg(`Select at most ${newMax} business${newMax > 1 ? 'es' : ''} to keep active.`)
      return
    }
    if (activeCount < 1 && businesses.some(b => b.type !== 'personal')) {
      setDowngradeMsg('You must keep at least 1 business active, or keep using Personal only.')
      return
    }
    setDowngradeSubmitting(true)
    const errors: string[] = []
    for (const [bizId, active] of Object.entries(downgradeSelections)) {
      const { error } = await setBusinessActive(bizId, active)
      if (error) errors.push(error.message)
    }
    setDowngradeSubmitting(false)
    if (errors.length > 0) {
      setDowngradeMsg(`Some changes failed: ${errors[0]}`)
      return
    }
    setDowngradeMsg('Active workspaces updated. Your plan billing changes at the end of the current period.')
    await refreshProfile()
    await refresh()
    setTimeout(() => { setDowngradingTo(null); setDowngradeMsg('') }, 4000)
  }

  async function handleSubmitPayment() {
    if (!upgradingPlan) return
    if (!screenshot) {
      setScreenshotError(t('subscription.form.screenshotRequired'))
      return
    }
    if (!user) return
    setSubmitting(true)

    // Upload screenshot
    let screenshotUrl: string | null = null
    try {
      const { supabase } = await import('../lib/supabase')
      if (supabase) {
        const ext  = screenshot.name.split('.').pop() ?? 'jpg'
        const path = `${user.id}/${Date.now()}.${ext}`
        const { error: uploadError } = await supabase.storage
          .from('payment-screenshots')
          .upload(path, screenshot, { upsert: true, contentType: screenshot.type })
        if (uploadError) {
          setScreenshotError(t('subscription.form.screenshotUploadFailed'))
          setSubmitting(false)
          return
        }
        const { data: urlData } = supabase.storage
          .from('payment-screenshots')
          .getPublicUrl(path)
        screenshotUrl = urlData.publicUrl
      }
    } catch {
      setScreenshotError(t('subscription.form.screenshotUploadFailed'))
      setSubmitting(false)
      return
    }

    const opt = findOption(upgradingPlan, billingCycle)
    const txReference = `${screenshot.name}_${Date.now()}`

    if (!opt) {
      // No DB option found — show error rather than submitting with no ID
      notify({ tone: 'danger', title: t('subscription.form.submitError'), description: 'Billing option not found. Please try again.' })
      setSubmitting(false)
      return
    }

    const { error } = await submitAccountPayment({
      account_billing_option_id: opt.id,
      payment_method:            paymentMethod,
      transaction_reference:     txReference,
      screenshot_url:            screenshotUrl,
    })

    setSubmitting(false)
    if (error) {
      notify({ tone: 'danger', title: t('subscription.form.submitError'), description: error.message })
      return
    }

    notify({ tone: 'success', title: t('subscription.form.submitSuccess') })
    setUpgradingPlan(null)
    setScreenshot(null)
    setScreenshotPreview(null)

    // Refresh history
    if (activeBusiness) {
      const { data } = await getPaymentHistory(activeBusiness.id)
      if (data) setHistory(data)
    }
    await refresh()
  }

  // ── Loading skeleton ──────────────────────────────────────────────────────
  if (subLoading) {
    return (
      <div className="py-6 md:py-10">
        <div className="mb-6">
          <Skeleton className="h-8 w-48" />
          <Skeleton className="mt-2 h-4 w-64" />
        </div>
        <div className="space-y-4">
          <Skeleton className="h-28 w-full rounded-xl" />
          <Skeleton className="h-64 w-full rounded-xl" />
        </div>
      </div>
    )
  }

  const currentPlanIdx  = PLAN_ORDER.indexOf(accountPlan)
  const accountPlanLabel = PLAN_META.find(m => m.plan === accountPlan)?.label ?? accountPlan

  function statusBadgeTone(s: string | null): 'success' | 'warning' | 'danger' | 'neutral' {
    if (s === 'active') return 'success'
    if (s === 'grace') return 'warning'
    if (s === 'expired' || s === 'cancelled') return 'danger'
    if (s === 'pending_payment') return 'warning'
    return 'neutral'
  }

  function statusLabel(s: string | null): string {
    if (!s) return t('subscription.status.free', 'Active')
    return t(`subscription.status.${s}`, s)
  }

  return (
    <div className="py-6 md:py-10">

      {/* ── Page header ──────────────────────────────────────────────── */}
      <div className="mb-8">
        <h1 className="heading text-2xl md:text-3xl">{t('subscription.title')}</h1>
        <p className="mt-1 text-sm text-secondary">{t('subscription.subtitle')}</p>
      </div>

      {/* ── Section 1: Current plan card ─────────────────────────────── */}
      <section aria-labelledby="current-plan-heading" className="mb-8">
        <div className="rounded-xl border border-border bg-surface p-5">
          <h2 id="current-plan-heading" className="mb-3 text-sm font-medium text-secondary uppercase tracking-wide">
            {t('subscription.currentPlan.heading')}
          </h2>
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-xl font-bold text-text">{accountPlanLabel}</span>
            <StatusBadge tone={statusBadgeTone(accountStatus)} dot>
              {statusLabel(accountStatus)}
            </StatusBadge>
          </div>
          <p className="mt-1.5 text-sm text-secondary">
            {PLAN_META.find(m => m.plan === accountPlan)?.businessDesc}
          </p>
        </div>
      </section>

      {/* ── Section 2: Pricing ───────────────────────────────────────── */}
      <section aria-labelledby="pricing-heading" className="mb-8">
        <h2 id="pricing-heading" className="mb-4 text-lg font-semibold text-text">
          {t('subscription.pricing.heading')}
        </h2>

        {/* Billing cycle toggle */}
        <div className="mb-6 inline-flex rounded-xl border border-border bg-surface p-1">
          {(['monthly', 'yearly'] as const).map(cycle => (
            <button
              key={cycle}
              type="button"
              onClick={() => setBillingCycle(cycle)}
              className={[
                'relative flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition-all',
                billingCycle === cycle
                  ? 'bg-primary text-white shadow-sm'
                  : 'text-secondary hover:text-text',
              ].join(' ')}
            >
              {cycle === 'monthly' ? 'Monthly' : 'Yearly'}
              {cycle === 'yearly' && (
                <span className={[
                  'rounded-full px-1.5 py-0.5 text-[10px] font-bold',
                  billingCycle === 'yearly'
                    ? 'bg-white/20 text-white'
                    : 'bg-success/15 text-success',
                ].join(' ')}>
                  Save 17%
                </span>
              )}
            </button>
          ))}
        </div>

        {/* 3 plan cards */}
        <div className="grid gap-4 sm:grid-cols-3">
          {PLAN_META.map(meta => {
            const price       = displayPrice(meta.plan)
            const isCurrent   = accountPlan === meta.plan
            const planIdx     = PLAN_ORDER.indexOf(meta.plan)
            const isDowngrade = planIdx < currentPlanIdx
            const isLoading   = accountBillingOptions.length === 0

            return (
              <div
                key={meta.plan}
                className={[
                  'relative flex flex-col rounded-xl border-2 overflow-hidden',
                  isCurrent
                    ? 'border-primary bg-primary-soft'
                    : 'border-border bg-surface',
                ].join(' ')}
              >
                {/* Popular badge */}
                {meta.badge && (
                  <div className="bg-primary px-4 py-1.5 text-center">
                    <span className="text-[11px] font-bold uppercase tracking-wide text-white">
                      {meta.badge}
                    </span>
                  </div>
                )}

                <div className="flex flex-1 flex-col p-5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-widest text-secondary">
                        {meta.plan}
                      </p>
                      <p className="mt-0.5 text-sm text-secondary">{meta.businessDesc}</p>
                    </div>
                    {isCurrent && (
                      <StatusBadge tone="success" dot>Current</StatusBadge>
                    )}
                  </div>

                  {/* Price */}
                  <div className="mt-4">
                    {isLoading ? (
                      <Skeleton className="h-8 w-32" />
                    ) : (
                      <div className="flex items-baseline gap-1">
                        <span className="text-2xl font-bold text-text">
                          ETB {price.toLocaleString('en-ET')}
                        </span>
                        <span className="text-sm text-secondary">
                          /{billingCycle === 'monthly' ? 'mo' : 'yr'}
                        </span>
                      </div>
                    )}
                    {billingCycle === 'yearly' && (
                      <span className="mt-1 inline-block rounded-full bg-success/10 px-2 py-0.5 text-xs font-semibold text-success">
                        Save 17%
                      </span>
                    )}
                  </div>

                  {/* CTA */}
                  <div className="mt-auto pt-5">
                    {isCurrent ? (
                      <div className="flex items-center justify-center gap-1.5 rounded-lg bg-primary/10 py-2 text-sm font-medium text-primary">
                        <Check className="h-4 w-4" /> Current plan
                      </div>
                    ) : isDowngrade ? (
                      <button
                        type="button"
                        onClick={() => handleClickDowngrade(meta.plan)}
                        className="w-full rounded-lg border border-border bg-surface py-2 text-sm font-medium text-secondary transition-colors hover:border-primary/40 hover:text-primary"
                      >
                        {t('subscription.downgrade.manageWorkspaces', 'Manage Workspaces')}
                      </button>
                    ) : (
                      <Button
                        variant="primary"
                        fullWidth
                        onClick={() => handleClickUpgrade(meta.plan)}
                      >
                        Upgrade
                      </Button>
                    )}
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      </section>

      {/* ── Downgrade wizard: choose which workspaces stay active ──────── */}
      {downgradingTo && (
        <section aria-labelledby="downgrade-heading" className="mb-8">
          <div className="rounded-xl border border-warning/40 bg-warning-soft p-5">
            <h2 id="downgrade-heading" className="mb-1 text-base font-semibold text-text">
              {t('subscription.downgrade.title', 'Manage active workspaces')}
            </h2>
            <p className="mb-4 text-sm text-secondary">
              {t('subscription.downgrade.desc', {
                plan: PLAN_META.find(m => m.plan === downgradingTo)?.label ?? downgradingTo,
                max: ACCOUNT_PLAN_BUSINESS_LIMITS[downgradingTo],
              })}
            </p>
            <p className="mb-3 text-xs text-secondary">
              {t('subscription.downgrade.dataNote')}
            </p>
            <div className="mb-4 space-y-2">
              {businesses.filter(b => b.type !== 'personal').map(biz => {
                const checked   = downgradeSelections[biz.id] ?? false
                const newMax    = ACCOUNT_PLAN_BUSINESS_LIMITS[downgradingTo]
                const activeCnt = Object.values(downgradeSelections).filter(Boolean).length
                const wouldExceed = !checked && activeCnt >= newMax
                return (
                  <label key={biz.id} className={[
                    'flex items-center gap-3 rounded-xl border p-3 transition-colors',
                    checked ? 'cursor-pointer border-primary bg-primary-soft' : 'cursor-pointer border-border bg-surface',
                    wouldExceed ? 'opacity-50 cursor-not-allowed' : '',
                  ].join(' ')}>
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={wouldExceed && !checked}
                      onChange={e => setDowngradeSelections(prev => ({ ...prev, [biz.id]: e.target.checked }))}
                      className="h-4 w-4 rounded border-border text-primary"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-text">{biz.name}</p>
                      <p className="text-xs text-secondary">{biz.subtype ?? biz.type}</p>
                    </div>
                    {checked
                      ? <span className="shrink-0 text-xs font-medium text-primary">{t('subscription.downgrade.keepActive', 'Keep active')}</span>
                      : <span className="shrink-0 text-xs text-muted">{t('subscription.downgrade.willPause', 'Will be paused')}</span>}
                  </label>
                )
              })}
              {businesses.filter(b => b.type === 'personal').length > 0 && (
                <div className="flex items-center gap-3 rounded-xl border border-primary/30 bg-primary-soft/50 p-3">
                  <Check className="h-4 w-4 shrink-0 text-primary" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-text">
                      {businesses.find(b => b.type === 'personal')?.name}
                    </p>
                    <p className="text-xs text-secondary">{t('subscription.downgrade.personalAlways', 'Personal — always active')}</p>
                  </div>
                </div>
              )}
            </div>
            {downgradeMsg && (
              <p className={`mb-3 text-sm ${downgradeMsg.startsWith('Some') || downgradeMsg.startsWith('Select') || downgradeMsg.startsWith('You must') ? 'text-danger' : 'text-secondary'}`}>
                {downgradeMsg}
              </p>
            )}
            <p className="mb-3 text-xs text-muted">
              {t('subscription.downgrade.billingNote')}
            </p>
            <div className="flex gap-3">
              <Button loading={downgradeSubmitting} onClick={() => void handleConfirmDowngrade()}>
                {t('subscription.downgrade.confirm', 'Apply changes')}
              </Button>
              <Button variant="ghost" onClick={() => { setDowngradingTo(null); setDowngradeMsg('') }}>
                {t('common.cancel')}
              </Button>
            </div>
          </div>
        </section>
      )}

      {/* ── Section 3: Payment form (shown when upgrading) ───────────── */}
      {upgradingPlan && (
        <section aria-labelledby="payment-form-heading" className="mb-8">
          <div className="rounded-xl border border-border bg-surface p-5">
            <h2 id="payment-form-heading" className="mb-4 text-lg font-semibold text-text">
              {t('subscription.form.heading')}
            </h2>

            <div className="flex flex-col gap-5 max-w-md">
              {/* Amount summary */}
              <div className="rounded-lg border border-border bg-background px-4 py-3">
                <p className="text-xs text-secondary">{t('subscription.form.amount')}</p>
                <p className="text-xl font-bold text-figures">
                  ETB {displayPrice(upgradingPlan).toLocaleString('en-ET')}
                  <span className="ml-1 text-sm font-normal text-secondary">
                    / {billingCycle === 'monthly' ? 'month' : 'year'} — {PLAN_META.find(m => m.plan === upgradingPlan)?.label}
                  </span>
                </p>
              </div>

              {/* Payment method grid */}
              <div>
                <p className="mb-3 text-sm font-medium text-text">{t('subscription.form.paymentMethod')}</p>
                <div className="grid grid-cols-3 gap-2">
                  {paymentMethods.filter(m => m.enabled).map(m => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setPaymentMethod(m.id as typeof paymentMethod)}
                      className={[
                        'relative flex flex-col items-center gap-2 rounded-2xl border-2 p-3 text-center transition-all',
                        paymentMethod === m.id
                          ? 'border-primary bg-primary-soft shadow-sm'
                          : 'border-border bg-surface hover:border-primary/40 hover:bg-background',
                      ].join(' ')}
                    >
                      <div className="flex h-12 w-12 items-center justify-center rounded-xl overflow-hidden border border-border bg-white">
                        {m.imageUrl ? (
                          <img src={m.imageUrl} alt={m.label} className="h-full w-full object-contain" />
                        ) : (
                          <span className="text-lg font-bold text-secondary">{m.label.slice(0, 1)}</span>
                        )}
                      </div>
                      <span className="text-xs font-semibold text-text leading-tight">{m.label}</span>
                      {paymentMethod === m.id && (
                        <span className="absolute top-1.5 right-1.5 flex h-4 w-4 items-center justify-center rounded-full bg-primary">
                          <Check className="h-2.5 w-2.5 text-white" />
                        </span>
                      )}
                    </button>
                  ))}
                </div>
              </div>

              {/* Account details */}
              {(() => {
                const selected = paymentMethods.find(m => m.id === paymentMethod)
                if (!selected) return null
                return (
                  <div className="rounded-2xl border border-border bg-background overflow-hidden">
                    <div className="flex items-center gap-3 border-b border-border px-4 py-3"
                      style={{ background: 'linear-gradient(to right, var(--color-primary-soft), transparent)' }}>
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl overflow-hidden border border-border bg-white">
                        {selected.imageUrl ? (
                          <img src={selected.imageUrl} alt={selected.label} className="h-full w-full object-contain" />
                        ) : (
                          <span className="text-base font-bold text-secondary">{selected.label.slice(0, 1)}</span>
                        )}
                      </div>
                      <div>
                        <p className="text-xs text-secondary">{t('subscription.form.payTo')}</p>
                        <p className="text-sm font-bold text-text">{selected.label}</p>
                      </div>
                    </div>
                    <div className="divide-y divide-border px-4">
                      {selected.holder && (
                        <div className="flex items-center justify-between gap-2 py-3">
                          <div>
                            <p className="text-xs text-secondary">{t('subscription.form.accountName')}</p>
                            <p className="text-sm font-medium text-text">{selected.holder}</p>
                          </div>
                        </div>
                      )}
                      {selected.extra && (
                        <div className="flex items-center justify-between gap-2 py-3">
                          <div>
                            <p className="text-xs text-secondary">
                              {selected.id === 'bank_transfer' ? t('subscription.form.bankName') : t('subscription.form.extra')}
                            </p>
                            <p className="text-sm font-medium text-text">{selected.extra}</p>
                          </div>
                        </div>
                      )}
                      {selected.number && (
                        <div className="flex items-center justify-between gap-2 py-3">
                          <div>
                            <p className="text-xs text-secondary">
                              {selected.id === 'bank_transfer' ? t('subscription.form.accountNum') : t('subscription.form.phoneNumber')}
                            </p>
                            <p className="text-base font-bold text-text tracking-wide">{selected.number}</p>
                          </div>
                          <button type="button"
                            onClick={() => void copyToClipboard(selected.number, 'number')}
                            className={[
                              'shrink-0 flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition-all',
                              copiedKey === 'number'
                                ? 'bg-success text-white'
                                : 'bg-primary text-white hover:bg-primary-interactive',
                            ].join(' ')}
                            aria-label={t('subscription.form.copy')}>
                            {copiedKey === 'number'
                              ? <><Check className="h-3.5 w-3.5" /> {t('subscription.form.copied')}</>
                              : <><Copy className="h-3.5 w-3.5" /> {t('subscription.form.copy')}</>}
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                )
              })()}

              {/* Screenshot upload */}
              <div>
                <p className="mb-1.5 text-sm font-medium text-text">{t('subscription.form.screenshot')}</p>
                <p className="mb-3 text-xs text-secondary">{t('subscription.form.screenshotHelper')}</p>
                <input ref={fileInputRef} type="file" accept="image/*" className="hidden"
                  onChange={e => {
                    const f = e.target.files?.[0] ?? null
                    setScreenshot(f)
                    setScreenshotError('')
                    if (f) setScreenshotPreview(URL.createObjectURL(f))
                    else setScreenshotPreview(null)
                  }}
                />
                <button type="button" onClick={() => fileInputRef.current?.click()}
                  className={[
                    'flex w-full items-center justify-center gap-2 rounded-xl border-2 border-dashed py-6 transition-colors',
                    screenshot
                      ? 'border-success bg-success-soft text-success'
                      : 'border-border bg-background text-secondary hover:border-primary hover:text-primary',
                    screenshotError ? 'border-danger' : '',
                  ].join(' ')}>
                  {screenshot
                    ? <><Check className="h-5 w-5" /><span className="text-sm font-medium">{screenshot.name}</span></>
                    : <><Upload className="h-5 w-5" /><span className="text-sm font-medium">{t('subscription.form.uploadScreenshot')}</span></>}
                </button>
                {screenshotPreview && (
                  <div className="mt-3 relative rounded-xl overflow-hidden border border-border">
                    <img src={screenshotPreview} alt="Payment screenshot"
                      className="w-full max-h-64 object-contain bg-background" />
                    <button type="button"
                      onClick={() => { setScreenshot(null); setScreenshotPreview(null) }}
                      className="absolute top-2 right-2 rounded-full bg-black/50 p-1 text-white hover:bg-black/70">
                      ✕
                    </button>
                  </div>
                )}
                {screenshotError && <p className="mt-1.5 text-xs text-danger">{screenshotError}</p>}
              </div>

              {/* Submit */}
              <div className="flex items-center gap-3">
                <Button loading={submitting} onClick={() => void handleSubmitPayment()}>
                  {t('subscription.form.submit')}
                </Button>
                <Button variant="ghost" disabled={submitting}
                  onClick={() => { setUpgradingPlan(null); setScreenshot(null); setScreenshotPreview(null) }}>
                  {t('common.cancel')}
                </Button>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* ── Section 4: Payment history ────────────────────────────────── */}
      <section aria-labelledby="history-heading">
        <h2 id="history-heading" className="mb-4 text-lg font-semibold text-text">
          {t('subscription.history.heading')}
        </h2>

        {historyLoading ? (
          <div className="space-y-px rounded-lg border border-border overflow-hidden">
            {[...Array(3)].map((_, i) => (
              <Skeleton key={i} className="h-12 w-full rounded-none" />
            ))}
          </div>
        ) : historyError ? (
          <EmptyState
            icon={CreditCard}
            title={t('notification.error.title')}
            description={t('notification.error.desc')}
          />
        ) : history.length === 0 ? (
          <EmptyState
            icon={CreditCard}
            title={t('subscription.history.empty.title')}
            description={t('subscription.history.empty.desc')}
          />
        ) : (
          <div className="overflow-x-auto rounded-lg border border-border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t('subscription.history.col.date')}</TableHead>
                  <TableHead>{t('subscription.history.col.plan')}</TableHead>
                  <TableHead className="hidden sm:table-cell">
                    {t('subscription.history.col.cycle')}
                  </TableHead>
                  <TableHead className="text-right">
                    {t('subscription.history.col.amount')}
                  </TableHead>
                  <TableHead className="hidden md:table-cell">
                    {t('subscription.history.col.method')}
                  </TableHead>
                  <TableHead className="hidden md:table-cell">
                    {t('subscription.history.col.reference')}
                  </TableHead>
                  <TableHead>{t('subscription.history.col.status')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {history.map(row => (
                  <TableRow key={row.id}>
                    <TableCell className="whitespace-nowrap text-secondary">
                      {fmtDate(row.submitted_at)}
                    </TableCell>
                    <TableCell className="font-medium">
                      {t(`subscription.plan.${row.plan}`, row.plan)}
                    </TableCell>
                    <TableCell className="hidden text-secondary sm:table-cell">
                      {t(`subscription.billingCycle.${row.billing_cycle}`, row.billing_cycle)}
                    </TableCell>
                    <TableCell className="text-right text-figures tabular-nums">
                      ETB {row.amount_etb.toLocaleString('en-ET')}
                    </TableCell>
                    <TableCell className="hidden text-secondary md:table-cell">
                      {t(`pos.payment.${row.payment_method}`, row.payment_method)}
                    </TableCell>
                    <TableCell className="hidden max-w-[120px] truncate text-secondary md:table-cell">
                      {row.transaction_reference}
                    </TableCell>
                    <TableCell>
                      <PaymentStatusBadge status={row.status} />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </section>
    </div>
  )
}
