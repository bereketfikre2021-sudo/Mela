/**
 * BillingOptionsPage — full CRUD for account_billing_options.
 *
 * Features:
 *  - View all plans grouped by plan tier (Standard / Pro / Premium)
 *  - Inline toggle switch to activate / deactivate each row instantly
 *  - Edit price, badge text, featured flag, and display order
 *  - Create new plan rows (any plan × cycle combination)
 *  - Delete rows that are no longer needed
 *  - Savings % calculated live from the monthly price of the same plan
 */
import { useEffect, useState } from 'react'
import { Check, Pencil, Plus, Star, Trash2, X } from 'lucide-react'
import {
  getAccountBillingOptions,
  updateAccountBillingOption,
  createAccountBillingOption,
  deleteAccountBillingOption,
  type AccountBillingOptionAdmin,
} from '../lib/api'
import { C } from '../components/AdminTable'

// ── Helpers ───────────────────────────────────────────────────────────────────

function fmtETB(n: number) {
  return `ETB ${n.toLocaleString('en-ET', { minimumFractionDigits: 2 })}`
}

const PLAN_LABEL: Record<string, string> = {
  standard: 'Standard',
  pro:      'Pro',
  premium:  'Premium',
}

const PLAN_COLOR: Record<string, { bg: string; text: string }> = {
  standard: { bg: '#F3F4F6', text: '#374151' },
  pro:      { bg: '#DBEAFE', text: '#1D4ED8' },
  premium:  { bg: '#FEF9C3', text: '#B45309' },
}

const CYCLE_LABEL: Record<string, string> = {
  monthly:  'Monthly',
  quarterly: '3 Months',
  biannual: '6 Months',
  yearly:   'Yearly',
}

const CYCLE_MONTHS: Record<string, number> = {
  monthly: 1, quarterly: 3, biannual: 6, yearly: 12,
}

const PLANS  = ['standard', 'pro', 'premium'] as const
const CYCLES = ['monthly', 'quarterly', 'biannual', 'yearly'] as const

const INPUT = 'w-full rounded-lg border border-gray-200 px-3 py-2 text-sm text-gray-900 outline-none focus:border-gray-400 transition-colors'
const SELECT = INPUT + ' appearance-none'

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-gray-500">{label}</label>
      {children}
    </div>
  )
}

/** Pill toggle switch */
function Toggle({ checked, onChange, disabled }: { checked: boolean; onChange: () => void; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={onChange}
      className={[
        'relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors focus:outline-none',
        checked ? 'bg-green-500' : 'bg-gray-200',
        disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer',
      ].join(' ')}
    >
      <span className={[
        'inline-block h-3.5 w-3.5 rounded-full bg-white shadow transition-transform',
        checked ? 'translate-x-4' : 'translate-x-0.5',
      ].join(' ')} />
    </button>
  )
}

// ── Empty form for create ─────────────────────────────────────────────────────

type EditForm = {
  price_etb:     number
  badge_text:    string
  is_active:     boolean
  is_featured:   boolean
  display_order: number
  // create-only
  plan?:         string
  billing_cycle?: string
}

const EMPTY_FORM: EditForm = {
  price_etb:     0,
  badge_text:    '',
  is_active:     true,
  is_featured:   false,
  display_order: 0,
  plan:          'standard',
  billing_cycle: 'monthly',
}

// ── Page ──────────────────────────────────────────────────────────────────────

export function BillingOptionsPage() {
  const [options,     setOptions]     = useState<AccountBillingOptionAdmin[]>([])
  const [loading,     setLoading]     = useState(true)
  const [error,       setError]       = useState('')
  const [togglingId,  setTogglingId]  = useState<string | null>(null)

  // edit / create modal
  const [mode,        setMode]        = useState<'edit' | 'create' | null>(null)
  const [editTarget,  setEditTarget]  = useState<AccountBillingOptionAdmin | null>(null)
  const [form,        setForm]        = useState<EditForm>(EMPTY_FORM)
  const [discountPct, setDiscountPct] = useState('')   // local string state so the field is freely editable
  const [saving,      setSaving]      = useState(false)
  const [saveError,   setSaveError]   = useState('')

  // delete confirm
  const [deleteTarget, setDeleteTarget] = useState<AccountBillingOptionAdmin | null>(null)
  const [deleting,     setDeleting]     = useState(false)

  async function load() {
    setLoading(true)
    const { data, error } = await getAccountBillingOptions()
    setLoading(false)
    if (error) { setError(error.message); return }
    setOptions(data ?? [])
  }

  useEffect(() => { void load() }, [])

  function getOption(plan: string, cycle: string) {
    return options.find(o => o.plan === plan && o.billing_cycle === cycle)
  }

  function monthlyRate(opt: AccountBillingOptionAdmin) {
    const months = CYCLE_MONTHS[opt.billing_cycle] ?? 1
    return Math.round(opt.price_etb / months)
  }

  function savingsPct(opt: AccountBillingOptionAdmin) {
    const months  = CYCLE_MONTHS[opt.billing_cycle] ?? 1
    if (months <= 1) return 0
    const monthly = getOption(opt.plan, 'monthly')?.price_etb ?? 0
    if (!monthly)  return 0
    const full    = monthly * months
    return Math.round(((full - opt.price_etb) / full) * 100)
  }

  // ── Toggle active inline ─────────────────────────────────────────────────

  async function handleToggleActive(opt: AccountBillingOptionAdmin) {
    setTogglingId(opt.id)
    setError('')
    const { error } = await updateAccountBillingOption(opt.id, { is_active: !opt.is_active })
    setTogglingId(null)
    if (error) { setError(`Toggle failed: ${error.message}`); return }
    // Optimistic update — faster than a full reload
    setOptions(prev => prev.map(o => o.id === opt.id ? { ...o, is_active: !o.is_active } : o))
  }

  async function handleToggleFeatured(opt: AccountBillingOptionAdmin) {
    setError('')
    const samePlan = options.filter(o => o.plan === opt.plan)
    const results = await Promise.all(
      samePlan.map(o =>
        updateAccountBillingOption(o.id, { is_featured: o.id === opt.id ? !opt.is_featured : false })
      )
    )
    const failed = results.find(r => r.error)
    if (failed?.error) { setError(`Featured update failed: ${failed.error.message}`); return }
    setOptions(prev => prev.map(o => {
      if (o.plan !== opt.plan) return o
      return { ...o, is_featured: o.id === opt.id ? !opt.is_featured : false }
    }))
  }

  // ── Edit ─────────────────────────────────────────────────────────────────

  function openEdit(opt: AccountBillingOptionAdmin) {
    setEditTarget(opt)
    const months     = CYCLE_MONTHS[opt.billing_cycle] ?? 1
    const monthlyRef = getOption(opt.plan, 'monthly')?.price_etb ?? 0
    const initPct    = monthlyRef && months > 1
      ? Math.round(((monthlyRef * months - opt.price_etb) / (monthlyRef * months)) * 100)
      : 0
    setForm({
      price_etb:     opt.price_etb,
      badge_text:    opt.badge_text ?? '',
      is_active:     opt.is_active,
      is_featured:   opt.is_featured,
      display_order: opt.display_order,
    })
    setDiscountPct(initPct > 0 ? String(initPct) : '')
    setSaveError('')
    setMode('edit')
  }

  // ── Create ───────────────────────────────────────────────────────────────

  function openCreate() {
    setEditTarget(null)
    setForm(EMPTY_FORM)
    setDiscountPct('')
    setSaveError('')
    setMode('create')
  }

  // ── Save (edit or create) ────────────────────────────────────────────────

  async function handleSave() {
    if (form.price_etb <= 0) { setSaveError('Price must be greater than 0.'); return }
    setSaving(true); setSaveError('')

    if (mode === 'edit' && editTarget) {
      const { error } = await updateAccountBillingOption(editTarget.id, {
        price_etb:     form.price_etb,
        badge_text:    form.badge_text.trim() || null,
        is_active:     form.is_active,
        is_featured:   form.is_featured,
        display_order: form.display_order,
      })
      setSaving(false)
      if (error) { setSaveError(error.message); return }
    } else if (mode === 'create') {
      if (!form.plan || !form.billing_cycle) { setSaveError('Select a plan and billing cycle.'); setSaving(false); return }
      const { error } = await createAccountBillingOption({
        plan:          form.plan as AccountBillingOptionAdmin['plan'],
        billing_cycle: form.billing_cycle as AccountBillingOptionAdmin['billing_cycle'],
        price_etb:     form.price_etb,
        badge_text:    form.badge_text.trim() || null,
        is_active:     form.is_active,
        is_featured:   form.is_featured,
        display_order: form.display_order,
      })
      setSaving(false)
      if (error) { setSaveError(error.message); return }
    }

    setMode(null)
    void load()
  }

  // ── Delete ───────────────────────────────────────────────────────────────

  async function handleDelete() {
    if (!deleteTarget) return
    setDeleting(true)
    const { error } = await deleteAccountBillingOption(deleteTarget.id)
    setDeleting(false)
    setDeleteTarget(null)
    if (error) { setError(`Delete failed: ${error.message}`); return }
    setOptions(prev => prev.filter(o => o.id !== deleteTarget.id))
  }

  // ── Render ───────────────────────────────────────────────────────────────

  if (loading) {
    return <div className="py-12 text-center text-sm text-gray-400">Loading plans…</div>
  }

  const modalPlan        = mode === 'edit' ? editTarget?.plan        : (form.plan ?? 'standard')
  const modalCycle       = mode === 'edit' ? editTarget?.billing_cycle : (form.billing_cycle ?? 'monthly')
  const modalMonths      = CYCLE_MONTHS[modalCycle ?? 'monthly'] ?? 1
  const modalPerMonth    = form.price_etb > 0 ? Math.round(form.price_etb / modalMonths) : 0
  const modalMonthlyRef  = getOption(modalPlan ?? 'standard', 'monthly')?.price_etb ?? 0
  const modalSavings     = modalMonthlyRef && modalMonths > 1 && form.price_etb > 0
    ? Math.round(((modalMonthlyRef * modalMonths - form.price_etb) / (modalMonthlyRef * modalMonths)) * 100)
    : 0

  return (
    <div className="space-y-6">

      {/* Header */}
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-gray-900">Subscription Plans & Pricing</h1>
          <p className="mt-0.5 text-sm text-gray-500">
            Manage pricing for all plan tiers and billing cycles. Toggle active/inactive instantly.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="flex shrink-0 items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:opacity-90"
          style={{ backgroundColor: C.primary }}
        >
          <Plus className="h-4 w-4" />
          Add plan row
        </button>
      </div>

      {error && (
        <div className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700 flex items-center justify-between gap-3">
          <span>{error}</span>
          <button type="button" onClick={() => setError('')}><X className="h-4 w-4" /></button>
        </div>
      )}

      {/* Plan × Cycle grid */}
      {PLANS.map(plan => {
        const planOptions = options.filter(o => o.plan === plan)
          .sort((a, b) => (CYCLE_MONTHS[a.billing_cycle] ?? 0) - (CYCLE_MONTHS[b.billing_cycle] ?? 0))

        return (
          <div key={plan} className="overflow-hidden rounded-xl border border-gray-200 bg-white">

            {/* Plan header */}
            <div className="flex items-center gap-3 border-b border-gray-100 bg-gray-50 px-5 py-3">
              <span
                className="rounded-full px-2.5 py-0.5 text-xs font-bold"
                style={{ backgroundColor: PLAN_COLOR[plan].bg, color: PLAN_COLOR[plan].text }}
              >
                {PLAN_LABEL[plan]}
              </span>
              <span className="text-sm text-gray-500">
                {plan === 'standard' ? 'Personal + 1 business'
                  : plan === 'pro'  ? 'Personal + 2 businesses'
                  :                   'Personal + 3 businesses'}
              </span>
              <span className="ml-auto text-xs text-gray-400">{planOptions.length} row{planOptions.length !== 1 ? 's' : ''}</span>
            </div>

            {planOptions.length === 0 ? (
              <div className="px-5 py-6 text-center text-sm text-gray-400">
                No pricing rows yet.
                <button type="button" onClick={openCreate}
                  className="ml-1 font-medium underline underline-offset-2 hover:text-gray-700">
                  Add one
                </button>
              </div>
            ) : (
              <div className="divide-y divide-gray-100">
                {planOptions.map(opt => {
                  const savings  = savingsPct(opt)
                  const isToggling = togglingId === opt.id
                  return (
                    <div key={opt.id}
                      className={`flex items-center gap-3 px-5 py-3 transition-opacity ${!opt.is_active ? 'opacity-50' : ''}`}
                    >
                      {/* Cycle label */}
                      <div className="w-24 shrink-0">
                        <p className="text-sm font-semibold text-gray-900">{CYCLE_LABEL[opt.billing_cycle] ?? opt.billing_cycle}</p>
                        {!CYCLE_LABEL[opt.billing_cycle] && (
                          <p className="text-xs text-gray-400 italic">{opt.billing_cycle}</p>
                        )}
                      </div>

                      {/* Price + meta */}
                      <div className="flex-1 min-w-0">
                        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                          <span className="text-sm font-bold text-gray-900">{fmtETB(opt.price_etb)}</span>
                          <span className="text-xs text-gray-400">ETB {monthlyRate(opt)}/mo</span>
                          {savings > 0 && (
                            <span className="rounded-full bg-green-100 px-2 py-0.5 text-[10px] font-semibold text-green-700">
                              Save {savings}%
                            </span>
                          )}
                          {opt.badge_text && (
                            <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[10px] text-blue-600">
                              {opt.badge_text}
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Controls */}
                      <div className="flex shrink-0 items-center gap-2">
                        {/* Featured star */}
                        <button
                          type="button"
                          onClick={() => void handleToggleFeatured(opt)}
                          title={opt.is_featured ? 'Remove featured' : 'Set as featured'}
                          className={`rounded-full p-1 transition-colors ${opt.is_featured ? 'text-yellow-500' : 'text-gray-300 hover:text-yellow-400'}`}
                        >
                          <Star className="h-4 w-4" fill={opt.is_featured ? 'currentColor' : 'none'} />
                        </button>

                        {/* Active toggle */}
                        <Toggle
                          checked={opt.is_active}
                          onChange={() => void handleToggleActive(opt)}
                          disabled={isToggling}
                        />

                        {/* Edit */}
                        <button
                          type="button"
                          onClick={() => openEdit(opt)}
                          className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-700 transition-colors"
                          title="Edit"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>

                        {/* Delete */}
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(opt)}
                          className="rounded-lg p-1.5 text-gray-300 hover:bg-red-50 hover:text-red-500 transition-colors"
                          title="Delete"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        )
      })}

      {/* Any rows with custom cycle values not in the standard CYCLES */}
      {(() => {
        const custom = options.filter(o => !PLANS.includes(o.plan as typeof PLANS[number]))
        if (custom.length === 0) return null
        return (
          <div className="overflow-hidden rounded-xl border border-gray-200 bg-white">
            <div className="border-b border-gray-100 bg-gray-50 px-5 py-3">
              <span className="text-sm font-semibold text-gray-700">Other / Custom Plans</span>
            </div>
            <div className="divide-y divide-gray-100">
              {custom.map(opt => (
                <div key={opt.id} className="flex items-center gap-3 px-5 py-3">
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold text-gray-900">{opt.plan} · {opt.billing_cycle}</p>
                    <p className="text-xs text-gray-500">{fmtETB(opt.price_etb)}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Toggle checked={opt.is_active} onChange={() => void handleToggleActive(opt)} disabled={togglingId === opt.id} />
                    <button type="button" onClick={() => openEdit(opt)} className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-100"><Pencil className="h-3.5 w-3.5" /></button>
                    <button type="button" onClick={() => setDeleteTarget(opt)} className="rounded-lg p-1.5 text-gray-300 hover:bg-red-50 hover:text-red-500"><Trash2 className="h-3.5 w-3.5" /></button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )
      })()}

      {/* ── Edit / Create modal ─────────────────────────────────────────── */}
      {mode && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white shadow-xl">

            {/* Modal header */}
            <div className="flex items-center justify-between gap-4 border-b border-gray-100 px-6 py-4">
              <div>
                <h2 className="text-base font-bold text-gray-900">
                  {mode === 'create' ? 'Add plan row' : `Edit ${PLAN_LABEL[editTarget?.plan ?? ''] ?? ''} · ${CYCLE_LABEL[editTarget?.billing_cycle ?? ''] ?? ''}`}
                </h2>
                {mode === 'edit' && (
                  <p className="text-xs text-gray-500 mt-0.5">Changes apply to new purchases immediately.</p>
                )}
              </div>
              <button type="button" onClick={() => setMode(null)} className="rounded-lg p-1 text-gray-400 hover:text-gray-700">
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-4 px-6 py-5">
              {/* Plan + cycle selectors — create only */}
              {mode === 'create' && (
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Plan">
                    <select className={SELECT} value={form.plan ?? 'standard'}
                      onChange={e => setForm(f => ({ ...f, plan: e.target.value }))}>
                      {PLANS.map(p => <option key={p} value={p}>{PLAN_LABEL[p]}</option>)}
                    </select>
                  </Field>
                  <Field label="Billing cycle">
                    <select className={SELECT} value={form.billing_cycle ?? 'monthly'}
                      onChange={e => setForm(f => ({ ...f, billing_cycle: e.target.value }))}>
                      {CYCLES.map(c => <option key={c} value={c}>{CYCLE_LABEL[c]}</option>)}
                    </select>
                  </Field>
                </div>
              )}

              <Field label="Price (ETB)">
                <input className={INPUT} type="number" min={1} step="1" value={form.price_etb || ''}
                  onChange={e => {
                    const val = parseFloat(e.target.value) || 0
                    setForm(f => ({ ...f, price_etb: val }))
                    // Recalculate discount % to stay in sync when price is typed directly
                    if (modalMonthlyRef > 0 && modalMonths > 1 && val > 0) {
                      const full = modalMonthlyRef * modalMonths
                      const pct  = Math.round(((full - val) / full) * 100)
                      setDiscountPct(pct > 0 ? String(pct) : '')
                    } else {
                      setDiscountPct('')
                    }
                  }} />
              </Field>

              {/* Discount % — only shown for multi-month cycles where a monthly reference exists */}
              {modalMonths > 1 && modalMonthlyRef > 0 && (
                <Field label="Discount % (off monthly rate)">
                  <div className="flex items-center gap-2">
                    <input
                      className={INPUT}
                      type="number"
                      min={0}
                      max={99}
                      step={1}
                      placeholder="e.g. 17"
                      value={discountPct}
                      onChange={e => {
                        const raw = e.target.value
                        setDiscountPct(raw)
                        const pct = parseFloat(raw)
                        if (!isNaN(pct) && pct >= 0 && pct < 100) {
                          const full       = modalMonthlyRef * modalMonths
                          const discounted = Math.round(full * (1 - pct / 100))
                          setForm(f => ({ ...f, price_etb: discounted }))
                        }
                      }}
                    />
                    <span className="shrink-0 text-sm font-semibold text-gray-500">%</span>
                  </div>
                  <p className="mt-1 text-xs text-gray-400">
                    Full price without discount: ETB {(modalMonthlyRef * modalMonths).toLocaleString()}
                  </p>
                </Field>
              )}

              <Field label="Badge text (optional)">
                <input className={INPUT} value={form.badge_text}
                  onChange={e => setForm(f => ({ ...f, badge_text: e.target.value }))}
                  placeholder="e.g. Best value, Save 17%" />
              </Field>

              <div className="grid grid-cols-2 gap-3">
                <Field label="Display order">
                  <input className={INPUT} type="number" min={0} step={1} value={form.display_order}
                    onChange={e => setForm(f => ({ ...f, display_order: parseInt(e.target.value) || 0 }))} />
                </Field>
              </div>

              <div className="flex items-center justify-between gap-4">
                <div className="flex items-center gap-2.5">
                  <Toggle checked={form.is_active} onChange={() => setForm(f => ({ ...f, is_active: !f.is_active }))} />
                  <span className="text-sm font-medium text-gray-700">Active</span>
                </div>
                <div className="flex items-center gap-2.5">
                  <button type="button" onClick={() => setForm(f => ({ ...f, is_featured: !f.is_featured }))}
                    className={`rounded-full p-1 ${form.is_featured ? 'text-yellow-500' : 'text-gray-300'}`}>
                    <Star className="h-4 w-4" fill={form.is_featured ? 'currentColor' : 'none'} />
                  </button>
                  <span className="text-sm font-medium text-gray-700">Featured</span>
                </div>
              </div>

              {/* Live preview */}
              {form.price_etb > 0 && (
                <div className="rounded-lg bg-gray-50 px-4 py-3 text-sm text-gray-600 space-y-0.5">
                  <p><span className="font-medium">ETB {modalPerMonth}/month</span> effective rate</p>
                  {modalSavings > 0 && (
                    <p className="text-green-600 font-medium">Saves {modalSavings}% vs monthly</p>
                  )}
                  {modalSavings < 0 && (
                    <p className="text-red-500 font-medium">⚠ More expensive than monthly — check price</p>
                  )}
                </div>
              )}

              {saveError && <p className="text-sm text-red-600">{saveError}</p>}
            </div>

            <div className="flex gap-3 border-t border-gray-100 px-6 py-4">
              <button type="button" onClick={() => setMode(null)} disabled={saving}
                className="flex-1 rounded-lg border border-gray-200 py-2.5 text-sm font-medium text-gray-700 hover:bg-gray-50 transition-colors">
                Cancel
              </button>
              <button type="button" onClick={() => void handleSave()} disabled={saving}
                className="flex flex-1 items-center justify-center gap-2 rounded-lg py-2.5 text-sm font-semibold text-white transition-colors disabled:opacity-50"
                style={{ backgroundColor: C.primary }}
              >
                {saving ? 'Saving…' : <><Check className="h-4 w-4" />{mode === 'create' ? 'Create' : 'Save changes'}</>}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Delete confirm dialog ───────────────────────────────────────── */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-xs rounded-2xl bg-white p-6 shadow-xl">
            <h3 className="text-base font-bold text-gray-900">Delete plan row?</h3>
            <p className="mt-2 text-sm text-gray-500">
              This removes <span className="font-semibold">{PLAN_LABEL[deleteTarget.plan] ?? deleteTarget.plan} · {CYCLE_LABEL[deleteTarget.billing_cycle] ?? deleteTarget.billing_cycle}</span> ({fmtETB(deleteTarget.price_etb)}) permanently. Users already subscribed are not affected.
            </p>
            <div className="mt-5 flex gap-3">
              <button type="button" onClick={() => setDeleteTarget(null)} disabled={deleting}
                className="flex-1 rounded-lg border border-gray-200 py-2.5 text-sm font-medium text-gray-700 hover:bg-gray-50">
                Cancel
              </button>
              <button type="button" onClick={() => void handleDelete()} disabled={deleting}
                className="flex-1 rounded-lg bg-red-600 py-2.5 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-50">
                {deleting ? 'Deleting…' : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
