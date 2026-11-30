import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { AlertTriangle, ArrowRight, BarChart2, ClipboardList, History, Trash2, Truck, Users, Users2 } from 'lucide-react'
import { EmptyState } from '../design-system/EmptyState'
import { useNotification } from '../design-system/Notification'
import { Spinner } from '../design-system/LoadingState'
import { Button } from '../design-system/Button'
import { Dialog } from '../design-system/Dialog'
import { Input } from '../design-system/Input'
import { useAuth } from '../modules/auth/AuthContext'
import { updateBusiness, getBusinessDataSummary, uploadBusinessAvatar } from '../modules/auth/api'
import { friendlyError } from '../lib/errorMessage'
import { BusinessForm } from '../modules/auth/BusinessForm'
import { getProducts } from '../modules/retail/api'
import { getBusinessConfig } from '../modules/auth/businessConfig'
import { useSubscription } from '../modules/subscriptions/SubscriptionContext'
import type { BusinessInput } from '../modules/auth/types'

interface DataSummary {
  products:  number
  sales:     number
  expenses:  number
  customers: number
}

function AdvancedLink({
  icon, label, desc, onClick, premiumOnly = false, isPremium = false,
}: {
  icon: React.ReactNode
  label: string
  desc: string
  onClick: () => void
  premiumOnly?: boolean
  isPremium?: boolean
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex w-full items-center gap-3 bg-surface px-4 py-3.5 text-left transition-colors hover:bg-background"
    >
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary-soft text-primary">
        {icon}
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium text-text flex items-center gap-2">
          {label}
          {premiumOnly && !isPremium && (
            <span className="rounded-full bg-warning/20 px-1.5 py-0.5 text-[10px] font-semibold text-warning uppercase tracking-wide">
              Premium
            </span>
          )}
        </p>
        <p className="mt-0.5 text-xs text-secondary truncate">{desc}</p>
      </div>
      <ArrowRight className="h-4 w-4 shrink-0 text-muted" />
    </button>
  )
}

/** Edit the existing business profile, with a danger-zone delete section. */
export function EditBusinessProfilePage() {
  const { t }        = useTranslation()
  const navigate     = useNavigate()
  const { notify }   = useNotification()
  const { user, profile, businesses, profileStatus, refreshProfile, deleteBusiness } = useAuth()

  const [submitting,    setSubmitting]    = useState(false)
  const [hasData,       setHasData]       = useState(false)

  // Danger zone state
  const [deleteOpen,    setDeleteOpen]    = useState(false)
  const [confirmName,   setConfirmName]   = useState('')
  const [deleting,      setDeleting]      = useState(false)
  const [dataSummary,   setDataSummary]   = useState<DataSummary | null>(null)
  const [summaryLoading, setSummaryLoading] = useState(false)

  const isLastBusiness = businesses.length <= 1
  const nameMatches    = confirmName.trim() === (profile?.name ?? '')

  const bizConfig      = getBusinessConfig(profile?.type ?? 'retail')
  const isServiceBased = bizConfig.isServiceBased
  const { isActive }   = useSubscription()

  // Check if owner has products (to lock business type)
  useEffect(() => {
    if (!user) return
    getProducts().then(({ data }) => {
      if (data && data.length > 0) setHasData(true)
    })
  }, [user])

  // Load data summary when delete dialog opens
  useEffect(() => {
    if (!deleteOpen || !user || dataSummary) return
    setSummaryLoading(true)
    getBusinessDataSummary(user.id).then(summary => {
      setDataSummary(summary)
      setSummaryLoading(false)
    })
  }, [deleteOpen, user, dataSummary])

  async function handleSubmit(input: BusinessInput, avatarFile?: File) {
    if (!user || !profile) return
    setSubmitting(true)

    // Upload avatar file to Storage if a new one was selected
    let avatarUrl: string | null | undefined = input.avatar_url
    let avatarUploadFailed = false
    if (avatarFile) {
      const { url, error: uploadError } = await uploadBusinessAvatar(avatarFile, user.id, profile.id)
      if (uploadError) {
        // Storage upload failed — still try to save the rest of the form
        avatarUploadFailed = true
      } else {
        avatarUrl = url
      }
    }

    // Build patch with only known writable columns
    const basePatch: Partial<BusinessInput> = {
      name:         input.name,
      type:         input.type,
      owner_name:   input.owner_name,
      phone:        input.phone,
      language:     input.language,
      closing_time: input.closing_time,
    }

    // Try with avatar_url; if column doesn't exist in DB fall back without it
    let avatarColumnMissing = false
    let { error } = await updateBusiness(profile.id, { ...basePatch, avatar_url: avatarUrl }, user.id)

    if (error && /avatar_url|column.*avatar|schema cache/i.test(error.message)) {
      // Column missing — retry without avatar so the rest of the form saves
      avatarColumnMissing = true
      const result = await updateBusiness(profile.id, basePatch, user.id)
      error = result.error
    }

    setSubmitting(false)

    if (error) {
      // Core fields failed to save
      notify({ tone: 'danger', title: t('notification.error.title'), description: friendlyError(error) })
      return
    }

    // Core save succeeded — show honest feedback about avatar
    if (avatarColumnMissing || avatarUploadFailed) {
      notify({
        tone: 'warning',
        title: t('business.edit.success'),
        description: t('business.edit.avatarSaveFailed'),
      })
    } else {
      notify({ tone: 'success', title: t('business.edit.success'), description: t('business.edit.successDesc') })
    }

    await refreshProfile()
    navigate('/app')
  }

  async function handleDelete() {
    if (!profile || !nameMatches) return
    setDeleting(true)
    const { error } = await deleteBusiness(profile.id)
    setDeleting(false)
    if (error) {
      notify({ tone: 'danger', title: t('notification.error.title'), description: friendlyError(error) })
      return
    }
    notify({ tone: 'success', title: t('business.delete.success') })
    // If no businesses left → onboarding, else → app (next business is now active)
    navigate(businesses.length <= 1 ? '/onboarding' : '/app', { replace: true })
  }

  function openDelete() {
    setConfirmName('')
    setDeleteOpen(true)
  }

  // ── Loading / error ────────────────────────────────────────────────────────
  if (profileStatus === 'loading' || !profile) {
    return (
      <div className="flex min-h-[60dvh] items-center justify-center">
        <Spinner size="lg" label={t('app.home.loadingProfile')} />
      </div>
    )
  }

  if (profileStatus === 'error') {
    return (
      <EmptyState
        title={t('notification.error.title')}
        description={t('notification.error.desc')}
        action={
          <button type="button" onClick={() => void refreshProfile()}
            className="text-sm font-medium text-primary hover:underline">
            {t('common.confirm')}
          </button>
        }
      />
    )
  }

  return (
    <div className="mx-auto max-w-xl py-6 md:py-10 space-y-10">

      {/* ── Edit form ───────────────────────────────────────────────────────── */}
      <div>
        <h1 className="heading text-2xl md:text-3xl">{t('business.edit.title')}</h1>
        <p className="mt-3 text-sm text-secondary">{t('business.edit.subtitle')}</p>
        <div className="mt-8">
          <BusinessForm
            mode="edit"
            initial={profile}
            hasData={hasData}
            onSubmit={handleSubmit}
            submitting={submitting}
          />
        </div>
      </div>

      {/* ── Advanced tools ──────────────────────────────────────────────────── */}
      <div className="space-y-3">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-secondary">{t('advanced.title')}</h2>
        <div className="divide-y divide-border rounded-xl border border-border overflow-hidden">
          {!bizConfig.isServiceBased && (
            <AdvancedLink
              icon={<ClipboardList className="h-4 w-4" />}
              label={t('nav.purchases')}
              desc={t('more.desc.purchases')}
              onClick={() => navigate('/app/purchases')}
            />
          )}
          {!bizConfig.isServiceBased && (
            <AdvancedLink
              icon={<Truck className="h-4 w-4" />}
              label={t('nav.suppliers')}
              desc={t('more.desc.suppliers')}
              onClick={() => navigate('/app/suppliers')}
            />
          )}
          {!bizConfig.isServiceBased && (
            <AdvancedLink
              icon={<History className="h-4 w-4" />}
              label={t('nav.inventory')}
              desc={t('more.desc.inventory')}
              onClick={() => navigate('/app/inventory')}
            />
          )}
          {isServiceBased && (
            <AdvancedLink
              icon={<Users className="h-4 w-4" />}
              label={t('nav.clients')}
              desc={t('more.desc.clients')}
              onClick={() => navigate('/app/customers')}
            />
          )}
          <AdvancedLink
            icon={<BarChart2 className="h-4 w-4" />}
            label={t('nav.reports')}
            desc={t('more.desc.reports')}
            onClick={() => navigate('/app/reports')}
          />
          <AdvancedLink
            icon={<Users2 className="h-4 w-4" />}
            label={t('nav.staff')}
            desc={t('more.desc.staff')}
            onClick={() => navigate('/app/staff')}
            premiumOnly
            isPremium={isActive}
          />
        </div>
      </div>

      {/* ── Danger zone ─────────────────────────────────────────────────────── */}
      <div className="rounded-xl border border-danger/30 bg-danger-soft/20 p-5">
        <div className="flex items-start gap-3">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-danger" />
          <div className="flex-1">
            <h2 className="text-sm font-semibold text-danger">{t('business.delete.dangerZone')}</h2>
            <p className="mt-1 text-sm text-secondary">{t('business.delete.dangerDesc')}</p>

            {isLastBusiness && (
              <p className="mt-2 text-xs font-medium text-warning">
                {t('business.delete.lastBusinessWarning')}
              </p>
            )}

            <Button
              variant="danger"
              size="sm"
              className="mt-4"
              leadingIcon={<Trash2 className="h-4 w-4" />}
              onClick={openDelete}
            >
              {t('business.delete.button', { name: profile.name })}
            </Button>
          </div>
        </div>
      </div>

      {/* ── Delete confirmation dialog ───────────────────────────────────────── */}
      <Dialog
        open={deleteOpen}
        onOpenChange={o => { if (!o) setDeleteOpen(false) }}
        title={t('business.delete.dialogTitle')}
        closeLabel={t('common.cancel')}
      >
        <div className="flex flex-col gap-4">

          {/* What will be deleted */}
          <div className="rounded-lg border border-danger/30 bg-danger-soft px-4 py-3 text-sm text-danger">
            <p className="font-semibold">{t('business.delete.willDelete')}</p>
            <ul className="mt-2 space-y-0.5 text-xs">
              <li>✗ {t('business.delete.item.profile')}</li>
              <li>✗ {t('business.delete.item.subscription')}</li>
              <li>✗ {t('business.delete.item.staff')}</li>
              <li>✗ {t('business.delete.item.payments')}</li>
            </ul>
          </div>

          {/* What will NOT be deleted */}
          <div className="rounded-lg border border-border bg-background px-4 py-3 text-sm">
            <p className="font-semibold text-text">{t('business.delete.willNotDelete')}</p>
            {summaryLoading ? (
              <p className="mt-1 text-xs text-secondary">{t('common.loading')}</p>
            ) : dataSummary ? (
              <ul className="mt-2 space-y-0.5 text-xs text-secondary">
                <li>→ {t('business.delete.item.products', { count: dataSummary.products })}</li>
                <li>→ {t('business.delete.item.sales', { count: dataSummary.sales })}</li>
                <li>→ {t('business.delete.item.expenses', { count: dataSummary.expenses })}</li>
                <li>→ {t('business.delete.item.customers', { count: dataSummary.customers })}</li>
              </ul>
            ) : null}
            <p className="mt-2 text-xs text-secondary">{t('business.delete.dataNote')}</p>
          </div>

          {/* Type the business name to confirm */}
          <div>
            <p className="mb-2 text-sm text-text">
              {t('business.delete.typeToConfirm', { name: profile.name })}
            </p>
            <Input
              value={confirmName}
              onChange={e => setConfirmName(e.target.value)}
              placeholder={profile.name}
              autoComplete="off"
            />
            {confirmName.length > 0 && !nameMatches && (
              <p className="mt-1.5 text-xs text-danger">{t('business.delete.nameMismatch')}</p>
            )}
          </div>

          {/* Actions */}
          <div className="flex gap-2 pt-1">
            <Button
              variant="ghost"
              onClick={() => setDeleteOpen(false)}
              disabled={deleting}
              fullWidth
            >
              {t('common.cancel')}
            </Button>
            <Button
              variant="danger"
              loading={deleting}
              disabled={!nameMatches}
              onClick={() => void handleDelete()}
              fullWidth
              leadingIcon={<Trash2 className="h-4 w-4" />}
            >
              {t('business.delete.confirmButton')}
            </Button>
          </div>

        </div>
      </Dialog>

    </div>
  )
}
