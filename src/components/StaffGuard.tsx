/**
 * StaffGuard — permission gate for pages accessed by staff members.
 *
 * When no staff member is active (owner is operating) the guard is a no-op
 * and always renders children. When a staff member is active, the guard
 * checks canDo(permission) and shows a "no access" screen if denied.
 *
 * Usage in App.tsx:
 *   <StaffGuard permission="manage_expenses">
 *     <ExpensesPage />
 *   </StaffGuard>
 */
import { useTranslation } from 'react-i18next'
import { Lock } from 'lucide-react'
import { useStaff } from '../modules/staff/StaffContext'
import type { PermissionKey } from '../modules/staff/types'

interface StaffGuardProps {
  permission: PermissionKey
  children: React.ReactNode
}

export function StaffGuard({ permission, children }: StaffGuardProps) {
  const { canDo, currentStaffMember } = useStaff()
  const { t } = useTranslation()

  // Owner is always allowed — guard is a no-op
  if (!currentStaffMember) return <>{children}</>

  // Staff member: check permission
  if (canDo(permission)) return <>{children}</>

  // No access
  return (
    <div className="flex min-h-[60dvh] flex-col items-center justify-center px-6 text-center">
      <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-primary">
        <Lock className="h-7 w-7 text-white" aria-hidden="true" />
      </div>
      <h1 className="text-lg font-bold text-text">
        {t('staff.guard.title', 'No access')}
      </h1>
      <p className="mt-2 max-w-xs text-sm text-secondary">
        {t('staff.guard.desc', 'You don\'t have permission to access this section. Ask the owner to update your role.')}
      </p>
      <p className="mt-3 text-xs text-muted">
        {t('staff.guard.signedAs', 'Signed in as')}: <span className="font-semibold text-text">{currentStaffMember.name}</span>
      </p>
    </div>
  )
}
