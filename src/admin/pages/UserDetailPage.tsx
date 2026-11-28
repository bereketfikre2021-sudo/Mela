/**
 * UserDetailPage — admin view of a single user/owner.
 *
 * Tabs:
 *  Overview    — business info + subscription status
 *  Subscription — override plan/status, grant free subscription, extend
 *  Products    — full product list with edit/delete
 *  Payments    — payment submission history
 *  Staff       — staff members
 *  Activity    — recent activity log
 */
import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, Check, Pencil, Trash2, X } from 'lucide-react'
import {
  getBusiness, getBusinessesForOwner, getSubscriptionForOwner,
  getAllPaymentSubmissions, overrideSubscription, grantSubscription,
  getAllStaff, getActivityLog,
  getProductsForOwner, adminUpdateProduct, adminDeleteProduct,
} from '../lib/api'
import type {
  AdminBusiness, AdminSubscription, AdminPaymentSubmission,
  AdminStaffMember, AdminProduct,
} from '../lib/types'
import { AdminBtn, AdminInput, AdminSelect, Badge } from '../components/AdminTable'

type TabId = 'overview' | 'subscription' | 'products' | 'payments' | 'staff' | 'activity'

function fmtDate(s: string | null) {
  if (!s) return '—'
  return new Date(s).toLocaleDateString('en-ET', { year: 'numeric', month: 'short', day: 'numeric' })
}

function fmtDateTime(s: string) {
  return new Date(s).toLocaleDateString('en-ET', {
    year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit',
  })
}

function SubBadge({ status, plan }: { status: string; plan: string }) {
  if (plan === 'premium' && status === 'active')  return <Badge color="green">Premium · Active</Badge>
  if (plan === 'premium' && status === 'grace')   return <Badge color="yellow">Premium · Grace</Badge>
  if (status === 'expired')   return <Badge color="red">Expired</Badge>
  if (status === 'cancelled') return <Badge color="gray">Cancelled</Badge>
  return <Badge color="gray">Free</Badge>
}

const GRANT_PRESETS = [
  { label: '7 days (trial)',   days: 7   },
  { label: '30 days (1 month)', days: 30  },
  { label: '90 days (3 months)', days: 90  },
  { label: '180 days (6 months)', days: 180 },
  { label: '365 days (1 year)',  days: 365 },
]

export function UserDetailPage() {
  const { ownerId } = useParams<{ ownerId: string }>()
  const navigate    = useNavigate()

  const [activeTab,  setActiveTab]  = useState<TabId>('overview')
  const [biz,        setBiz]        = useState<AdminBusiness | null>(null)
  const [businesses, setBusinesses] = useState<AdminBusiness[]>([])
  const [sub,        setSub]        = useState<AdminSubscription | null>(null)
  const [payments,   setPayments]   = useState<AdminPaymentSubmission[]>([])
  const [staff,      setStaff]      = useState<AdminStaffMember[]>([])
  const [activity,   setActivity]   = useState<unknown[]>([])
  const [products,   setProducts]   = useState<AdminProduct[]>([])
  const [loading,    setLoading]    = useState(true)

  // Subscription override
  const [newPlan,    setNewPlan]    = useState('')
  const [newStatus,  setNewStatus]  = useState('')
  const [newExpiry,  setNewExpiry]  = useState('')
  const [overrideMsg, setOverrideMsg] = useState('')
  const [overrideSaving, setOverrideSaving] = useState(false)

  // Grant subscription
  const [grantBizId,  setGrantBizId]  = useState('')
  const [grantDays,   setGrantDays]   = useState(30)
  const [grantNote,   setGrantNote]   = useState('')
  const [grantMsg,    setGrantMsg]    = useState('')
  const [grantSaving, setGrantSaving] = useState(false)

  // Product edit
  const [editProduct, setEditProduct] = useState<AdminProduct | null>(null)
  const [editName,    setEditName]    = useState('')
  const [editPrice,   setEditPrice]   = useState('')
  const [editStock,   setEditStock]   = useState('')
  const [editMsg,     setEditMsg]     = useState('')
  const [editSaving,  setEditSaving]  = useState(false)
  const [deleteId,    setDeleteId]    = useState<string | null>(null)

  useEffect(() => {
    if (!ownerId) return
    setLoading(true)
    Promise.all([
      getBusiness(ownerId).catch(() => ({ data: null })),
      getBusinessesForOwner(ownerId),
      getSubscriptionForOwner(ownerId),
      getAllPaymentSubmissions().then(r => ({ data: r.data?.filter(p => p.owner_id === ownerId) ?? [] })),
      getAllStaff(ownerId),
      getActivityLog(ownerId, 50),
      getProductsForOwner(ownerId),
    ]).then(([b, bizList, s, p, st, a, prod]) => {
      if (b.data) setBiz(b.data)
      if (bizList.data) {
        setBusinesses(bizList.data)
        setGrantBizId(bizList.data[0]?.id ?? '')
      }
      if (s.data) { setSub(s.data); setNewPlan(s.data.plan); setNewStatus(s.data.status); setNewExpiry(s.data.current_period_end?.slice(0,10) ?? '') }
      if (p.data) setPayments(p.data)
      if (st.data) setStaff(st.data)
      if (a.data) setActivity(a.data as unknown[])
      if (prod.data) setProducts(prod.data as AdminProduct[])
      setLoading(false)
    })
  }, [ownerId])

  async function handleOverride() {
    if (!sub) return
    setOverrideSaving(true)
    const patch: Parameters<typeof overrideSubscription>[1] = {
      plan: newPlan as 'free' | 'premium',
      status: newStatus as AdminSubscription['status'],
    }
    if (newExpiry) patch.current_period_end = new Date(newExpiry + 'T23:59:59Z').toISOString()
    const { error } = await overrideSubscription(sub.id, patch)
    setOverrideSaving(false)
    setOverrideMsg(error ? `Error: ${error.message}` : '✓ Subscription updated.')
    if (!error) setSub(prev => prev ? { ...prev, ...patch } : prev)
  }

  async function handleGrant() {
    if (!grantBizId) return
    setGrantSaving(true)
    const { error } = await grantSubscription(grantBizId, grantDays)
    setGrantSaving(false)
    setGrantMsg(error ? `Error: ${error.message}` : `✓ Granted ${grantDays} days premium.`)
    if (!error) {
      const { data } = await getSubscriptionForOwner(ownerId!)
      if (data) { setSub(data); setNewPlan(data.plan); setNewStatus(data.status) }
    }
  }

  function openEdit(p: AdminProduct) {
    setEditProduct(p); setEditName(p.name); setEditPrice(p.selling_price.toString()); setEditStock(p.stock_quantity.toString()); setEditMsg('')
  }

  async function handleEditSave() {
    if (!editProduct) return
    setEditSaving(true)
    const { error } = await adminUpdateProduct(editProduct.id, {
      name: editName.trim(),
      selling_price: parseFloat(editPrice) || editProduct.selling_price,
      stock_quantity: parseInt(editStock) || editProduct.stock_quantity,
    })
    setEditSaving(false)
    if (error) { setEditMsg(`Error: ${error.message}`); return }
    setProducts(prev => prev.map(p => p.id === editProduct.id
      ? { ...p, name: editName.trim(), selling_price: parseFloat(editPrice), stock_quantity: parseInt(editStock) }
      : p))
    setEditProduct(null)
  }

  async function handleDelete(id: string) {
    const { error } = await adminDeleteProduct(id)
    if (error) { alert(`Error: ${error.message}`); return }
    setProducts(prev => prev.filter(p => p.id !== id))
    setDeleteId(null)
  }

  if (loading) return <div className="py-8 text-center text-sm text-gray-400">Loading…</div>
  if (!biz)    return <div className="py-8 text-center text-sm text-red-500">Business not found.</div>

  const TABS: { id: TabId; label: string; count?: number }[] = [
    { id: 'overview',      label: 'Overview'      },
    { id: 'subscription',  label: 'Subscription'  },
    { id: 'products',      label: 'Products', count: products.length },
    { id: 'payments',      label: 'Payments', count: payments.length },
    { id: 'staff',         label: 'Staff',    count: staff.length    },
    { id: 'activity',      label: 'Activity'      },
  ]

  return (
    <div className="max-w-4xl space-y-5">
      {/* Back + title */}
      <div className="flex items-center gap-3">
        <button type="button" onClick={() => navigate('/admin/users')}
          className="flex items-center gap-1 text-sm text-gray-500 hover:text-gray-900">
          <ArrowLeft className="h-4 w-4" /> Back
        </button>
        <div>
          <h1 className="text-xl font-bold text-gray-900">{biz.name}</h1>
          <p className="text-xs text-gray-400">{biz.owner_name} · {biz.type}</p>
        </div>
        {sub && <div className="ml-auto"><SubBadge status={sub.status} plan={sub.plan} /></div>}
      </div>

      {/* Tabs */}
      <div className="flex gap-0.5 overflow-x-auto border-b border-gray-200">
        {TABS.map(tab => (
          <button key={tab.id} type="button" onClick={() => setActiveTab(tab.id)}
            className={[
              'shrink-0 flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium border-b-2 -mb-px transition-colors',
              activeTab === tab.id ? 'border-green-700 text-green-800' : 'border-transparent text-gray-500 hover:text-gray-900',
            ].join(' ')}>
            {tab.label}
            {tab.count !== undefined && tab.count > 0 && (
              <span className="rounded-full bg-gray-100 px-1.5 py-0.5 text-xs font-semibold text-gray-600">{tab.count}</span>
            )}
          </button>
        ))}
      </div>

      {/* ── Overview ──────────────────────────────────────────────────────────── */}
      {activeTab === 'overview' && (
        <div className="rounded-xl border border-gray-200 bg-white p-5 space-y-4">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-gray-400">Business details</h2>
          <div className="grid grid-cols-2 gap-4 text-sm sm:grid-cols-3">
            {[
              ['Owner', biz.owner_name], ['Phone', biz.phone], ['Type', biz.type],
              ['Language', biz.language.toUpperCase()], ['Closing time', biz.closing_time ?? '—'],
              ['Joined', fmtDate(biz.created_at)],
            ].map(([k, v]) => (
              <div key={k}>
                <p className="text-xs text-gray-400">{k}</p>
                <p className="font-medium text-gray-900 break-all">{v}</p>
              </div>
            ))}
          </div>
          <div className="pt-2 border-t border-gray-100">
            <p className="text-xs text-gray-400 mb-1">Owner ID</p>
            <p className="font-mono text-xs text-gray-600 break-all">{biz.owner_id}</p>
          </div>
          {businesses.length > 1 && (
            <div className="pt-2 border-t border-gray-100">
              <p className="text-xs font-semibold text-gray-400 mb-2">All businesses ({businesses.length})</p>
              <div className="space-y-1">
                {businesses.map(b => (
                  <div key={b.id} className="flex items-center gap-2 text-sm">
                    <span className="text-gray-900 font-medium">{b.name}</span>
                    <span className="text-gray-400">· {b.type}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ── Subscription ──────────────────────────────────────────────────────── */}
      {activeTab === 'subscription' && (
        <div className="space-y-4">
          {/* Current status */}
          <div className="rounded-xl border border-gray-200 bg-white p-5">
            <h2 className="mb-3 text-xs font-semibold uppercase tracking-wide text-gray-400">Current subscription</h2>
            {sub ? (
              <div className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
                <div><p className="text-xs text-gray-400">Plan</p><p className="font-semibold capitalize">{sub.plan}</p></div>
                <div><p className="text-xs text-gray-400">Status</p><p className="font-semibold capitalize">{sub.status}</p></div>
                <div><p className="text-xs text-gray-400">Expires</p><p className="font-semibold">{fmtDate(sub.current_period_end)}</p></div>
                <div><p className="text-xs text-gray-400">Trial ends</p><p className="font-semibold">{fmtDate(sub.trial_ends_at ?? null)}</p></div>
              </div>
            ) : <p className="text-sm text-gray-400">No subscription row found.</p>}
          </div>

          {/* Grant free subscription */}
          <div className="rounded-xl border border-green-200 bg-green-50 p-5">
            <h2 className="mb-3 text-sm font-semibold text-green-900">🎁 Grant Premium (Free / Gift)</h2>
            <p className="mb-3 text-xs text-green-700">Gives the user premium access without payment. Use for support, gifts or testing.</p>
            <div className="flex flex-wrap items-end gap-3">
              {businesses.length > 1 && (
                <AdminSelect label="Business" value={grantBizId} onChange={setGrantBizId}
                  options={businesses.map(b => ({ value: b.id, label: b.name }))} />
              )}
              <AdminSelect label="Duration" value={String(grantDays)} onChange={v => setGrantDays(Number(v))}
                options={GRANT_PRESETS.map(p => ({ value: String(p.days), label: p.label }))} />
              <AdminInput label="Note (optional)" value={grantNote} onChange={setGrantNote} placeholder="e.g. Support gift" />
              <button type="button" onClick={() => void handleGrant()} disabled={grantSaving}
                className="rounded-lg bg-green-700 px-4 py-2 text-sm font-semibold text-white hover:bg-green-800 disabled:opacity-50">
                {grantSaving ? 'Granting…' : '✓ Grant Premium'}
              </button>
            </div>
            {grantMsg && <p className={`mt-2 text-xs ${grantMsg.startsWith('Error') ? 'text-red-600' : 'text-green-700'}`}>{grantMsg}</p>}
          </div>

          {/* Manual override */}
          {sub && (
            <div className="rounded-xl border border-gray-200 bg-white p-5">
              <h2 className="mb-3 text-sm font-semibold text-gray-700">Manual override</h2>
              <div className="flex flex-wrap items-end gap-3">
                <AdminSelect label="Plan" value={newPlan} onChange={setNewPlan}
                  options={[{ value: 'free', label: 'Free' }, { value: 'premium', label: 'Premium' }]} />
                <AdminSelect label="Status" value={newStatus} onChange={setNewStatus}
                  options={['active','grace','expired','cancelled','pending_payment'].map(s => ({ value: s, label: s }))} />
                <div>
                  <label className="block mb-1 text-xs font-medium text-gray-500">Expiry date</label>
                  <input type="date" value={newExpiry} onChange={e => setNewExpiry(e.target.value)}
                    className="h-9 rounded-lg border border-gray-200 px-3 text-sm text-gray-900 focus:outline-none focus:border-gray-400" />
                </div>
                <AdminBtn onClick={() => void handleOverride()} disabled={overrideSaving}>
                  {overrideSaving ? 'Saving…' : 'Override'}
                </AdminBtn>
              </div>
              {overrideMsg && <p className={`mt-2 text-xs ${overrideMsg.startsWith('Error') ? 'text-red-500' : 'text-emerald-600'}`}>{overrideMsg}</p>}
            </div>
          )}
        </div>
      )}

      {/* ── Products ──────────────────────────────────────────────────────────── */}
      {activeTab === 'products' && (
        <div className="rounded-xl border border-gray-200 bg-white overflow-hidden">
          <div className="border-b border-gray-100 px-5 py-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-gray-700">{products.length} products</h2>
            <p className="text-xs text-gray-400">Click edit to modify name, price or stock</p>
          </div>
          <div className="overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead className="bg-gray-50">
                <tr>
                  {['Product', 'Category', 'Price (ETB)', 'Stock', 'Unit', ''].map(h => (
                    <th key={h} className="px-4 py-2.5 text-left text-xs font-semibold uppercase tracking-wide text-gray-400">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {products.map(p => (
                  <tr key={p.id} className={editProduct?.id === p.id ? 'bg-blue-50' : 'hover:bg-gray-50'}>
                    {editProduct?.id === p.id ? (
                      <>
                        <td className="px-4 py-2">
                          <input value={editName} onChange={e => setEditName(e.target.value)}
                            className="w-full rounded border border-gray-300 px-2 py-1 text-sm" />
                        </td>
                        <td className="px-4 py-2 text-gray-400">{p.category ?? '—'}</td>
                        <td className="px-4 py-2">
                          <input value={editPrice} onChange={e => setEditPrice(e.target.value)}
                            type="number" className="w-24 rounded border border-gray-300 px-2 py-1 text-sm" />
                        </td>
                        <td className="px-4 py-2">
                          <input value={editStock} onChange={e => setEditStock(e.target.value)}
                            type="number" className="w-20 rounded border border-gray-300 px-2 py-1 text-sm" />
                        </td>
                        <td className="px-4 py-2 text-gray-500">{p.unit}</td>
                        <td className="px-4 py-2">
                          <div className="flex items-center gap-1">
                            <button type="button" onClick={() => void handleEditSave()} disabled={editSaving}
                              className="rounded bg-green-700 p-1.5 text-white hover:bg-green-800">
                              <Check className="h-3.5 w-3.5" />
                            </button>
                            <button type="button" onClick={() => setEditProduct(null)}
                              className="rounded bg-gray-100 p-1.5 text-gray-600 hover:bg-gray-200">
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </div>
                          {editMsg && <p className="text-xs text-red-500 mt-1">{editMsg}</p>}
                        </td>
                      </>
                    ) : (
                      <>
                        <td className="px-4 py-2.5 font-medium text-gray-900">{p.name}</td>
                        <td className="px-4 py-2.5 text-gray-500">{p.category ?? '—'}</td>
                        <td className="px-4 py-2.5 font-semibold text-gray-900">ETB {p.selling_price.toLocaleString('en-ET')}</td>
                        <td className="px-4 py-2.5 text-gray-700">{p.stock_quantity}</td>
                        <td className="px-4 py-2.5 text-gray-500">{p.unit}</td>
                        <td className="px-4 py-2.5">
                          <div className="flex items-center gap-1">
                            <button type="button" onClick={() => openEdit(p)}
                              className="rounded p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-700">
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button type="button" onClick={() => setDeleteId(p.id)}
                              className="rounded p-1.5 text-gray-400 hover:bg-red-50 hover:text-red-600">
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </>
                    )}
                  </tr>
                ))}
                {products.length === 0 && (
                  <tr><td colSpan={6} className="px-4 py-8 text-center text-sm text-gray-400">No products found.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ── Payments ──────────────────────────────────────────────────────────── */}
      {activeTab === 'payments' && (
        <div className="rounded-xl border border-gray-200 bg-white overflow-hidden">
          <table className="min-w-full text-sm">
            <thead className="bg-gray-50">
              <tr>
                {['Date', 'Method', 'Cycle', 'Amount', 'Status', 'Ref'].map(h => (
                  <th key={h} className="px-4 py-2.5 text-left text-xs font-semibold uppercase tracking-wide text-gray-400">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {payments.map(p => (
                <tr key={p.id} className="hover:bg-gray-50">
                  <td className="px-4 py-2.5 text-gray-600">{fmtDate(p.submitted_at)}</td>
                  <td className="px-4 py-2.5 capitalize text-gray-700">{p.payment_method.replace('_', ' ')}</td>
                  <td className="px-4 py-2.5 text-gray-600 capitalize">{p.billing_cycle}</td>
                  <td className="px-4 py-2.5 font-semibold">ETB {p.amount_etb}</td>
                  <td className="px-4 py-2.5">
                    <Badge color={p.status === 'approved' ? 'green' : p.status === 'rejected' ? 'red' : 'yellow'}>
                      {p.status}
                    </Badge>
                  </td>
                  <td className="px-4 py-2.5 font-mono text-xs text-gray-400 max-w-[120px] truncate">{p.transaction_reference}</td>
                </tr>
              ))}
              {payments.length === 0 && (
                <tr><td colSpan={6} className="px-4 py-8 text-center text-sm text-gray-400">No payment history.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* ── Staff ─────────────────────────────────────────────────────────────── */}
      {activeTab === 'staff' && (
        <div className="rounded-xl border border-gray-200 bg-white overflow-hidden">
          <table className="min-w-full text-sm">
            <thead className="bg-gray-50">
              <tr>
                {['Name', 'Role', 'Status', 'Created'].map(h => (
                  <th key={h} className="px-4 py-2.5 text-left text-xs font-semibold uppercase tracking-wide text-gray-400">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {staff.map(s => (
                <tr key={s.id} className="hover:bg-gray-50">
                  <td className="px-4 py-2.5 font-medium text-gray-900">{s.name}</td>
                  <td className="px-4 py-2.5 capitalize text-gray-600">{s.role}</td>
                  <td className="px-4 py-2.5">
                    <Badge color={s.status === 'active' ? 'green' : 'gray'}>{s.status}</Badge>
                  </td>
                  <td className="px-4 py-2.5 text-gray-500">{fmtDate(s.created_at)}</td>
                </tr>
              ))}
              {staff.length === 0 && (
                <tr><td colSpan={4} className="px-4 py-8 text-center text-sm text-gray-400">No staff members.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* ── Activity ──────────────────────────────────────────────────────────── */}
      {activeTab === 'activity' && (
        <div className="rounded-xl border border-gray-200 bg-white overflow-hidden">
          <div className="divide-y divide-gray-100">
            {(activity as Array<{ id: string; action_type: string; created_at: string; details?: Record<string, unknown> }>).map(a => (
              <div key={a.id} className="flex items-center justify-between gap-3 px-4 py-3">
                <span className="text-sm font-medium capitalize text-gray-800">{a.action_type?.replace('_', ' ')}</span>
                <span className="text-xs text-gray-400">{fmtDateTime(a.created_at)}</span>
              </div>
            ))}
            {activity.length === 0 && (
              <div className="px-4 py-8 text-center text-sm text-gray-400">No activity recorded.</div>
            )}
          </div>
        </div>
      )}

      {/* Delete confirmation */}
      {deleteId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
          <div className="w-80 rounded-xl bg-white p-6 shadow-xl">
            <h3 className="mb-2 font-bold text-gray-900">Delete product?</h3>
            <p className="mb-5 text-sm text-gray-500">
              {products.find(p => p.id === deleteId)?.name} — this cannot be undone.
            </p>
            <div className="flex gap-3">
              <button onClick={() => setDeleteId(null)}
                className="flex-1 rounded-lg border border-gray-200 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50">
                Cancel
              </button>
              <button onClick={() => void handleDelete(deleteId)}
                className="flex-1 rounded-lg bg-red-600 py-2 text-sm font-semibold text-white hover:bg-red-700">
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
