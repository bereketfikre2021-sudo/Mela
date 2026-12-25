import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { CheckCircle2, CreditCard, Plus, ShoppingBag, Truck, X, ArrowRight } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '../design-system/Button'
import { DatePicker } from '../design-system/DatePicker'
import { Dialog } from '../design-system/Dialog'
import { EmptyState } from '../design-system/EmptyState'
import { Input } from '../design-system/Input'
import { MoneyInput } from '../design-system/MoneyInput'
import { Skeleton } from '../design-system/LoadingState'
import { useNotification } from '../design-system/Notification'
import { Select } from '../design-system/Select'
import { StatusBadge } from '../design-system/StatusBadge'
import { useAuth } from '../modules/auth/AuthContext'
import { friendlyError } from '../lib/errorMessage'
import {
  getPurchase,
  getSupplierPayments,
  receivePurchase,
  recordSupplierPayment,
} from '../modules/purchases/api'
import { enqueuePurchase } from '../lib/offlineQueue'
import { useSyncContext } from '../context/SyncContext'
import { usePurchases } from '../modules/purchases/usePurchases'
import { useProducts } from '../modules/retail/useProducts'
import { useSuppliers } from '../modules/suppliers/useSuppliers'
import {
  purchasePaymentStatus,
  type PurchaseLineInput,
  type PurchaseWithItems,
  type SupplierPayment,
} from '../modules/purchases/types'
import { useSubscription } from '../modules/subscriptions/SubscriptionContext'
import type { PaymentMethod } from '../modules/retail/types'

function fmtETB(n: number) {
  return `ETB ${n.toLocaleString('en-ET', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

function fmtDate(iso: string, lang = 'en') {
  const [y, m, d] = iso.slice(0, 10).split('-')
  return new Date(Number(y), Number(m) - 1, Number(d))
    .toLocaleDateString(lang === 'am' ? 'am-ET' : 'en-ET', { year: 'numeric', month: 'short', day: 'numeric' })
}

function todayISO() { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}` }

/** Purchases page — Phase 6.3 + F2. */
export function PurchasesPage() {
  const { t, i18n }    = useTranslation()
  const { user, activeBusiness } = useAuth()
  const navigate = useNavigate()
  const { isOnline, refreshCount } = useSyncContext()
  const { purchases, status, errorMessage, reload } = usePurchases()
  const { products } = useProducts()
  const { suppliers } = useSuppliers()
  const { notify } = useNotification()
  const { canAddPurchaseThisMonth } = useSubscription()

  const lang = i18n.resolvedLanguage ?? 'en'

  // ── Create dialog state ────────────────────────────────────────────────────
  const [createOpen,  setCreateOpen]  = useState(false)
  const [supplierId,  setSupplierId]  = useState('')
  const [purchDate,   setPurchDate]   = useState(todayISO())
  const [dueDate,     setDueDate]     = useState('')
  const [notes,       setNotes]       = useState('')
  const [lines,       setLines]       = useState<PurchaseLineInput[]>([
    { product_id: '', quantity: '', unit_cost: '' },
  ])
  const [submitting,  setSubmitting]  = useState(false)
  const [idempotencyKey] = useState(() => crypto.randomUUID())

  // ── Detail dialog state ────────────────────────────────────────────────────
  const [detailOpen,    setDetailOpen]    = useState(false)
  const [detailData,    setDetailData]    = useState<PurchaseWithItems | null>(null)
  const [detailLoading, setDetailLoading] = useState(false)

  // ── Payment history state ──────────────────────────────────────────────────
  const [payHistory,        setPayHistory]        = useState<SupplierPayment[]>([])
  const [payHistoryLoading, setPayHistoryLoading] = useState(false)

  // ── Record payment dialog state ────────────────────────────────────────────
  const [payOpen,       setPayOpen]       = useState(false)
  const [payAmount,     setPayAmount]     = useState('')
  const [payMethod,     setPayMethod]     = useState<PaymentMethod>('cash')
  const [payDate,       setPayDate]       = useState(todayISO())
  const [payNote,       setPayNote]       = useState('')
  const [paySubmitting, setPaySubmitting] = useState(false)
  const [payBalance,    setPayBalance]    = useState(0)
  const [payNowLoading, setPayNowLoading] = useState<string | null>(null)

  // ── Form helpers ───────────────────────────────────────────────────────────
  function addLine() {
    setLines(prev => [...prev, { product_id: '', quantity: '', unit_cost: '' }])
  }

  function removeLine(i: number) {
    setLines(prev => prev.filter((_, idx) => idx !== i))
  }

  function updateLine(i: number, field: keyof PurchaseLineInput, value: string) {
    setLines(prev => {
      const next = [...prev]
      next[i] = { ...next[i], [field]: value }
      if (field === 'product_id' && value) {
        const prod = products.find(p => p.id === value)
        if (prod?.cost_price != null) next[i].unit_cost = String(prod.cost_price)
      }
      return next
    })
  }

  function lineTotal(line: PurchaseLineInput): number {
    const q = parseFloat(line.quantity)
    const c = parseFloat(line.unit_cost)
    if (isNaN(q) || isNaN(c)) return 0
    return Math.round(q * c * 100) / 100
  }

  const grandTotal = lines.reduce((s, l) => s + lineTotal(l), 0)

  function resetForm() {
    setSupplierId('')
    setPurchDate(todayISO())
    setDueDate('')
    setNotes('')
    setLines([{ product_id: '', quantity: '', unit_cost: '' }])
  }

  function validate(): string | null {
    if (!purchDate) return t('validation.required')
    for (const l of lines) {
      if (!l.product_id) return t('purchases.form.errors.selectProduct')
      const q = parseFloat(l.quantity)
      if (isNaN(q) || q <= 0) return t('purchases.form.errors.invalidQty')
      const c = parseFloat(l.unit_cost)
      if (isNaN(c) || c < 0)  return t('purchases.form.errors.invalidCost')
    }
    const ids = lines.map(l => l.product_id)
    if (new Set(ids).size !== ids.length) return t('purchases.form.errors.duplicateProduct')
    return null
  }

  async function handleSubmit() {
    if (!user) return
    const err = validate()
    if (err) { notify({ tone: 'danger', title: err }); return }

    const payload = {
      owner_id:          user.id,
      business_id:       activeBusiness?.id,
      supplier_id:       supplierId || null,
      purchase_date:     purchDate,
      payment_due_date:  dueDate || null,
      notes:             notes.trim() || null,
      idempotency_key:   idempotencyKey,
      items: lines.map(l => ({
        product_id: l.product_id,
        quantity:   parseFloat(l.quantity),
        unit_cost:  parseFloat(l.unit_cost),
      })),
    }

    setSubmitting(true)

    if (!isOnline) {
      await enqueuePurchase(payload)
      await refreshCount()
      setSubmitting(false)
      notify({ tone: 'warning', title: t('sync.savedOffline'), description: t('sync.savedOfflineDesc') })
      setCreateOpen(false)
      resetForm()
      return
    }

    const { error } = await receivePurchase(payload)
    setSubmitting(false)

    if (error) {
      if (!navigator.onLine || error.message.toLowerCase().includes('fetch') || error.message.toLowerCase().includes('network')) {
        await enqueuePurchase(payload)
        await refreshCount()
        notify({ tone: 'warning', title: t('sync.savedOffline'), description: t('sync.savedOfflineDesc') })
        setCreateOpen(false)
        resetForm()
        return
      }
      notify({ tone: 'danger', title: t('notification.error.title'), description: friendlyError(error) })
      return
    }
    notify({ tone: 'success', title: t('purchases.notifications.received') })
    setCreateOpen(false)
    resetForm()
    await reload()
  }

  // ── View detail + load payment history ────────────────────────────────────
  async function openDetail(id: string) {
    setDetailOpen(true)
    setDetailLoading(true)
    setPayHistory([])
    const [detailRes, histRes] = await Promise.all([
      getPurchase(id),
      getSupplierPayments(id),
    ])
    setDetailLoading(false)
    if (detailRes.error) {
      notify({ tone: 'danger', title: t('notification.error.title'), description: friendlyError(detailRes.error) })
      return
    }
    setDetailData(detailRes.data)
    setPayHistory(histRes.data ?? [])
  }

  async function refreshDetailPayments() {
    if (!detailData) return
    setPayHistoryLoading(true)
    const [detailRes, histRes] = await Promise.all([
      getPurchase(detailData.id),
      getSupplierPayments(detailData.id),
    ])
    setPayHistoryLoading(false)
    if (detailRes.data) setDetailData(detailRes.data)
    setPayHistory(histRes.data ?? [])
  }

  // ── Quick Pay from list (skips detail view) ──────────────────────────────
  async function quickPay(purchaseId: string, balance: number) {
    setPayNowLoading(purchaseId)
    const [detailRes, histRes] = await Promise.all([
      getPurchase(purchaseId),
      getSupplierPayments(purchaseId),
    ])
    setPayNowLoading(null)
    if (detailRes.error) {
      notify({ tone: 'danger', title: t('notification.error.title'), description: friendlyError(detailRes.error) })
      return
    }
    setDetailData(detailRes.data)
    setPayHistory(histRes.data ?? [])
    setPayBalance(balance)
    setPayAmount(balance > 0 ? balance.toFixed(2) : '')
    setPayMethod('cash')
    setPayDate(todayISO())
    setPayNote('')
    setPayOpen(true)
  }

  // ── Record payment ────────────────────────────────────────────────────────
  function openPayDialog() {
    const balance = detailData ? detailData.total_cost - (detailData.amount_paid ?? 0) : 0
    setPayBalance(balance)
    setPayAmount(balance > 0 ? balance.toFixed(2) : '')
    setPayMethod('cash')
    setPayDate(todayISO())
    setPayNote('')
    setPayOpen(true)
  }

  async function handleRecordPayment() {
    if (!user || !detailData) return
    const amt = parseFloat(payAmount)
    if (isNaN(amt) || amt <= 0) {
      notify({ tone: 'danger', title: t('expenses.form.errors.invalidAmount') })
      return
    }
    const balance = payBalance
    if (amt > balance + 0.001) {
      notify({ tone: 'danger', title: t('purchases.payment.overpay') })
      return
    }

    setPaySubmitting(true)
    const { error } = await recordSupplierPayment({
      owner_id:        user.id,
      purchase_id:     detailData.id,
      amount:          amt,
      payment_method:  payMethod,
      payment_date:    payDate,
      note:            payNote.trim() || null,
      idempotency_key: crypto.randomUUID(),
    })
    setPaySubmitting(false)

    if (error) {
      notify({ tone: 'danger', title: t('notification.error.title'), description: friendlyError(error) })
      return
    }
    notify({ tone: 'success', title: t('purchases.payment.success') })
    setPayOpen(false)
    // refresh the detail + history + the main list so payment status badge updates
    await Promise.all([refreshDetailPayments(), reload()])
  }

  const productOptions = [
    { value: '', label: t('purchases.form.selectProduct') },
    ...products.map(p => ({ value: p.id, label: `${p.name}${p.sku ? ` (${p.sku})` : ''}` })),
  ]

  const supplierOptions = [
    { value: '', label: t('purchases.form.noSupplier') },
    ...suppliers.map(s => ({ value: s.id, label: s.name })),
  ]

  const paymentMethodOptions: { value: PaymentMethod; label: string }[] = [
    { value: 'cash',          label: t('pos.payment.cash') },
    { value: 'telebirr',      label: t('pos.payment.telebirr') },
    { value: 'cbe_birr',      label: t('pos.payment.cbe_birr') },
    { value: 'bank_transfer', label: t('pos.payment.bank_transfer') },
  ]

  if (status === 'loading') {
    return (
      <div className="py-4 md:py-8">
        <div className="page-header">
          <Skeleton className="h-8 w-40" />
          <Skeleton className="h-9 w-36 rounded-md" />
        </div>
        <div className="space-y-px rounded-xl border border-border overflow-hidden">
          {[...Array(5)].map((_, i) => <Skeleton key={i} className="h-14 w-full rounded-none" />)}
        </div>
      </div>
    )
  }

  if (status === 'error') {
    return (
      <div className="py-4 md:py-8">
        <EmptyState icon={ShoppingBag} title={t('notification.error.title')} description={errorMessage}
          action={<Button variant="secondary" onClick={() => void reload()}>{t('products.retry')}</Button>} />
      </div>
    )
  }

  return (
    <>
      {/* ── Main ─────────────────────────────────────────────────────────── */}
      <div className="py-4 md:py-8">
        <div className="page-header">
          <div>
            <h1 className="heading text-2xl md:text-3xl">{t('purchases.title')}</h1>
            <p className="mt-1 text-sm text-secondary">
              {purchases.length === 0
                ? t('purchases.subtitle')
                : t('purchases.count', { count: purchases.length })}
            </p>
            {/* Supplier management link — prominent and always visible */}
            <button type="button" onClick={() => navigate('/app/suppliers')}
              className="mt-1.5 flex items-center gap-1.5 text-xs font-medium text-secondary hover:text-primary">
              <Truck className="h-3.5 w-3.5" aria-hidden="true" />
              {t('suppliers.title')}
            </button>
          </div>
          <Button size="sm" leadingIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
            onClick={() => { resetForm(); setCreateOpen(true) }}
            disabled={!canAddPurchaseThisMonth()}
            title={!canAddPurchaseThisMonth() ? t('subscription.purchaseLimitReached') : undefined}>
            {t('purchases.receive')}
          </Button>
        </div>

        {purchases.length === 0 ? (
          <EmptyState icon={ShoppingBag} title={t('purchases.empty.title')} description={t('purchases.empty.desc')}
            action={
              <Button leadingIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
                onClick={() => { resetForm(); setCreateOpen(true) }}
                disabled={!canAddPurchaseThisMonth()}
                title={!canAddPurchaseThisMonth() ? t('subscription.purchaseLimitReached') : undefined}>
                {t('purchases.receive')}
              </Button>
            }
          />
        ) : (
          <>
            {/* Overdue banner */}
            {(() => {
              const today = todayISO()
              const overdue = purchases.filter(p =>
                p.payment_due_date &&
                p.payment_due_date < today &&
                (p.amount_paid ?? 0) < p.total_cost
              )
              if (overdue.length === 0) return null
              return (
                <div className="mb-4 rounded-2xl border border-danger/25 bg-danger-soft px-4 py-3 space-y-1">
                  <p className="text-sm font-bold text-danger">
                    {overdue.length} overdue supplier payment{overdue.length !== 1 ? 's' : ''}
                  </p>
                  <div className="space-y-1">
                    {overdue.map(p => {
                      const balance = p.total_cost - (p.amount_paid ?? 0)
                      const daysLate = Math.floor(
                        (new Date(today).getTime() - new Date(p.payment_due_date!).getTime()) / 86_400_000
                      )
                      return (
                        <div key={p.id} className="flex items-center justify-between text-xs">
                          <span className="text-text">
                            {p.supplier_name} · due {fmtDate(p.payment_due_date!, lang)}
                            <span className="ml-1 text-danger">({daysLate}d late)</span>
                          </span>
                          <span className="font-bold text-danger tabular-nums">{fmtETB(balance)}</span>
                        </div>
                      )
                    })}
                  </div>
                </div>
              )
            })()}

          <div className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-surface">
            {purchases.map(p => {
              const pStatus = purchasePaymentStatus(p.total_cost, p.amount_paid ?? 0)
              const today = todayISO()
              const isOverdue = p.payment_due_date && p.payment_due_date < today && pStatus !== 'paid'
              const balance = p.total_cost - (p.amount_paid ?? 0)
              return (
                <div key={p.id} className="flex items-start gap-3 px-4 py-3">
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold text-text truncate">
                      {p.supplier_name ?? t('purchases.col.supplier')}
                    </p>
                    <p className="mt-0.5 text-xs text-secondary">{fmtDate(p.purchase_date, lang)}</p>
                    {p.notes && <p className="mt-0.5 truncate text-xs text-muted">{p.notes}</p>}
                  </div>
                  <div className="shrink-0 text-right space-y-0.5">
                    <p className="text-sm font-bold text-figures tabular-nums">{fmtETB(p.total_cost)}</p>
                    <StatusBadge
                      tone={pStatus === 'paid' ? 'success' : pStatus === 'partial' ? 'warning' : 'neutral'}
                      dot>
                      {t(`purchases.paymentStatus.${pStatus}`)}
                    </StatusBadge>
                    {pStatus !== 'paid' && balance > 0 && (
                      <p className="text-xs font-semibold text-danger tabular-nums">
                        {t('purchases.col.balance')}: {fmtETB(balance)}
                      </p>
                    )}
                    {isOverdue && (
                      <p className="text-xs font-semibold text-danger">
                        Overdue {fmtDate(p.payment_due_date!, lang)}
                      </p>
                    )}
                    {/* Pay now — quick access without opening detail */}
                    {pStatus !== 'paid' && balance > 0 && (
                      <button
                        type="button"
                        onClick={e => { e.stopPropagation(); void quickPay(p.id, balance) }}
                        disabled={payNowLoading === p.id}
                        className="mt-1 inline-flex items-center gap-1 rounded-lg border border-primary/30 bg-primary-soft px-2 py-0.5 text-[11px] font-semibold text-primary transition-colors hover:bg-primary hover:text-white disabled:opacity-50"
                      >
                        {payNowLoading === p.id
                          ? <span className="h-3 w-3 animate-spin rounded-full border-2 border-primary border-t-transparent" />
                          : <CreditCard className="h-3 w-3" aria-hidden="true" />
                        }
                        {t('purchases.payNow', 'Pay now')}
                      </button>
                    )}
                  </div>
                  <button type="button" onClick={() => void openDetail(p.id)}
                    className="shrink-0 rounded p-1 text-secondary hover:text-primary">
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </div>
              )
            })}
          </div>
          </>
        )}
      </div>

      {/* ── Create purchase dialog ────────────────────────────────────────── */}
      <Dialog open={createOpen} onOpenChange={o => { if (!o && !submitting) setCreateOpen(false) }}
        title={t('purchases.form.title')} closeLabel={t('common.cancel')}
        footer={
          <>
            <div className="flex flex-1 items-center gap-2">
              <span className="text-sm font-semibold text-secondary">{t('purchases.form.total')}</span>
              <span className="text-figures font-semibold text-text">{fmtETB(grandTotal)}</span>
            </div>
            <Button variant="ghost" onClick={() => setCreateOpen(false)} disabled={submitting}>
              {t('common.cancel')}
            </Button>
            <Button loading={submitting} onClick={() => void handleSubmit()}>
              {t('purchases.form.submit')}
            </Button>
          </>
        }>
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Select label={t('purchases.form.supplier')} options={supplierOptions}
              value={supplierId} onChange={e => setSupplierId(e.target.value)} />
            <DatePicker label={t('purchases.form.date')}
              value={purchDate} onChange={setPurchDate} />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <DatePicker
              label="Payment due date"
              value={dueDate}
              onChange={setDueDate}
            />
            <div className="flex items-end pb-0.5">
              <p className="text-xs text-secondary leading-snug">
                Set a due date to track credit terms and get overdue alerts.
                Leave blank for cash-on-delivery.
              </p>
            </div>
          </div>

          <div>
            <p className="mb-2 text-sm font-medium text-text">{t('purchases.form.items')}</p>
            <div className="space-y-2">
              {lines.map((line, i) => (
                <div key={i} className="grid grid-cols-[1fr_80px_80px_32px] items-end gap-2">
                  <Select
                    options={productOptions}
                    value={line.product_id}
                    onChange={e => updateLine(i, 'product_id', e.target.value)}
                    aria-label={t('purchases.form.product')}
                  />
                  <Input
                    placeholder={t('purchases.form.qtyPlaceholder')}
                    inputMode="decimal"
                    value={line.quantity}
                    onChange={e => updateLine(i, 'quantity', e.target.value)}
                    aria-label={t('purchases.form.qty')}
                  />
                  <MoneyInput
                    placeholder={t('purchases.form.costPlaceholder')}
                    value={line.unit_cost}
                    onChange={v => updateLine(i, 'unit_cost', v)}
                    aria-label={t('purchases.form.unitCost')}
                  />
                  <button type="button" onClick={() => removeLine(i)} disabled={lines.length === 1}
                    className="mb-0.5 rounded p-1.5 text-secondary hover:bg-danger-soft hover:text-danger disabled:opacity-30"
                    aria-label={t('common.delete')}>
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              ))}
            </div>
            <button type="button" onClick={addLine}
              className="mt-2 flex items-center gap-1.5 text-xs font-medium text-primary hover:underline">
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              {t('purchases.form.addLine')}
            </button>
          </div>

          <div className="grid grid-cols-[1fr_80px_80px_32px] gap-2 text-xs text-secondary">
            <span>{t('purchases.form.product')}</span>
            <span>{t('purchases.form.qty')}</span>
            <span>{t('purchases.form.unitCost')}</span>
            <span />
          </div>

          <Input label={t('purchases.form.notes')} value={notes}
            onChange={e => setNotes(e.target.value)} maxLength={1000} />

        </div>
      </Dialog>

      {/* ── Detail dialog ─────────────────────────────────────────────────── */}
      <Dialog open={detailOpen} onOpenChange={o => { if (!o) { setDetailOpen(false); setDetailData(null); setPayHistory([]) } }}
        title={detailData ? `${t('purchases.detail.title')} · ${fmtDate(detailData.purchase_date, lang)}` : t('purchases.detail.title')}
        closeLabel={t('common.close')}>
        {detailLoading ? (
          <div className="space-y-2">
            {[...Array(4)].map((_, i) => <Skeleton key={i} className="h-10 w-full rounded-md" />)}
          </div>
        ) : detailData ? (
          <div className="flex flex-col gap-5">
            {/* Meta */}
            <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
              <div>
                <dt className="text-secondary">{t('purchases.col.supplier')}</dt>
                <dd className="font-medium text-text">{detailData.supplier_name}</dd>
              </div>
              <div>
                <dt className="text-secondary">{t('purchases.col.date')}</dt>
                <dd className="font-medium text-text">{fmtDate(detailData.purchase_date, lang)}</dd>
              </div>
              {detailData.notes && (
                <div className="col-span-2">
                  <dt className="text-secondary">{t('purchases.col.notes')}</dt>
                  <dd className="font-medium text-text">{detailData.notes}</dd>
                </div>
              )}
            </dl>

            {/* Items table */}
            <div className="overflow-x-auto rounded-xl border border-border bg-surface">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border bg-background">
                    <th className="px-3 py-2.5 text-left text-xs font-medium uppercase tracking-wide text-secondary">{t('purchases.detail.product')}</th>
                    <th className="px-3 py-2.5 text-right text-xs font-medium uppercase tracking-wide text-secondary">{t('purchases.detail.qty')}</th>
                    <th className="px-3 py-2.5 text-right text-xs font-medium uppercase tracking-wide text-secondary">{t('purchases.detail.unitCost')}</th>
                    <th className="px-3 py-2.5 text-right text-xs font-medium uppercase tracking-wide text-secondary">{t('purchases.detail.lineTotal')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {detailData.purchase_items.map(item => (
                    <tr key={item.id}>
                      <td className="px-3 py-2.5">{item.product_name}</td>
                      <td className="px-3 py-2.5 text-right text-figures">{item.quantity}</td>
                      <td className="px-3 py-2.5 text-right text-figures">{fmtETB(item.unit_cost)}</td>
                      <td className="px-3 py-2.5 text-right text-figures">{fmtETB(item.line_total)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="border-t border-border bg-background font-semibold">
                    <td colSpan={3} className="px-3 py-2.5 text-right text-xs uppercase tracking-wide text-secondary">
                      {t('purchases.detail.total')}
                    </td>
                    <td className="px-3 py-2.5 text-right text-figures">{fmtETB(detailData.total_cost)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>

            {/* Payment status summary */}
            {(() => {
              const amtPaid = detailData.amount_paid ?? 0
              const balance = detailData.total_cost - amtPaid
              const pStatus = purchasePaymentStatus(detailData.total_cost, amtPaid)
              return (
                <div className="rounded-xl border border-border bg-background px-4 py-3">
                  <div className="page-header">
                    <div className="flex flex-col gap-0.5">
                      <StatusBadge
                        tone={pStatus === 'paid' ? 'success' : pStatus === 'partial' ? 'warning' : 'neutral'}
                        dot>
                        {t(`purchases.paymentStatus.${pStatus}`)}
                      </StatusBadge>
                      {pStatus !== 'paid' && (
                        <p className="mt-1 text-xs text-secondary">
                          {t('purchases.payment.balanceDue', { amount: fmtETB(balance) })}
                        </p>
                      )}
                      {pStatus === 'paid' && (
                        <p className="mt-1 text-xs text-success">{t('purchases.payment.paidFull')}</p>
                      )}
                    </div>
                    {pStatus !== 'paid' && (
                      <Button size="sm"
                        leadingIcon={<CreditCard className="h-4 w-4" aria-hidden="true" />}
                        onClick={openPayDialog}>
                        {t('purchases.payment.dialogTitle')}
                      </Button>
                    )}
                  </div>
                </div>
              )
            })()}

            {/* Payment history */}
            <div>
              <h3 className="mb-2 text-sm font-semibold text-secondary uppercase tracking-wide">
                {t('purchases.payment.historyTitle')}
              </h3>
              {payHistoryLoading ? (
                <div className="space-y-1">
                  {[1,2].map(i => <Skeleton key={i} className="h-10 w-full rounded" />)}
                </div>
              ) : payHistory.length === 0 ? (
                <p className="text-sm text-secondary">{t('purchases.payment.noHistory')}</p>
              ) : (
                <div className="divide-y divide-border rounded-xl border border-border overflow-hidden">
                  {payHistory.map(pay => (
                    <div key={pay.id} className="flex items-center justify-between gap-3 bg-surface px-4 py-2.5">
                      <div>
                        <p className="text-sm font-medium text-text">{fmtDate(pay.payment_date, lang)}</p>
                        <p className="text-xs text-secondary">
                          {t(`pos.payment.${pay.payment_method}`)}
                          {pay.note ? ` · ${pay.note}` : ''}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <CheckCircle2 className="h-3.5 w-3.5 text-success" aria-hidden="true" />
                        <span className="text-sm font-semibold text-text">{fmtETB(pay.amount)}</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        ) : null}
      </Dialog>

      {/* ── Record payment dialog ────────────────────────────────────────── */}
      <Dialog open={payOpen} onOpenChange={o => { if (!o && !paySubmitting) setPayOpen(false) }}
        title={t('purchases.payment.dialogTitle')} closeLabel={t('common.cancel')}
        footer={
          <>
            <Button variant="ghost" onClick={() => setPayOpen(false)} disabled={paySubmitting}>
              {t('common.cancel')}
            </Button>
            <Button loading={paySubmitting} onClick={() => void handleRecordPayment()}>
              {t('purchases.payment.submit')}
            </Button>
          </>
        }>
        <div className="flex flex-col gap-4">
          <div className="rounded-xl border border-border bg-background px-4 py-3 text-sm">
            <p className="text-secondary">{t('purchases.payment.balanceDue', { amount: fmtETB(payBalance) })}</p>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <MoneyInput
              label={t('purchases.payment.amount')}
              value={payAmount}
              onChange={v => setPayAmount(v)}
            />
            <DatePicker
              label={t('purchases.payment.date')}
              value={payDate}
              onChange={setPayDate}
            />
          </div>

          <Select
            label={t('purchases.payment.method')}
            options={paymentMethodOptions}
            value={payMethod}
            onChange={e => setPayMethod(e.target.value as PaymentMethod)}
          />

          <Input
            label={t('purchases.payment.note')}
            value={payNote}
            onChange={e => setPayNote(e.target.value)}
            maxLength={1000}
          />
        </div>
      </Dialog>
    </>
  )
}
