import { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { ArrowUpRight, CheckCircle2, Clock, XCircle } from 'lucide-react'
import { getAllPaymentSubmissions } from '../lib/api'
import { AdminTable, AThead, ATh, ATbody, ATr, ATd, Badge, C } from '../components/AdminTable'
import type { AdminPaymentSubmission } from '../lib/types'
import { PaymentMethodsPage } from './PaymentMethodsPage'

function fmtDate(s: string | null | undefined) {
  if (!s) return '—'
  return new Date(s).toLocaleDateString('en-ET', {
    year: 'numeric', month: 'short', day: 'numeric',
    hour: '2-digit', minute: '2-digit',
  })
}
function fmtETB(n: number) {
  return `ETB ${n.toLocaleString('en-ET', { minimumFractionDigits: 2 })}`
}

const STATUS_FILTERS = ['all', 'pending', 'approved', 'rejected'] as const
type Filter = typeof STATUS_FILTERS[number]
type Tab    = 'submissions' | 'methods'

const STATUS_CONFIG = {
  pending:  { icon: <Clock className="h-3.5 w-3.5" />,        badge: 'yellow' as const, label: 'Pending'  },
  approved: { icon: <CheckCircle2 className="h-3.5 w-3.5" />, badge: 'green'  as const, label: 'Approved' },
  rejected: { icon: <XCircle className="h-3.5 w-3.5" />,      badge: 'red'    as const, label: 'Rejected' },
}

export function PaymentsPage() {
  const navigate     = useNavigate()
  const [params]     = useSearchParams()
  const initStatus   = (params.get('status') as Filter) ?? 'pending'
  const initTab: Tab = params.get('tab') === 'methods' ? 'methods' : 'submissions'

  const [tab,      setTab]      = useState<Tab>(initTab)
  const [filter,   setFilter]   = useState<Filter>(initStatus)
  const [payments, setPayments] = useState<AdminPaymentSubmission[]>([])
  const [loading,  setLoading]  = useState(true)

  useEffect(() => {
    if (tab !== 'submissions') return
    setLoading(true)
    getAllPaymentSubmissions(filter === 'all' ? undefined : filter).then(({ data }) => {
      if (data) setPayments(data)
      setLoading(false)
    })
  }, [filter, tab])

  // Summary counts
  const pendingTotal  = payments.filter(p => p.status === 'pending').length
  const approvedTotal = payments.filter(p => p.status === 'approved').length
  const rejectedTotal = payments.filter(p => p.status === 'rejected').length
  const totalRevenue  = payments
    .filter(p => p.status === 'approved')
    .reduce((s, p) => s + (p.amount_etb ?? 0), 0)

  return (
    <div className="space-y-5">

      {/* ── Header ──────────────────────────────────────────────── */}
      <div>
        <h1 className="text-2xl font-bold" style={{ color: C.text }}>Payments</h1>
        <p className="mt-0.5 text-sm" style={{ color: C.muted }}>
          Review and approve subscription payment submissions.
        </p>
      </div>

      {/* ── Tabs ────────────────────────────────────────────────── */}
      <div className="flex gap-1 p-1 rounded-xl w-fit"
        style={{ backgroundColor: C.bg, border: `1px solid ${C.border}` }}>
        {(['submissions', 'methods'] as Tab[]).map(t => (
          <button key={t} type="button" onClick={() => setTab(t)}
            className="rounded-lg px-4 py-2 text-sm font-semibold capitalize transition-all"
            style={tab === t
              ? { backgroundColor: '#fff', color: C.text, boxShadow: '0 1px 4px rgba(0,0,0,0.08)' }
              : { color: C.muted }
            }>
            {t === 'submissions' ? 'Submissions' : 'Payment Methods'}
          </button>
        ))}
      </div>

      {/* ── Submissions ─────────────────────────────────────────── */}
      {tab === 'submissions' && (
        <div className="space-y-4">

          {/* Stats strip */}
          {filter === 'all' && (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {[
                { label: 'Pending',  value: pendingTotal,            color: C.warning,       bg: C.warningSoft },
                { label: 'Approved', value: approvedTotal,           color: C.primaryHover,  bg: C.primarySoft },
                { label: 'Rejected', value: rejectedTotal,           color: C.danger,        bg: '#F1DDD3' },
                { label: 'Revenue',  value: fmtETB(totalRevenue),    color: C.text,          bg: '#fff' },
              ].map(s => (
                <div key={s.label} className="rounded-xl px-4 py-3"
                  style={{ backgroundColor: s.bg, border: `1px solid ${C.border}` }}>
                  <p className="text-xs font-semibold uppercase tracking-widest" style={{ color: C.muted }}>{s.label}</p>
                  <p className="mt-1 text-xl font-bold tabular-nums" style={{ color: s.color }}>{s.value}</p>
                </div>
              ))}
            </div>
          )}

          {/* Filter pills */}
          <div className="flex items-center justify-between flex-wrap gap-3">
            <div className="flex gap-1 p-1 rounded-xl"
              style={{ backgroundColor: C.bg, border: `1px solid ${C.border}` }}>
              {STATUS_FILTERS.map(f => (
                <button key={f} type="button" onClick={() => setFilter(f)}
                  className="rounded-lg px-4 py-1.5 text-sm font-semibold capitalize transition-all"
                  style={filter === f
                    ? { backgroundColor: '#fff', color: C.text, boxShadow: '0 1px 4px rgba(0,0,0,0.08)' }
                    : { color: C.muted }
                  }>
                  {f}
                </button>
              ))}
            </div>
            <span className="text-sm" style={{ color: C.muted }}>{payments.length} records</span>
          </div>

          {loading ? (
            <div className="space-y-2">
              {[...Array(4)].map((_, i) => (
                <div key={i} className="h-16 rounded-xl animate-pulse" style={{ backgroundColor: C.border }} />
              ))}
            </div>
          ) : payments.length === 0 ? (
            <div className="flex flex-col items-center gap-3 py-16 rounded-xl"
              style={{ backgroundColor: '#fff', border: `1px solid ${C.border}` }}>
              <div className="flex h-12 w-12 items-center justify-center rounded-xl"
                style={{ backgroundColor: C.primarySoft, color: C.primaryHover }}>
                <CheckCircle2 className="h-6 w-6" />
              </div>
              <p className="text-sm font-semibold" style={{ color: C.text }}>No payments found</p>
              <p className="text-xs" style={{ color: C.muted }}>Try a different filter.</p>
            </div>
          ) : (
            <div className="rounded-xl overflow-hidden bg-white"
              style={{ border: `1px solid ${C.border}`, boxShadow: '0 1px 6px rgba(18,61,53,0.06)' }}>
              <AdminTable>
                <AThead>
                  <ATh>User</ATh>
                  <ATh>Plan</ATh>
                  <ATh>Cycle</ATh>
                  <ATh>Amount</ATh>
                  <ATh>Method</ATh>
                  <ATh>Status</ATh>
                  <ATh>Submitted</ATh>
                  <ATh></ATh>
                </AThead>
                <ATbody>
                  {payments.map(p => {
                    const sc = STATUS_CONFIG[p.status as keyof typeof STATUS_CONFIG]
                    return (
                      <ATr key={p.id} onClick={() => navigate(`/admin/payments/${p.id}`)}>
                        <ATd>
                          <div className="flex items-center gap-2">
                            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold"
                              style={{ backgroundColor: C.primarySoft, color: C.primary }}>
                              {(p.owner_id ?? '?').slice(0, 2).toUpperCase()}
                            </div>
                            <span className="font-mono text-xs" style={{ color: C.secondary }}>
                              {p.owner_id?.slice(0, 8)}…
                            </span>
                          </div>
                        </ATd>
                        <ATd>
                          <Badge
                            color={p.account_plan === 'premium' ? 'green' : p.account_plan === 'pro' ? 'blue' : 'gray'}
                            dot>
                            {p.account_plan ?? p.plan ?? 'standard'}
                          </Badge>
                        </ATd>
                        <ATd muted>{p.billing_cycle}</ATd>
                        <ATd>
                          <span className="font-bold tabular-nums" style={{ color: C.text }}>
                            {fmtETB(p.amount_etb)}
                          </span>
                        </ATd>
                        <ATd muted>{p.payment_method?.replace(/_/g, ' ')}</ATd>
                        <ATd>
                          {sc ? <Badge color={sc.badge} dot>{sc.label}</Badge> : null}
                        </ATd>
                        <ATd muted>{fmtDate(p.submitted_at ?? p.created_at)}</ATd>
                        <ATd>
                          <button type="button"
                            onClick={e => { e.stopPropagation(); navigate(`/admin/payments/${p.id}`) }}
                            className="flex items-center gap-1 text-xs font-semibold"
                            style={{ color: C.primaryHover }}>
                            Review <ArrowUpRight className="h-3 w-3" />
                          </button>
                        </ATd>
                      </ATr>
                    )
                  })}
                </ATbody>
              </AdminTable>
            </div>
          )}
        </div>
      )}

      {/* ── Payment Methods ──────────────────────────────────────── */}
      {tab === 'methods' && <PaymentMethodsPage />}
    </div>
  )
}
