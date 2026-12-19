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
import type { Session, User } from '@supabase/supabase-js'
import i18n from '../../locales/i18n'
import { supabase } from '../../lib/supabase'
import { cacheGet, cacheSet } from '../../lib/db'
import {
  getBusinesses,
  getUserProfile,
  setActiveBusiness,
  signOut as signOutApi,
  updateBusiness,
  deleteBusiness as deleteBusinessApi,
  ensurePersonalWorkspace,
} from './api'
import type { Business, UserProfile } from './types'

const CACHE_KEY_BUSINESSES   = 'auth_businesses'
const CACHE_KEY_USER_PROFILE = 'auth_user_profile'

type AuthStatus    = 'loading' | 'authenticated' | 'unauthenticated'
type ProfileStatus = 'loading' | 'loaded' | 'error'

interface AuthContextValue {
  status:         AuthStatus
  user:           User | null
  // All businesses owned by this user (all types including personal)
  businesses:     Business[]
  // The currently active business (selected by the user)
  activeBusiness: Business | null
  // The personal workspace for this account (auto-provisioned)
  personalWorkspace: Business | null
  profileStatus:  ProfileStatus
  // Switch the active business – persists to cloud via user_profiles.
  // The optional `business` argument lets callers pass a freshly created row
  // (onboarding) so the switch works before the refreshed list re-renders.
  switchBusiness: (businessId: string, business?: Business) => Promise<void>
  // Delete a business – removes it from the list and switches to another
  deleteBusiness: (businessId: string) => Promise<{ error: { message: string } | null }>
  refreshProfile: () => Promise<void>
  signOut:        () => Promise<void>
  // Convenience alias kept for components that only care about one profile
  profile:        Business | null
}

const AuthContext = createContext<AuthContextValue | null>(null)

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within an AuthProvider')
  return ctx
}

/**
 * AuthProvider – multi-business edition + personal workspace.
 *
 * Owns four concerns:
 *  1. Session    – reflects whether Supabase has a session.
 *  2. Businesses – the full list of businesses owned by the signed-in user.
 *  3. Active     – which business is currently selected (synced to cloud).
 *  4. Language   – applies and persists the active business's language setting.
 *
 * Personal workspace is always provisioned server-side. It is identified by
 * user_profiles.personal_workspace_id and exposed as `personalWorkspace`.
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [status,         setStatus]         = useState<AuthStatus>('loading')
  const [user,           setUser]           = useState<User | null>(null)
  const [businesses,     setBusinesses]     = useState<Business[]>([])
  const [activeBusiness, setActiveBusiness_] = useState<Business | null>(null)
  const [profileStatus,  setProfileStatus]  = useState<ProfileStatus>('loading')

  // Track the user id whose data we last fetched to avoid double-fetching.
  const fetchedUserIdRef = useRef<string | null>(null)

  // Live refs for the language listener (registered once).
  const activeBusinessRef = useRef<Business | null>(null)
  const userRef           = useRef<User | null>(null)
  activeBusinessRef.current = activeBusiness
  userRef.current           = user

  // ── Core fetch ────────────────────────────────────────────────────────────
  const fetchData = useCallback(async (userId: string) => {
    setProfileStatus('loading')

    // ── Offline / cache-first path ─────────────────────────────────────────
    // Always try the cache immediately so the app renders even when offline.
    // If we're offline we stop here; if online we fall through and update.
    if (!navigator.onLine) {
      const cachedBizList  = await cacheGet<Business[]>(`${CACHE_KEY_BUSINESSES}_${userId}`)
      const cachedProfile  = await cacheGet<UserProfile>(`${CACHE_KEY_USER_PROFILE}_${userId}`)
      if (cachedBizList && cachedBizList.length > 0) {
        setBusinesses(cachedBizList)
        const savedId = cachedProfile?.active_business_id
        const active  = cachedBizList.find(b => b.id === savedId)
          ?? cachedBizList.find(b => b.type === 'personal')
          ?? cachedBizList[0]
        setActiveBusiness_(active)
        setProfileStatus('loaded')
        return
      }
      // No cache at all offline — show empty rather than spinning forever
      setBusinesses([])
      setActiveBusiness_(null)
      setProfileStatus('loaded')
      return
    }

    // ── Online path: fetch from Supabase ───────────────────────────────────
    const [bizResult, profileResult] = await Promise.all([
      getBusinesses(userId),
      getUserProfile(userId),
    ])

    if (bizResult.error) {
      // Network/auth error while online — fall back to cache before giving up
      const cachedBizList = await cacheGet<Business[]>(`${CACHE_KEY_BUSINESSES}_${userId}`)
      const cachedProfile = await cacheGet<UserProfile>(`${CACHE_KEY_USER_PROFILE}_${userId}`)
      if (cachedBizList && cachedBizList.length > 0) {
        setBusinesses(cachedBizList)
        const savedId = cachedProfile?.active_business_id
        const active  = cachedBizList.find(b => b.id === savedId)
          ?? cachedBizList.find(b => b.type === 'personal')
          ?? cachedBizList[0]
        setActiveBusiness_(active)
        setProfileStatus('loaded')
        return
      }
      console.error('[AuthContext] getBusinesses error:', bizResult.error.message)
      setBusinesses([])
      setActiveBusiness_(null)
      setProfileStatus('error')
      return
    }

    const bizList = bizResult.data
    setBusinesses(bizList)

    // Persist to cache for offline use
    void cacheSet(`${CACHE_KEY_BUSINESSES}_${userId}`, bizList)
    if (profileResult.data) {
      void cacheSet(`${CACHE_KEY_USER_PROFILE}_${userId}`, profileResult.data)
    }

    // ── Personal workspace self-heal ───────────────────────────────────────
    // If the user has no personal workspace (backfill missed, trigger failed,
    // or account predates 0055), provision one silently and re-fetch the
    // business list so the workspace selector shows it immediately.
    const hasPersonal = bizList.some(b => b.type === 'personal')
    if (!hasPersonal && navigator.onLine) {
      const { error: provErr } = await ensurePersonalWorkspace()
      if (!provErr) {
        // Re-fetch with the new personal workspace included
        const { data: bizList2 } = await getBusinesses(userId)
        if (bizList2 && bizList2.length > 0) {
          setBusinesses(bizList2)
          void cacheSet(`${CACHE_KEY_BUSINESSES}_${userId}`, bizList2)
          const savedId = profileResult.data?.active_business_id
          const active  = bizList2.find(b => b.id === savedId)
            ?? bizList2.find(b => b.type === 'personal')
            ?? bizList2[0]
          setActiveBusiness_(active)
          setProfileStatus('loaded')
          return
        }
      }
      // If provision failed, continue with what we have — don't block the user
    }

    if (bizList.length === 0) {
      // Check cache before concluding the user has no businesses.
      // A race condition or brief Supabase outage can return an empty list
      // while the user's data exists — the cache is the safety net.
      const cachedBizList = await cacheGet<Business[]>(`${CACHE_KEY_BUSINESSES}_${userId}`)
      if (cachedBizList && cachedBizList.length > 0) {
        const cachedProfile = await cacheGet<UserProfile>(`${CACHE_KEY_USER_PROFILE}_${userId}`)
        setBusinesses(cachedBizList)
        const savedId = cachedProfile?.active_business_id
        const active  = cachedBizList.find(b => b.id === savedId)
          ?? cachedBizList.find(b => b.type === 'personal')
          ?? cachedBizList[0]
        setActiveBusiness_(active)
        setProfileStatus('loaded')
        return
      }
      setActiveBusiness_(null)
      setProfileStatus('loaded')
      return
    }

    const savedId = profileResult.data?.active_business_id
    const active  = bizList.find(b => b.id === savedId)
      ?? bizList.find(b => b.type === 'personal')
      ?? bizList[0]
    setActiveBusiness_(active)
    setProfileStatus('loaded')
  }, [])

  const refreshProfile = useCallback(async () => {
    if (userRef.current) await fetchData(userRef.current.id)
  }, [fetchData])

  // ── Session ───────────────────────────────────────────────────────────────
  useEffect(() => {
    if (!supabase) {
      setStatus('unauthenticated')
      setProfileStatus('loaded')
      return
    }

    let active = true

    supabase.auth.getSession().then(({ data: { session } }) => {
      if (!active) return
      if (session?.user) {
        setUser(session.user)
        setStatus('authenticated')
        if (fetchedUserIdRef.current !== session.user.id) {
          fetchedUserIdRef.current = session.user.id
          void fetchData(session.user.id)
        }
      } else {
        setStatus('unauthenticated')
        setProfileStatus('loaded')
      }
    })

    const { data: sub } = supabase.auth.onAuthStateChange((event: string, session: Session | null) => {
      if (!active) return
      if (session?.user) {
        setUser(session.user)
        setStatus('authenticated')
        if (fetchedUserIdRef.current !== session.user.id) {
          fetchedUserIdRef.current = session.user.id
          void fetchData(session.user.id)
        }
      } else if (event === 'SIGNED_OUT') {
        fetchedUserIdRef.current = null
        setUser(null)
        setBusinesses([])
        setActiveBusiness_(null)
        setStatus('unauthenticated')
        setProfileStatus('loaded')
      }
    })

    return () => {
      active = false
      sub.subscription.unsubscribe()
    }
  }, [fetchData])

  // ── Language: apply active business language ONLY on initial load ───────────
  // We track whether we've applied the language for this session so that
  // switching businesses doesn't reset a language the user has manually chosen.
  const languageAppliedRef = useRef(false)
  useEffect(() => {
    if (activeBusiness && !languageAppliedRef.current) {
      languageAppliedRef.current = true
      if (activeBusiness.language !== i18n.language) {
        void i18n.changeLanguage(activeBusiness.language)
      }
    }
  }, [activeBusiness])

  // ── Language: persist changes back to the active business row ─────────────
  useEffect(() => {
    const handler = (lng: string) => {
      const biz = activeBusinessRef.current
      const u   = userRef.current
      if (biz && u && lng !== biz.language) {
        const next: Business = { ...biz, language: lng as Business['language'] }
        setActiveBusiness_(next)
        activeBusinessRef.current = next
        // Also update in the businesses list
        setBusinesses(prev => prev.map(b => b.id === next.id ? next : b))
        void updateBusiness(biz.id, { language: lng as Business['language'] }, u.id)
      }
    }
    i18n.on('languageChanged', handler)
    return () => { i18n.off('languageChanged', handler) }
  }, [])

  // ── switchBusiness ────────────────────────────────────────────────────────
  const switchBusiness = useCallback(async (businessId: string, business?: Business) => {
    const target = business ?? businesses.find(b => b.id === businessId)
    if (!target || !userRef.current) return
    setActiveBusiness_(target)
    void setActiveBusiness(userRef.current.id, businessId)
    // Update cached profile so the right business loads offline
    if (userRef.current) {
      const cached = await cacheGet<UserProfile>(`${CACHE_KEY_USER_PROFILE}_${userRef.current.id}`)
      void cacheSet(`${CACHE_KEY_USER_PROFILE}_${userRef.current.id}`, {
        ...(cached ?? {}),
        active_business_id: businessId,
      })
    }
  }, [businesses])

  // ── deleteBusiness ────────────────────────────────────────────────────────
  const deleteBusiness = useCallback(async (businessId: string) => {
    if (!userRef.current) return { error: { message: 'Not authenticated' } }
    const result = await deleteBusinessApi(businessId, userRef.current.id)
    if (result.error) return result
    const remaining = businesses.filter(b => b.id !== businessId)
    setBusinesses(remaining)
    // Keep cache in sync
    void cacheSet(`${CACHE_KEY_BUSINESSES}_${userRef.current.id}`, remaining)
    if (activeBusiness?.id === businessId) {
      const next = remaining[0] ?? null
      setActiveBusiness_(next)
      if (next && userRef.current) {
        void setActiveBusiness(userRef.current.id, next.id)
        const cached = await cacheGet<UserProfile>(`${CACHE_KEY_USER_PROFILE}_${userRef.current.id}`)
        void cacheSet(`${CACHE_KEY_USER_PROFILE}_${userRef.current.id}`, {
          ...(cached ?? {}),
          active_business_id: next.id,
        })
      }
    }
    return { error: null }
  }, [businesses, activeBusiness])

  // ── signOut ───────────────────────────────────────────────────────────────
  const signOut = useCallback(async () => {
    await signOutApi()
  }, [])

  const value = useMemo<AuthContextValue>(
    () => ({
      status,
      user,
      businesses,
      activeBusiness,
      personalWorkspace: businesses.find(b => b.type === 'personal') ?? null,
      profileStatus,
      switchBusiness,
      deleteBusiness,
      refreshProfile,
      signOut,
      profile: activeBusiness,
    }),
    [status, user, businesses, activeBusiness, profileStatus, switchBusiness, deleteBusiness, refreshProfile, signOut]
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
