/**
 * AdminLayout — top-nav (desktop) + bottom-nav (mobile) shell.
 * No burger menu. Staff and Activity removed from primary nav.
 */
import { useEffect, useRef, useState } from 'react'
import { useNavigate, useLocation } from 'react-router-dom'
import {
  Bell, ChevronDown, CreditCard,
  LayoutDashboard, Settings, Tag, Users,
} from 'lucide-react'
import { useAdminAuth } from '../lib/AdminAuthContext'
import { getAllPaymentSubmissions } from '../lib/api'
import { C } from './AdminTable'

const NAV = [
  { href: '/admin/dashboard', label: 'Dashboard',   icon: LayoutDashboard },
  { href: '/admin/users',     label: 'Users',        icon: Users           },
  { href: '/admin/payments',  label: 'Payments',     icon: CreditCard      },
  { href: '/admin/billing',   label: 'Billing',      icon: Tag             },
  { href: '/admin/subscriptions', label: 'App Config', icon: Settings      },
  { href: '/admin/settings',  label: 'Settings',     icon: Settings        },
]

export function AdminLayout({ children }: { children: React.ReactNode }) {
  const { user, signOut }   = useAdminAuth()
  const navigate            = useNavigate()
  const location            = useLocation()
  const [pendingCount, setPendingCount] = useState(0)
  const [avatarOpen,   setAvatarOpen]   = useState(false)
  const [bellOpen,     setBellOpen]     = useState(false)
  const avatarRef = useRef<HTMLDivElement>(null)
  const bellRef   = useRef<HTMLDivElement>(null)

  const initials = (user?.email ?? 'A').slice(0, 2).toUpperCase()

  const pageLabel = (() => {
    const item = NAV.find(n =>
      location.pathname === n.href ||
      (location.pathname.startsWith(n.href + '/') && n.href !== '/admin/dashboard')
    )
    if (item) return item.label
    if (location.pathname.startsWith('/admin/payments/')) return 'Payment Detail'
    if (location.pathname.startsWith('/admin/users/'))    return 'User Detail'
    return 'Admin'
  })()

  useEffect(() => {
    getAllPaymentSubmissions('pending').then(({ data }) => {
      if (data) setPendingCount(data.length)
    })
  }, [location.pathname])

  useEffect(() => {
    if (!avatarOpen) return
    const h = (e: MouseEvent) => {
      if (avatarRef.current && !avatarRef.current.contains(e.target as Node)) setAvatarOpen(false)
    }
    document.addEventListener('mousedown', h)
    return () => document.removeEventListener('mousedown', h)
  }, [avatarOpen])

  useEffect(() => {
    if (!bellOpen) return
    const h = (e: MouseEvent) => {
      if (bellRef.current && !bellRef.current.contains(e.target as Node)) setBellOpen(false)
    }
    document.addEventListener('mousedown', h)
    return () => document.removeEventListener('mousedown', h)
  }, [bellOpen])

  return (
    <div
      className="flex flex-col h-screen overflow-hidden"
      style={{ fontFamily: "'Google Sans', 'Outfit', system-ui, sans-serif", backgroundColor: C.bg }}
    >

      {/* ── Top header ──────────────────────────────────────────────── */}
      <header
        className="shrink-0 flex items-center h-14 px-4 gap-3 bg-white z-30"
        style={{ borderBottom: `1px solid ${C.border}`, boxShadow: '0 1px 0 rgba(18,61,53,0.06)' }}
      >
        {/* Logo */}
        <button
          type="button"
          onClick={() => navigate('/admin/dashboard')}
          className="flex items-center gap-2 shrink-0 mr-2"
        >
          <div className="flex h-8 w-8 items-center justify-center rounded-lg"
            style={{ backgroundColor: C.primarySoft }}>
            <img src="/Logo.svg" alt="MELA" className="h-5 w-5" />
          </div>
          <span className="hidden sm:block text-sm font-bold tracking-tight" style={{ color: C.text }}>
            MELA <span className="font-normal text-xs" style={{ color: C.muted }}>Admin</span>
          </span>
        </button>

        {/* Desktop nav pills — hidden on mobile */}
        <nav className="hidden md:flex items-center gap-1 flex-1">
          {NAV.map(item => {
            const active =
              location.pathname === item.href ||
              (location.pathname.startsWith(item.href + '/') && item.href !== '/admin/dashboard')
            return (
              <button
                key={item.href}
                type="button"
                onClick={() => navigate(item.href)}
                className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition-colors"
                style={active
                  ? { backgroundColor: C.primary, color: '#fff' }
                  : { color: C.secondary }
                }
              >
                <item.icon className="h-3.5 w-3.5" aria-hidden="true" />
                {item.label}
                {item.href === '/admin/payments' && pendingCount > 0 && (
                  <span className="flex h-4 min-w-[16px] items-center justify-center rounded-full px-1 text-[9px] font-bold"
                    style={{ backgroundColor: C.warningSoft, color: C.warning }}>
                    {pendingCount}
                  </span>
                )}
              </button>
            )
          })}
        </nav>

        {/* Mobile page title */}
        <span className="md:hidden flex-1 text-sm font-semibold truncate" style={{ color: C.text }}>
          {pageLabel}
        </span>

        {/* Spacer (desktop) */}
        <div className="hidden md:flex flex-1" />

        {/* Bell */}
        <div ref={bellRef} className="relative">
          <button
            type="button"
            onClick={() => setBellOpen(v => !v)}
            className="relative flex h-9 w-9 items-center justify-center rounded-xl transition-colors hover:bg-gray-50"
            style={{ border: `1px solid ${C.border}` }}
          >
            <Bell className="h-4 w-4" style={{ color: C.secondary }} />
            {pendingCount > 0 && (
              <span
                className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full text-[9px] font-bold text-white"
                style={{ backgroundColor: C.danger }}
              >
                {pendingCount > 9 ? '9+' : pendingCount}
              </span>
            )}
          </button>

          {bellOpen && (
            <div
              className="absolute right-0 top-full z-50 mt-2 w-72 overflow-hidden rounded-2xl bg-white"
              style={{ border: `1px solid ${C.border}`, boxShadow: '0 8px 24px rgba(18,61,53,0.12)' }}
            >
              <div className="px-4 py-3" style={{ borderBottom: `1px solid ${C.border}` }}>
                <p className="text-sm font-bold" style={{ color: C.text }}>Notifications</p>
              </div>
              {pendingCount > 0 ? (
                <button
                  type="button"
                  onClick={() => { setBellOpen(false); navigate('/admin/payments?status=pending') }}
                  className="flex w-full items-center gap-3 px-4 py-3.5 text-left transition-colors hover:bg-[#F7F7F2]"
                >
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl"
                    style={{ backgroundColor: C.warningSoft }}>
                    <CreditCard className="h-4 w-4" style={{ color: C.warning }} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold" style={{ color: C.text }}>
                      {pendingCount} pending payment{pendingCount !== 1 ? 's' : ''}
                    </p>
                    <p className="text-xs" style={{ color: C.muted }}>Awaiting review</p>
                  </div>
                  <span className="shrink-0 flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-[10px] font-bold"
                    style={{ backgroundColor: C.warningSoft, color: C.warning }}>
                    {pendingCount}
                  </span>
                </button>
              ) : (
                <div className="px-4 py-8 text-center">
                  <p className="text-sm" style={{ color: C.muted }}>All caught up!</p>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Avatar */}
        <div ref={avatarRef} className="relative">
          <button
            type="button"
            onClick={() => setAvatarOpen(v => !v)}
            className="flex items-center gap-2 rounded-xl px-2.5 py-1.5 transition-colors hover:bg-[#F7F7F2]"
            style={{ border: `1px solid ${C.border}` }}
          >
            <div
              className="flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold"
              style={{ backgroundColor: C.primarySoft, color: C.primary }}
            >
              {initials}
            </div>
            <span className="hidden sm:block text-xs font-semibold truncate max-w-24" style={{ color: C.text }}>
              {user?.email?.split('@')[0]}
            </span>
            <ChevronDown
              className={`h-3.5 w-3.5 transition-transform ${avatarOpen ? 'rotate-180' : ''}`}
              style={{ color: C.muted }}
            />
          </button>

          {avatarOpen && (
            <div
              className="absolute right-0 top-full z-50 mt-2 w-52 overflow-hidden rounded-2xl bg-white"
              style={{ border: `1px solid ${C.border}`, boxShadow: '0 8px 24px rgba(18,61,53,0.12)' }}
            >
              <div className="px-4 py-3" style={{ borderBottom: `1px solid ${C.border}` }}>
                <p className="truncate text-sm font-bold" style={{ color: C.text }}>
                  {user?.email?.split('@')[0]}
                </p>
                <p className="truncate text-xs mt-0.5" style={{ color: C.muted }}>{user?.email}</p>
              </div>
              <div className="py-1">
                <button
                  type="button"
                  onClick={() => { setAvatarOpen(false); navigate('/admin/settings') }}
                  className="flex w-full items-center gap-3 px-4 py-2.5 text-left text-sm font-medium transition-colors hover:bg-[#F7F7F2]"
                  style={{ color: C.text }}
                >
                  <Settings className="h-4 w-4" style={{ color: C.secondary }} />
                  Settings
                </button>
                <button
                  type="button"
                  onClick={() => { setAvatarOpen(false); void signOut() }}
                  className="flex w-full items-center gap-3 px-4 py-2.5 text-left text-sm font-medium transition-colors hover:bg-red-50"
                  style={{ color: C.danger }}
                >
                  <span className="text-sm">↪</span>
                  Sign out
                </button>
              </div>
            </div>
          )}
        </div>
      </header>

      {/* ── Content ───────────────────────────────────────────────────── */}
      <main className="flex-1 overflow-y-auto p-4 md:p-6 pb-20 md:pb-6">
        {children}
      </main>

      {/* ── Mobile bottom nav ─────────────────────────────────────────── */}
      <nav
        className="md:hidden fixed inset-x-0 bottom-0 z-30 flex items-stretch justify-around bg-white"
        style={{ borderTop: `1px solid ${C.border}`, boxShadow: '0 -1px 0 rgba(18,61,53,0.06)' }}
      >
        {NAV.map(item => {
          const active =
            location.pathname === item.href ||
            (location.pathname.startsWith(item.href + '/') && item.href !== '/admin/dashboard')
          return (
            <button
              key={item.href}
              type="button"
              onClick={() => navigate(item.href)}
              className="flex flex-1 flex-col items-center justify-center gap-0.5 py-2.5 relative"
            >
              <span
                className="flex items-center justify-center rounded-full px-3 py-1 transition-all"
                style={active ? { backgroundColor: `${C.primarySoft}` } : {}}
              >
                <item.icon
                  className="h-5 w-5"
                  style={{ color: active ? C.primary : C.muted }}
                  aria-hidden="true"
                />
                {item.href === '/admin/payments' && pendingCount > 0 && (
                  <span
                    className="absolute top-1.5 right-2 flex h-3.5 w-3.5 items-center justify-center rounded-full text-[8px] font-bold text-white"
                    style={{ backgroundColor: C.danger }}
                  >
                    {pendingCount > 9 ? '9+' : pendingCount}
                  </span>
                )}
              </span>
              <span
                className="text-[10px] font-medium truncate"
                style={{ color: active ? C.primary : C.muted }}
              >
                {item.label}
              </span>
            </button>
          )
        })}
      </nav>
    </div>
  )
}
