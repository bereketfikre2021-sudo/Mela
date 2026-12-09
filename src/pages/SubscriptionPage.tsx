/**
 * SubscriptionPage — Phase 11 Stage 3.
 *
 * Sections:
 *   1. Current plan card
 *   2. Pricing table with monthly/yearly toggle
 *   3. Payment submission form (shown when upgrading)
 *   4. Free plan usage display (progress bars)
 *   5. Payment history table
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
import { getPaymentHistory, submitPayment, getSiteSettingsPublic, getActiveBillingOptions } from '../modules/subscriptions/api'
import { useSubscription } from '../modules/subscriptions/SubscriptionContext'
import type { BillingOptionPublic, PaymentSubmission } from '../modules/subscriptions/types'

// ── Helpers ───────────────────────────────────────────────────────────────────

function fmtDate(iso: string) {
  return new Date(iso).toLocaleDateString('en-ET', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  })
}

// Fallback prices — overridden by site_settings loaded at runtime
const DEFAULT_PRICES: Record<string, number> = {
  monthly:   299,
  quarterly: 799,
  biannual:  1499,
  yearly:    2499,
}

// ── Sub-components ────────────────────────────────────────────────────────────


// ── Page ──────────────────────────────────────────────────────────────────────

export function SubscriptionPage() {
  const { t } = useTranslation()
  const { user, activeBusiness, profile } = useAuth()
  const isPersonal = profile?.type === 'personal'
  const { plan, status, isActive, loading: subLoading, refresh } =
    useSubscription()
  const { notify } = useNotification()

  // Billing options — loaded from DB, falls back to DEFAULT_PRICES
  const [billingOptions, setBillingOptions] = useState<BillingOptionPublic[]>([])
  const [selectedOptionId, setSelectedOptionId] = useState<string | null>(null)

  const selectedOption = billingOptions.find(o => o.id === selectedOptionId) ?? billingOptions[0] ?? null
  const baseMonthlyPrice = billingOptions.find(o => o.duration_months === 1)?.price_etb ?? billingOptions[0]?.price_etb ?? 399

  // Payment form visibility
  const [showForm, setShowForm] = useState(false)

  // Payment form state
  const [paymentMethod, setPaymentMethod] = useState<
    'telebirr' | 'cbe_birr' | 'bank_transfer'
  >('telebirr')
  const [submitting, setSubmitting] = useState(false)
  const [screenshot, setScreenshot] = useState<File | null>(null)
  const [screenshotPreview, setScreenshotPreview] = useState<string | null>(null)
  const [screenshotError, setScreenshotError] = useState('')
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [copiedKey, setCopiedKey] = useState<string | null>(null)

  // Payment account details loaded dynamically from site_settings via paymentMethods state above

  async function copyToClipboard(text: string, key: string) {
    try {
      await navigator.clipboard.writeText(text)
      setCopiedKey(key)
      setTimeout(() => setCopiedKey(null), 2000)
    } catch {
      // fallback silent fail
    }
  }

  // ── Load payment methods from site_settings ───────────────────────────────
  const [paymentMethods, setPaymentMethods] = useState<Array<{
    id: string; label: string; holder: string; number: string; extra: string;
    enabled: boolean; imageUrl: string;
  }>>([
    { id: 'telebirr',      label: 'Telebirr',       holder: 'Bereket Fikre', number: '', extra: '',                            enabled: true, imageUrl: '' },
    { id: 'cbe_birr',      label: 'CBE Birr',        holder: 'Bereket Fikre', number: '', extra: '',                            enabled: true, imageUrl: '' },
    { id: 'bank_transfer', label: 'Bank Transfer',   holder: 'Bereket Fikre', number: '', extra: 'Commercial Bank of Ethiopia', enabled: true, imageUrl: '' },
  ])

  useEffect(() => {
    getSiteSettingsPublic().then(settings => {
      // Load prices from site_settings (admin can update without code deploy)
      const loaded: Record<string, number> = { ...DEFAULT_PRICES }
      if (settings.price_monthly)   loaded.monthly   = parseFloat(settings.price_monthly)
      if (settings.payment_methods_json) {
        try {
          const methods = JSON.parse(settings.payment_methods_json)
          if (Array.isArray(methods) && methods.length > 0) setPaymentMethods(methods)
        } catch { /* use defaults */ }
      }
    })

    // Load dynamic billing options from DB
    getActiveBillingOptions().then(opts => {
      if (opts.length > 0) {
        setBillingOptions(opts)
        // Auto-select featured option or first
        const featured = opts.find(o => o.is_featured)
        setSelectedOptionId((featured ?? opts[0]).id)
      }
    })
  }, [])

  // Payment history
  const [history, setHistory] = useState<PaymentSubmission[]>([])
  const [historyLoading, setHistoryLoading] = useState(false)
  const [historyError, setHistoryError] = useState('')

  // Load payment history
  useEffect(() => {
    if (!user) return
    setHistoryLoading(true)
    void getPaymentHistory(activeBusiness?.id ?? '').then(({ data, error }) => {
      setHistoryLoading(false)
      if (error) {
        console.error('[getPaymentHistory]', error.message)
        setHistoryError(t('notification.error.desc'))
        return
      }
      setHistory(data ?? [])
    })
  }, [activeBusiness])

  // Show form when a premium cycle is chosen
  function handleSelectPremium() {
    setShowForm(true)
    setScreenshot(null)
    setScreenshotPreview(null)
    setScreenshotError('')
  }

  // Validate and submit payment
  async function handleSubmitPayment() {
    if (!screenshot) {
      setScreenshotError(t('subscription.form.screenshotRequired'))
      return
    }
    if (!user) return
    setSubmitting(true)

    // 1. Upload screenshot to Supabase Storage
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
          console.error('[screenshot upload]', uploadError.message)
          setScreenshotError(t('subscription.form.screenshotUploadFailed'))
          setSubmitting(false)
          return
        }
        const { data: urlData } = supabase.storage
          .from('payment-screenshots')
          .getPublicUrl(path)
        screenshotUrl = urlData.publicUrl
      }
    } catch (e) {
      console.error('[screenshot upload exception]', e)
      setScreenshotError(t('subscription.form.screenshotUploadFailed'))
      setSubmitting(false)
      return
    }

    const amount = selectedOption?.price_etb ?? baseMonthlyPrice
    const txReference = `${screenshot.name}_${Date.now()}`
    // Derive billing_cycle string from duration_months for the NOT NULL column
    const months = selectedOption?.duration_months ?? 1
    const billingCycle =
      months >= 12 ? 'yearly'   :
      months >= 6  ? 'biannual' :
      months >= 3  ? 'quarterly': 'monthly'
    const { error } = await submitPayment(activeBusiness?.id ?? '', user?.id ?? '', {
      plan: 'premium',
      billing_cycle:     billingCycle,
      billing_option_id: selectedOption?.id,
      amount_etb: amount,
      payment_method: paymentMethod,
      transaction_reference: txReference,
      screenshot_url: screenshotUrl,
    })
    setSubmitting(false)
    if (error) {
      console.error('[submitPayment]', error.message)
      notify({
        tone: 'danger',
        title: t('subscription.form.submitError'),
        description: t('subscription.form.submitErrorDesc'),
      })
      return
    }
    notify({
      tone: 'success',
      title: t('subscription.form.submitSuccess'),
    })
    setShowForm(false)
    setScreenshot(null)
    // Refresh history
    if (activeBusiness) {
      const { data } = await getPaymentHistory(activeBusiness.id)
      if (data) setHistory(data)
    }
    await refresh()
  }

  // ── Loading skeleton ────────────────────────────────────────────────────────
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

  // ── Derived display values ──────────────────────────────────────────────────
  const planName = plan === 'premium' ? t('subscription.plan.premium') : t('subscription.plan.free')
  const premiumPrice = selectedOption?.price_etb ?? baseMonthlyPrice

  function statusBadgeTone(s: string | null): 'success' | 'warning' | 'danger' | 'neutral' {
    if (s === 'active') return 'success'
    if (s === 'grace') return 'warning'
    if (s === 'expired' || s === 'cancelled') return 'danger'
    if (s === 'pending_payment') return 'warning'
    return 'neutral'
  }

  function statusLabel(s: string | null): string {
    if (!s) return plan === 'free' ? t('subscription.status.free') : t('subscription.status.unknown')
    return t(`subscription.status.${s}`)
  }

  // freeFeatures removed — Free plan removed (trial methodology)

  // Premium benefits — different copy for personal vs business users
  const premiumBuckets: { heading: string; items: string[] }[] = isPersonal ? [
    {
      heading: t('subscription.buckets.personal.track'),
      items: [
        t('subscription.features.personal.unlimitedIncome'),
        t('subscription.features.personal.unlimitedExpenses'),
        t('subscription.features.personal.unlimitedGoals'),
        t('subscription.features.personal.unlimitedTasks'),
      ],
    },
    {
      heading: t('subscription.buckets.personal.insight'),
      items: [
        t('subscription.features.personal.customDateReports'),
        t('subscription.features.personal.fullHistory'),
        t('subscription.features.personal.advancedReports'),
        t('subscription.features.personal.goalTracking'),
      ],
    },
    {
      heading: t('subscription.buckets.personal.access'),
      items: [
        t('subscription.features.personal.multiAccount'),
        t('subscription.features.personal.offlineAccess'),
        t('subscription.features.personal.prioritySupport'),
      ],
    },
  ] : [
    {
      heading: t('subscription.buckets.scale'),
      items: [
        t('subscription.features.unlimitedProducts'),
        t('subscription.features.unlimitedSales'),
        t('subscription.features.unlimitedCustomers'),
        t('subscription.features.unlimitedSuppliers'),
        t('subscription.features.unlimitedPurchases'),
      ],
    },
    {
      heading: t('subscription.buckets.insight'),
      items: [
        t('subscription.features.customDateReports'),
        t('subscription.features.paymentBreakdown'),
        t('subscription.features.fullHistory'),
        t('subscription.features.advancedReports'),
      ],
    },
    {
      heading: t('subscription.buckets.team'),
      items: [
        t('subscription.features.staffAccounts'),
        t('subscription.features.activityLog'),
        t('subscription.features.staffPin'),
      ],
    },
  ]

  // Flat list kept for backward compat — not currently rendered
  // const premiumFeatures = premiumBuckets.flatMap(b => b.items)

  const isCurrentFree = plan === 'free'
  const isCurrentSelected = isActive && selectedOption !== null

  return (
    <div className="py-6 md:py-10">

      {/* ── Page header ──────────────────────────────────────────────────── */}
      <div className="mb-8">
        <h1 className="heading text-2xl md:text-3xl">{t('subscription.title')}</h1>
        <p className="mt-1 text-sm text-secondary">{t('subscription.subtitle')}</p>
      </div>

      {/* ── Section 1: Current plan card ─────────────────────────────────── */}
      <section aria-labelledby="current-plan-heading" className="mb-8">
        <div className="rounded-xl border border-border bg-surface p-5">
          <h2 id="current-plan-heading" className="mb-3 text-sm font-medium text-secondary uppercase tracking-wide">
            {t('subscription.currentPlan.heading')}
          </h2>
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-xl font-bold text-text">{planName}</span>
            <StatusBadge tone={statusBadgeTone(status)} dot>
              {statusLabel(status)}
            </StatusBadge>
          </div>

          {/* Free plan price */}
          {isCurrentFree && (
            <p className="mt-2 text-2xl font-semibold text-figures">ETB 0</p>
          )}

          {/* Premium period */}
          {plan === 'premium' && (
            <div className="mt-3 space-y-1 text-sm text-secondary">
              {status === 'active' && (
                <p>
                  {t('subscription.currentPlan.periodEnd')}{' '}
                  <span className="font-medium text-text">
                    {/* current_period_end not directly in context; shown via history */}
                    {t('subscription.currentPlan.periodEndSeeHistory')}
                  </span>
                </p>
              )}
              {status === 'grace' && (
                <p className="text-warning">
                  {t('subscription.currentPlan.graceNotice')}
                </p>
              )}
              {status === 'pending_payment' && (
                <p className="text-warning">
                  {t('subscription.currentPlan.pendingPaymentNotice')}
                </p>
              )}
            </div>
          )}
        </div>
      </section>

      {/* ── Section 2: Pricing ───────────────────────────────────────────── */}
      <section aria-labelledby="pricing-heading" className="mb-8">
        <h2 id="pricing-heading" className="mb-4 text-lg font-semibold text-text">
          {t('subscription.pricing.heading')}
        </h2>

        {/* Billing duration pills — full width row */}
        <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {billingOptions.map(opt => {
            const isSelected = opt.id === selectedOptionId
            const monthlyEff = Math.round(opt.price_etb / opt.duration_months)
            const savings = baseMonthlyPrice > 0 && opt.duration_months > 1
              ? Math.round(((baseMonthlyPrice * opt.duration_months - opt.price_etb) / (baseMonthlyPrice * opt.duration_months)) * 100)
              : 0
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => setSelectedOptionId(opt.id)}
                className={[
                  'relative flex flex-col items-start rounded-xl border-2 p-3 text-left transition-all',
                  isSelected
                    ? 'border-primary bg-primary-soft'
                    : 'border-border bg-surface hover:border-primary/40',
                ].join(' ')}
              >
                {opt.is_featured && (
                  <span className="mb-1.5 inline-block rounded-full bg-success px-2 py-0.5 text-[9px] font-bold text-white uppercase tracking-wide">
                    {opt.badge_text ? t(`subscription.billingBadge.${opt.badge_text.toLowerCase().replace(/\s+/g, '_')}`, opt.badge_text) : t('subscription.billingBadge.popular')}
                  </span>
                )}
                <span className={`text-xs font-semibold ${isSelected ? 'text-primary' : 'text-secondary'}`}>
                  {t(`subscription.billingCycleName.${opt.duration_months}`, opt.name)}
                </span>
                <span className={`text-lg font-bold ${isSelected ? 'text-text' : 'text-text'}`}>
                  ETB {opt.price_etb.toLocaleString('en-ET')}
                </span>
                <span className="text-[11px] text-secondary">
                  ≈ ETB {monthlyEff}/{t('subscription.perMoShort')}
                  {savings > 0 && <span className="ml-1.5 font-semibold text-success">–{savings}%</span>}
                </span>
                {isSelected && (
                  <span className="absolute right-2 top-2 flex h-4 w-4 items-center justify-center rounded-full bg-primary">
                    <Check className="h-2.5 w-2.5 text-white" />
                  </span>
                )}
              </button>
            )
          })}
        </div>

        {/* Premium plan card */}
        <div className="rounded-xl border-2 border-primary bg-surface overflow-hidden">
          {/* Card header */}
          <div className="bg-primary px-5 py-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs font-semibold uppercase tracking-widest text-primary-soft">
                  {t('subscription.plan.premium')}
                </p>
                <p className="mt-1 text-3xl font-bold text-white">
                  ETB {premiumPrice.toLocaleString('en-ET')}
                </p>
                <p className="mt-0.5 text-sm text-primary-soft/80">
                  {selectedOption
                    ? t('subscription.billingCycleName.' + selectedOption.duration_months, `${selectedOption.duration_months} ${t('subscription.months')}`)
                    : t('subscription.pricing.perMonth')}
                </p>
              </div>
              {isCurrentSelected && (
                <StatusBadge tone="success" dot>{t('subscription.pricing.currentPlanLabel')}</StatusBadge>
              )}
            </div>
          </div>

          {/* Benefits */}
          <div className="divide-y divide-border">
            {premiumBuckets.map(bucket => (
              <div key={bucket.heading} className="px-5 py-4">
                <p className="mb-2 text-[10px] font-bold uppercase tracking-widest text-primary">
                  {bucket.heading}
                </p>
                <ul className="grid grid-cols-1 gap-1 sm:grid-cols-2">
                  {bucket.items.map(item => (
                    <li key={item} className="flex items-center gap-2 text-sm text-text">
                      <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary text-[10px]">✓</span>
                      {item}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>

          {/* CTA */}
          {!isCurrentSelected && (
            <div className="px-5 pb-5 pt-2">
              <Button variant="primary" fullWidth onClick={handleSelectPremium} disabled={isActive}>
                {t('subscription.pricing.upgrade')}
              </Button>
            </div>
          )}
        </div>
      </section>

      {showForm && !isActive && (
        <section aria-labelledby="payment-form-heading" className="mb-8">
          <div className="rounded-xl border border-border bg-surface p-5">
            <h2 id="payment-form-heading" className="mb-4 text-lg font-semibold text-text">
              {t('subscription.form.heading')}
            </h2>

            <div className="flex flex-col gap-5 max-w-md">
              {/* Amount */}
              <div className="rounded-lg border border-border bg-background px-4 py-3">
                <p className="text-xs text-secondary">{t('subscription.form.amount')}</p>
                <p className="text-xl font-bold text-figures">
                  ETB {premiumPrice.toLocaleString('en-ET')}
                  <span className="ml-1 text-sm font-normal text-secondary">
                    {selectedOption
                      ? `${selectedOption.duration_months} month${selectedOption.duration_months > 1 ? 's' : ''}`
                      : t('subscription.pricing.perMonth')}
                  </span>
                </p>
              </div>

              {/* Step 1: Payment method grid */}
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
                      {/* Logo — image or letter fallback */}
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

              {/* Step 2: Reveal account details — account number only copyable */}
              {(() => {
                const selected = paymentMethods.find(m => m.id === paymentMethod)
                if (!selected) return null
                return (
                  <div className="rounded-2xl border border-border bg-background overflow-hidden">
                    {/* Header */}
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
                    {/* Account info */}
                    <div className="divide-y divide-border px-4">
                      {/* Account holder — display only, no copy */}
                      {selected.holder && (
                        <div className="flex items-center justify-between gap-2 py-3">
                          <div>
                            <p className="text-xs text-secondary">{t('subscription.form.accountName')}</p>
                            <p className="text-sm font-medium text-text">{selected.holder}</p>
                          </div>
                        </div>
                      )}
                      {/* Extra info (bank name) — display only */}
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
                      {/* Account / phone number — copyable */}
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

              {/* Step 3: Screenshot upload */}
              <div>
                <p className="mb-1.5 text-sm font-medium text-text">{t('subscription.form.screenshot')}</p>
                <p className="mb-3 text-xs text-secondary">{t('subscription.form.screenshotHelper')}</p>
                <input ref={fileInputRef} type="file" accept="image/*" className="hidden"
                  onChange={e => {
                    const f = e.target.files?.[0] ?? null
                    setScreenshot(f)
                    setScreenshotError('')
                    if (f) { const url = URL.createObjectURL(f); setScreenshotPreview(url) }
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
                  onClick={() => { setShowForm(false); setScreenshot(null); setScreenshotPreview(null) }}>
                  {t('common.cancel')}
                </Button>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* ── Section 4: Usage display (Free plan) ─── REMOVED (trial methodology replaces plan limits) */}

      {/* ── Section 5: Payment history ────────────────────────────────────── */}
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
                {history.map((row) => (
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

// ── Payment status badge ──────────────────────────────────────────────────────

function PaymentStatusBadge({
  status,
}: {
  status: 'pending' | 'approved' | 'rejected'
}) {
  const { t } = useTranslation()
  const tone =
    status === 'approved' ? 'success' : status === 'rejected' ? 'danger' : 'warning'
  return (
    <StatusBadge tone={tone} dot>
      {t(`subscription.history.paymentStatus.${status}`)}
    </StatusBadge>
  )
}
