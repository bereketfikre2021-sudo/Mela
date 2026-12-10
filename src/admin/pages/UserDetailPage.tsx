/**
 * UserDetailPage — admin view of a single user/owner.
 * Tabs: Overview · Businesses · Products · Reports · Subscription · Payments · Staff · Activity
 */
import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, Check, Pencil, Plus, Trash2, X } from 'lucide-react'
import {
  getBusiness, getBusinessesForOwner, getSubscriptionForOwner,
  getAllPaymentSubmissions, overrideSubscription, grantSubscription,
  getAllStaff, getActivityLog,
  getProductsForOwner, adminUpdateProduct, adminDeleteProduct,
  adminUpdateBusiness, adminCreateProduct,
  getSalesForOwner, getExpensesForOwner,
  getAccountSubscriptionForOwner,
  activateAccountSubscriptionAdmin,
  extendAccountSubscription,
  getBusinessesWithStatusForOwner,
} from '../lib/api'
import type {
  AdminBusiness, AdminSubscription, AdminPaymentSubmission,
  AdminStaffMember,
  AccountSubscriptionAdmin, AdminBusinessWithStatus,
} from '../lib/types'
import type { AdminProduct as AP } from '../lib/api'
import { AdminBtn, AdminInput, AdminSelect, Badge } from '../components/AdminTable'

type TabId = 'overview' | 'businesses' | 'products' | 'reports' | 'subscription' | 'payments' | 'staff' | 'activity'

function fmtDate(s: string | null) {
  if (!s) return '—'
  return new Date(s).toLocaleDateString('en-ET', { year: 'numeric', month: 'short', day: 'numeric' })
}
function fmtDateTime(s: string) {
  return new Date(s).toLocaleDateString('en-ET', {
    year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit',
  })
}
function fmtETB(n: number) {
  return `ETB ${n.toLocaleString('en-ET', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

function SubBadge({ status, plan }: { status: string; plan: string }) {
  if (plan === 'premium' && status === 'active') return <Badge color="green">Premium · Active</Badge>
  if (plan === 'premium' && status === 'grace')  return <Badge color="yellow">Premium · Grace</Badge>
  if (status === 'expired')   return <Badge color="red">Expired</Badge>
  if (status === 'cancelled') return <Badge color="gray">Cancelled</Badge>
  return <Badge color="gray">Free</Badge>
}

const GRANT_PRESETS = [
  { label: '7 days (trial)',    days: 7   },
  { label: '30 days (1 month)', days: 30  },
  { label: '90 days (3 months)',days: 90  },
  { label: '180 days (6 months)',days: 180},
  { label: '365 days (1 year)', days: 365 },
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
  const [products,   setProducts]   = useState<AP[]>([])
  const [loading,    setLoading]    = useState(true)
  const [error,      setError]      = useState('')

  // Reports
  const [salesStats,   setSalesStats]   = useState<{ today: number; total: number; todayCount: number; totalCount: number } | null>(null)
  const [expenseStats, setExpenseStats] = useState<{ today: number; total: number } | null>(null)

  // Subscription override
  const [newPlan,       setNewPlan]       = useState('')
  const [newStatus,     setNewStatus]     = useState('')
  const [newExpiry,     setNewExpiry]     = useState('')
  const [overrideMsg,   setOverrideMsg]   = useState('')
  const [overrideSaving,setOverrideSaving]= useState(false)

  // Grant
  const [grantBizId,  setGrantBizId]  = useState('')
  const [grantDays,   setGrantDays]   = useState(30)
  const [grantNote,   setGrantNote]   = useState('')
  const [grantMsg,    setGrantMsg]    = useState('')
  const [grantSaving, setGrantSaving] = useState(false)

  // Business edit
  const [editBiz,      setEditBiz]      = useState<AdminBusiness | null>(null)
  const [bizEditMsg,   setBizEditMsg]   = useState('')
  const [bizEditSaving,setBizEditSaving]= useState(false)

  // Product edit / add / delete
  const [editProduct, setEditProduct] = useState<AP | null>(null)
  const [editName,    setEditName]    = useState('')
  const [editPrice,   setEditPrice]   = useState('')
  const [editStock,   setEditStock]   = useState('')
  const [editUnit,    setEditUnit]    = useState('')
  const [editMsg,     setEditMsg]     = useState('')
  const [editSaving,  setEditSaving]  = useState(false)
  const [deleteId,    setDeleteId]    = useState<string | null>(null)

  // Add product
  const [showAdd,      setShowAdd]      = useState(false)
  const [addBizId,     setAddBizId]     = useState('')
  const [addName,      setAddName]      = useState('')
  const [addPrice,     setAddPrice]     = useState('')
  const [addStock,     setAddStock]     = useState('0')
  const [addUnit,      setAddUnit]      = useState('pcs')
  const [addMsg,       setAddMsg]       = useState('')
  const [addSaving,    setAddSaving]    = useState(false)

  // Account subscription
  const [acctSub,        setAcctSub]        = useState<AccountSubscriptionAdmin | null>(null)
  const [bizWithStatus,  setBizWithStatus]   = useState<AdminBusinessWithStatus[]>([])
  const [acctPlanNew,    setAcctPlanNew]     = useState<'standard' | 'pro' | 'premium'>('standard')
  const [acctCycleNew,   setAcctCycleNew]    = useState<'monthly' | 'quarterly' | 'biannual' | 'yearly'>('monthly')
  const [acctDaysNew,    setAcctDaysNew]     = useState(30)
  const [acctMsg,        setAcctMsg]         = useState('')
  const [acctSaving,     setAcctSaving]      = useState(false)
  const [extendDays,     setExtendDays]      = useState(30)
  const [extendMsg,      setExtendMsg]       = useState('')
  const [extendSaving,   setExtendSaving]    = useState(false)

  useEffect(() => {
    if (!ownerId) return
    setLoading(true)
    setError('')
    Promise.all([
      getBusiness(ownerId),
      getBusinessesForOwner(ownerId),
      getSubscriptionForOwner(ownerId),
      getAllPaymentSubmissions().then(r => ({ data: r.data?.filter(p => p.owner_id === ownerId) ?? [] })),
      getAllStaff(ownerId),
      getActivityLog(ownerId, 50),
      getProductsForOwner(ownerId),
      getSalesForOwner(ownerId),
      getExpensesForOwner(ownerId),
      getAccountSubscriptionForOwner(ownerId),
      getBusinessesWithStatusForOwner(ownerId),
    ]).then(([b, bizList, s, p, st, a, prod, sales, expenses, acctSubRes, bizStatusRes]) => {
      if (b.data)       setBiz(b.data)
      else              setError(b.error?.message ?? 'Failed to load')
      if (bizList.data) {
        setBusinesses(bizList.data)
        setGrantBizId(bizList.data[0]?.id ?? '')
        setAddBizId(bizList.data[0]?.id ?? '')
      }
      if (s.data)    { setSub(s.data); setNewPlan(s.data.plan); setNewStatus(s.data.status); setNewExpiry(s.data.current_period_end?.slice(0,10) ?? '') }
      if (p.data)    setPayments(p.data)
      if (st.data)   setStaff(st.data)
      if (a.data)    setActivity(a.data as unknown[])
      if (prod.data) setProducts(prod.data as AP[])
      if (sales.data)   setSalesStats(sales.data)
      if (expenses.data)setExpenseStats(expenses.data)
      if (acctSubRes?.data)   setAcctSub(acctSubRes.data)
      if (bizStatusRes?.data) setBizWithStatus(bizStatusRes.data)
      setLoading(false)
    })
  }, [ownerId])

  async function handleOverride() {
    if (!sub) return
    setOverrideSaving(true)
    const patch: Parameters<typeof overrideSubscription>[1] = {
      plan: newPlan as 'free'|'premium', status: newStatus as AdminSubscription['status'],
    }
    if (newExpiry) patch.current_period_end = new Date(newExpiry + 'T23:59:59Z').toISOString()
    const { error: e } = await overrideSubscription(sub.id, patch)
    setOverrideSaving(false)
    setOverrideMsg(e ? `Error: ${e.message}` : '✓ Updated.')
    if (!e) setSub(prev => prev ? { ...prev, ...patch } : prev)
  }

  async function handleGrant() {
    if (!grantBizId) return
    setGrantSaving(true)
    const { error: e } = await grantSubscription(grantBizId, grantDays)
    setGrantSaving(false)
    setGrantMsg(e ? `Error: ${e.message}` : `✓ Granted ${grantDays} days premium.`)
    if (!e) {
      const { data } = await getSubscriptionForOwner(ownerId!)
      if (data) { setSub(data); setNewPlan(data.plan); setNewStatus(data.status) }
    }
  }

  async function handleBizEditSave() {
    if (!editBiz) return
    setBizEditSaving(true)
    const { error: e, data } = await adminUpdateBusiness(editBiz.id, {
      name:         editBiz.name,
      owner_name:   editBiz.owner_name,
      phone:        editBiz.phone,
      closing_time: editBiz.closing_time,
      language:     editBiz.language,
    })
    setBizEditSaving(false)
    if (e) { setBizEditMsg(`Error: ${e.message}`); return }
    setBizEditMsg('✓ Saved')
    setBusinesses(prev => prev.map(b => b.id === editBiz.id ? (data ?? b) : b))
    if (biz?.id === editBiz.id) setBiz(data ?? biz)
    setTimeout(() => { setEditBiz(null); setBizEditMsg('') }, 800)
  }

  function openEdit(p: AP) {
    setEditProduct(p); setEditName(p.name); setEditPrice(p.selling_price.toString())
    setEditStock(p.stock_quantity.toString()); setEditUnit(p.unit); setEditMsg('')
  }

  async function handleEditSave() {
    if (!editProduct) return
    setEditSaving(true)
    const { error: e } = await adminUpdateProduct(editProduct.id, {
      name: editName.trim(),
      selling_price: parseFloat(editPrice) || editProduct.selling_price,
      stock_quantity: parseInt(editStock) || 0,
      unit: editUnit.trim() || editProduct.unit,
    })
    setEditSaving(false)
    if (e) { setEditMsg(`Error: ${e.message}`); return }
    setProducts(prev => prev.map(p => p.id === editProduct.id
      ? { ...p, name: editName.trim(), selling_price: parseFloat(editPrice), stock_quantity: parseInt(editStock), unit: editUnit.trim() }
      : p))
    setEditProduct(null)
  }

  async function handleDelete(id: string) {
    const { error: e } = await adminDeleteProduct(id)
    if (e) { setEditMsg(`Error: ${e.message}`); return }
    setProducts(prev => prev.filter(p => p.id !== id))
    setDeleteId(null)
  }

  async function handleActivateAccountSub() {
    if (!ownerId) return
    setAcctSaving(true)
    const { error: e } = await activateAccountSubscriptionAdmin(ownerId, acctPlanNew, acctCycleNew, acctDaysNew)
    setAcctSaving(false)
    if (e) { setAcctMsg(`Error: ${e.message}`); return }
    setAcctMsg('✓ Account subscription activated.')
    const { data } = await getAccountSubscriptionForOwner(ownerId)
    if (data) setAcctSub(data)
    setTimeout(() => setAcctMsg(''), 3000)
  }

  async function handleExtendAccountSub() {
    if (!ownerId) return
    setExtendSaving(true)
    const { error: e } = await extendAccountSubscription(ownerId, extendDays)
    setExtendSaving(false)
    if (e) { setExtendMsg(`Error: ${e.message}`); return }
    setExtendMsg(`✓ Extended by ${extendDays} days.`)
    const { data } = await getAccountSubscriptionForOwner(ownerId)
    if (data) setAcctSub(data)
    setTimeout(() => setExtendMsg(''), 3000)
  }

  async function handleAddProduct() {
    if (!addName.trim() || !addBizId) return
    setAddSaving(true)
    const { data, error: e } = await adminCreateProduct(ownerId!, addBizId, {
      name: addName.trim(),
      selling_price: parseFloat(addPrice) || 0,
      cost_price: null,
      stock_quantity: parseInt(addStock) || 0,
      unit: addUnit.trim() || 'pcs',
      category: null,
    })
    setAddSaving(false)
    if (e) { setAddMsg(`Error: ${e.message}`); return }
    if (data) setProducts(prev => [data, ...prev])
    setShowAdd(false); setAddName(''); setAddPrice(''); setAddStock('0'); setAddUnit('pcs'); setAddMsg('')
  }

  if (loading) return <div className="py-8 text-center text-sm text-gray-400">Loading…</div>
  if (error && !biz) return <div className="py-8 text-center text-sm text-red-500">{error}</div>
  if (!biz)  return <div className="py-8 text-center text-sm text-red-500">Business not found.</div>

  const TABS: { id: TabId; label: string; count?: number }[] = [
    { id: 'overview',     label: 'Overview'     },
    { id: 'businesses',   label: 'Businesses', count: businesses.length },
    { id: 'products',     label: 'Products',   count: products.length   },
    { id: 'reports',      label: 'Reports'      },
    { id: 'subscription', label: 'Subscription' },
    { id: 'payments',     label: 'Payments',   count: payments.length   },
    { id: 'staff',        label: 'Staff',      count: staff.length      },
    { id: 'activity',     label: 'Activity'     },
  ]

  return (
    <div className="max-w-4xl space-y-5">
      {/* Header */}
      <div className="flex items-center gap-3">
        <button type="button" onClick={() => navigate('/admin/users')}
          className="flex items-center gap-1 text-sm text-gray-500 hover:text-gray-900">
          <ArrowLeft className="h-4 w-4" /> Back
        </button>
        <div>
          <h1 className="text-xl font-bold text-gray-900">{biz.name}</h1>
          <p className="text-xs text-gray-400">{biz.owner_name} · {biz.subtype ?? biz.type}</p>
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

      {/* ── Overview ─────────────────────────────────────────────────────────── */}
      {activeTab === 'overview' && (
        <div className="rounded-xl border border-gray-200 bg-white p-5 space-y-4">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-gray-400">Business details</h2>
          <div className="grid grid-cols-2 gap-4 text-sm sm:grid-cols-3">
            {[
              ['Owner', biz.owner_name], ['Phone', biz.phone], ['Type', biz.subtype ?? biz.type],
              ['Language', biz.language?.toUpperCase() ?? '—'], ['Closing time', biz.closing_time ?? '—'],
              ['Joined', fmtDate(biz.created_at)],
            ].map(([k, v]) => (
              <div key={k}><p className="text-xs text-gray-400">{k}</p><p className="font-medium text-gray-900">{v}</p></div>
            ))}
          </div>
          <div className="pt-2 border-t border-gray-100">
            <p className="text-xs text-gray-400 mb-1">Owner ID</p>
            <p className="font-mono text-xs text-gray-600 break-all">{biz.owner_id}</p>
          </div>
        </div>
      )}

      {/* ── Businesses ──────────────────────────────────────────────────────── */}
      {activeTab === 'businesses' && (
        <div className="space-y-4">
          {businesses.map(b => (
            <div key={b.id} className="rounded-xl border border-gray-200 bg-white p-5">
              {editBiz?.id === b.id ? (
                <div className="space-y-3">
                  <div className="grid grid-cols-2 gap-3">
                    <AdminInput label="Business name"  value={editBiz.name}         onChange={v => setEditBiz(e => e ? {...e, name: v} : e)} />
                    <AdminInput label="Owner name"     value={editBiz.owner_name}   onChange={v => setEditBiz(e => e ? {...e, owner_name: v} : e)} />
                    <AdminInput label="Phone"          value={editBiz.phone}        onChange={v => setEditBiz(e => e ? {...e, phone: v} : e)} />
                    <AdminInput label="Closing time"   value={editBiz.closing_time ?? ''} onChange={v => setEditBiz(e => e ? {...e, closing_time: v || null} : e)} placeholder="e.g. 21:00" />
                    <AdminSelect label="Language" value={editBiz.language}
                      options={[{ value: 'en', label: 'English' }, { value: 'am', label: 'Amharic' }]}
                      onChange={v => setEditBiz(e => e ? {...e, language: v as 'en'|'am'} : e)} />
                  </div>
                  {bizEditMsg && <p className={`text-xs ${bizEditMsg.startsWith('Error') ? 'text-red-500' : 'text-green-600'}`}>{bizEditMsg}</p>}
                  <div className="flex gap-2">
                    <AdminBtn onClick={() => void handleBizEditSave()} disabled={bizEditSaving}>
                      {bizEditSaving ? 'Saving…' : '✓ Save'}
                    </AdminBtn>
                    <AdminBtn variant="ghost" onClick={() => { setEditBiz(null); setBizEditMsg('') }}>Cancel</AdminBtn>
                  </div>
                </div>
              ) : (
                <div className="flex items-start justify-between gap-4">
                  <div className="grid grid-cols-2 gap-x-6 gap-y-2 text-sm flex-1 sm:grid-cols-3">
                    {[
                      ['Name', b.name], ['Type', b.type], ['Owner', b.owner_name],
                      ['Phone', b.phone], ['Language', b.language?.toUpperCase()], ['Closing', b.closing_time ?? '—'],
                    ].map(([k, v]) => (
                      <div key={k}><p className="text-[10px] text-gray-400 uppercase">{k}</p><p className="font-medium text-gray-900">{v}</p></div>
                    ))}
                  </div>
                  <button type="button" onClick={() => setEditBiz({ ...b })}
                    className="shrink-0 rounded-lg border border-gray-200 p-2 text-gray-500 hover:bg-gray-50 hover:text-gray-900">
                    <Pencil className="h-4 w-4" />
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* ── Products ─────────────────────────────────────────────────────────── */}
      {activeTab === 'products' && (
        <div className="rounded-xl border border-gray-200 bg-white overflow-hidden">
          <div className="border-b border-gray-100 px-5 py-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-gray-700">{products.length} products / services</h2>
            <button type="button" onClick={() => { setShowAdd(true); setAddMsg('') }}
              className="flex items-center gap-1.5 rounded-lg bg-green-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-green-800">
              <Plus className="h-3.5 w-3.5" /> Add
            </button>
          </div>

          {/* Add form */}
          {showAdd && (
            <div className="border-b border-gray-100 bg-green-50 px-5 py-4 space-y-3">
              <p className="text-xs font-semibold text-green-800 uppercase">Add product / service</p>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {businesses.length > 1 && (
                  <AdminSelect label="Business" value={addBizId} onChange={setAddBizId}
                    options={businesses.map(b => ({ value: b.id, label: b.name }))} />
                )}
                <AdminInput label="Name *"           value={addName}  onChange={setAddName}  placeholder="e.g. Espresso" />
                <AdminInput label="Price (ETB)"      value={addPrice} onChange={setAddPrice} placeholder="0" />
                <AdminInput label="Stock qty"        value={addStock} onChange={setAddStock} placeholder="0" />
                <AdminInput label="Unit"             value={addUnit}  onChange={setAddUnit}  placeholder="pcs / session / kg" />
              </div>
              {addMsg && <p className="text-xs text-red-600">{addMsg}</p>}
              <div className="flex gap-2">
                <AdminBtn onClick={() => void handleAddProduct()} disabled={addSaving || !addName.trim()}>
                  {addSaving ? 'Adding…' : 'Add product'}
                </AdminBtn>
                <AdminBtn variant="ghost" onClick={() => { setShowAdd(false); setAddMsg('') }}>Cancel</AdminBtn>
              </div>
            </div>
          )}

          <div className="overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead className="bg-gray-50">
                <tr>{['Name', 'Price (ETB)', 'Stock', 'Unit', 'Category', ''].map(h => (
                  <th key={h} className="px-4 py-2.5 text-left text-xs font-semibold uppercase tracking-wide text-gray-400">{h}</th>
                ))}</tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {products.map(p => (
                  <tr key={p.id} className={editProduct?.id === p.id ? 'bg-blue-50' : 'hover:bg-gray-50'}>
                    {editProduct?.id === p.id ? (
                      <>
                        <td className="px-4 py-2"><input value={editName} onChange={e => setEditName(e.target.value)} className="w-full rounded border border-gray-300 px-2 py-1 text-sm" /></td>
                        <td className="px-4 py-2"><input value={editPrice} onChange={e => setEditPrice(e.target.value)} type="number" className="w-24 rounded border border-gray-300 px-2 py-1 text-sm" /></td>
                        <td className="px-4 py-2"><input value={editStock} onChange={e => setEditStock(e.target.value)} type="number" className="w-20 rounded border border-gray-300 px-2 py-1 text-sm" /></td>
                        <td className="px-4 py-2"><input value={editUnit}  onChange={e => setEditUnit(e.target.value)}  className="w-20 rounded border border-gray-300 px-2 py-1 text-sm" /></td>
                        <td className="px-4 py-2 text-gray-400">{p.category ?? '—'}</td>
                        <td className="px-4 py-2">
                          <div className="flex items-center gap-1">
                            <button type="button" onClick={() => void handleEditSave()} disabled={editSaving} className="rounded bg-green-700 p-1.5 text-white hover:bg-green-800"><Check className="h-3.5 w-3.5" /></button>
                            <button type="button" onClick={() => setEditProduct(null)} className="rounded bg-gray-100 p-1.5 text-gray-600 hover:bg-gray-200"><X className="h-3.5 w-3.5" /></button>
                          </div>
                          {editMsg && <p className="text-xs text-red-500 mt-1">{editMsg}</p>}
                        </td>
                      </>
                    ) : (
                      <>
                        <td className="px-4 py-2.5 font-medium text-gray-900">{p.name}</td>
                        <td className="px-4 py-2.5 font-semibold">{fmtETB(p.selling_price)}</td>
                        <td className="px-4 py-2.5 text-gray-700">{p.stock_quantity}</td>
                        <td className="px-4 py-2.5 text-gray-500">{p.unit}</td>
                        <td className="px-4 py-2.5 text-gray-400">{p.category ?? '—'}</td>
                        <td className="px-4 py-2.5">
                          <div className="flex items-center gap-1">
                            <button type="button" onClick={() => openEdit(p)} className="rounded p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-700"><Pencil className="h-3.5 w-3.5" /></button>
                            <button type="button" onClick={() => setDeleteId(p.id)} className="rounded p-1.5 text-gray-400 hover:bg-red-50 hover:text-red-600"><Trash2 className="h-3.5 w-3.5" /></button>
                          </div>
                        </td>
                      </>
                    )}
                  </tr>
                ))}
                {products.length === 0 && <tr><td colSpan={6} className="px-4 py-8 text-center text-sm text-gray-400">No products found.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ── Reports ──────────────────────────────────────────────────────────── */}
      {activeTab === 'reports' && (
        <div className="space-y-4">
          {/* Sales */}
          <div className="rounded-xl border border-gray-200 bg-white p-5">
            <h2 className="mb-4 text-xs font-semibold uppercase tracking-wide text-gray-400">Sales</h2>
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
              {[
                { label: "Today's revenue",   value: salesStats ? fmtETB(salesStats.today)      : '—' },
                { label: "Today's sales",      value: salesStats ? `${salesStats.todayCount}`    : '—' },
                { label: 'All-time revenue',   value: salesStats ? fmtETB(salesStats.total)      : '—' },
                { label: 'All-time sales',     value: salesStats ? `${salesStats.totalCount}`    : '—' },
              ].map(c => (
                <div key={c.label} className="rounded-lg bg-gray-50 p-3">
                  <p className="text-xs text-gray-400">{c.label}</p>
                  <p className="mt-1 text-lg font-bold text-gray-900">{c.value}</p>
                </div>
              ))}
            </div>
          </div>
          {/* Expenses */}
          <div className="rounded-xl border border-gray-200 bg-white p-5">
            <h2 className="mb-4 text-xs font-semibold uppercase tracking-wide text-gray-400">Expenses</h2>
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-2">
              {[
                { label: "Today's expenses",  value: expenseStats ? fmtETB(expenseStats.today) : '—' },
                { label: 'All-time expenses', value: expenseStats ? fmtETB(expenseStats.total) : '—' },
              ].map(c => (
                <div key={c.label} className="rounded-lg bg-gray-50 p-3">
                  <p className="text-xs text-gray-400">{c.label}</p>
                  <p className="mt-1 text-lg font-bold text-gray-900">{c.value}</p>
                </div>
              ))}
            </div>
          </div>
          {/* Net profit */}
          {salesStats && expenseStats && (
            <div className="rounded-xl border border-gray-200 bg-white p-5">
              <h2 className="mb-4 text-xs font-semibold uppercase tracking-wide text-gray-400">Net profit (all-time)</h2>
              <p className={`text-2xl font-bold ${salesStats.total - expenseStats.total >= 0 ? 'text-green-700' : 'text-red-600'}`}>
                {fmtETB(salesStats.total - expenseStats.total)}
              </p>
            </div>
          )}
        </div>
      )}

      {/* ── Subscription ─────────────────────────────────────────────────────── */}
      {activeTab === 'subscription' && (
        <div className="space-y-4">
          {/* Account-level subscription (new architecture) */}
          <div className="rounded-xl border border-blue-200 bg-blue-50 p-5">
            <h2 className="mb-3 text-sm font-semibold text-blue-900">Account Subscription (account-level)</h2>
            {acctSub ? (
              <div className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4 mb-4">
                <div><p className="text-xs text-blue-500">Plan</p><p className="font-semibold capitalize">{acctSub.plan}</p></div>
                <div><p className="text-xs text-blue-500">Status</p><p className="font-semibold capitalize">{acctSub.status}</p></div>
                <div><p className="text-xs text-blue-500">Expires</p><p className="font-semibold">{fmtDate(acctSub.current_period_end ?? null)}</p></div>
                <div><p className="text-xs text-blue-500">Cycle</p><p className="font-semibold capitalize">{acctSub.billing_cycle ?? '—'}</p></div>
              </div>
            ) : (
              <p className="mb-4 text-sm text-blue-500">No account subscription row yet — the user may not have completed onboarding under the new architecture.</p>
            )}

            {/* Workspaces active/paused overview */}
            {bizWithStatus.length > 0 && (
              <div className="mb-4">
                <p className="mb-2 text-xs font-semibold uppercase text-blue-600">Workspaces</p>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {bizWithStatus.map(b => (
                    <div key={b.id} className={`rounded-lg border p-2 text-xs ${b.is_active ? 'border-green-200 bg-green-50' : 'border-gray-200 bg-gray-50'}`}>
                      <p className="truncate font-medium text-gray-800">{b.name}</p>
                      <p className="capitalize text-gray-400">{b.subtype ?? b.type}</p>
                      <span className={`mt-1 inline-block rounded-full px-1.5 py-0.5 font-semibold ${b.type === 'personal' ? 'bg-blue-100 text-blue-700' : b.is_active ? 'bg-green-100 text-green-700' : 'bg-gray-200 text-gray-500'}`}>
                        {b.type === 'personal' ? 'Personal' : b.is_active ? 'Active' : 'Paused'}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Activate / change account plan */}
            <div className="mb-3 border-t border-blue-200 pt-4">
              <p className="mb-2 text-xs font-semibold uppercase text-blue-700">Activate / change account plan</p>
              <div className="flex flex-wrap items-end gap-3">
                <AdminSelect label="Plan" value={acctPlanNew} onChange={v => setAcctPlanNew(v as typeof acctPlanNew)}
                  options={[
                    { value: 'standard', label: 'Standard (1 biz)' },
                    { value: 'pro',      label: 'Pro (2 biz)'      },
                    { value: 'premium',  label: 'Premium (3 biz)'  },
                  ]} />
                <AdminSelect label="Cycle" value={acctCycleNew} onChange={v => setAcctCycleNew(v as typeof acctCycleNew)}
                  options={[{ value: 'monthly', label: 'Monthly' }, { value: 'quarterly', label: '3 Months' }, { value: 'biannual', label: '6 Months' }, { value: 'yearly', label: 'Yearly' }]} />
                <div>
                  <label className="mb-1 block text-xs font-medium text-blue-600">Duration (days)</label>
                  <input type="number" value={acctDaysNew} onChange={e => setAcctDaysNew(Number(e.target.value))} min={1} max={3650}
                    className="h-9 w-24 rounded-lg border border-blue-200 px-3 text-sm focus:outline-none" />
                </div>
                <AdminBtn onClick={() => void handleActivateAccountSub()} disabled={acctSaving}>
                  {acctSaving ? 'Saving…' : '✓ Activate'}
                </AdminBtn>
              </div>
              {acctMsg && <p className={`mt-2 text-xs ${acctMsg.startsWith('Error') ? 'text-red-600' : 'text-green-700'}`}>{acctMsg}</p>}
            </div>

            {/* Extend expiry */}
            <div className="border-t border-blue-200 pt-4">
              <p className="mb-2 text-xs font-semibold uppercase text-blue-700">Extend expiry</p>
              <div className="flex flex-wrap items-end gap-3">
                <AdminSelect label="Add days" value={String(extendDays)} onChange={v => setExtendDays(Number(v))}
                  options={[7, 14, 30, 60, 90, 180, 365].map(d => ({ value: String(d), label: `${d} days` }))} />
                <AdminBtn onClick={() => void handleExtendAccountSub()} disabled={extendSaving || !acctSub}>
                  {extendSaving ? 'Extending…' : 'Extend'}
                </AdminBtn>
              </div>
              {extendMsg && <p className={`mt-2 text-xs ${extendMsg.startsWith('Error') ? 'text-red-600' : 'text-green-700'}`}>{extendMsg}</p>}
            </div>
          </div>

          <div className="rounded-xl border border-gray-200 bg-white p-5">
            <h2 className="mb-3 text-xs font-semibold uppercase tracking-wide text-gray-400">Current subscription (legacy per-business)</h2>
            {sub ? (
              <div className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
                <div><p className="text-xs text-gray-400">Plan</p><p className="font-semibold capitalize">{sub.plan}</p></div>
                <div><p className="text-xs text-gray-400">Status</p><p className="font-semibold capitalize">{sub.status}</p></div>
                <div><p className="text-xs text-gray-400">Expires</p><p className="font-semibold">{fmtDate(sub.current_period_end)}</p></div>
                <div><p className="text-xs text-gray-400">Trial ends</p><p className="font-semibold">{fmtDate(sub.trial_ends_at ?? null)}</p></div>
              </div>
            ) : <p className="text-sm text-gray-400">No subscription row found.</p>}
          </div>

          <div className="rounded-xl border border-green-200 bg-green-50 p-5">
            <h2 className="mb-3 text-sm font-semibold text-green-900">🎁 Grant Premium (Free / Gift)</h2>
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
                    className="h-9 rounded-lg border border-gray-200 px-3 text-sm focus:outline-none focus:border-gray-400" />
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

      {/* ── Payments ─────────────────────────────────────────────────────────── */}
      {activeTab === 'payments' && (
        <div className="rounded-xl border border-gray-200 bg-white overflow-hidden">
          <table className="min-w-full text-sm">
            <thead className="bg-gray-50"><tr>
              {['Date','Method','Cycle','Amount','Status','Ref'].map(h => (
                <th key={h} className="px-4 py-2.5 text-left text-xs font-semibold uppercase tracking-wide text-gray-400">{h}</th>
              ))}
            </tr></thead>
            <tbody className="divide-y divide-gray-100">
              {payments.map(p => (
                <tr key={p.id} className="hover:bg-gray-50">
                  <td className="px-4 py-2.5 text-gray-600">{fmtDate(p.submitted_at)}</td>
                  <td className="px-4 py-2.5 capitalize text-gray-700">{p.payment_method.replace('_', ' ')}</td>
                  <td className="px-4 py-2.5 text-gray-600 capitalize">{p.billing_cycle}</td>
                  <td className="px-4 py-2.5 font-semibold">{fmtETB(p.amount_etb)}</td>
                  <td className="px-4 py-2.5">
                    <Badge color={p.status === 'approved' ? 'green' : p.status === 'rejected' ? 'red' : 'yellow'}>{p.status}</Badge>
                  </td>
                  <td className="px-4 py-2.5 font-mono text-xs text-gray-400 max-w-[120px] truncate">{p.transaction_reference}</td>
                </tr>
              ))}
              {payments.length === 0 && <tr><td colSpan={6} className="px-4 py-8 text-center text-sm text-gray-400">No payment history.</td></tr>}
            </tbody>
          </table>
        </div>
      )}

      {/* ── Staff ────────────────────────────────────────────────────────────── */}
      {activeTab === 'staff' && (
        <div className="rounded-xl border border-gray-200 bg-white overflow-hidden">
          <table className="min-w-full text-sm">
            <thead className="bg-gray-50"><tr>
              {['Name','Role','Status','Created'].map(h => (
                <th key={h} className="px-4 py-2.5 text-left text-xs font-semibold uppercase tracking-wide text-gray-400">{h}</th>
              ))}
            </tr></thead>
            <tbody className="divide-y divide-gray-100">
              {staff.map(s => (
                <tr key={s.id} className="hover:bg-gray-50">
                  <td className="px-4 py-2.5 font-medium text-gray-900">{s.name}</td>
                  <td className="px-4 py-2.5 capitalize text-gray-600">{s.role}</td>
                  <td className="px-4 py-2.5"><Badge color={s.status === 'active' ? 'green' : 'gray'}>{s.status}</Badge></td>
                  <td className="px-4 py-2.5 text-gray-500">{fmtDate(s.created_at)}</td>
                </tr>
              ))}
              {staff.length === 0 && <tr><td colSpan={4} className="px-4 py-8 text-center text-sm text-gray-400">No staff members.</td></tr>}
            </tbody>
          </table>
        </div>
      )}

      {/* ── Activity ─────────────────────────────────────────────────────────── */}
      {activeTab === 'activity' && (
        <div className="rounded-xl border border-gray-200 bg-white overflow-hidden">
          <div className="divide-y divide-gray-100">
            {(activity as Array<{ id: string; action_type: string; created_at: string }>).map(a => (
              <div key={a.id} className="flex items-center justify-between gap-3 px-4 py-3">
                <span className="text-sm font-medium capitalize text-gray-800">{a.action_type?.replace('_', ' ')}</span>
                <span className="text-xs text-gray-400">{fmtDateTime(a.created_at)}</span>
              </div>
            ))}
            {activity.length === 0 && <div className="px-4 py-8 text-center text-sm text-gray-400">No activity recorded.</div>}
          </div>
        </div>
      )}

      {/* Delete confirmation */}
      {deleteId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
          <div className="w-80 rounded-xl bg-white p-6 shadow-xl">
            <h3 className="mb-2 font-bold text-gray-900">Delete product?</h3>
            <p className="mb-5 text-sm text-gray-500">{products.find(p => p.id === deleteId)?.name} — this cannot be undone.</p>
            <div className="flex gap-3">
              <button onClick={() => setDeleteId(null)} className="flex-1 rounded-lg border border-gray-200 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50">Cancel</button>
              <button onClick={() => void handleDelete(deleteId)} className="flex-1 rounded-lg bg-red-600 py-2 text-sm font-semibold text-white hover:bg-red-700">Delete</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
