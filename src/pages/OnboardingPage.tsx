import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { ArrowLeft, ArrowRight, Building2, Check, User } from 'lucide-react'

import { Button } from '../design-system/Button'
import { Input } from '../design-system/Input'
import { Select } from '../design-system/Select'
import { TimePicker } from '../design-system/TimePicker'
import { useNotification } from '../design-system/Notification'
import { Spinner } from '../design-system/LoadingState'
import { useAuth } from '../modules/auth/AuthContext'
import { createBusiness } from '../modules/auth/api'
import { friendlyError } from '../lib/errorMessage'
import { createProduct, getProducts } from '../modules/retail/api'
import { SERVICE_STOCK_SENTINEL } from '../modules/retail/types'
import { ALL_BUSINESS_TYPES, getBusinessConfig, getEffectiveType, type ParentBusinessType } from '../modules/auth/businessConfig'
import {
  TYPES_WITH_SUBTYPES,
  getSubtypesForType,
  getSubtypeConfig,
  SALON_DETAIL_SUBTYPES,
  type Subtype,
} from '../modules/auth/serviceSubtypes'
import { supportedLanguages } from '../locales/i18n'
import type { BusinessInput } from '../modules/auth/types'

// Step 0 is the welcome fork — only shown for first-time registration (addingNew === false).
// Step 1.5 for types with sub-types; step 1.75 for salon detail picker.
type Step = 0 | 1 | 1.5 | 1.75 | 2 | 3

const TOTAL_STEPS = 3  // progress bar always shows 3 steps

function ProgressBar({ current, total }: { current: Step; total: number }) {
  const { t } = useTranslation()
  // Map step 1.5 / 1.75 to progress bar step 1 (still on first stage)
  const displayStep = (current === 1.5 || current === 1.75) ? 1 : Math.floor(current) as 1 | 2 | 3
  return (
    <div className="mb-8">
      <div className="flex items-center justify-between mb-2">
        <span className="text-xs font-medium text-secondary">
          {t('onboarding.step', { current: displayStep, total })}
        </span>
        <span className="text-xs text-secondary">
          {Math.round(((displayStep - 1) / total) * 100)}%
        </span>
      </div>
      <div className="h-1.5 w-full rounded-full bg-border overflow-hidden">
        <div
          className="h-full rounded-full bg-primary transition-all duration-300"
          style={{ width: `${((displayStep - 1) / total) * 100}%` }}
        />
      </div>
      <div className="mt-3 flex justify-between">
        {Array.from({ length: total }, (_, i) => (
          <div key={i} className="flex flex-col items-center gap-1">
            <div className={[
              'flex h-7 w-7 items-center justify-center rounded-full border-2 text-xs font-bold transition-colors',
              i + 1 < displayStep
                ? 'border-primary bg-primary text-white'
                : i + 1 === displayStep
                  ? 'border-primary bg-surface text-primary'
                  : 'border-border bg-surface text-muted',
            ].join(' ')}>
              {i + 1 < displayStep ? <Check className="h-3.5 w-3.5" /> : i + 1}
            </div>
            <span className="text-[10px] text-secondary whitespace-nowrap">
              {t(`onboarding.stepLabel.${i + 1}`)}
            </span>
          </div>
        ))}
      </div>
    </div>
  )
}

export function OnboardingPage({ addingNew = false }: { addingNew?: boolean }) {
  const { t, i18n } = useTranslation()
  const navigate    = useNavigate()
  const { notify }  = useNotification()
  const { user, businesses, refreshProfile, switchBusiness } = useAuth()

  // Pre-fill owner details from the first existing business (if adding a new one)
  const existingBusiness = businesses[0] ?? null

  // addingNew skips step 0 and goes straight to the business type picker (step 1)
  const [step,        setStep]       = useState<Step>(addingNew ? 1 : 0)
  const [bizType,     setBizType]    = useState<ParentBusinessType>('retail')
  const [subtype,     setSubtype]    = useState<Subtype | null>(null)
  const [bizName,     setBizName]    = useState('')
  const [ownerName,   setOwnerName]  = useState(addingNew ? (existingBusiness?.owner_name ?? '') : '')
  const [phone,       setPhone]      = useState(addingNew ? (existingBusiness?.phone ?? '') : '')
  const [language,    setLanguage]   = useState<'en' | 'am'>(
    addingNew
      ? (existingBusiness?.language ?? (i18n.resolvedLanguage === 'am' ? 'am' : 'en'))
      : (i18n.resolvedLanguage === 'am' ? 'am' : 'en')
  )
  const [closingTime, setClosingTime] = useState('')
  const [errors,      setErrors]     = useState<Record<string, string>>({})
  const [submitting,  setSubmitting] = useState(false)

  // Personal option on step 0: name input pre-filled from Google profile or email
  const defaultPersonalName =
    user?.user_metadata?.full_name as string | undefined ??
    user?.email?.split('@')[0] ?? ''
  const [personalName, setPersonalName] = useState(defaultPersonalName)

  const languageOptions = supportedLanguages.map(l => ({ value: l.code, label: l.label }))
  const hasSubtypes     = TYPES_WITH_SUBTYPES.includes(bizType)
  const subtypeOptions  = getSubtypesForType(bizType)
  // If the user picks "Beauty Salon & Spa" (salon_general), step 1.75 shows
  // the 3 nested options. If they pick one of the 3 directly, skip step 1.75.
  const showSalonDetail = subtype === 'salon_general'

  function validateStep2() {
    const next: Record<string, string> = {}
    if (bizName.trim().length < 2) next.bizName = t('validation.nameMin')
    setErrors(next)
    return Object.keys(next).length === 0
  }

  function validateStep3() {
    const next: Record<string, string> = {}
    // Personal: name was collected in step 2 (bizName), no separate owner name
    if (bizType !== 'personal' && ownerName.trim().length < 2) next.ownerName = t('validation.nameMin')
    if (phone.trim().length < 7) next.phone = t('validation.phone')
    setErrors(next)
    return Object.keys(next).length === 0
  }

  function next() {
    if (step === 1) {
      if (hasSubtypes) {
        if (!subtype) setSubtype(subtypeOptions[0]?.subtype ?? null)
        setStep(1.5)
      } else {
        setSubtype(null)
        setStep(2)
      }
      return
    }
    if (step === 1.5) {
      // If Beauty Salon & Spa selected, show the detail sub-picker
      if (showSalonDetail) {
        setStep(1.75)
      } else {
        setStep(2)
      }
      return
    }
    if (step === 1.75) { setStep(2); return }
    if (step === 2 && !validateStep2()) return
    if (step === 2) {
      // Always go to step 3 for details — never skip it.
      // Previously this tried to submit early when addingNew && existingBusiness,
      // which silently failed because phone was empty (validateStep3 blocked it
      // but showed no visible error on the current step).
      setStep(3)
      return
    }
  }

  function back() {
    if (step === 1)    { if (!addingNew) setStep(0); return }
    if (step === 1.5)  { setStep(1); return }
    if (step === 1.75) { setStep(1.5); return }
    if (step === 2)    { setStep(showSalonDetail ? 1.75 : hasSubtypes ? 1.5 : 1); return }
    if (step === 3)    { setStep(2); return }
  }

  async function handleSubmit() {
    if (!validateStep3()) return
    if (!user) return
    setSubmitting(true)

    // The business record stores the simplified PARENT type + the specific
    // subtype. The subtype drives the effective config (labels, defaults,
    // starter products) everywhere in the app.
    const effectiveType = getEffectiveType(bizType, subtype)

    const input: BusinessInput = {
      name:         bizName.trim(),
      type:         bizType,
      subtype:      subtype,
      owner_name:   bizType === 'personal' ? bizName.trim() : ownerName.trim(),
      phone:        phone.trim(),
      language,
      closing_time: bizType === 'personal' ? null : (closingTime || null),
    }

    const { data: newBiz, error } = await createBusiness(input, user.id)

    if (error && /duplicate|unique|constraint/i.test(error.message)) {
      await refreshProfile()
      setSubmitting(false)
      navigate('/app')
      return
    }

    if (error && /maximum of 3/i.test(error.message)) {
      notify({ tone: 'danger', title: t('auth.errors.businessLimitReached') })
      setSubmitting(false)
      navigate('/select-business')
      return
    }

    if (error) {
      notify({ tone: 'danger', title: t('auth.errors.generic'), description: friendlyError(error) })
      setSubmitting(false)
      return
    }

    // Resolve products: sub-type config takes priority, falls back to effective type config
    const subtypeConf  = subtype ? getSubtypeConfig(subtype) : null
    const parentConfig = getBusinessConfig(effectiveType)
    const products     = subtypeConf?.starterProducts ?? parentConfig.starterProducts
    const isService    = parentConfig.isServiceBased

    // Seed starter products for the new business.
    // Use the new business ID to check — not the global products list which
    // would see other businesses and wrongly skip seeding.
    const { data: existing } = await getProducts(newBiz?.id)
    const shouldSeed = !existing || existing.length === 0
    if (shouldSeed && newBiz) {
      await Promise.allSettled(
        products.map(p =>
          createProduct({
            name:                p.name,
            sku:                 null,
            selling_price:       p.defaultPrice,   // use the preset price, not 0
            cost_price:          p.costPrice != null ? p.costPrice : null,
            stock_quantity:      isService ? SERVICE_STOCK_SENTINEL : 0,
            unit:                p.unit,
            low_stock_threshold: null,
            image_url:           null,
            barcode:             null,
            is_service:          isService,
          }, user.id, newBiz.id)
        )
      )
    }

    notify({ tone: 'success', title: t('business.createSuccess.title'), description: t('business.createSuccess.desc') })
    await refreshProfile()
    // If adding new, switch to it then go to business picker so user confirms
    if (addingNew && newBiz) {
      await switchBusiness(newBiz.id)
      setSubmitting(false)
      navigate('/select-business', { replace: true })
    } else {
      setSubmitting(false)
      navigate('/app')
    }
  }

  // Personal workspace quick-create (step 0 Option A)
  async function handleCreatePersonal() {
    if (personalName.trim().length < 2) {
      setErrors({ personalName: t('validation.nameMin') })
      return
    }
    if (!user) return
    setSubmitting(true)
    setErrors({})

    const input: BusinessInput = {
      name:         personalName.trim(),
      type:         'personal',
      subtype:      null,
      owner_name:   personalName.trim(),
      phone:        '',
      language,
      closing_time: null,
    }

    const { error } = await createBusiness(input, user.id)

    if (error && /duplicate|unique|constraint/i.test(error.message)) {
      await refreshProfile()
      setSubmitting(false)
      navigate('/app')
      return
    }

    if (error) {
      notify({ tone: 'danger', title: t('auth.errors.generic'), description: friendlyError(error) })
      setSubmitting(false)
      return
    }

    notify({ tone: 'success', title: t('business.createSuccess.title'), description: t('business.createSuccess.desc') })
    await refreshProfile()
    setSubmitting(false)
    navigate('/app')
  }

  if (!user) {
    return (
      <div className="flex min-h-[60dvh] items-center justify-center">
        <Spinner size="lg" label={t('common.loading')} />
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-lg px-4 py-8 md:py-12">
      {/* Progress bar hidden on the welcome fork (step 0) */}
      {step !== 0 && <ProgressBar current={step} total={TOTAL_STEPS} />}

      {/* ── Step 0: Welcome fork (first-time registration only) ────────── */}
      {step === 0 && (
        <div>
          <h1 className="text-2xl font-bold text-text">
            {t('onboarding.welcome.title', 'How will you use MELA?')}
          </h1>
          <p className="mt-1.5 text-sm text-secondary">
            {t('onboarding.welcome.subtitle', 'Pick what fits best — you can always add more later.')}
          </p>

          <div className="mt-8 flex flex-col gap-4">

            {/* ── Option B — Add a Business (shown first so it mirrors the screenshot order) */}
            <button
              type="button"
              onClick={() => setStep(1)}
              className="group relative flex items-start gap-4 rounded-2xl border-2 border-border bg-surface p-5 text-left transition-all hover:border-primary/60 hover:shadow-sm active:scale-[0.99]"
            >
              <span className="mt-0.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary transition-colors group-hover:bg-primary group-hover:text-white">
                <Building2 className="h-5 w-5" />
              </span>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2">
                  <h2 className="text-base font-semibold text-text">
                    {t('onboarding.welcome.optionB.title', 'Business')}
                  </h2>
                  <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-semibold text-primary">
                    Retail · F&B · Services
                  </span>
                </div>
                <p className="mt-1 text-sm text-secondary leading-snug">
                  {t('onboarding.welcome.optionB.desc', 'Manage sales, inventory, expenses and customers for your business.')}
                </p>
                <span className="mt-3 inline-flex items-center gap-1.5 text-sm font-medium text-primary">
                  {t('onboarding.welcome.optionB.cta', 'Set up business')}
                  <ArrowRight className="h-3.5 w-3.5" />
                </span>
              </div>
            </button>

            {/* ── Option A — Personal Finance */}
            <div className="rounded-2xl border-2 border-border bg-surface p-5 transition-all hover:border-primary/60 hover:shadow-sm">
              <div className="flex items-start gap-4">
                <span className="mt-0.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                  <User className="h-5 w-5" />
                </span>
                <div className="flex-1 min-w-0">
                  <h2 className="text-base font-semibold text-text">
                    {t('onboarding.welcome.optionA.title', 'Personal Finance')}
                  </h2>
                  <p className="mt-1 text-sm text-secondary leading-snug">
                    {t('onboarding.welcome.optionA.desc', 'Track income, savings and expenses. No business needed.')}
                  </p>
                  <div className="mt-4 flex flex-col gap-2.5">
                    <Input
                      label={t('onboarding.welcome.optionA.nameLabel', 'Your name')}
                      value={personalName}
                      onChange={e => setPersonalName(e.target.value)}
                      error={errors.personalName}
                      autoComplete="name"
                      maxLength={100}
                      placeholder={t('onboarding.welcome.optionA.namePlaceholder', 'e.g. Bereket Fikre')}
                    />
                    <Button
                      size="lg"
                      fullWidth
                      loading={submitting}
                      onClick={() => void handleCreatePersonal()}
                    >
                      {t('onboarding.welcome.optionA.cta', 'Start with Personal')}
                    </Button>
                  </div>
                </div>
              </div>
            </div>

          </div>

          <p className="mt-6 text-center text-xs text-muted">
            {t('onboarding.welcome.note', 'You can add businesses to your account at any time from the workspace menu.')}
          </p>
        </div>
      )}

      {/* ── Step 1: Choose business type ───────────────────────────────── */}
      {step === 1 && (
        <div>
          <h1 className="text-2xl font-bold text-text">{t('onboarding.pickType.title', 'How will you use MELA?')}</h1>
          <p className="mt-1 text-sm text-secondary">{t('onboarding.pickType.subtitle', 'Pick what fits best — business or personal.')}</p>

          <div className="mt-6 flex flex-col gap-3">
            {ALL_BUSINESS_TYPES.map(config => {
              const selected = bizType === config.type
              return (
                <button
                  key={config.type}
                  type="button"
                  onClick={() => { setBizType(config.type); setSubtype(null) }}
                  className={[
                    'group relative flex items-center gap-4 rounded-2xl border p-4 text-left transition-all',
                    selected
                      ? 'border-primary bg-primary-soft shadow-sm'
                      : 'border-border bg-surface hover:border-primary/50 hover:bg-background hover:shadow-sm',
                  ].join(' ')}
                >
                  {/* Icon */}
                  <span className={[
                    'flex h-12 w-12 shrink-0 items-center justify-center rounded-xl',
                    selected
                      ? 'bg-primary text-white'
                      : 'bg-background text-secondary group-hover:bg-primary/10 group-hover:text-primary',
                  ].join(' ')}>
                    <config.icon className="h-5 w-5" aria-hidden="true" />
                  </span>

                  {/* Text */}
                  <div className="min-w-0 flex-1">
                    <p className={`text-sm font-semibold ${selected ? 'text-primary' : 'text-text'}`}>
                      {t(`businessTypes.${config.type}`)}
                    </p>
                    <p className="mt-0.5 text-xs text-secondary leading-snug">
                      {t(`businessTypes.${config.type}_desc`)}
                    </p>
                  </div>

                  {/* Selected check */}
                  {selected && (
                    <span className="shrink-0 flex h-5 w-5 items-center justify-center rounded-full bg-primary">
                      <Check className="h-3 w-3 text-white" />
                    </span>
                  )}
                </button>
              )
            })}

            {/* Personal Finance — only shown when not addingNew (back-route users) */}
            {!addingNew && (
              <button
                type="button"
                onClick={() => setStep(0)}
                className="group flex items-center gap-4 rounded-2xl border border-dashed border-border p-4 text-left transition-all hover:border-primary/50 hover:bg-background"
              >
                <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-background text-secondary group-hover:bg-primary/10 group-hover:text-primary">
                  <User className="h-5 w-5" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-text">
                    {t('onboarding.welcome.optionA.title', 'Personal Finance')}
                  </p>
                  <p className="mt-0.5 text-xs text-secondary leading-snug">
                    {t('onboarding.pickType.personalDesc', 'No business — just track income, savings & goals')}
                  </p>
                </div>
                <ArrowRight className="h-4 w-4 shrink-0 text-secondary" />
              </button>
            )}
          </div>

          <div className="mt-8 flex gap-3">
            {/* Back goes to step 0 for new registrations; addingNew has no back */}
            {!addingNew && (
              <Button variant="ghost" size="lg" leadingIcon={<ArrowLeft className="h-4 w-4" />} onClick={back}>
                {t('common.back')}
              </Button>
            )}
            <Button size="lg" fullWidth trailingIcon={<ArrowRight className="h-4 w-4" />} onClick={next}>
              {t('onboarding.pickType.continue')}
            </Button>
          </div>
        </div>
      )}
      {step === 1.5 && (
        <div>
          <h1 className="text-2xl font-bold text-text">
            {t(`onboarding.subtype.title.${bizType}`)}
          </h1>
          <p className="mt-1 text-sm text-secondary">
            {t(`onboarding.subtype.subtitle`)}
          </p>

          <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2">
            {subtypeOptions.map(cfg => {
              const selected = subtype === cfg.subtype
              return (
                <button
                  key={cfg.subtype}
                  type="button"
                  onClick={() => setSubtype(cfg.subtype)}
                  className={[
                    'group relative flex items-start gap-4 rounded-xl border p-4 text-left transition-all',
                    selected
                      ? 'border-primary bg-primary-soft shadow-sm'
                      : 'border-border bg-surface hover:border-primary/50 hover:bg-background hover:shadow-sm',
                  ].join(' ')}
                >
                  {selected && (
                    <span className="absolute top-3 right-3 flex h-4 w-4 items-center justify-center rounded-full bg-primary">
                      <Check className="h-2.5 w-2.5 text-white" />
                    </span>
                  )}
                  <span className={[
                    'mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg',
                    selected
                      ? 'bg-primary text-white'
                      : 'bg-background text-secondary group-hover:bg-primary/10 group-hover:text-primary',
                  ].join(' ')}>
                    <cfg.icon className="h-4.5 w-4.5" aria-hidden="true" />
                  </span>
                  <div className="flex flex-col gap-0.5 pr-5">
                    <span className={`text-sm font-semibold leading-snug ${selected ? 'text-primary' : 'text-text'}`}>
                      {t(`businessTypes.subtypes.${cfg.subtype}`)}
                    </span>
                    <span className="text-xs text-secondary leading-snug">
                      {t(`businessTypes.subtypes.${cfg.subtype}_desc`)}
                    </span>
                  </div>
                </button>
              )
            })}
          </div>

          <div className="mt-8 flex gap-3">
            <Button variant="ghost" size="lg" leadingIcon={<ArrowLeft className="h-4 w-4" />} onClick={back}>
              {t('common.back')}
            </Button>
            <Button size="lg" fullWidth trailingIcon={<ArrowRight className="h-4 w-4" />} onClick={next}>
              {t('onboarding.pickType.continue')}
            </Button>
          </div>
        </div>
      )}

      {/* ── Step 1.75: Salon detail picker (shown when salon_general chosen) ── */}
      {step === 1.75 && (
        <div>
          <h1 className="text-2xl font-bold text-text">
            {t('onboarding.salonDetail.title')}
          </h1>
          <p className="mt-1 text-sm text-secondary">
            {t('onboarding.salonDetail.subtitle')}
          </p>

          <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2">
            {SALON_DETAIL_SUBTYPES.map(cfg => {
              const selected = subtype === cfg.subtype
              return (
                <button
                  key={cfg.subtype}
                  type="button"
                  onClick={() => setSubtype(cfg.subtype)}
                  className={[
                    'group relative flex items-start gap-4 rounded-xl border p-4 text-left transition-all',
                    selected
                      ? 'border-primary bg-primary-soft shadow-sm'
                      : 'border-border bg-surface hover:border-primary/50 hover:bg-background hover:shadow-sm',
                  ].join(' ')}
                >
                  {selected && (
                    <span className="absolute top-3 right-3 flex h-4 w-4 items-center justify-center rounded-full bg-primary">
                      <Check className="h-2.5 w-2.5 text-white" />
                    </span>
                  )}
                  <span className={[
                    'mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg',
                    selected
                      ? 'bg-primary text-white'
                      : 'bg-background text-secondary group-hover:bg-primary/10 group-hover:text-primary',
                  ].join(' ')}>
                    <cfg.icon className="h-4.5 w-4.5" aria-hidden="true" />
                  </span>
                  <div className="flex flex-col gap-0.5 pr-5">
                    <span className={`text-sm font-semibold leading-snug ${selected ? 'text-primary' : 'text-text'}`}>
                      {t(`businessTypes.subtypes.${cfg.subtype}`)}
                    </span>
                    <span className="text-xs text-secondary leading-snug">
                      {t(`businessTypes.subtypes.${cfg.subtype}_desc`)}
                    </span>
                  </div>
                </button>
              )
            })}
          </div>

          <div className="mt-8 flex gap-3">
            <Button variant="ghost" size="lg" leadingIcon={<ArrowLeft className="h-4 w-4" />} onClick={back}>
              {t('common.back')}
            </Button>
            <Button size="lg" fullWidth trailingIcon={<ArrowRight className="h-4 w-4" />} onClick={next}>
              {t('onboarding.pickType.continue')}
            </Button>
          </div>
        </div>
      )}

      {/* ── Step 2: Name ───────────────────────────────────────────────── */}
      {step === 2 && (
        <div>
          <h1 className="text-2xl font-bold text-text">
            {bizType === 'personal' ? t('onboarding.step2.title') : t('onboarding.step2.titleBusiness')}
          </h1>
          <p className="mt-1 text-sm text-secondary">
            {bizType === 'personal' ? t('onboarding.step2.subtitle') : t('onboarding.step2.subtitleBusiness')}
          </p>

          <div className="mt-6 space-y-4">
            <Input
              label={bizType === 'personal' ? t('business.form.ownerName') : t('business.form.businessName')}
              helperText={bizType === 'personal' ? t('business.form.ownerNameHelper') : t('business.form.businessNameHelper')}
              value={bizName}
              onChange={e => setBizName(e.target.value)}
              onBlur={() => bizName.trim().length < 2 && setErrors(p => ({ ...p, bizName: t('validation.nameMin') }))}
              error={errors.bizName}
              autoFocus
              autoComplete={bizType === 'personal' ? 'name' : 'organization'}
              maxLength={100}
            />
          </div>

          <div className="mt-8 flex gap-3">
            <Button variant="ghost" size="lg" leadingIcon={<ArrowLeft className="h-4 w-4" />} onClick={back}>
              {t('common.back')}
            </Button>
            <Button size="lg" fullWidth trailingIcon={<ArrowRight className="h-4 w-4" />} onClick={next}>
              {t('onboarding.pickType.continue')}
            </Button>
          </div>
        </div>
      )}

      {/* ── Step 3: About you + preferences ────────────────────────────── */}
      {step === 3 && (
        <div>
          <h1 className="text-2xl font-bold text-text">{t('onboarding.step3.title')}</h1>
          <p className="mt-1 text-sm text-secondary">{t('onboarding.step3.subtitle')}</p>

          <div className="mt-6 space-y-4">
            {/* Personal: name was collected in step 2, skip separate owner name */}
            {bizType !== 'personal' && (
              <Input
                label={t('business.form.ownerName')}
                helperText={t('business.form.ownerNameHelper')}
                value={ownerName}
                onChange={e => setOwnerName(e.target.value)}
                error={errors.ownerName}
                autoComplete="name"
                maxLength={100}
                autoFocus
              />
            )}
            <Input
              label={t('business.form.phone')}
              helperText={t('business.form.phoneHelper')}
              value={phone}
              onChange={e => setPhone(e.target.value)}
              error={errors.phone}
              inputMode="tel"
              autoComplete="tel"
              maxLength={20}
              autoFocus={bizType === 'personal'}
            />
            <Select
              label={t('business.form.language')}
              helperText={t('business.form.languageHelper')}
              options={languageOptions}
              value={language}
              onChange={e => setLanguage(e.target.value as 'en' | 'am')}
            />
            {/* Closing time only for shop / service businesses */}
            {bizType !== 'personal' && (
              <TimePicker
                label={t('business.form.closingTime')}
                helperText={t('business.form.closingTimeHelper')}
                value={closingTime}
                onChange={setClosingTime}
              />
            )}
          </div>

          <div className="mt-8 flex gap-3">
            <Button variant="ghost" size="lg" leadingIcon={<ArrowLeft className="h-4 w-4" />} onClick={back} disabled={submitting}>
              {t('common.back')}
            </Button>
            <Button size="lg" fullWidth loading={submitting} onClick={() => void handleSubmit()}>
              {t('business.form.submitCreate')}
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}
