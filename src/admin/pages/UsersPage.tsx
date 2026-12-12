import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Search, ChevronDown } from 'lucide-react'
import { getAllAdminUserRows, type AdminUserRow } from '../lib/api'
import { Badge, AdminBtn } from '../components/AdminTable'

function fmtDate(s: string) {
  return new Date(s).toLocaleDateString('en-ET', { year: 'numeric', month: 'short', day: 'numeric' })
}

const TYPE_COLORS: Record<string, 'green' | 'blue' | 'yellow' | 'gray' | 'red'> = {
  retail: 'green', fnb: 'blue', fastfood: 'blue', bakery: 'yellow',
  service: 'gray', cosmetics: 'blue', salon: 'yellow', baltina: 'red', personal: 'gray',
}

function PlanBadge({ plan, status }: { plan: string; status: string }) {
  const isActive = status === 'active' || status === 'grace'
  if (plan === 'premium' && isActive)         return <Badge color="green">Premium</Badge>
  if (plan === 'pro'      && isActive)         return <Badge color="blue">Pro</Badge>
  if (plan === 'standard' && isActive)         return <Badge color="gray">Standard</Badge>
  if (status === 'pending_payment')            return <Badge color="yellow">Pending</Badge>
  if (status === 'expired' || status === 'cancelled') return <Badge color="red">Expired</Badge>
  return <Badge color="gray">Free</Badge>
}

type PlanFilter  = 'all' | 'standard' | 'pro' | 'premium' | 'pending' | 'expired'
type TypeFilter  = 'all' | string
type SortKey     = 'joined' | 'name' | 'plan' | 'businesses'
type SortDir     = 'asc' | 'desc'

export function UsersPage() {
  const navigate = useNavigate()
  const [rows,    setRows]    = useState<AdminUserRow[]>([])
  const [search,  setSearch]  = useState('')
  const [planFilter, setPlanFilter]   = useState<PlanFilter>('all')
  const [typeFilter, setTypeFilter]   = useState<TypeFilter>('all')
  const [sortKey,  setSortKey]  = useState<SortKey>('joined')
  const [sortDir,  setSortDir]  = useState<SortDir>('desc')
  const [loading, setLoading] = useState(true)
  const [error,   setError]   = useState('')

  useEffect(() => {
    setLoading(true)
    getAllAdminUserRows().then(({ data, error: e }) => {
      if (e) setError(e.message)
      if (data) setRows(data)
      setLoading(false)
    })
  }, [])

  // All unique business types for the type filter
  const allTypes = useMemo(() => {
    const s = new Set<string>()
    rows.forEach(r => r.business_types.forEach(t => s.add(t)))
    return [...s].sort()
  }, [rows])

  const filtered = useMemo(() => {
    let r = rows.filter(u => {
      if (search) {
        const q = search.toLowerCase()
        if (
          !u.owner_name.toLowerCase().includes(q) &&
          !u.phone.includes(q) &&
          !u.email.toLowerCase().includes(q) &&
          !u.businesses.some(b => b.name.toLowerCase().includes(q))
        ) return false
      }
      if (planFilter !== 'all') {
        if (planFilter === 'standard' && !(u.plan === 'standard' && (u.plan_status === 'active' || u.plan_status === 'grace'))) return false
        if (planFilter === 'pro'      && !(u.plan === 'pro'      && (u.plan_status === 'active' || u.plan_status === 'grace'))) return false
        if (planFilter === 'premium'  && !(u.plan === 'premium'  && (u.plan_status === 'active' || u.plan_status === 'grace'))) return false
        if (planFilter === 'pending'  && u.plan_status !== 'pending_payment') return false
        if (planFilter === 'expired'  && !(u.plan_status === 'expired' || u.plan_status === 'cancelled')) return false
      }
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

  function SortTh({ label, k }: { label: string; k: SortKey }) {
    const active = sortKey === k
    return (
      <th
        onClick={() => toggleSort(k)}
        className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-gray-400 cursor-pointer select-none hover:text-gray-700"
      >
        <span className="flex items-center gap-1">
          {label}
          <ChevronDown className={`h-3 w-3 transition-transform ${active && sortDir === 'asc' ? 'rotate-180' : ''} ${active ? 'text-green-700' : 'text-gray-300'}`} />
        </span>
      </th>
    )
  }

  // Stats
  const premiumCount = rows.filter(r => (r.plan === 'premium' || r.plan === 'pro') && (r.plan_status === 'active' || r.plan_status === 'grace')).length
  const pendingCount = rows.filter(r => r.plan_status === 'pending_payment').length

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Users</h1>
          <p className="mt-0.5 text-sm text-gray-500">
            {rows.length} users · {premiumCount} premium
            {pendingCount > 0 && <span className="ml-2 rounded-full bg-yellow-100 px-2 py-0.5 text-xs font-semibold text-yellow-700">{pendingCount} pending payment</span>}
          </p>
        </div>
      </div>

      {/* Search + filters */}
      <div className="flex flex-wrap gap-2">
        <div className="relative flex-1 min-w-48">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
          <input
            type="text"
            placeholder="Search by name, email, phone or business…"
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="w-full rounded-xl border border-gray-200 bg-white py-2 pl-9 pr-3 text-sm outline-none focus:border-gray-300"
          />
        </div>

        {/* Plan filter */}
        <select
          value={planFilter}
          onChange={e => setPlanFilter(e.target.value as PlanFilter)}
          className="rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm text-gray-700 outline-none focus:border-gray-300"
        >
          <option value="all">All plans</option>
          <option value="standard">Standard (active)</option>
          <option value="pro">Pro (active)</option>
          <option value="premium">Premium (active)</option>
          <option value="pending">Pending payment</option>
          <option value="expired">Expired / cancelled</option>
        </select>

        {/* Business type filter */}
        <select
          value={typeFilter}
          onChange={e => setTypeFilter(e.target.value)}
          className="rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm text-gray-700 outline-none focus:border-gray-300"
        >
          <option value="all">All types</option>
          {allTypes.map(t => <option key={t} value={t}>{t}</option>)}
        </select>
      </div>

      {/* Results count */}
      {!loading && (
        <p className="text-xs text-gray-400">{filtered.length} of {rows.length} users</p>
      )}

      {/* Table */}
      {loading ? (
        <div className="py-12 text-center text-sm text-gray-400">Loading users…</div>
      ) : error ? (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-gray-200 bg-white">
          <div className="overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead className="border-b border-gray-100 bg-gray-50">
                <tr>
                  <SortTh label="Owner" k="name" />
                  <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-gray-400">Email</th>
                  <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-gray-400">Phone</th>
                  <SortTh label="Businesses" k="businesses" />
                  <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-gray-400">Type(s)</th>
                  <SortTh label="Plan" k="plan" />
                  <SortTh label="Joined" k="joined" />
                  <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-gray-400">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {filtered.map(u => (
                  <tr
                    key={u.user_id}
                    className="cursor-pointer transition-colors hover:bg-gray-50"
                    onClick={() => navigate(`/admin/users/${u.user_id}`)}
                  >
                    {/* Owner */}
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2.5">
                        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-green-100 text-xs font-bold text-green-800">
                          {u.owner_name.slice(0,2).toUpperCase()}
                        </div>
                        <span className="font-medium text-gray-900">{u.owner_name}</span>
                      </div>
                    </td>

                    {/* Email */}
                    <td className="px-4 py-3 text-gray-500 text-xs">
                      {u.email || <span className="text-gray-300">—</span>}
                    </td>

                    {/* Phone */}
                    <td className="px-4 py-3 text-gray-500">{u.phone}</td>

                    {/* Businesses */}
                    <td className="px-4 py-3">
                      <div className="flex flex-col gap-0.5">
                        <span className="font-semibold text-gray-900">{u.business_count}</span>
                        <div className="flex flex-col gap-0.5">
                          {u.businesses.slice(0,2).map(b => (
                            <span key={b.id} className="text-[11px] text-gray-400 leading-tight truncate max-w-[140px]">{b.name}</span>
                          ))}
                          {u.business_count > 2 && (
                            <span className="text-[11px] text-gray-400">+{u.business_count - 2} more</span>
                          )}
                        </div>
                      </div>
                    </td>

                    {/* Types */}
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-1">
                        {u.business_types.slice(0,3).map(t => (
                          <Badge key={t} color={TYPE_COLORS[t] ?? 'gray'}>{t}</Badge>
                        ))}
                      </div>
                    </td>

                    {/* Plan */}
                    <td className="px-4 py-3">
                      <PlanBadge plan={u.plan} status={u.plan_status} />
                    </td>

                    {/* Joined */}
                    <td className="px-4 py-3 text-gray-400 text-xs whitespace-nowrap">
                      {fmtDate(u.joined_at)}
                    </td>

                    {/* Action */}
                    <td className="px-4 py-3" onClick={e => e.stopPropagation()}>
                      <AdminBtn size="sm" variant="secondary"
                        onClick={() => navigate(`/admin/users/${u.user_id}`)}>
                        View
                      </AdminBtn>
                    </td>
                  </tr>
                ))}
                {filtered.length === 0 && (
                  <tr>
                    <td colSpan={8} className="py-12 text-center text-sm text-gray-400">
                      No users match your filters.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  )
}
