import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Activity, ArrowUpRight, Building2, CreditCard,
  TrendingUp, Users, AlertTriangle, CheckCircle2,
} from 'lucide-react'
import {
  getDashboardStats, getAllPaymentSubmissions, getActivityLog,
  getAllAdminUserRows,
} from '../lib/api'
import {
  Card, CardHeader, StatCard, AdminTable, AThead, ATh, ATbody, ATr, ATd,
  Badge, AdminBtn, ViewAllLink, C,
} from '../components/AdminTable'
import type { AdminPaymentSubmission } from '../lib/types'

function fmtDate(s: string) {
  return new Date(s).toLocaleDateString('en-ET', {
    month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit',
  })
}
function fmtAgo(s: string) {
  const diff = Date.now() - new Date(s).getTime()
  const m = Math.floor(diff / 60000)
  if (m < 60)  return `${m}m ago`
  const h = Math.floor(m / 60)
  if (h < 24)  return `${h}h ago`
  return new Date(s).toLocaleDateString('en-ET', { month: 'short', day: 'numeric' })
}
function fmtETB(n: number) {
  if (n >= 1_000_000) return `ETB ${(n / 1_000_000).toFixed(1)}M`
  if (n >= 1_000)     return `ETB ${(n / 1_000).toFixed(1)}K`
  return `ETB ${n.toFixed(0)}`
}

type LogEntry = {
  id: string; action_type: string
  details: Record<string, unknown> | null
  created_at: string
}

const ACTION_ICON: Record<string, React.ReactNode> = {
  sale:              <TrendingUp className="h-3.5 w-3.5" />,
  expense:           <CreditCard className="h-3.5 w-3.5" />,
  staff_created:     <Users className="h-3.5 w-3.5" />,
  stock_adjustment:  <Building2 className="h-3.5 w-3.5" />,
  purchase:          <Building2 className="h-3.5 w-3.5" />,
}

function ActionIcon({ type }: { type: string }) {
  const icon = ACTION_ICON[type] ?? <Activity className="h-3.5 w-3.5" />
  return (
    <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full"
      style={{ backgroundColor: C.primarySoft, color: C.primaryHover }}>
      {icon}
    </div>
  )
}

export function DashboardPage() {
  const navigate = useNavigate()
  const hour     = new Date().getHours()
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening'

  const [stats,    setStats]    = useState({ totalBusinesses: 0, premiumSubscriptions: 0, pendingPayments: 0 })
  const [pending,  setPending]  = useState<AdminPaymentSubmission[]>([])
  const [activity, setActivity] = useState<LogEntry[]>([])
  const [totalRevenue, setTotalRevenue] = useState(0)
  const [totalUsers,   setTotalUsers]   = useState(0)
  const [loading,  setLoading]  = useState(true)

  useEffect(() => {
    setLoading(true)
    Promise.all([
      getDashboardStats(),
      getAllPaymentSubmissions('pending'),
      getActivityLog(undefined, 8),
      getAllAdminUserRows(),
    ]).then(([s, p, a, u]) => {
      if (s.data) setStats(s.data)
      if (p.data) {
        setPending(p.data.slice(0, 5))
        // Revenue from approved payments
        const rev = p.data.reduce((sum, px) => sum + (px.amount_etb ?? 0), 0)
        setTotalRevenue(rev)
      }
      if (a.data) setActivity((a.data as LogEntry[]).slice(0, 7))
      if (u.data) setTotalUsers(u.data.length)
      setLoading(false)
    })
  }, [])

  if (loading) {
    return (
      <div className="space-y-5">
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          {[...Array(4)].map((_, i) => (
            <div key={i} className="h-28 rounded-2xl animate-pulse" style={{ backgroundColor: C.border }} />
          ))}
        </div>
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
          <div className="lg:col-span-2 h-64 rounded-2xl animate-pulse" style={{ backgroundColor: C.border }} />
          <div className="h-64 rounded-2xl animate-pulse" style={{ backgroundColor: C.border }} />
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-6">

      {/* ── Hero ──────────────────────────────────────────────────────── */}
      <div className="rounded-2xl overflow-hidden"
        style={{ background: `linear-gradient(135deg, ${C.primary} 0%, ${C.primaryHover} 100%)` }}>
        <div className="flex items-center justify-between px-6 py-5">
          <div>
            <p className="text-xs font-bold uppercase tracking-widest text-white/60">{greeting}</p>
            <h1 className="mt-1 text-xl font-bold text-white leading-snug">
              Here's how MELA stands today.
            </h1>
            <p className="mt-1.5 text-sm text-white/70">
              {totalUsers} users · {stats.totalBusinesses} businesses · {stats.premiumSubscriptions} paid subscriptions
            </p>
            <div className="mt-4 flex gap-2.5">
              <AdminBtn onClick={() => navigate('/admin/payments?status=pending')}>
                Review Payments
                {stats.pendingPayments > 0 && (
                  <span className="ml-1 rounded-full px-1.5 py-0.5 text-[10px] font-bold bg-white/20">
                    {stats.pendingPayments}
                  </span>
                )}
              </AdminBtn>
              <button type="button" onClick={() => navigate('/admin/users')}
                className="inline-flex items-center gap-1.5 rounded-xl px-4 h-9 text-sm font-semibold transition-all"
                style={{ backgroundColor: 'rgba(255,255,255,0.12)', color: '#fff', border: '1px solid rgba(255,255,255,0.2)' }}>
                View Users
              </button>
            </div>
          </div>
          <div className="hidden md:flex items-center justify-center rounded-2xl p-5"
            style={{ backgroundColor: 'rgba(255,255,255,0.1)' }}>
            <img src="/Logo.svg" alt="" className="h-16 w-16 opacity-90" aria-hidden="true" />
          </div>
        </div>
      </div>

      {/* ── KPI stat cards ────────────────────────────────────────────── */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <StatCard
          label="Total Users"
          value={totalUsers}
          sub={`${stats.totalBusinesses} businesses`}
          color="green"
          icon={<Users className="h-5 w-5" />}
          onClick={() => navigate('/admin/users')}
        />
        <StatCard
          label="Paid Subscribers"
          value={stats.premiumSubscriptions}
          sub="Active paid plans"
          color="blue"
          icon={<TrendingUp className="h-5 w-5" />}
          onClick={() => navigate('/admin/subscriptions')}
        />
        <StatCard
          label="Pending Payments"
          value={stats.pendingPayments}
          sub={stats.pendingPayments > 0 ? 'Need review' : 'All reviewed'}
          color={stats.pendingPayments > 0 ? 'yellow' : 'green'}
          icon={stats.pendingPayments > 0
            ? <AlertTriangle className="h-5 w-5" />
            : <CheckCircle2 className="h-5 w-5" />}
          onClick={() => navigate('/admin/payments?status=pending')}
        />
        <StatCard
          label="Pending Revenue"
          value={fmtETB(totalRevenue)}
          sub="From pending submissions"
          color="purple"
          icon={<CreditCard className="h-5 w-5" />}
          onClick={() => navigate('/admin/payments')}
        />
      </div>

      {/* ── Two-column section ─────────────────────────────────────────── */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">

        {/* Pending payments — 2/3 */}
        <div className="lg:col-span-2">
          <Card>
            <CardHeader
              title="Pending Payments"
              sub={`${pending.length} submission${pending.length !== 1 ? 's' : ''} awaiting review`}
              action={
                <div className="flex items-center gap-2">
                  {stats.pendingPayments > 0 && (
                    <span className="rounded-full px-2 py-0.5 text-[10px] font-bold"
                      style={{ backgroundColor: C.warningSoft, color: C.warning }}>
                      {stats.pendingPayments}
                    </span>
                  )}
                  <ViewAllLink onClick={() => navigate('/admin/payments?status=pending')} />
                </div>
              }
            />
            {pending.length === 0 ? (
              <div className="flex flex-col items-center gap-3 py-14">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl"
                  style={{ backgroundColor: C.primarySoft }}>
                  <CheckCircle2 className="h-6 w-6" style={{ color: C.primaryHover }} />
                </div>
                <div className="text-center">
                  <p className="text-sm font-semibold" style={{ color: C.text }}>All caught up!</p>
                  <p className="text-xs mt-0.5" style={{ color: C.muted }}>No pending payments to review.</p>
                </div>
              </div>
            ) : (
              <AdminTable>
                <AThead>
                  <ATh>User</ATh>
                  <ATh>Plan</ATh>
                  <ATh>Amount</ATh>
                  <ATh>Method</ATh>
                  <ATh>Submitted</ATh>
                  <ATh></ATh>
                </AThead>
                <ATbody>
                  {pending.map(p => (
                    <ATr key={p.id} onClick={() => navigate(`/admin/payments/${p.id}`)}>
                      <ATd>
                        <div className="flex items-center gap-2">
                          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[10px] font-bold"
                            style={{ backgroundColor: C.primarySoft, color: C.primaryHover }}>
                            {(p.owner_id ?? '?').slice(0, 2).toUpperCase()}
                          </div>
                          <span className="font-mono text-xs" style={{ color: C.secondary }}>
                            {p.owner_id?.slice(0, 8)}…
                          </span>
                        </div>
                      </ATd>
                      <ATd>
                        <Badge color={p.account_plan === 'premium' ? 'green' : p.account_plan === 'pro' ? 'blue' : 'gray'} dot>
                          {p.account_plan ?? p.plan ?? 'standard'}
                        </Badge>
                      </ATd>
                      <ATd>
                        <span className="font-bold tabular-nums" style={{ color: C.text }}>
                          ETB {p.amount_etb}
                        </span>
                      </ATd>
                      <ATd muted>{p.payment_method?.replace(/_/g, ' ')}</ATd>
                      <ATd muted>{fmtDate(p.submitted_at)}</ATd>
                      <ATd>
                        <button type="button"
                          onClick={e => { e.stopPropagation(); navigate(`/admin/payments/${p.id}`) }}
                          className="flex items-center gap-1 text-xs font-semibold transition-colors"
                          style={{ color: C.primaryHover }}>
                          Review <ArrowUpRight className="h-3 w-3" />
                        </button>
                      </ATd>
                    </ATr>
                  ))}
                </ATbody>
              </AdminTable>
            )}
          </Card>
        </div>

        {/* Activity feed — 1/3 */}
        <div>
          <Card>
            <CardHeader
              title="Recent Activity"
              action={<ViewAllLink onClick={() => navigate('/admin/activity')} />}
            />
            <div className="px-4 py-3">
              {activity.length === 0 ? (
                <p className="py-8 text-center text-sm" style={{ color: C.muted }}>
                  No recent activity.
                </p>
              ) : (
                <ul className="space-y-0">
                  {activity.map((entry, i) => (
                    <li key={entry.id} className="flex gap-3">
                      {/* Timeline */}
                      <div className="flex flex-col items-center">
                        <ActionIcon type={entry.action_type} />
                        {i < activity.length - 1 && (
                          <div className="w-px flex-1 mt-1" style={{ backgroundColor: C.border, minHeight: 20 }} />
                        )}
                      </div>
                      <div className="pb-4 min-w-0">
                        <p className="text-xs font-semibold leading-snug" style={{ color: C.text }}>
                          {entry.action_type.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase())}
                        </p>
                        {entry.details && (
                          <p className="mt-0.5 text-[11px] truncate" style={{ color: C.muted }}>
                            {Object.values(entry.details).filter(Boolean).slice(0, 2).join(' · ')}
                          </p>
                        )}
                        <p className="mt-0.5 text-[10px]" style={{ color: C.border }}>{fmtAgo(entry.created_at)}</p>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </Card>
        </div>

      </div>
    </div>
  )
}
