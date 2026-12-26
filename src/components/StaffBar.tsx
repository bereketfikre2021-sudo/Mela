/**
 * StaffBar — a slim banner shown at the top of the app whenever a staff
 * member is active on this device instead of the owner.
 *
 * Shows the staff member's name and role, and a "Switch" button that
 * opens the StaffSwitcher directly. Invisible when the owner is active.
 *
 * This solves discoverability: staff members no longer need to know to
 * tap their avatar → open the profile menu → find "Switch Staff".
 */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { UserCog } from 'lucide-react'

import { useStaff } from '../modules/staff/StaffContext'
import { StaffSwitcher } from './StaffSwitcher'
import { useAuth } from '../modules/auth/AuthContext'
import { listStaff } from '../modules/staff/api'
import { useEffect } from 'react'
import type { StaffMember } from '../modules/staff/types'
import { useSubscription } from '../modules/subscriptions/SubscriptionContext'

export function StaffBar() {
  const { t } = useTranslation()
  const { currentStaffMember } = useStaff()
  const { user, activeBusiness } = useAuth()
  const { isActive } = useSubscription()

  const [switcherOpen, setSwitcherOpen] = useState(false)
  const [staffList,    setStaffList]    = useState<StaffMember[]>([])

  // Load active staff list so the switcher has data
  useEffect(() => {
    if (isActive && user) {
      void listStaff(user.id, activeBusiness?.id).then(({ data }) => {
        if (data) setStaffList(data.filter(s => s.status === 'active'))
      })
    }
  }, [isActive, user, activeBusiness?.id])

  // Only render when a staff member is active
  if (!currentStaffMember) return null

  const ownerName = activeBusiness?.owner_name ?? user?.email ?? ''

  return (
    <>
      <div
        className="flex items-center justify-between gap-3 bg-primary px-4 py-2 text-white"
        style={{ paddingTop: 'calc(0.5rem + env(safe-area-inset-top))' }}
        role="status"
        aria-label={t('staff.bar.activeAs', { name: currentStaffMember.name })}
      >
        <div className="flex items-center gap-2 min-w-0">
          <UserCog className="h-4 w-4 shrink-0 opacity-80" aria-hidden="true" />
          <span className="truncate text-sm font-medium">
            {currentStaffMember.name}
            <span className="ml-1.5 text-xs font-normal opacity-70">
              · {currentStaffMember.role}
            </span>
          </span>
        </div>
        <button
          type="button"
          onClick={() => setSwitcherOpen(true)}
          className="shrink-0 rounded-lg border border-white/30 bg-white/10 px-3 py-1 text-xs font-semibold text-white hover:bg-white/20 transition-colors"
        >
          {t('staff.bar.switch', 'Switch')}
        </button>
      </div>

      <StaffSwitcher
        open={switcherOpen}
        onClose={() => setSwitcherOpen(false)}
        staffList={staffList}
        ownerName={ownerName}
      />
    </>
  )
}
