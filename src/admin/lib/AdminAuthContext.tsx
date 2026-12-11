/**
 * AdminAuthContext — manages admin session and gate check.
 * Uses the anon-key supabase client for auth + is_admin check.
 * Does NOT import anything from the customer-facing app except supabase.ts.
 *
 * Auth methods:
 *  - signInWithGoogle()  — existing Google OAuth
 *  - signInWithSSO()     — Central Admin OIDC via custom:central-admin provider
 *                          PKCE flow; redirects to window.location.origin/auth/callback
 *                          Stores intended destination in sessionStorage before redirect.
 */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import type { User } from '@supabase/supabase-js'
import { adminSupabase } from './adminSupabase'

const db = adminSupabase

type AdminAuthStatus = 'loading' | 'admin' | 'denied' | 'unauthenticated'

interface AdminAuthContextValue {
  status: AdminAuthStatus
  user: User | null
  signInWithGoogle: () => Promise<void>
  signInWithSSO: () => Promise<{ error: string | null }>
  signOut: () => Promise<void>
}

const AdminAuthContext = createContext<AdminAuthContextValue>({
  status: 'loading',
  user: null,
  signInWithGoogle: async () => { /* no-op */ },
  signInWithSSO:    async () => ({ error: null }),
  signOut:          async () => { /* no-op */ },
})

export function useAdminAuth() {
  return useContext(AdminAuthContext)
}

export const SSO_DESTINATION_KEY = 'mela_admin_sso_destination'

/** Allowlist of valid SSO destinations — prevents open redirect attacks. */
const ALLOWED_SSO_DESTINATIONS = ['/admin', '/admin/', '/admin/dashboard']

/** Store with timestamp so stale entries don't misdirect unrelated flows. */
export function storeSSODestination(destination: string): void {
  try {
    sessionStorage.setItem(SSO_DESTINATION_KEY, JSON.stringify({
      path:      destination,
      timestamp: Date.now(),
    }))
  } catch { /* sessionStorage unavailable */ }
}

/** Read, validate, and clear the SSO destination. Returns null if stale/missing/disallowed. */
export function consumeSSODestination(): string | null {
  try {
    const raw = sessionStorage.getItem(SSO_DESTINATION_KEY)
    sessionStorage.removeItem(SSO_DESTINATION_KEY)
    if (!raw) return null
    const { path, timestamp } = JSON.parse(raw) as { path: string; timestamp: number }
    // Reject if stored more than 10 minutes ago
    if (Date.now() - timestamp > 10 * 60 * 1000) return null
    // Allowlist check — never redirect to an external URL
    if (!ALLOWED_SSO_DESTINATIONS.includes(path)) return null
    return path
  } catch {
    return null
  }
}

async function checkIsAdmin(userId: string): Promise<boolean> {
  if (!db) return false
  const { data, error } = await db
    .from('admin_users')
    .select('id')
    .eq('user_id', userId)
    .maybeSingle()
  if (error) console.error('[AdminAuth] checkIsAdmin error:', error.message)
  return !error && data !== null
}

export function AdminAuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AdminAuthStatus>('loading')
  const [user,   setUser]   = useState<User | null>(null)
  // Track denial separately so the sign-out triggered by verify() doesn't
  // clobber the 'denied' status back to 'unauthenticated' before the user
  // sees the "Access denied" message on the login page.
  const deniedRef = useRef(false)

  const verify = useCallback(async (u: User) => {
    const ok = await checkIsAdmin(u.id)
    setUser(ok ? u : null)
    if (ok) {
      deniedRef.current = false
      setStatus('admin')
    } else {
      // Set denied BEFORE sign-out so the flag is in place when
      // onAuthStateChange fires with no session.
      deniedRef.current = true
      setStatus('denied')
      await db?.auth.signOut({ scope: 'local' })
      // Status remains 'denied' — the onAuthStateChange handler below
      // checks deniedRef before resetting to 'unauthenticated'.
    }
  }, [])

  useEffect(() => {
    if (!db) { setStatus('unauthenticated'); return }

    // onAuthStateChange fires INITIAL_SESSION on mount — no need for separate getSession
    const { data: sub } = db.auth.onAuthStateChange((event, session) => {
      if (session?.user) {
        // Only re-verify on actual auth events, not every state change
        if (event === 'INITIAL_SESSION' || event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED') {
          void verify(session.user)
        }
      } else {
        setUser(null)
        // Don't overwrite 'denied' with 'unauthenticated' — the denied state
        // should persist so the login page can show the access-denied message.
        if (!deniedRef.current) {
          setStatus('unauthenticated')
        }
      }
    })

    return () => sub.subscription.unsubscribe()
  }, [verify])

  const signInWithGoogle = useCallback(async () => {
    if (!db) return
    const base = import.meta.env.VITE_APP_URL || window.location.origin
    await db.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: `${base}/admin/auth/callback` },
    })
  }, [])

  const signInWithSSO = useCallback(async (): Promise<{ error: string | null }> => {
    if (!db) return { error: 'Supabase client is not configured.' }

    try { localStorage.setItem('mela_sso_dest', '/admin/') } catch { /* ignore */ }

    const redirectTo = `${window.location.origin}/auth/callback`

    const { error } = await db.auth.signInWithOAuth({
      provider: 'custom:central-admin' as Parameters<typeof db.auth.signInWithOAuth>[0]['provider'],
      options: {
        redirectTo,
        scopes: 'openid email',
        skipBrowserRedirect: false,
      },
    })

    if (error) return { error: error.message }
    return { error: null }
  }, [])

  const signOut = useCallback(async () => {
    if (!db) return
    deniedRef.current = false
    // 403 means the session is already invalid server-side — treat as success
    const { error } = await db.auth.signOut({ scope: 'local' })
    if (error && error.status !== 403) {
      console.error('[AdminAuth] signOut error:', error.message)
    }
    setUser(null)
    setStatus('unauthenticated')
  }, [])

  const value = useMemo<AdminAuthContextValue>(
    () => ({ status, user, signInWithGoogle, signInWithSSO, signOut }),
    [status, user, signInWithGoogle, signInWithSSO, signOut]
  )

  return <AdminAuthContext.Provider value={value}>{children}</AdminAuthContext.Provider>
}
