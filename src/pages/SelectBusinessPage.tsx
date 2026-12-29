/**
 * SelectBusinessPage
 *
 * Workspace switcher shown after sign-in when the user has multiple workspaces,
 * or when they navigate here deliberately.
 *
 * Layout:
 *  1. PERSONAL section  – the personal workspace (always first)
 *  2. BUSINESSES section – non-personal businesses + add button
 *  3. Continue button    – when an active business is already set
 */
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { Check, Home, Plus } from 'lucide-react'
import { Button } from '../design-system/Button'
import { useAuth } from '../modules/auth/AuthContext'
import { useSubscription } from '../modules/subscriptions/SubscriptionContext'
import { BusinessAvatar } from '../components/BusinessAvatar'
import { getEffectiveType } from '../modules/auth/businessConfig'
import { getSubtypeConfig, type Subtype } from '../modules/auth/serviceSubtypes'

export function SelectBusinessPage() {
  const { t }       = useTranslation()
  const navigate    = useNavigate()
  const { businesses, activeBusiness, switchBusiness } = useAuth()
  const { accountPlan, maxBusinesses, activeBusinessCount, canAddBusiness } = useSubscription()

  const [switching, setSwitching] = useState<string | null>(null)

  const personalWorkspace   = businesses.find(b => b.type === 'personal') ?? null
  const nonPersonalBusinesses = businesses.filter(b => b.type !== 'personal')

  async function handleSelect(id: string) {
    if (id === activeBusiness?.id) {
      navigate('/app', { replace: true })
      return
    }
    setSwitching(id)
    await switchBusiness(id)
    setSwitching(null)
    navigate('/app', { replace: true })
  }

  const planLabel =
    accountPlan === 'premium' ? 'Premium' :
    accountPlan === 'pro'     ? 'Pro'     :
                                'Standard'

  const planBadgeCls =
    accountPlan === 'premium' ? 'bg-warning-soft text-warning' :
    accountPlan === 'pro'     ? 'bg-primary-soft text-primary'  :
                                'bg-background text-secondary border border-border'

  return (
    <div className="mx-auto max-w-md py-8 md:py-12 px-4">
      {/* Header */}
      <div className="mb-8 text-center">
        <h1 className="text-2xl font-bold text-text">{t('workspaces.title', 'Your Workspaces')}</h1>
        <p className="mt-1.5 text-sm text-secondary">
          {t('workspaces.subtitle', 'Switch between Personal and your businesses')}
        </p>
      </div>

      {/* ── PERSONAL section ──────────────────────────────────────────────── */}
      {personalWorkspace ? (
        <div className="mb-6">
          <p className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-muted">
            Personal
          </p>
          <button
            type="button"
            onClick={() => void handleSelect(personalWorkspace.id)}
            disabled={switching === personalWorkspace.id}
            className={[
              'group relative w-full rounded-xl border p-4 text-left transition-all',
              personalWorkspace.id === activeBusiness?.id
                ? 'border-primary bg-primary-soft shadow-sm'
                : 'border-border bg-surface hover:border-primary/50 hover:bg-background hover:shadow-sm',
              switching === personalWorkspace.id ? 'opacity-70' : '',
            ].join(' ')}
          >
            <div className="flex items-center gap-4">
              {/* Icon */}
              <span className={[
                'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border',
                personalWorkspace.id === activeBusiness?.id
                  ? 'border-primary/30 bg-white/60 text-primary'
                  : 'border-border bg-background text-secondary',
              ].join(' ')}>
                <Home className="h-5 w-5" />
              </span>

              {/* Info */}
              <div className="min-w-0 flex-1">
                <p className={`truncate text-sm font-semibold ${personalWorkspace.id === activeBusiness?.id ? 'text-primary' : 'text-text'}`}>
                  {personalWorkspace.name}
                </p>
                <p className="mt-0.5 truncate text-xs text-secondary">Personal Finance</p>
              </div>

              {/* State indicator */}
              <span className="shrink-0">
                {switching === personalWorkspace.id ? (
                  <span className="flex h-5 w-5 items-center justify-center">
                    <span className="h-4 w-4 animate-spin rounded-full border-2 border-primary border-t-transparent" />
                  </span>
                ) : personalWorkspace.id === activeBusiness?.id ? (
                  <span className="flex h-5 w-5 items-center justify-center rounded-full bg-primary">
                    <Check className="h-3 w-3 text-white" />
                  </span>
                ) : null}
              </span>
            </div>
          </button>
        </div>
      ) : (
        /* No personal workspace — offer to enable it */
        <div className="mb-6">
          <p className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-muted">Personal</p>
          <button
            type="button"
            onClick={() => navigate('/onboarding?personal=1')}
            className="flex w-full items-center gap-3 rounded-xl border border-dashed border-border bg-background px-4 py-3 text-left text-sm text-secondary transition-colors hover:border-primary/40 hover:text-text"
          >
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border bg-surface text-muted">
              <Plus className="h-4 w-4" />
            </span>
            <div>
              <span className="block text-sm font-medium text-text">{t('workspaces.enablePersonal', 'Enable personal finance')}</span>
              <span className="block text-xs text-secondary">{t('workspaces.enablePersonalDesc', 'Track your personal income, goals and expenses.')}</span>
            </div>
          </button>
        </div>
      )}

      {/* ── BUSINESSES section ────────────────────────────────────────────── */}
      <div>
        <div className="mb-2 flex items-center justify-between">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-muted">
            Businesses
          </p>
          <div className="flex items-center gap-1.5">
            <span className={`inline-flex items-center rounded-md px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${planBadgeCls}`}>
              {planLabel}
            </span>
            <span className="text-xs text-muted">
              {t('workspaces.slotsUsed', {
                used: activeBusinessCount,
                max: maxBusinesses,
                defaultValue: `${activeBusinessCount} of ${maxBusinesses} business slots used`,
              })}
            </span>
          </div>
        </div>

        <div className="space-y-3">
          {nonPersonalBusinesses.map(biz => {
            const isCurrent = biz.id === activeBusiness?.id
            const isLoading = switching === biz.id

            return (
              <button
                key={biz.id}
                type="button"
                onClick={() => void handleSelect(biz.id)}
                disabled={isLoading}
                className={[
                  'group relative w-full rounded-xl border p-4 text-left transition-all',
                  isCurrent
                    ? 'border-primary bg-primary-soft shadow-sm'
                    : 'border-border bg-surface hover:border-primary/50 hover:bg-background hover:shadow-sm',
                  isLoading ? 'opacity-70' : '',
                ].join(' ')}
              >
                <div className="flex items-center gap-4">
                  <BusinessAvatar business={biz} size="md" />

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <p className={`truncate text-sm font-semibold ${isCurrent ? 'text-primary' : 'text-text'}`}>
                        {biz.name}
                      </p>
                    </div>
                    <p className="mt-0.5 truncate text-xs text-secondary">
                      {biz.subtype
                        ? t(`businessTypes.subtypes.${biz.subtype}`, getSubtypeConfig(biz.subtype as Subtype)?.label ?? '')
                        : t(`businessTypes.${getEffectiveType(biz.type, biz.subtype)}`)}
                    </p>
                  </div>

                  <span className="shrink-0">
                    {isLoading ? (
                      <span className="flex h-5 w-5 items-center justify-center">
                        <span className="h-4 w-4 animate-spin rounded-full border-2 border-primary border-t-transparent" />
                      </span>
                    ) : isCurrent ? (
                      <span className="flex h-5 w-5 items-center justify-center rounded-full bg-primary">
                        <Check className="h-3 w-3 text-white" />
                      </span>
                    ) : null}
                  </span>
                </div>
              </button>
            )
          })}
        </div>

        {/* Add another business */}
        {canAddBusiness && (
          <div className="mt-3">
            <button
              type="button"
              onClick={() => navigate('/onboarding/new')}
              className="flex w-full items-center gap-3 rounded-xl border border-dashed border-border p-4 text-left text-sm text-secondary transition-colors hover:border-primary/50 hover:bg-background hover:text-primary"
            >
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-dashed border-current">
                <Plus className="h-4 w-4" />
              </span>
              <span className="font-medium">{t('selectBusiness.addBusiness')}</span>
            </button>
          </div>
        )}

        {/* At limit notice */}
        {!canAddBusiness && (
          <p className="mt-4 text-center text-xs text-muted">
            Upgrade your plan to add more businesses.{' '}
            <button
              type="button"
              onClick={() => navigate('/app/subscription')}
              className="font-medium text-primary underline-offset-2 hover:underline"
            >
              View plans
            </button>
          </p>
        )}
      </div>

      {/* Continue with current */}
      {activeBusiness && (
        <div className="mt-6">
          <Button
            variant="ghost"
            size="sm"
            fullWidth
            onClick={() => navigate('/app', { replace: true })}
          >
            {t('selectBusiness.continue', { name: activeBusiness.name })}
          </Button>
        </div>
      )}
    </div>
  )
}
