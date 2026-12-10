import { type ReactNode } from 'react'
import { Navigate } from 'react-router-dom'
import { Spinner } from '../../design-system/LoadingState'
import { useAuth } from './AuthContext'

/** Full-height centered spinner used while auth state resolves. */
function AuthLoading() {
  return (
    <div className="flex min-h-[60dvh] items-center justify-center">
      <Spinner size="lg" label="Loading" />
    </div>
  )
}

/**
 * Gate for authenticated app routes that require an active business profile.
 *
 * Flow:
 *   loading session          → spinner
 *   unauthenticated          → /login
 *   profile loading          → spinner
 *   profile error            → spinner (retry in progress, never redirect to onboarding)
 *   no businesses at all     → /onboarding  (genuinely new user)
 *   businesses exist but
 *     activeBusiness null    → spinner (transient: fetchData in flight, wait for it)
 *   active business set      → render children
 */
export function RequireBusiness({ children }: { children: ReactNode }) {
  const { status, profileStatus, businesses, activeBusiness, refreshProfile } = useAuth()

  if (status === 'loading')       return <AuthLoading />
  if (status === 'unauthenticated') return <Navigate to="/login" replace />
  if (profileStatus === 'loading') return <AuthLoading />
  // On error, show a retry option rather than bouncing to onboarding.
  // A CORS block or transient network error must not log the user out.
  if (profileStatus === 'error') {
    return (
      <div className="flex min-h-[60dvh] flex-col items-center justify-center gap-4 px-6 text-center">
        <p className="text-sm text-secondary">Could not load your business profile.</p>
        <button
          type="button"
          onClick={() => void refreshProfile()}
          className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-white hover:bg-primary/90"
        >
          Retry
        </button>
      </div>
    )
  }
  if (businesses.length === 0) return <Navigate to="/onboarding" replace />
  if (!activeBusiness)          return <AuthLoading />
  return <>{children}</>
}

/**
 * Gate for the onboarding route (creating the FIRST business).
 *
 * Personal workspace is auto-provisioned server-side on first business insert.
 * After the user completes onboarding, businesses.length > 0 and they are
 * redirected to /app without re-entering this route.
 */
export function RequireProfile({ children }: { children: ReactNode }) {
  const { status, profileStatus, businesses } = useAuth()

  if (status === 'loading')             return <AuthLoading />
  if (status === 'unauthenticated')     return <Navigate to="/login" replace />
  if (profileStatus === 'loading')      return <AuthLoading />
  if (profileStatus === 'error')        return <AuthLoading />
  if (businesses.length > 0)            return <Navigate to="/app" replace />
  return <>{children}</>
}

/**
 * Gate for adding a SECOND or THIRD business (/onboarding/new).
 */
export function RequireCanAddBusiness({ children }: { children: ReactNode }) {
  const { status, profileStatus, businesses } = useAuth()

  if (status === 'loading')             return <AuthLoading />
  if (status === 'unauthenticated')     return <Navigate to="/login" replace />
  if (profileStatus === 'loading')      return <AuthLoading />
  if (profileStatus === 'error')        return <AuthLoading />
  if (businesses.length >= 3)           return <Navigate to="/select-business" replace />
  return <>{children}</>
}

/**
 * Gate for public-only routes (login / register).
 */
export function PublicOnly({ children }: { children: ReactNode }) {
  const { status, profileStatus, businesses, activeBusiness } = useAuth()

  if (status === 'loading') return <AuthLoading />
  if (status === 'authenticated') {
    if (profileStatus === 'loading' || profileStatus === 'error') return <AuthLoading />
    if (businesses.length === 0)    return <Navigate to="/onboarding" replace />
    if (businesses.length > 1 && !activeBusiness) return <Navigate to="/select-business" replace />
    return <Navigate to="/app" replace />
  }
  return <>{children}</>
}
