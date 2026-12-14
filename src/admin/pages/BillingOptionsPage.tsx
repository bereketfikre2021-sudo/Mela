/**
 * BillingOptionsPage — admin view of account_billing_options.
 *
 * Shows Standard / Pro / Premium × Monthly / Quarterly / Biannual / Yearly
 * in a clean grid. Admins can edit price, badge text, and active/featured flags.
 */
import { useEffect, useState } from 'react'
import { Check, Pencil, Star, X } from 'lucide-react'
import {
  getAccountBillingOptions,
  updateAccountBillingOption,
  type AccountBillingOptionAdmin,
} from '../lib/api'

function fmtETB(n: number) {
  return `ETB ${n.toLocaleString('en-ET', { minimumFractionDigits: 2 })}`
}

const PLAN_LABEL: Record<string, string> = {
  standard: 'Standard',
  pro:      'Pro',
  premium:  'Premium',
}

const PLAN_COLOR: Record<string, string> = {
  standard: 'bg-gray-100 text-gray-700',
  pro:      'bg-blue-100 text-blue-700',
  premium:  'bg-yellow-100 text-yellow-700',
}

const CYCLE_LABEL: Record<string, string> = {
  monthly:  'Monthly',
  quarterly:'3 Months',
  biannual: '6 Months',
  yearly:   'Yearly',
}

const CYCLE_MONTHS: Record<string, number> = {
  monthly: 1, quarterly: 3, biannual: 6, yearly: 12,
}

const PLANS  = ['standard', 'pro', 'premium'] as const
const CYCLES = ['monthly', 'quarterly', 'biannual', 'yearly'] as const

const INPUT = 'w-full rounded-lg border border-gray-200 px-3 py-2 text-sm text-gray-900 outline-none focus:border-gray-400 transition-colors'

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-gray-500">{label}</label>
      {children}
    </div>
  )
}

export function BillingOptionsPage() {
  const [options,    setOptions]    = useState<AccountBillingOptionAdmin[]>([])
  const [loading,    setLoading]    = useState(true)
  const [error,      setError]      = useState('')
  const [editTarget, setEditTarget] = useState<AccountBillingOptionAdmin | null>(null)
  const [editForm,   setEditForm]   = useState({ price_etb: 0, badge_text: '' })
  const [saving,     setSaving]     = useState(false)
  const [saveError,  setSaveError]  = useState('')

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
    const months   = CYCLE_MONTHS[opt.billing_cycle] ?? 1
    if (months <= 1) return 0
    const monthly  = getOption(opt.plan, 'monthly')?.price_etb ?? 0
    if (!monthly)  return 0
    const full     = monthly * months
    return Math.round(((full - opt.price_etb) / full) * 100)
  }

  async function handleToggleActive(opt: AccountBillingOptionAdmin) {
    const { error } = await updateAccountBillingOption(opt.id, { is_active: !opt.is_active })
    if (error) {
      setError(`Toggle failed: ${error.message}`)
    }
    void load()
  }

  async function handleToggleFeatured(opt: AccountBillingOptionAdmin) {
    // Only one per plan can be featured — unfeature others in same plan
    const samePlan = options.filter(o => o.plan === opt.plan)
    const results = await Promise.all(
      samePlan.map(o =>
        updateAccountBillingOption(o.id, { is_featured: o.id === opt.id ? !opt.is_featured : false })
      )
    )
    const failed = results.find(r => r.error)
    if (failed?.error) setError(`Featured update failed: ${failed.error.message}`)
    void load()
  }

  function openEdit(opt: AccountBillingOptionAdmin) {
    setEditTarget(opt)
    setEditForm({ price_etb: opt.price_etb, badge_text: opt.badge_text ?? '' })
    setSaveError('')
  }

  async function handleSave() {
    if (!editTarget) return
    if (editForm.price_etb <= 0) { setSaveError('Price must be greater than 0.'); return }
    setSaving(true); setSaveError('')
    const { error } = await updateAccountBillingOption(editTarget.id, {
      price_etb:  editForm.price_etb,
      badge_text: editForm.badge_text.trim() || null,
    })
    setSaving(false)
    if (error) { setSaveError(error.message); return }
    setEditTarget(null)
    void load()
  }

  if (loading) {
    return <div className="py-12 text-center text-sm text-gray-400">Loading plans…</div>
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-xl font-bold text-gray-900">Subscription Plans & Pricing</h1>
        <p className="mt-0.5 text-sm text-gray-500">
          Edit prices and labels for Standard, Pro, and Premium across all billing cycles.
        </p>
      </div>

      {error && (
        <div className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>
      )}

      {/* Plan × Cycle grid */}
      {PLANS.map(plan => (
        <div key={plan} className="overflow-hidden rounded-xl border border-gray-200 bg-white">
          {/* Plan header */}
          <div className="flex items-center gap-3 border-b border-gray-100 bg-gray-50 px-5 py-3">
            <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${PLAN_COLOR[plan]}`}>
              {PLAN_LABEL[plan]}
            </span>
            <span className="text-sm text-gray-500">
              {plan === 'standard' ? 'Personal + 1 business' : plan === 'pro' ? 'Personal + 2 businesses' : 'Personal + 3 businesses'}
            </span>
          </div>

          {/* Cycles — card list on mobile, table on desktop */}

          {/* Mobile cards */}
          <div className="divide-y divide-gray-100 sm:hidden">
            {CYCLES.map(cycle => {
              const opt = getOption(plan, cycle)
              if (!opt) return null
              const savings = savingsPct(opt)
              return (
                <div key={cycle} className={`flex items-center justify-between gap-3 px-4 py-3 ${!opt.is_active ? 'opacity-40' : ''}`}>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-gray-900">{CYCLE_LABEL[cycle]}</p>
                    <p className="mt-0.5 text-sm font-bold text-gray-800">{fmtETB(opt.price_etb)}</p>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5">
                      <span className="text-xs text-gray-400">ETB {monthlyRate(opt)}/mo</span>
                      {savings > 0 && (
                        <span className="rounded-full bg-green-100 px-2 py-0.5 text-[10px] font-semibold text-green-700">Save {savings}%</span>
                      )}
                      {opt.badge_text && (
                        <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[10px] text-blue-600">{opt.badge_text}</span>
                      )}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <button type="button" onClick={() => void handleToggleFeatured(opt)}
                      className={`rounded-full p-1.5 ${opt.is_featured ? 'text-yellow-500' : 'text-gray-300'}`}>
                      <Star className="h-4 w-4" fill={opt.is_featured ? 'currentColor' : 'none'} />
                    </button>
                    <button type="button" onClick={() => void handleToggleActive(opt)}
                      className={`rounded-full px-2.5 py-1 text-[10px] font-semibold ${opt.is_active ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-500'}`}>
                      {opt.is_active ? 'Active' : 'Off'}
                    </button>
                    <button type="button" onClick={() => openEdit(opt)}
                      className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-100">
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              )
            })}
          </div>

          {/* Desktop table */}
          <table className="hidden min-w-full divide-y divide-gray-100 text-sm sm:table">
            <thead className="bg-gray-50/50">
              <tr>
                {['Cycle', 'Price (ETB)', '/month', 'Savings', 'Badge', 'Featured', 'Active', ''].map(h => (
                  <th key={h} className="whitespace-nowrap px-4 py-2.5 text-left text-xs font-semibold uppercase tracking-wide text-gray-400">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {CYCLES.map(cycle => {
                const opt = getOption(plan, cycle)
                if (!opt) {
                  return (
                    <tr key={cycle}>
                      <td className="px-4 py-3 text-gray-400 text-xs">{CYCLE_LABEL[cycle]}</td>
                      <td colSpan={7} className="px-4 py-3 text-xs text-gray-300 italic">Not configured</td>
                    </tr>
                  )
                }
                const savings = savingsPct(opt)
                return (
                  <tr key={cycle} className={!opt.is_active ? 'opacity-40' : ''}>
                    <td className="whitespace-nowrap px-4 py-3 font-medium text-gray-900">{CYCLE_LABEL[cycle]}</td>
                    <td className="whitespace-nowrap px-4 py-3 font-bold text-gray-900">{fmtETB(opt.price_etb)}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-xs text-gray-500">ETB {monthlyRate(opt)}</td>
                    <td className="px-4 py-3">
                      {savings > 0
                        ? <span className="whitespace-nowrap rounded-full bg-green-100 px-2 py-0.5 text-xs font-medium text-green-700">Save {savings}%</span>
                        : <span className="text-gray-300">—</span>}
                    </td>
                    <td className="px-4 py-3 text-xs text-gray-500">
                      {opt.badge_text
                        ? <span className="rounded-full bg-blue-50 px-2 py-0.5 text-xs text-blue-600">{opt.badge_text}</span>
                        : <span className="text-gray-300">—</span>}
                    </td>
                    <td className="px-4 py-3 text-center">
                      <button type="button" onClick={() => void handleToggleFeatured(opt)}
                        title={opt.is_featured ? 'Remove featured' : 'Set as featured'}
                        className={`rounded-full p-1 transition-colors ${opt.is_featured ? 'text-yellow-500' : 'text-gray-300 hover:text-yellow-400'}`}>
                        <Star className="h-4 w-4" fill={opt.is_featured ? 'currentColor' : 'none'} />
                      </button>
                    </td>
                    <td className="px-4 py-3">
                      <button type="button" onClick={() => void handleToggleActive(opt)}
                        className={`whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold transition-colors ${
                          opt.is_active ? 'bg-green-100 text-green-700 hover:bg-green-200' : 'bg-gray-100 text-gray-500 hover:bg-gray-200'
                        }`}>
                        {opt.is_active ? 'Active' : 'Inactive'}
                      </button>
                    </td>
                    <td className="px-4 py-3">
                      <button type="button" onClick={() => openEdit(opt)}
                        className="rounded p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-700 transition-colors">
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      ))}

      {/* Edit modal */}
      {editTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
          <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-xl">
            <div className="mb-5 flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold text-gray-900">
                  Edit {PLAN_LABEL[editTarget.plan]} · {CYCLE_LABEL[editTarget.billing_cycle]}
                </h2>
                <p className="text-xs text-gray-500 mt-0.5">Changes apply to new purchases immediately.</p>
              </div>
              <button type="button" onClick={() => setEditTarget(null)}
                className="rounded-lg p-1 text-gray-400 hover:text-gray-700">
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-4">
              <Field label="Price (ETB)">
                <input className={INPUT} type="number" min={1} step="1" value={editForm.price_etb}
                  onChange={e => setEditForm(f => ({ ...f, price_etb: parseFloat(e.target.value) || 0 }))} />
              </Field>

              <Field label="Badge text (optional)">
                <input className={INPUT} value={editForm.badge_text}
                  onChange={e => setEditForm(f => ({ ...f, badge_text: e.target.value }))}
                  placeholder="e.g. Best value, Save 17%" />
              </Field>

              {/* Price preview */}
              {editForm.price_etb > 0 && (() => {
                const months    = CYCLE_MONTHS[editTarget.billing_cycle] ?? 1
                const perMonth  = Math.round(editForm.price_etb / months)
                const monthly   = getOption(editTarget.plan, 'monthly')?.price_etb ?? 0
                const full      = monthly * months
                const savings   = monthly && months > 1 ? Math.round(((full - editForm.price_etb) / full) * 100) : 0
                return (
                  <div className="rounded-lg bg-gray-50 px-4 py-3 text-sm text-gray-600">
                    <span className="font-medium">Preview: </span>
                    ETB {perMonth}/month effective
                    {savings > 0 && <span className="ml-1 text-green-600 font-medium">· saves {savings}%</span>}
                  </div>
                )
              })()}

              {saveError && <p className="text-sm text-red-600">{saveError}</p>}
            </div>

            <div className="mt-6 flex gap-3">
              <button type="button" onClick={() => setEditTarget(null)} disabled={saving}
                className="flex-1 rounded-lg border border-gray-200 py-2.5 text-sm font-medium text-gray-700 hover:bg-gray-50 transition-colors">
                Cancel
              </button>
              <button type="button" onClick={() => void handleSave()} disabled={saving}
                className="flex flex-1 items-center justify-center gap-2 rounded-lg py-2.5 text-sm font-semibold text-white transition-colors disabled:opacity-50"
                style={{ backgroundColor: '#123D35' }}>
                {saving ? 'Saving…' : <><Check className="h-4 w-4" /> Save changes</>}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
