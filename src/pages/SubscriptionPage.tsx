/**
 * SubscriptionPage — single-plan model: Premium is the only purchasable plan.
 * Billing cycles: Monthly · 3 Months · 6 Months · Yearly.
 *
 * Trial model:
 *   • 30-day free trial of full Premium features, 1 business slot.
 *   • After trial: 3-day grace, then a hard paywall — Premium is the only
 *     way to keep full access and unlock 3 business slots.
 */
import { useEffect, useRef, useState } from 'react'
import { Check, Copy, CreditCard, Upload, Building2, Sparkles } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '../design-system/Button'
import { EmptyState } from '../design-system/EmptyState'
import { Skeleton } from '../design-system/LoadingState'
import { useNotification } from '../design-system/Notification'
import { StatusBadge } from '../design-system/StatusBadge'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../design-system/Table'
import { useAuth } from '../modules/auth/AuthContext'
import { getPaymentHistory, submitAccountPayment, getSiteSettingsPublic } from '../modules/subscriptions/api'
import { useSubscription } from '../modules/subscriptions/SubscriptionContext'
import { ACCOUNT_PLAN_PRICES } from '../modules/subscriptions/types'
import type { AccountBillingOption, AccountPlan, BillingCycle, PaymentSubmission } from '../modules/subscriptions/types'

// ── Helpers ───────────────────────────────────────────────────────────────────

function fmtDate(iso: string) {
  return new Date(iso).toLocaleDateString('en-ET', {
    year: 'numeric', month: 'short', day: 'numeric',
  })
}

function cycleSavings(cycle: BillingCycle, monthlyPrice: number, cyclePrice: number): number {
  const months = cycle === 'quarterly' ? 3 : cycle === 'biannual' ? 6 : cycle === 'yearly' ? 12 : 1
  if (months <= 1) return 0
  return Math.round((1 - cyclePrice / (monthlyPrice * months)) * 100)
}

// ── Static plan config ────────────────────────────────────────────────────────

/** Labels for displaying the CURRENT account tier. Premium is the only plan
 *  that can be purchased; 'standard' is the free/trial tier and 'pro' is a
 *  legacy grandfathered label. */
const PLAN_LABELS: Record<AccountPlan, string> = {
  standard: 'Free',
  pro:      'Pro',
  premium:  'Premium',
}
const PLAN_SLOTS: Record<AccountPlan, number> = {
  standard: 1,
  pro:      2,
  premium:  3,
}

const CYCLE_LABELS: Record<BillingCycle, string> = {
  monthly:   'Monthly',
  quarterly: '3 Months',
  biannual:  '6 Months',
  yearly:    'Yearly',
}

function PaymentStatusBadge({ status }: { status: 'pending' | 'approved' | 'rejected' }) {
  const tone = status === 'approved' ? 'success' : status === 'rejected' ? 'danger' : 'warning'
  const label = status === 'approved' ? 'Approved' : status === 'rejected' ? 'Rejected' : 'Pending'
  return <StatusBadge tone={tone} dot>{label}</StatusBadge>
}

// ── Page ──────────────────────────────────────────────────────────────────────

export function SubscriptionPage() {
  const { t } = useTranslation()
  const { user, activeBusiness } = useAuth()
  const {
    accountPlan, accountStatus, accountSub,
    accountBillingOptions, accountIsInTrial, accountTrialDaysLeft,
    maxBusinesses, activeBusinessCount,
    loading: subLoading, refresh,
  } = useSubscription()
  const { notify } = useNotification()

  // Premium-only storefront: filter at the client so non-premium rows can
  // never be rendered or purchased even if one is briefly active in the DB.
  const premiumOptions = accountBillingOptions.filter(o => o.plan === 'premium')

  // Billing cycle toggle
  const [selectedCycle, setSelectedCycle] = useState<BillingCycle>('monthly')
  const [upgradingPlan, setUpgradingPlan] = useState<AccountPlan | null>(null)

  // Payment form
  const [paymentMethod,     setPaymentMethod]     = useState<'telebirr' | 'cbe_birr' | 'bank_transfer'>('telebirr')
  const [submitting,        setSubmitting]        = useState(false)
  const [screenshot,        setScreenshot]        = useState<File | null>(null)
  const [screenshotPreview, setScreenshotPreview] = useState<string | null>(null)
  const [screenshotError,   setScreenshotError]   = useState('')
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [copiedKey, setCopiedKey] = useState<string | null>(null)
  const [paymentMethods, setPaymentMethods] = useState<Array<{
    id: string; label: string; holder: string; number: string;
    extra: string; enabled: boolean; imageUrl: string;
  }>>([
    { id: 'telebirr',      label: 'Telebirr',      holder: 'Bereket Fikre', number: '', extra: '',                            enabled: true, imageUrl: '' },
    { id: 'cbe_birr',      label: 'CBE Birr',      holder: 'Bereket Fikre', number: '', extra: '',                            enabled: true, imageUrl: '' },
    { id: 'bank_transfer', label: 'Bank Transfer',  holder: 'Bereket Fikre', number: '', extra: 'Commercial Bank of Ethiopia', enabled: true, imageUrl: '' },
  ])

  // Payment history
  const [history,        setHistory]       = useState<PaymentSubmission[]>([])
  const [historyLoading, setHistoryLoading] = useState(false)
  const [historyError,   setHistoryError]  = useState('')

  // ── Load ───────────────────────────────────────────────────────────────────
  useEffect(() => {
    getSiteSettingsPublic().then(settings => {
      if (settings.payment_methods_json) {
        try {
          const m = JSON.parse(settings.payment_methods_json)
          if (Array.isArray(m) && m.length > 0) setPaymentMethods(m)
        } catch { /* use defaults */ }
      }
    })
  }, [])

  useEffect(() => {
    if (!user) return
    setHistoryLoading(true)
    void getPaymentHistory(activeBusiness?.id ?? '').then(({ data, error }) => {
      setHistoryLoading(false)
      if (error) { setHistoryError(t('notification.error.desc')); return }
      setHistory(data ?? [])
    })
  }, [activeBusiness, user, t])

  // ── Helpers ────────────────────────────────────────────────────────────────
  async function copyToClipboard(text: string, key: string) {
    try { await navigator.clipboard.writeText(text); setCopiedKey(key); setTimeout(() => setCopiedKey(null), 2000) }
    catch { /* silent */ }
  }

  function findOption(cycle: BillingCycle): AccountBillingOption | undefined {
    return premiumOptions.find(o => o.billing_cycle === cycle)
  }

  function displayPrice(): number {
    const opt = findOption(selectedCycle)
    return opt ? opt.price_etb : ACCOUNT_PLAN_PRICES.premium[selectedCycle]
  }

  // Auto-correct selectedCycle: if the current choice has no active premium
  // option, pick the first cycle that does.
  useEffect(() => {
    if (premiumOptions.length === 0) return
    const hasCurrentCycle = premiumOptions.some(o => o.billing_cycle === selectedCycle)
    if (!hasCurrentCycle) {
      const first = (['monthly','quarterly','biannual','yearly'] as BillingCycle[])
        .find(c => premiumOptions.some(o => o.billing_cycle === c))
      if (first) setSelectedCycle(first)
    }
  }, [premiumOptions, selectedCycle])

  function handleClickUpgrade() {
    // Block if a pending payment already exists — prevents duplicate submissions
    const hasPending = history.some(h => h.status === 'pending')
    if (hasPending) {
      notify({ tone: 'warning', title: t('subscription.form.pendingExists', 'You already have a pending payment. Please wait for it to be reviewed before submitting another.') })
      return
    }
    setUpgradingPlan('premium')
    setScreenshot(null); setScreenshotPreview(null); setScreenshotError('')
  }

  // ── Downgrade wizard removed: Premium is the only purchasable plan, so
  //    there is no plan switch to manage — paid access simply lapses at the
  //    period end and slot limits apply again automatically.

  // ── Payment submit ─────────────────────────────────────────────────────────
  async function handleSubmitPayment() {
    if (!upgradingPlan || !screenshot || !user) {
      if (!screenshot) setScreenshotError(t('subscription.form.screenshotRequired'))
      return
    }
    setSubmitting(true)
    let screenshotUrl: string | null = null
    try {
      const { supabase } = await import('../lib/supabase')
      if (supabase) {
        const ext  = screenshot.name.split('.').pop() ?? 'jpg'
        const path = `${user.id}/${Date.now()}.${ext}`
        const { error: uploadErr } = await supabase.storage
          .from('payment-screenshots')
          .upload(path, screenshot, { upsert: true, contentType: screenshot.type })
        if (uploadErr) {
          setScreenshotError(t('subscription.form.screenshotUploadFailed'))
          setSubmitting(false)
          return
        }
        screenshotUrl = supabase.storage.from('payment-screenshots').getPublicUrl(path).data.publicUrl
      }
    } catch {
      setScreenshotError(t('subscription.form.screenshotUploadFailed'))
      setSubmitting(false)
      return
    }

    const opt = findOption(selectedCycle)
    if (!opt) {
      notify({ tone: 'danger', title: t('subscription.form.submitError'), description: 'Billing option not found. Please try again.' })
      setSubmitting(false)
      return
    }

    const { error } = await submitAccountPayment({
      account_billing_option_id: opt.id,
      payment_method:            paymentMethod,
      transaction_reference:     `${screenshot.name}_${Date.now()}`,
      screenshot_url:            screenshotUrl,
    })
    setSubmitting(false)
    if (error) { notify({ tone: 'danger', title: t('subscription.form.submitError'), description: error.message }); return }
    notify({ tone: 'success', title: t('subscription.form.submitSuccess') })
    setUpgradingPlan(null); setScreenshot(null); setScreenshotPreview(null)
    if (activeBusiness) { const { data } = await getPaymentHistory(activeBusiness.id); if (data) setHistory(data) }
    await refresh()
  }

  // ── Loading ────────────────────────────────────────────────────────────────
  if (subLoading) {
    return (
      <div className="py-6 md:py-10 space-y-4">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-28 w-full rounded-xl" />
        <Skeleton className="h-64 w-full rounded-xl" />
      </div>
    )
  }

  const accountPlanLabel = PLAN_LABELS[accountPlan] ?? accountPlan

  function statusTone(s: string | null): 'success' | 'warning' | 'danger' | 'neutral' {
    if (s === 'active')          return 'success'
    if (s === 'grace')           return 'warning'
    if (s === 'pending_payment') return 'warning'
    if (s === 'expired' || s === 'cancelled') return 'danger'
    return 'neutral'
  }

  const periodEnd = accountSub?.current_period_end
    ? fmtDate(accountSub.current_period_end)
    : null

  return (
    <div className="py-6 md:py-10 space-y-8 max-w-2xl">

      {/* ── Page header ──────────────────────────────────────────────── */}
      <div>
        <h1 className="heading text-2xl">{t('subscription.title')}</h1>
        <p className="mt-1 text-sm text-secondary">{t('subscription.subtitle')}</p>
      </div>

      {/* ── Current plan card ────────────────────────────────────────── */}
      <div className="rounded-xl border border-border bg-surface overflow-hidden">
        {/* coloured top bar */}
        <div className={`h-1 w-full ${accountPlan === 'premium' ? 'bg-warning' : 'bg-border'}`} />
        <div className="p-5">
          <p className="mb-3 text-xs font-medium text-secondary">
            {t('subscription.currentPlan.heading', 'Your plan')}
          </p>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2.5">
                <span className="text-2xl font-bold text-text">{accountPlanLabel}</span>
                <StatusBadge tone={statusTone(accountStatus)} dot>
                  {accountIsInTrial
                    ? t('subscription.status.trialDaysLeft', { days: accountTrialDaysLeft })
                    : (accountStatus ?? 'active')}
                </StatusBadge>
              </div>
              <p className="mt-1 text-sm text-secondary">
                {t('subscription.currentPlan.slots', { count: PLAN_SLOTS[accountPlan] ?? 1 })}
              </p>
              <p className="mt-0.5 text-xs text-muted">
                {t('subscription.currentPlan.slotsUsed', { used: activeBusinessCount, max: maxBusinesses, count: maxBusinesses })}
                {accountIsInTrial && ` · ${t('subscription.currentPlan.trialLimit')}`}
              </p>
            </div>
            {periodEnd && (
              <div className="text-right">
                <p className="text-xs text-secondary">Renews</p>
                <p className="text-sm font-semibold text-text">{periodEnd}</p>
              </div>
            )}
          </div>

          {/* Trial explanation banner */}
          {accountIsInTrial && (
            <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-primary/20 bg-primary-soft/50 px-3 py-2.5">
              <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
              <p className="text-xs text-primary">
                <span className="font-semibold">{t('subscription.trial.activeTitle')}</span>{' '}
                {t('subscription.trial.activeDesc')}
              </p>
            </div>
          )}
        </div>
      </div>

      {/* ── Pricing ──────────────────────────────────────────────────── */}
      <div>
        <h2 className="mb-4 text-base font-semibold text-text">{t('subscription.pricing.heading', 'Plans')}</h2>

        {/* Billing cycle pills — only cycles with an active premium option */}
        {premiumOptions.length === 0 && subLoading ? (
          <div className="mb-5 flex gap-2">
            {[1,2,3,4].map(i => <Skeleton key={i} className="h-9 w-24 rounded-full" />)}
          </div>
        ) : premiumOptions.length === 0 ? (
          <div className="mb-5 rounded-xl border border-warning/40 bg-warning-soft px-4 py-3 text-sm text-warning">
            No active billing plans configured. Contact your administrator.
          </div>
        ) : (
        <div className="mb-5 flex flex-wrap gap-2">
          {(['monthly', 'quarterly', 'biannual', 'yearly'] as BillingCycle[])
            .filter(c => premiumOptions.some(o => o.billing_cycle === c))
            .map(cycle => {
              const savings = cycleSavings(cycle, ACCOUNT_PLAN_PRICES.premium.monthly, ACCOUNT_PLAN_PRICES.premium[cycle])
              const isSelected = selectedCycle === cycle
              return (
                <button
                  key={cycle}
                  type="button"
                  onClick={() => setSelectedCycle(cycle)}
                  className={[
                    'flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm font-medium transition-all',
                    isSelected
                      ? 'border-primary bg-primary text-white shadow-sm'
                      : 'border-border bg-surface text-secondary hover:border-primary/50 hover:text-text',
                  ].join(' ')}
                >
                  {CYCLE_LABELS[cycle]}
                  {savings > 0 && (
                    <span className={`rounded-full px-1.5 py-0.5 text-xs font-semibold ${isSelected ? 'bg-white/20 text-white' : 'bg-success/15 text-success'}`}>
                      -{savings}%
                    </span>
                  )}
                </button>
              )
            })}
        </div>
        )}

        {/* Single plan card — Premium (the only purchasable plan) */}
        {premiumOptions.length === 0 && subLoading ? (
          <Skeleton className="h-56 w-full max-w-sm rounded-xl" />
        ) : premiumOptions.length === 0 ? null : (
        <div className="grid gap-4 max-w-sm">
          {(() => {
            const price     = displayPrice()
            const monthly   = ACCOUNT_PLAN_PRICES.premium.monthly
            const savings   = cycleSavings(selectedCycle, monthly, price)
            const isCurrent = accountPlan === 'premium' && !accountIsInTrial

            return (
              <div
                className={[
                  'relative flex flex-col rounded-xl border-2 overflow-hidden transition-all',
                  isCurrent
                    ? 'border-primary bg-primary-soft/30'
                    : 'border-primary/40 bg-surface',
                ].join(' ')}
              >
                <div className="bg-primary px-4 py-1 text-center">
                  <span className="text-xs font-semibold text-white">
                    {t('subscription.billingBadge.popular', 'Most popular')}
                  </span>
                </div>

                <div className="flex flex-1 flex-col p-4">
                  {/* Plan header */}
                  <div className="flex items-start justify-between gap-2 mb-3">
                    <div>
                      <p className="text-sm font-bold text-text">Premium</p>
                      <div className="flex items-center gap-1 mt-0.5">
                        <Building2 className="h-3 w-3 text-secondary" />
                        <p className="text-xs text-secondary">
                          {t('subscription.tiers.premium.desc', '3 businesses + Personal')}
                        </p>
                      </div>
                    </div>
                    {accountIsInTrial && (
                      <span className="shrink-0 rounded-full bg-primary/10 px-2 py-0.5 text-xs font-semibold text-primary">
                        {t('subscription.status.trial', 'Trial')}
                      </span>
                    )}
                  </div>

                  {/* Price */}
                  <div className="mb-4">
                    <div className="flex items-baseline gap-1">
                      <span className="text-2xl font-bold text-text">
                        ETB {price.toLocaleString('en-ET')}
                      </span>
                      <span className="text-xs text-secondary">
                        {selectedCycle === 'monthly' ? `/${t('subscription.perMoShort','mo')}`
                          : selectedCycle === 'quarterly' ? '/3mo'
                          : selectedCycle === 'biannual'  ? '/6mo'
                          : `/${t('subscription.billingCycle.yearly','yr').slice(0,2)}`}
                      </span>
                    </div>
                    {savings > 0 && (
                      <span className="mt-1 inline-block rounded-full bg-success/10 px-2 py-0.5 text-xs font-semibold text-success">
                        {t('subscription.billingBadge.save_17', 'Save {{pct}}%').replace('{{pct}}', String(savings))}
                      </span>
                    )}
                    {selectedCycle !== 'monthly' && (
                      <p className="mt-0.5 text-xs text-muted">
                        ≈ ETB {Math.round(price / (selectedCycle === 'quarterly' ? 3 : selectedCycle === 'biannual' ? 6 : 12)).toLocaleString('en-ET')}/mo
                      </p>
                    )}
                  </div>

                  {/* CTA */}
                  <div className="mt-auto">
                    {isCurrent ? (
                      <div className="flex items-center justify-center gap-1.5 rounded-xl bg-primary/10 py-2 text-xs font-semibold text-primary">
                        <Check className="h-3.5 w-3.5" /> {t('subscription.currentPlanLabel', 'Current plan')}
                      </div>
                    ) : history.some(h => h.status === 'pending') ? (
                      <div className="rounded-xl bg-warning-soft px-3 py-2 text-center">
                        <p className="text-xs font-semibold text-warning">{t('subscription.form.pendingExistsShort', 'Payment pending review')}</p>
                        <p className="mt-0.5 text-xs text-secondary">{t('subscription.form.pendingExistsDesc', 'Your payment has been received. We\'ll activate your subscription once approved.')}</p>
                      </div>
                    ) : (
                      <Button
                        variant="primary"
                        size="sm"
                        fullWidth
                        onClick={() => handleClickUpgrade()}
                      >
                        {accountIsInTrial ? 'Choose Premium' : 'Upgrade'}
                      </Button>
                    )}
                  </div>
                </div>
              </div>
            )
          })()}
        </div>
        )}
      </div>

      {/* ── Payment form ──────────────────────────────────────────────── */}
      {upgradingPlan && (
        <div className="rounded-xl border border-border bg-surface p-5">
          <h3 className="mb-4 text-base font-semibold text-text">{t('subscription.form.heading')}</h3>
          <div className="flex flex-col gap-5 max-w-md">
            {/* Summary */}
            <div className="flex items-center justify-between rounded-xl border border-border bg-background px-4 py-3">
              <div>
                <p className="text-xs text-secondary">{t('subscription.form.amount')}</p>
                <p className="text-lg font-bold text-text">
                  ETB {displayPrice().toLocaleString('en-ET')}
                  <span className="ml-1 text-sm font-normal text-secondary">
                    · {PLAN_LABELS.premium} · {CYCLE_LABELS[selectedCycle]}
                  </span>
                </p>
              </div>
              <button type="button" onClick={() => setUpgradingPlan(null)} className="text-xs text-secondary hover:text-text">Change</button>
            </div>

            {/* Payment methods */}
            <div>
              <p className="mb-3 text-sm font-medium text-text">{t('subscription.form.paymentMethod')}</p>
              <div className="grid grid-cols-3 gap-2">
                {paymentMethods.filter(m => m.enabled).map(m => {
                    const id = m.id.toLowerCase()
                    const normalised: typeof paymentMethod =
                      id.includes('telebirr') ? 'telebirr' :
                      id.includes('cbe') ? 'cbe_birr' :
                      'bank_transfer'
                    const isActive = paymentMethod === normalised
                    return (
                  <button key={m.id} type="button" onClick={() => setPaymentMethod(normalised)}
                    className={[
                      'relative flex flex-col items-center gap-2 rounded-xl border-2 p-3 text-center transition-all',
                      isActive ? 'border-primary bg-primary-soft shadow-sm' : 'border-border bg-surface hover:border-primary/40',
                    ].join(' ')}>
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl overflow-hidden border border-border bg-white">
                      {m.imageUrl
                        ? <img src={m.imageUrl} alt={m.label} className="h-full w-full object-contain" />
                        : <span className="text-base font-bold text-secondary">{m.label.slice(0, 1)}</span>}
                    </div>
                    <span className="text-xs font-semibold text-text leading-tight">{m.label}</span>
                    {isActive && (
                      <span className="absolute top-1.5 right-1.5 flex h-4 w-4 items-center justify-center rounded-full bg-primary">
                        <Check className="h-2.5 w-2.5 text-white" />
                      </span>
                    )}
                  </button>
                    )
                  })}
              </div>
            </div>

            {/* Account details */}
            {(() => {
              const sel = paymentMethods.find(m => {
                const id = m.id.toLowerCase()
                const norm = id.includes('telebirr') ? 'telebirr' : id.includes('cbe') ? 'cbe_birr' : 'bank_transfer'
                return norm === paymentMethod
              })
              if (!sel) return null
              return (
                <div className="rounded-xl border border-border bg-background overflow-hidden">
                  <div className="flex items-center gap-3 border-b border-border px-4 py-3 bg-primary-soft/30">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl overflow-hidden border border-border bg-white">
                      {sel.imageUrl ? <img src={sel.imageUrl} alt={sel.label} className="h-full w-full object-contain" /> : <span className="font-bold text-secondary">{sel.label.slice(0, 1)}</span>}
                    </div>
                    <div>
                      <p className="text-xs text-secondary">{t('subscription.form.payTo')}</p>
                      <p className="text-sm font-bold text-text">{sel.label}</p>
                    </div>
                  </div>
                  <div className="divide-y divide-border px-4">
                    {sel.holder && (
                      <div className="py-2.5">
                        <p className="text-xs text-secondary">{t('subscription.form.accountName')}</p>
                        <p className="text-sm font-medium text-text">{sel.holder}</p>
                      </div>
                    )}
                    {sel.extra && (
                      <div className="py-2.5">
                        <p className="text-xs text-secondary">{sel.id === 'bank_transfer' ? t('subscription.form.bankName') : t('subscription.form.extra')}</p>
                        <p className="text-sm font-medium text-text">{sel.extra}</p>
                      </div>
                    )}
                    {sel.number && (
                      <div className="flex items-center justify-between gap-2 py-2.5">
                        <div>
                          <p className="text-xs text-secondary">{sel.id === 'bank_transfer' ? t('subscription.form.accountNum') : t('subscription.form.phoneNumber')}</p>
                          <p className="text-base font-bold tracking-wide text-text">{sel.number}</p>
                        </div>
                        <button type="button" onClick={() => void copyToClipboard(sel.number, 'num')}
                          className={`flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition-all ${copiedKey === 'num' ? 'bg-success text-white' : 'bg-primary text-white hover:bg-primary/90'}`}>
                          {copiedKey === 'num' ? <><Check className="h-3.5 w-3.5" /> {t('subscription.form.copied')}</> : <><Copy className="h-3.5 w-3.5" /> {t('subscription.form.copy')}</>}
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              )
            })()}

            {/* Screenshot */}
            <div>
              <p className="mb-1 text-sm font-medium text-text">{t('subscription.form.screenshot')}</p>
              <p className="mb-2.5 text-xs text-secondary">{t('subscription.form.screenshotHelper')}</p>
              <input ref={fileInputRef} type="file" accept="image/*,image/heic,image/heif,.heic,.heif,.jpg,.jpeg,.png,.gif,.webp,.bmp,.tiff" className="hidden"
                onChange={e => {
                  const f = e.target.files?.[0] ?? null
                  setScreenshot(f); setScreenshotError('')
                  setScreenshotPreview(f ? URL.createObjectURL(f) : null)
                }}
              />
              <button type="button" onClick={() => fileInputRef.current?.click()}
                className={[
                  'flex w-full items-center justify-center gap-2 rounded-xl border-2 border-dashed py-5 transition-colors',
                  screenshot ? 'border-success bg-success-soft text-success' : 'border-border bg-background text-secondary hover:border-primary hover:text-primary',
                  screenshotError ? '!border-danger' : '',
                ].join(' ')}>
                {screenshot
                  ? <><Check className="h-5 w-5" /><span className="text-sm font-medium">{screenshot.name}</span></>
                  : <><Upload className="h-5 w-5" /><span className="text-sm font-medium">{t('subscription.form.uploadScreenshot')}</span></>}
              </button>
              {screenshotPreview && (
                <div className="mt-3 relative rounded-xl overflow-hidden border border-border">
                  <img src={screenshotPreview} alt="Payment screenshot" className="w-full max-h-56 object-contain bg-background" />
                  <button type="button" onClick={() => { setScreenshot(null); setScreenshotPreview(null) }}
                    className="absolute top-2 right-2 rounded-full bg-black/50 p-1 text-white hover:bg-black/70">✕</button>
                </div>
              )}
              {screenshotError && <p className="mt-1.5 text-xs text-danger">{screenshotError}</p>}
            </div>

            <div className="flex gap-3">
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
      )}

      {/* ── Payment history ───────────────────────────────────────────── */}
      <div>
        <h2 className="mb-4 text-base font-semibold text-text">{t('subscription.history.heading')}</h2>
        {historyLoading ? (
          <div className="space-y-px rounded-xl border border-border overflow-hidden">
            {[...Array(3)].map((_, i) => <Skeleton key={i} className="h-12 w-full rounded-none" />)}
          </div>
        ) : historyError ? (
          <EmptyState icon={CreditCard} title={t('notification.error.title')} description={historyError} />
        ) : history.length === 0 ? (
          <EmptyState icon={CreditCard}
            title={t('subscription.history.empty.title', 'No payments yet')}
            description={t('subscription.history.empty.desc', 'Your payment history will appear here.')}
          />
        ) : (
          <div className="overflow-x-auto rounded-xl border border-border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t('subscription.history.col.date', 'Date')}</TableHead>
                  <TableHead>{t('subscription.history.col.plan', 'Plan')}</TableHead>
                  <TableHead className="hidden sm:table-cell">{t('subscription.history.col.cycle', 'Cycle')}</TableHead>
                  <TableHead className="text-right">{t('subscription.history.col.amount', 'Amount')}</TableHead>
                  <TableHead className="hidden md:table-cell">{t('subscription.history.col.method', 'Method')}</TableHead>
                  <TableHead>{t('subscription.history.col.status', 'Status')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {history.map(row => (
                  <TableRow key={row.id}>
                    <TableCell className="whitespace-nowrap text-secondary">{fmtDate(row.submitted_at)}</TableCell>
                    <TableCell className="font-medium capitalize">{row.plan}</TableCell>
                    <TableCell className="hidden text-secondary sm:table-cell capitalize">{row.billing_cycle}</TableCell>
                    <TableCell className="text-right tabular-nums text-figures">ETB {row.amount_etb.toLocaleString('en-ET')}</TableCell>
                    <TableCell className="hidden capitalize text-secondary md:table-cell">{row.payment_method?.replace('_', ' ')}</TableCell>
                    <TableCell><PaymentStatusBadge status={row.status as 'pending' | 'approved' | 'rejected'} /></TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </div>
    </div>
  )
}
