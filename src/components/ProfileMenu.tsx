/**
 * ProfileMenu – top-bar profile avatar + dropdown.
 *
 * Three sections:
 *  1. ACCOUNT PROFILE – email, plan badge, settings/billing links
 *  2. WORKSPACES      – personal workspace + businesses list with switch
 *  3. ACTIONS         – staff, tour, sign out
 */
import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import {
  Check,
  CheckCircle2,
  ChevronDown,
  HelpCircle,
  LogOut,
  Plus,
  User,
  UserCog,
  Users2,
} from 'lucide-react'
import { useAuth } from '../modules/auth/AuthContext'
import { useSubscription } from '../modules/subscriptions/SubscriptionContext'
import { useStaff } from '../modules/staff/StaffContext'
import { listStaff } from '../modules/staff/api'
import { StaffSwitcher } from './StaffSwitcher'
import { BusinessAvatar } from './BusinessAvatar'
import { resetTour } from './TourOverlay'
import type { StaffMember } from '../modules/staff/types'

function initials(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map(w => w[0]?.toUpperCase() ?? '')
    .join('')
}

/** Small colored chip showing the account plan. */
function PlanBadge({ plan }: { plan: 'standard' | 'pro' | 'premium' }) {
  const label =
    plan === 'premium' ? 'Premium' :
    plan === 'pro'     ? 'Pro'     :
                         'Standard'

  const cls =
    plan === 'premium' ? 'bg-warning-soft text-warning' :
    plan === 'pro'     ? 'bg-primary-soft text-primary'  :
                         'bg-background text-secondary border border-border'

  return (
    <span className={`inline-flex items-center rounded-md px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${cls}`}>
      {label}
    </span>
  )
}

export function ProfileMenu() {
  const { t }      = useTranslation()
  const navigate   = useNavigate()
  const { businesses, activeBusiness, personalWorkspace, user, switchBusiness, signOut } = useAuth()
  const { isActive, accountPlan, maxBusinesses, activeBusinessCount, canAddBusiness } = useSubscription()
  const { currentStaffMember } = useStaff()

  const [open,         setOpen]         = useState(false)
  const [switcherOpen, setSwitcherOpen] = useState(false)
  const [staffList,    setStaffList]    = useState<StaffMember[]>([])
  const [switching,    setSwitching]    = useState<string | null>(null)

  const rootRef = useRef<HTMLDivElement>(null)

  // Load staff list when Premium is active
  useEffect(() => {
    if (isActive && user) {
      void listStaff(user.id).then(({ data }) => {
        if (data) setStaffList(data.filter(s => s.status === 'active'))
      })
    }
  }, [isActive, user])

  // Close on outside click or Escape
  useEffect(() => {
    if (!open) return
    function onKey(e: KeyboardEvent) { if (e.key === 'Escape') setOpen(false) }
    function onPointer(e: MouseEvent) {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('keydown', onKey)
    document.addEventListener('mousedown', onPointer)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('mousedown', onPointer)
    }
  }, [open])

  const ownerName    = activeBusiness?.owner_name ?? user?.email ?? ''
  const displayName  = currentStaffMember ? currentStaffMember.name : ownerName
  const avatarText   = initials(displayName) || '?'

  async function handleSignOut() {
    setOpen(false)
    await signOut()
  }

  async function handleSwitchBusiness(id: string) {
    if (id === activeBusiness?.id) { setOpen(false); return }
    setSwitching(id)
    await switchBusiness(id)
    setSwitching(null)
    setOpen(false)
    navigate('/app', { replace: true })
  }

  function go(path: string) {
    setOpen(false)
    navigate(path)
  }

  function openSwitcher() {
    setOpen(false)
    setSwitcherOpen(true)
  }

  // Split businesses into personal vs non-personal
  const nonPersonalBusinesses = businesses.filter(b => b.type !== 'personal')

  return (
    <>
      <div ref={rootRef} className="relative">
        {/* Avatar button */}
        <button
          type="button"
          onClick={() => setOpen(v => !v)}
          aria-haspopup="true"
          aria-expanded={open}
          aria-label={t('profileMenu.openMenu')}
          className="flex items-center gap-1.5 rounded-lg border border-border bg-surface px-2 py-1.5 text-sm font-medium text-text transition-colors hover:bg-background"
        >
          <span className="flex h-6 w-6 items-center justify-center rounded-full bg-primary text-xs font-semibold text-white select-none">
            {avatarText}
          </span>
          <ChevronDown className={`h-3.5 w-3.5 text-secondary transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
        </button>

        {/* Dropdown */}
        {open && (
          <div
            role="menu"
            className="absolute right-0 top-full z-50 mt-1.5 w-80 max-w-[calc(100vw-1rem)] overflow-hidden rounded-xl border border-border bg-surface shadow-layer flex flex-col max-h-[85dvh]"
          >
            {/* ── ACCOUNT PROFILE ───────────────────────────────────────── */}
            <div className="border-b border-border px-4 py-3 space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-text">{ownerName}</p>
                  {user?.email && (
                    <p className="mt-0.5 truncate text-xs text-muted">{user.email}</p>
                  )}
                  {currentStaffMember && (
                    <p className="mt-1 truncate text-xs font-medium text-primary">
                      {t('profileMenu.staffActive', { name: currentStaffMember.name })}
                    </p>
                  )}
                </div>
                <PlanBadge plan={accountPlan} />
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => go('/app/profile')}
                  className="flex-1 rounded-md border border-border bg-background py-1.5 text-center text-xs font-medium text-text transition-colors hover:bg-surface hover:border-primary/40"
                >
                  {t('profileMenu.settings')}
                </button>
                <button
                  type="button"
                  onClick={() => go('/app/subscription')}
                  className="flex-1 rounded-md border border-border bg-background py-1.5 text-center text-xs font-medium text-text transition-colors hover:bg-surface hover:border-primary/40"
                >
                  {t('profileMenu.subscription')}
                </button>
              </div>
            </div>

            {/* ── WORKSPACES ─────────────────────────────────────────────── */}
            <div className="border-b border-border py-2 overflow-y-auto flex-1 min-h-0">
              <p className="px-4 pb-1 pt-0.5 text-[10px] font-semibold uppercase tracking-wider text-muted sticky top-0 bg-surface">
                {t('profileMenu.workspaces')}
              </p>

              {/* Personal subsection */}
              <div className="px-3 pb-1">
                <p className="px-1 py-0.5 text-[10px] font-medium uppercase tracking-wider text-muted/70">
                  {t('profileMenu.personal')}
                </p>
                {personalWorkspace ? (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => void handleSwitchBusiness(personalWorkspace.id)}
                    disabled={switching === personalWorkspace.id}
                    className={[
                      'flex w-full items-center gap-3 rounded-lg px-2 py-2 text-sm text-left transition-colors',
                      personalWorkspace.id === activeBusiness?.id
                        ? 'bg-primary-soft text-primary'
                        : 'text-text hover:bg-background',
                    ].join(' ')}
                  >
                    {personalWorkspace.avatar_url ? (
                      <img
                        src={personalWorkspace.avatar_url}
                        alt={personalWorkspace.name}
                        className="h-8 w-8 shrink-0 rounded-lg object-cover border border-border"
                      />
                    ) : (
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-background border border-border text-secondary">
                        <User className="h-4 w-4" />
                      </span>
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{personalWorkspace.name}</span>
                      <span className="block truncate text-xs text-muted">{t('profileMenu.personalFinance')}</span>
                    </span>
                    {switching === personalWorkspace.id ? (
                      <span className="h-3.5 w-3.5 shrink-0 animate-spin rounded-full border-2 border-primary border-t-transparent" />
                    ) : personalWorkspace.id === activeBusiness?.id ? (
                      <Check className="h-3.5 w-3.5 shrink-0 text-primary" />
                    ) : null}
                  </button>
                ) : null}
              </div>

              {/* Businesses subsection */}
              {(nonPersonalBusinesses.length > 0 || canAddBusiness) && (
                <div className="px-3 pt-1">
                  <p className="px-1 py-0.5 text-[10px] font-medium uppercase tracking-wider text-muted/70">
                    {t('profileMenu.businesses')}
                  </p>
                  {nonPersonalBusinesses.map(biz => {
                    const isCurrent = biz.id === activeBusiness?.id
                    const isLoading = switching === biz.id
                    return (
                      <button
                        key={biz.id}
                        type="button"
                        role="menuitem"
                        onClick={() => void handleSwitchBusiness(biz.id)}
                        disabled={isLoading}
                        className={[
                          'flex w-full items-center gap-3 rounded-lg px-2 py-2 text-sm text-left transition-colors',
                          isCurrent
                            ? 'bg-primary-soft text-primary'
                            : 'text-text hover:bg-background',
                        ].join(' ')}
                      >
                        <BusinessAvatar business={biz} size="sm" />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-medium">{biz.name}</span>
                          {biz.subtype && (
                            <span className="block truncate text-xs text-muted">{biz.subtype}</span>
                          )}
                        </span>
                        {isLoading ? (
                          <span className="h-3.5 w-3.5 shrink-0 animate-spin rounded-full border-2 border-primary border-t-transparent" />
                        ) : isCurrent ? (
                          <CheckCircle2 className="h-4 w-4 shrink-0 text-primary fill-primary/20" />
                        ) : null}
                      </button>
                    )
                  })}

                  {/* Slot count */}
                  <p className="px-2 pt-1 text-xs text-muted">
                    {t('profileMenu.businessSlots', { used: activeBusinessCount, max: maxBusinesses })}
                  </p>

                  {/* Add business */}
                  {canAddBusiness ? (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => go('/onboarding/new')}
                      className="mt-1 flex w-full items-center gap-2 rounded-lg px-2 py-2 text-sm text-secondary transition-colors hover:bg-background hover:text-primary text-left"
                    >
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-dashed border-current">
                        <Plus className="h-3.5 w-3.5" />
                      </span>
                      <span className="font-medium">{t('profileMenu.addBusiness')}</span>
                    </button>
                  ) : (
                    <p className="px-2 pb-1 text-xs text-muted">
                      {t('profileMenu.upgradeForMore')}
                    </p>
                  )}
                </div>
              )}
            </div>

            {/* ── STAFF + ACTIONS ───────────────────────────────────────── */}
            <div className="border-t border-border py-1 flex-shrink-0">
              {isActive && (
                <MenuItem
                  icon={<Users2 className="h-4 w-4" />}
                  label={t('profileMenu.staff')}
                  onClick={() => go('/app/staff')}
                />
              )}
              {isActive && staffList.length > 0 && (
                <MenuItem
                  icon={<UserCog className="h-4 w-4" />}
                  label={t('profileMenu.switchStaff')}
                  onClick={openSwitcher}
                />
              )}
              <MenuItem
                icon={<HelpCircle className="h-4 w-4" />}
                label={t('tour.retake')}
                onClick={() => { setOpen(false); resetTour(); window.location.reload() }}
              />
              <MenuItem
                icon={<LogOut className="h-4 w-4" />}
                label={t('profileMenu.signOut')}
                onClick={() => void handleSignOut()}
                danger
              />
            </div>
          </div>
        )}
      </div>

      {/* Staff Switcher Sheet */}
      <StaffSwitcher
        open={switcherOpen}
        onClose={() => setSwitcherOpen(false)}
        staffList={staffList}
        ownerName={ownerName}
      />
    </>
  )
}

function MenuItem({
  icon, label, onClick, danger = false,
}: {
  icon: React.ReactNode
  label: string
  onClick: () => void
  danger?: boolean
}) {
  return (
    <button
      type="button"
      role="menuitem"
      onClick={onClick}
      className={[
        'flex w-full items-center gap-3 px-4 py-2.5 text-sm transition-colors text-left',
        danger
          ? 'text-danger hover:bg-danger-soft'
          : 'text-text hover:bg-background',
      ].join(' ')}
    >
      <span className={danger ? 'text-danger' : 'text-secondary'}>{icon}</span>
      {label}
    </button>
  )
}
