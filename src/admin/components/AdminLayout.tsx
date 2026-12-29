/**
 * AdminLayout — sidebar + topbar shell, 2026 refresh.
 * Uses MELA brand tokens, matches main app's design language.
 */
import { useEffect, useRef, useState } from 'react'
import { useNavigate, useLocation } from 'react-router-dom'
import {
  Activity, BarChart2, Bell, ChevronDown, CreditCard,
  LayoutDashboard, LogOut, Menu, Settings, Tag, Users, X,
} from 'lucide-react'
import { useAdminAuth } from '../lib/AdminAuthContext'
import { getAllPaymentSubmissions } from '../lib/api'
import { C } from './AdminTable'

const NAV = [
  { href: '/admin/dashboard',     label: 'Dashboard',        icon: LayoutDashboard },
  { href: '/admin/users',         label: 'Users',            icon: Users },
  { href: '/admin/payments',      label: 'Payments',         icon: CreditCard },
  { href: '/admin/billing',       label: 'Billing Plans',    icon: Tag },
  { href: '/admin/subscriptions', label: 'App Config',       icon: Settings },
  { href: '/admin/staff',         label: 'Staff',            icon: Users },
  { href: '/admin/activity',      label: 'Activity',         icon: Activity },
  { href: '/admin/settings',      label: 'Settings',         icon: Settings },
]

const NAV_LABEL: Record<string, string> = {
  '/admin/dashboard':     'Dashboard',
  '/admin/users':         'Users',
  '/admin/payments':      'Payments',
  '/admin/subscriptions': 'Subscriptions',
  '/admin/billing':       'Billing Plans',
  '/admin/staff':         'Staff',
  '/admin/activity':      'Activity',
}

export function AdminLayout({ children }: { children: React.ReactNode }) {
  const { user, signOut }     = useAdminAuth()
  const navigate              = useNavigate()
  const location              = useLocation()
  const [open, setOpen]       = useState(false)
  const [pendingCount, setPendingCount] = useState(0)
  const [avatarOpen, setAvatarOpen]     = useState(false)
  const [bellOpen,   setBellOpen]       = useState(false)
  const avatarRef = useRef<HTMLDivElement>(null)
  const bellRef   = useRef<HTMLDivElement>(null)

  const initials  = (user?.email ?? 'A').slice(0, 2).toUpperCase()
  const pageLabel = (() => {
    const base = '/' + location.pathname.split('/').slice(0, 3).join('/').replace(/^\//, '')
    return NAV_LABEL[base] ?? NAV_LABEL[location.pathname] ?? 'Admin'
  })()

  useEffect(() => {
    getAllPaymentSubmissions('pending').then(({ data }) => {
      if (data) setPendingCount(data.length)
    })
  }, [location.pathname])

  useEffect(() => {
    if (!avatarOpen) return
    const h = (e: MouseEvent) => { if (avatarRef.current && !avatarRef.current.contains(e.target as Node)) setAvatarOpen(false) }
    document.addEventListener('mousedown', h)
    return () => document.removeEventListener('mousedown', h)
  }, [avatarOpen])

  useEffect(() => {
    if (!bellOpen) return
    const h = (e: MouseEvent) => { if (bellRef.current && !bellRef.current.contains(e.target as Node)) setBellOpen(false) }
    document.addEventListener('mousedown', h)
    return () => document.removeEventListener('mousedown', h)
  }, [bellOpen])

  return (
    <div className="flex h-screen overflow-hidden"
      style={{ fontFamily: "'Google Sans', 'Outfit', system-ui, sans-serif", backgroundColor: C.bg }}>

      {open && <div className="fixed inset-0 z-40 bg-black/50 lg:hidden" onClick={() => setOpen(false)} />}

      {/* ── Sidebar ──────────────────────────────────────────────────── */}
      <aside
        className={[
          'fixed inset-y-0 left-0 z-50 flex w-56 flex-col lg:static lg:translate-x-0 transition-transform duration-200',
          open ? 'translate-x-0' : '-translate-x-full',
        ].join(' ')}
        style={{ backgroundColor: C.primary }}
      >
        {/* Logo */}
        <div className="flex h-16 items-center gap-3 px-5"
          style={{ borderBottom: '1px solid rgba(255,255,255,0.08)' }}>
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl"
            style={{ backgroundColor: C.primarySoft }}>
            <img src="/Logo.svg" alt="MELA" className="h-6 w-6" />
          </div>
          <div>
            <p className="text-sm font-bold leading-tight text-white tracking-tight">MELA</p>
            <p className="text-[10px] font-semibold uppercase tracking-widest"
              style={{ color: 'rgba(217,240,228,0.7)' }}>Admin OPS</p>
          </div>
          <button type="button" onClick={() => setOpen(false)}
            className="ml-auto text-white/40 hover:text-white lg:hidden">
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Nav */}
        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-0.5">
          {NAV.map(item => {
            const active = location.pathname === item.href ||
              (location.pathname.startsWith(item.href + '/') && item.href !== '/admin/dashboard')
            return (
              <button key={item.href} type="button"
                onClick={() => { navigate(item.href); setOpen(false) }}
                className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-medium transition-all"
                style={active
                  ? { backgroundColor: C.primaryHover, color: '#fff' }
                  : { color: 'rgba(255,255,255,0.65)' }
                }
              >
                <item.icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="flex-1">{item.label}</span>
                {item.href === '/admin/payments' && pendingCount > 0 && (
                  <span className="flex h-5 min-w-[20px] items-center justify-center rounded-full px-1 text-[10px] font-bold"
                    style={{ backgroundColor: C.warningSoft, color: C.warning }}>
                    {pendingCount}
                  </span>
                )}
              </button>
            )
          })}
        </nav>

        {/* Footer — user info */}
        <div className="p-3" style={{ borderTop: '1px solid rgba(255,255,255,0.08)' }}>
          <div className="flex items-center gap-2.5 rounded-xl px-2 py-2">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-bold"
              style={{ backgroundColor: C.primarySoft, color: C.primary }}>
              {initials}
            </div>
            <div className="flex-1 min-w-0">
              <p className="truncate text-xs font-semibold text-white leading-tight">
                {user?.email?.split('@')[0]}
              </p>
              <p className="text-[10px]" style={{ color: 'rgba(255,255,255,0.45)' }}>Administrator</p>
            </div>
            <button type="button" onClick={() => void signOut()}
              title="Sign out"
              className="shrink-0 rounded-lg p-1.5 transition-colors hover:bg-white/10"
              style={{ color: 'rgba(255,255,255,0.45)' }}>
              <LogOut className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </aside>

      {/* ── Main area ─────────────────────────────────────────────────── */}
      <div className="flex flex-1 flex-col overflow-hidden min-w-0">

        {/* Topbar */}
        <header className="flex h-16 shrink-0 items-center gap-4 px-6 bg-white"
          style={{ borderBottom: `1px solid ${C.border}`, boxShadow: '0 1px 0 rgba(18,61,53,0.06)' }}>

          <button type="button" onClick={() => setOpen(true)}
            className="text-gray-400 hover:text-gray-700 lg:hidden">
            <Menu className="h-5 w-5" />
          </button>

          {/* Page breadcrumb */}
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-xs font-medium hidden sm:block" style={{ color: C.muted }}>Admin</span>
            <span className="hidden sm:block text-xs" style={{ color: C.border }}>/</span>
            <span className="text-sm font-bold" style={{ color: C.text }}>{pageLabel}</span>
          </div>

          {/* Spacer */}
          <div className="flex-1" />

          {/* Bell */}
          <div ref={bellRef} className="relative">
            <button type="button"
              onClick={() => setBellOpen(v => !v)}
              className="relative flex h-9 w-9 items-center justify-center rounded-xl transition-colors"
              style={{ border: `1px solid ${C.border}` }}>
              <Bell className="h-4 w-4" style={{ color: C.secondary }} />
              {pendingCount > 0 && (
                <span className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full text-[9px] font-bold text-white"
                  style={{ backgroundColor: C.danger }}>
                  {pendingCount > 9 ? '9+' : pendingCount}
                </span>
              )}
            </button>

            {bellOpen && (
              <div className="absolute right-0 top-full z-50 mt-2 w-72 overflow-hidden rounded-2xl bg-white"
                style={{ border: `1px solid ${C.border}`, boxShadow: '0 8px 24px rgba(18,61,53,0.12)' }}>
                <div className="px-4 py-3" style={{ borderBottom: `1px solid ${C.border}` }}>
                  <p className="text-sm font-bold" style={{ color: C.text }}>Notifications</p>
                </div>
                {pendingCount > 0 ? (
                  <button type="button"
                    onClick={() => { setBellOpen(false); navigate('/admin/payments?status=pending') }}
                    className="flex w-full items-center gap-3 px-4 py-3.5 text-left transition-colors hover:bg-[#F7F7F2]">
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

          {/* Reports shortcut */}
          <button type="button"
            onClick={() => navigate('/admin/activity')}
            className="hidden sm:flex h-9 w-9 items-center justify-center rounded-xl transition-colors hover:bg-[#F7F7F2]"
            style={{ border: `1px solid ${C.border}` }}
            title="Activity log">
            <BarChart2 className="h-4 w-4" style={{ color: C.secondary }} />
          </button>

          {/* Avatar */}
          <div ref={avatarRef} className="relative">
            <button type="button"
              onClick={() => setAvatarOpen(v => !v)}
              className="flex items-center gap-2 rounded-xl px-2.5 py-1.5 transition-colors hover:bg-[#F7F7F2]"
              style={{ border: `1px solid ${C.border}` }}>
              <div className="flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold"
                style={{ backgroundColor: C.primarySoft, color: C.primary }}>
                {initials}
              </div>
              <span className="hidden sm:block text-xs font-semibold truncate max-w-24"
                style={{ color: C.text }}>
                {user?.email?.split('@')[0]}
              </span>
              <ChevronDown className={`h-3.5 w-3.5 transition-transform ${avatarOpen ? 'rotate-180' : ''}`}
                style={{ color: C.muted }} />
            </button>

            {avatarOpen && (
              <div className="absolute right-0 top-full z-50 mt-2 w-56 overflow-hidden rounded-2xl bg-white"
                style={{ border: `1px solid ${C.border}`, boxShadow: '0 8px 24px rgba(18,61,53,0.12)' }}>
                <div className="px-4 py-3.5" style={{ borderBottom: `1px solid ${C.border}` }}>
                  <p className="truncate text-sm font-bold" style={{ color: C.text }}>
                    {user?.email?.split('@')[0]}
                  </p>
                  <p className="truncate text-xs mt-0.5" style={{ color: C.muted }}>{user?.email}</p>
                  <span className="mt-1.5 inline-block rounded-full px-2 py-0.5 text-[10px] font-bold"
                    style={{ backgroundColor: C.primarySoft, color: C.primaryHover }}>
                    Administrator
                  </span>
                </div>
                <div className="py-1">
                  <button type="button"
                    onClick={() => { setAvatarOpen(false); void signOut() }}
                    className="flex w-full items-center gap-3 px-4 py-2.5 text-left text-sm font-medium transition-colors hover:bg-red-50"
                    style={{ color: C.danger }}>
                    <LogOut className="h-4 w-4" />
                    Sign out
                  </button>
                </div>
              </div>
            )}
          </div>
        </header>

        {/* Content */}
        <main className="flex-1 overflow-y-auto p-4 md:p-6">
          {children}
        </main>
      </div>
    </div>
  )
}
