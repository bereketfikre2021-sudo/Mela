import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowUpRight, Building2, ChevronDown, Search, Users } from 'lucide-react'
import { getAllAdminUserRows, type AdminUserRow } from '../lib/api'
import { Badge, C } from '../components/AdminTable'

function fmtDate(s: string) {
  return new Date(s).toLocaleDateString('en-ET', { year: 'numeric', month: 'short', day: 'numeric' })
}

const TYPE_COLORS: Record<string, 'green' | 'blue' | 'yellow' | 'gray' | 'red'> = {
  retail: 'green', fnb: 'blue', fastfood: 'blue', bakery: 'yellow',
  service: 'gray', cosmetics: 'blue', salon: 'yellow', baltina: 'red', personal: 'gray',
}

function PlanBadge({ plan, status }: { plan: string; status: string }) {
  const isActive = status === 'active' || status === 'grace'
  if (plan === 'premium' && isActive) return <Badge color="green" dot>Premium</Badge>
  if (plan === 'pro'     && isActive) return <Badge color="blue"  dot>Pro</Badge>
  if (plan === 'standard'&& isActive) return <Badge color="gray"  dot>Standard</Badge>
  if (status === 'pending_payment')   return <Badge color="yellow" dot>Pending</Badge>
  if (status === 'expired' || status === 'cancelled') return <Badge color="red" dot>Expired</Badge>
  return <Badge color="gray">Free</Badge>
}

type PlanFilter = 'all' | 'standard' | 'pro' | 'premium' | 'pending' | 'expired'
type SortKey    = 'joined' | 'name' | 'plan' | 'businesses'
type SortDir    = 'asc' | 'desc'

function Avatar({ name, size = 'md' }: { name: string; size?: 'sm' | 'md' }) {
  const initials = name.split(' ').filter(Boolean).slice(0, 2).map(w => w[0]?.toUpperCase() ?? '').join('')
  const dim = size === 'sm' ? 'h-7 w-7 text-[10px]' : 'h-9 w-9 text-xs'
  return (
    <div className={`${dim} shrink-0 flex items-center justify-center rounded-full font-bold`}
      style={{ backgroundColor: C.primarySoft, color: C.primary }}>
      {initials || '?'}
    </div>
  )
}

export function UsersPage() {
  const navigate = useNavigate()
  const [rows,       setRows]       = useState<AdminUserRow[]>([])
  const [search,     setSearch]     = useState('')
  const [planFilter, setPlanFilter] = useState<PlanFilter>('all')
  const [typeFilter, setTypeFilter] = useState<string>('all')
  const [sortKey,    setSortKey]    = useState<SortKey>('joined')
  const [sortDir,    setSortDir]    = useState<SortDir>('desc')
  const [loading,    setLoading]    = useState(true)
  const [error,      setError]      = useState('')

  useEffect(() => {
    setLoading(true)
    getAllAdminUserRows().then(({ data, error: e }) => {
      if (e) setError(e.message)
      if (data) setRows(data)
      setLoading(false)
    })
  }, [])

  const allTypes = useMemo(() => {
    const s = new Set<string>()
    rows.forEach(r => r.business_types.filter(t => t !== 'personal').forEach(t => s.add(t)))
    return [...s].sort()
  }, [rows])

  const filtered = useMemo(() => {
    let r = rows.filter(u => {
      if (search) {
        const q = search.toLowerCase()
        if (!u.owner_name.toLowerCase().includes(q) && !u.phone.includes(q) &&
          !u.email.toLowerCase().includes(q) &&
          !u.businesses.some(b => b.name.toLowerCase().includes(q))) return false
      }
      const isActive = u.plan_status === 'active' || u.plan_status === 'grace'
      if (planFilter === 'standard' && !(u.plan === 'standard' && isActive)) return false
      if (planFilter === 'pro'      && !(u.plan === 'pro'      && isActive)) return false
      if (planFilter === 'premium'  && !(u.plan === 'premium'  && isActive)) return false
      if (planFilter === 'pending'  && u.plan_status !== 'pending_payment')  return false
      if (planFilter === 'expired'  && !(u.plan_status === 'expired' || u.plan_status === 'cancelled')) return false
      if (typeFilter !== 'all' && !u.business_types.includes(typeFilter)) return false
      return true
    })
    r.sort((a, b) => {
      let v = 0
      if (sortKey === 'joined')     v = new Date(a.joined_at).getTime() - new Date(b.joined_at).getTime()
      if (sortKey === 'name')       v = a.owner_name.localeCompare(b.owner_name)
      if (sortKey === 'plan')       v = a.plan.localeCompare(b.plan)
      if (sortKey === 'businesses') v = a.business_count - b.business_count
      return sortDir === 'asc' ? v : -v
    })
    return r
  }, [rows, search, planFilter, typeFilter, sortKey, sortDir])

  function toggleSort(key: SortKey) {
    if (sortKey === key) setSortDir(d => d === 'asc' ? 'desc' : 'asc')
    else { setSortKey(key); setSortDir('desc') }
  }

  const paidCount    = rows.filter(r => (r.plan === 'premium' || r.plan === 'pro') && (r.plan_status === 'active' || r.plan_status === 'grace')).length
  const pendingCount = rows.filter(r => r.plan_status === 'pending_payment').length
  const standardCount= rows.filter(r => r.plan === 'standard' && (r.plan_status === 'active' || r.plan_status === 'grace')).length

  const SELECT = 'h-9 rounded-xl px-3 text-sm outline-none appearance-none'

  return (
    <div className="space-y-5">

      {/* ── Header ──────────────────────────────────────────────────── */}
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <h1 className="text-2xl font-bold" style={{ color: C.text }}>Users</h1>
          <p className="mt-0.5 text-sm" style={{ color: C.muted }}>
            {rows.length} registered accounts
          </p>
        </div>
      </div>

      {/* ── Summary strip ───────────────────────────────────────────── */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          { label: 'Total',    value: rows.length,   color: C.text,          bg: '#fff' },
          { label: 'Standard', value: standardCount, color: C.secondary,     bg: '#fff' },
          { label: 'Paid',     value: paidCount,     color: C.primaryHover,  bg: C.primarySoft },
          { label: 'Pending',  value: pendingCount,  color: C.warning,       bg: C.warningSoft },
        ].map(s => (
          <div key={s.label} className="rounded-xl px-4 py-3"
            style={{ backgroundColor: s.bg, border: `1px solid ${C.border}` }}>
            <p className="text-[10px] font-bold uppercase tracking-widest" style={{ color: C.muted }}>{s.label}</p>
            <p className="mt-1 text-2xl font-bold tabular-nums" style={{ color: s.color }}>{s.value}</p>
          </div>
        ))}
      </div>

      {/* ── Filters ─────────────────────────────────────────────────── */}
      <div className="flex flex-wrap gap-2">
        <div className="relative flex-1 min-w-48">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2" style={{ color: C.muted }} />
          <input type="text" placeholder="Search name, email, phone, business…"
            value={search} onChange={e => setSearch(e.target.value)}
            className="h-9 w-full rounded-xl pl-9 pr-3 text-sm outline-none"
            style={{ border: `1px solid ${C.border}`, backgroundColor: '#fff', color: C.text }} />
        </div>
        <select value={planFilter} onChange={e => setPlanFilter(e.target.value as PlanFilter)}
          className={SELECT} style={{ border: `1px solid ${C.border}`, backgroundColor: '#fff', color: C.text }}>
          <option value="all">All plans</option>
          <option value="standard">Standard</option>
          <option value="pro">Pro</option>
          <option value="premium">Premium</option>
          <option value="pending">Pending payment</option>
          <option value="expired">Expired</option>
        </select>
        <select value={typeFilter} onChange={e => setTypeFilter(e.target.value)}
          className={SELECT} style={{ border: `1px solid ${C.border}`, backgroundColor: '#fff', color: C.text }}>
          <option value="all">All types</option>
          {allTypes.map(t => <option key={t} value={t}>{t}</option>)}
        </select>
      </div>

      {/* ── Sort bar ─────────────────────────────────────────────────── */}
      <div className="flex items-center gap-1 flex-wrap">
        <span className="text-xs" style={{ color: C.muted }}>Sort:</span>
        {(['joined', 'name', 'plan', 'businesses'] as SortKey[]).map(k => (
          <button key={k} type="button" onClick={() => toggleSort(k)}
            className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors capitalize"
            style={sortKey === k
              ? { backgroundColor: C.primarySoft, color: C.primaryHover }
              : { backgroundColor: '#fff', color: C.secondary, border: `1px solid ${C.border}` }}>
            {k}
            {sortKey === k && (
              <ChevronDown className={`h-3 w-3 transition-transform ${sortDir === 'asc' ? 'rotate-180' : ''}`} />
            )}
          </button>
        ))}
        <span className="ml-auto text-xs" style={{ color: C.muted }}>
          {filtered.length} of {rows.length}
        </span>
      </div>

      {/* ── List ─────────────────────────────────────────────────────── */}
      {loading ? (
        <div className="space-y-2">
          {[...Array(6)].map((_, i) => (
            <div key={i} className="h-20 rounded-2xl animate-pulse" style={{ backgroundColor: C.border }} />
          ))}
        </div>
      ) : error ? (
        <div className="rounded-xl px-4 py-3 text-sm"
          style={{ backgroundColor: '#fee2e2', border: `1px solid ${C.danger}`, color: C.danger }}>
          {error}
        </div>
      ) : filtered.length === 0 ? (
        <div className="flex flex-col items-center gap-3 py-16 rounded-2xl"
          style={{ backgroundColor: '#fff', border: `1px solid ${C.border}` }}>
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl"
            style={{ backgroundColor: C.primarySoft, color: C.primaryHover }}>
            <Users className="h-6 w-6" />
          </div>
          <p className="text-sm font-semibold" style={{ color: C.text }}>No users match</p>
          <p className="text-xs" style={{ color: C.muted }}>Try adjusting your filters.</p>
        </div>
      ) : (
        <div className="rounded-2xl overflow-hidden" style={{ border: `1px solid ${C.border}` }}>
          {filtered.map((u, i) => {
            const nonPersonal = u.businesses.filter(b => b.type !== 'personal')
            return (
              <button
                key={u.user_id} type="button"
                onClick={() => navigate(`/admin/users/${u.user_id}`)}
                className="flex w-full items-center gap-4 px-5 py-4 text-left transition-colors hover:bg-[#F7F7F2]"
                style={{
                  backgroundColor: '#fff',
                  borderBottom: i < filtered.length - 1 ? `1px solid ${C.border}` : undefined,
                }}
              >
                {/* Avatar */}
                <Avatar name={u.owner_name} />

                {/* Main info */}
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm font-bold" style={{ color: C.text }}>{u.owner_name}</span>
                    <PlanBadge plan={u.plan} status={u.plan_status} />
                  </div>
                  <div className="mt-0.5 flex items-center gap-3 flex-wrap">
                    {u.email && (
                      <span className="text-xs" style={{ color: C.secondary }}>{u.email}</span>
                    )}
                    {u.phone && u.phone !== '—' && (
                      <span className="text-xs" style={{ color: C.muted }}>{u.phone}</span>
                    )}
                  </div>
                </div>

                {/* Businesses */}
                <div className="hidden sm:flex flex-col items-end gap-1 shrink-0">
                  <div className="flex items-center gap-1.5">
                    <Building2 className="h-3 w-3" style={{ color: C.muted }} />
                    <span className="text-xs font-semibold" style={{ color: C.text }}>
                      {nonPersonal.length} {nonPersonal.length === 1 ? 'business' : 'businesses'}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1 justify-end">
                    {u.business_types.filter(t => t !== 'personal').slice(0, 2).map(t => (
                      <Badge key={t} color={TYPE_COLORS[t] ?? 'gray'}>{t}</Badge>
                    ))}
                  </div>
                </div>

                {/* Joined */}
                <div className="hidden lg:flex flex-col items-end shrink-0 w-24">
                  <span className="text-[10px] font-semibold uppercase tracking-wide" style={{ color: C.muted }}>Joined</span>
                  <span className="text-xs font-medium mt-0.5" style={{ color: C.secondary }}>
                    {fmtDate(u.joined_at)}
                  </span>
                </div>

                {/* Arrow */}
                <ArrowUpRight className="h-4 w-4 shrink-0" style={{ color: C.muted }} />
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}
