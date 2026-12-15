import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  ArrowDownLeft, ArrowUpRight, CheckCircle2, Mail,
  MessageSquare, Pencil, Phone, Plus, Share2, ShoppingCart, Trash2, Users, Wallet,
} from 'lucide-react'
import { useDebounce } from '../lib/useDebounce'
import { DatePicker } from '../design-system/DatePicker'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'

import { Button } from '../design-system/Button'
import { Dialog } from '../design-system/Dialog'
import { EmptyState } from '../design-system/EmptyState'
import { Input } from '../design-system/Input'
import { MoneyInput } from '../design-system/MoneyInput'
import { Skeleton } from '../design-system/LoadingState'
import { useNotification } from '../design-system/Notification'
import { Select } from '../design-system/Select'
import { StatusBadge } from '../design-system/StatusBadge'
import { useAuth } from '../modules/auth/AuthContext'
import { CustomerForm } from '../modules/customers/CustomerForm'
import { createCustomer, deleteCustomer, updateCustomer } from '../modules/customers/api'
import { useCustomers } from '../modules/customers/useCustomers'
import type { Customer, CustomerInput } from '../modules/customers/types'
import { useSubscription } from '../modules/subscriptions/SubscriptionContext'
import { getBusinessConfig, getEffectiveType } from '../modules/auth/businessConfig'
import { friendlyError } from '../lib/errorMessage'
import { getOutstandingBalances, getSalesByCustomer, recordSalePayment } from '../modules/retail/salesApi'
import { Breadcrumb } from '../components/Breadcrumb'
import type { PaymentMethod, SaleWithItems } from '../modules/retail/types'

type DialogMode = 'add' | 'edit' | 'delete' | null

// ── Helpers ────────────────────────────────────────────────────────────────

function fmtETB(n: number) {
  return `ETB ${n.toLocaleString('en-ET', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}
function fmtDate(iso: string) {
  return new Date(iso).toLocaleDateString('en-ET', { month: 'short', day: 'numeric', year: 'numeric' })
}

// ── Ledger entry type (synthesised from sales + payments) ──────────────────

interface LedgerEntry {
  id:        string
  date:      string          // ISO
  label:     string
  kind:      'charge' | 'payment'
  amount:    number
  balance:   number          // running balance after this entry
  saleId:    string | null   // set for charge entries so we can record payment
  status:    SaleWithItems['payment_status'] | null
  sale:      SaleWithItems | null
}

function buildLedger(sales: SaleWithItems[]): LedgerEntry[] {
  // Build a flat chronological list of charges (sales) and payments
  type Raw = { date: string; kind: 'charge' | 'payment'; amount: number; label: string; saleId: string | null; status: SaleWithItems['payment_status'] | null; sale: SaleWithItems | null }
  const raw: Raw[] = []

  for (const s of sales) {
    raw.push({
      date:   s.sold_at,
      kind:   'charge',
      amount: s.total,
      label:  s.sale_number,
      saleId: s.id,
      status: s.payment_status,
      sale:   s,
    })
    // Payments are embedded as credits
    if ((s.amount_paid ?? 0) > 0 && s.payment_status !== 'pending') {
      raw.push({
        date:   s.sold_at,   // use sale date as approximation (payment date not on SaleWithItems)
        kind:   'payment',
        amount: s.amount_paid ?? 0,
        label:  `Payment for ${s.sale_number}`,
        saleId: null,
        status: null,
        sale:   null,
      })
    }
  }

  // Sort oldest first for running balance, then reverse for display
  raw.sort((a, b) => a.date.localeCompare(b.date))

  let balance = 0
  const entries: LedgerEntry[] = raw.map((r, i) => {
    if (r.kind === 'charge')  balance += r.amount
    if (r.kind === 'payment') balance -= r.amount
    return { ...r, id: `${r.saleId ?? 'pay'}-${i}`, balance }
  })

  return entries.reverse() // newest first for display
}

// ── Reminder text ──────────────────────────────────────────────────────────

function buildReminderText(customer: Customer, balance: number, businessName: string, phone: string | null): string {
  const lines = [
    `Dear ${customer.name},`,
    '',
    `This is a friendly reminder from ${businessName}.`,
    `You have an outstanding balance of ${fmtETB(balance)}.`,
    '',
    'Please make your payment at your earliest convenience.',
    phone ? `Contact us: ${phone}` : '',
    '',
    'Thank you! 🙏',
  ]
  return lines.filter(l => l !== undefined).join('\n')
}

// ══════════════════════════════════════════════════════════════════════════════
// CUSTOMER LEDGER DIALOG
// Shows a full debit/credit timeline with running balance + quick payment
// ══════════════════════════════════════════════════════════════════════════════

function CustomerLedger({
  customer,
  sales,
  loading,
  businessName,
  businessPhone,
  isService,
  onRecordPayment,
}: {
  customer: Customer
  sales: SaleWithItems[]
  loading: boolean
  businessName: string
  businessPhone: string | null
  isService: boolean
  onRecordPayment: (sale: SaleWithItems) => void
}) {
  const { t } = useTranslation()

  const ledger = useMemo(() => buildLedger(sales), [sales])
  const totalOwed = useMemo(
    () => sales
      .filter(s => s.payment_status === 'pending' || s.payment_status === 'partial')
      .reduce((sum, s) => sum + s.total - (s.amount_paid ?? 0), 0),
    [sales]
  )
  const totalSpent = useMemo(() => sales.reduce((sum, s) => sum + s.total, 0), [sales])

  const canShare = typeof navigator !== 'undefined' && 'share' in navigator

  async function sendReminder() {
    const text = buildReminderText(customer, totalOwed, businessName, businessPhone)
    if (canShare) {
      try { await navigator.share({ title: `Payment reminder — ${customer.name}`, text }) } catch { /* cancelled */ }
    } else {
      await navigator.clipboard.writeText(text).catch(() => {})
    }
  }

  if (loading) {
    return (
      <div className="space-y-2 py-2">
        {[1,2,3].map(i => <div key={i} className="h-12 rounded-xl bg-background animate-pulse" />)}
      </div>
    )
  }

  if (sales.length === 0) {
    return <p className="py-6 text-center text-sm text-secondary">{t('customers.noHistory')}</p>
  }

  return (
    <div className="space-y-4">

      {/* ── Summary strip ────────────────────────────────────────────── */}
      <div className="grid grid-cols-2 gap-2">
        <div className="rounded-2xl border border-border bg-surface p-3">
          <p className="text-[10px] font-bold uppercase tracking-widest text-secondary">Total spent</p>
          <p className="mt-1 text-lg font-bold tabular-nums text-text">{fmtETB(totalSpent)}</p>
          <p className="text-xs text-muted">{sales.length} transaction{sales.length !== 1 ? 's' : ''}</p>
        </div>
        <div className={`rounded-2xl border p-3 ${totalOwed > 0 ? 'border-warning/30 bg-warning-soft' : 'border-border bg-surface'}`}>
          <p className={`text-[10px] font-bold uppercase tracking-widest ${totalOwed > 0 ? 'text-warning/70' : 'text-secondary'}`}>
            {totalOwed > 0 ? 'Outstanding' : 'Balance'}
          </p>
          <p className={`mt-1 text-lg font-bold tabular-nums ${totalOwed > 0 ? 'text-warning' : 'text-success'}`}>
            {totalOwed > 0 ? fmtETB(totalOwed) : 'All clear'}
          </p>
          <p className={`text-xs ${totalOwed > 0 ? 'text-warning/70' : 'text-muted'}`}>
            {totalOwed > 0 ? 'Needs collection' : 'Fully paid'}
          </p>
        </div>
      </div>

      {/* ── Reminder button — only when there's an outstanding balance ── */}
      {totalOwed > 0 && (
        <button
          type="button"
          onClick={() => void sendReminder()}
          className="flex w-full items-center justify-center gap-2 rounded-2xl border border-primary/20 bg-primary-soft px-4 py-3 text-sm font-semibold text-primary transition-all active:scale-[0.98] hover:bg-primary/10"
        >
          {canShare
            ? <><Share2 className="h-4 w-4" aria-hidden="true" /> Send payment reminder</>
            : <><MessageSquare className="h-4 w-4" aria-hidden="true" /> Copy reminder message</>
          }
        </button>
      )}

      {/* ── Ledger timeline ──────────────────────────────────────────── */}
      <div>
        <p className="mb-2 text-[10px] font-bold uppercase tracking-widest text-secondary px-0.5">
          {isService ? t('customers.historyTitleService') : t('customers.historyTitle')}
        </p>
        <div className="rounded-2xl border border-border bg-surface divide-y divide-border overflow-hidden">
          {ledger.map(entry => (
            <div key={entry.id} className="flex items-start gap-3 px-4 py-3">

              {/* Kind icon */}
              <div className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${
                entry.kind === 'charge' ? 'bg-danger-soft' : 'bg-success-soft'
              }`}>
                {entry.kind === 'charge'
                  ? <ArrowUpRight className="h-3.5 w-3.5 text-danger" aria-hidden="true" />
                  : <ArrowDownLeft className="h-3.5 w-3.5 text-success" aria-hidden="true" />
                }
              </div>

              {/* Label + date */}
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-text truncate">{entry.label}</p>
                <p className="text-xs text-secondary">{fmtDate(entry.date)}</p>
                {entry.kind === 'charge' && entry.sale && (
                  <div className="mt-1 flex items-center gap-2">
                    <StatusBadge
                      tone={entry.status === 'paid' ? 'success' : entry.status === 'partial' ? 'warning' : 'warning'}
                      dot
                    >
                      {t(`sales.status.${entry.status}`)}
                    </StatusBadge>
                    {/* Items preview */}
                    <span className="text-xs text-muted truncate max-w-[140px]">
                      {entry.sale.sale_items.map(i => i.product_name).join(', ')}
                    </span>
                  </div>
                )}
              </div>

              {/* Amount + balance + action */}
              <div className="shrink-0 text-right">
                <p className={`text-sm font-bold tabular-nums ${
                  entry.kind === 'charge' ? 'text-danger' : 'text-success'
                }`}>
                  {entry.kind === 'charge' ? '+' : '−'}{fmtETB(entry.amount)}
                </p>
                <p className="text-[10px] text-muted tabular-nums">bal {fmtETB(entry.balance)}</p>
                {/* Record payment button on unpaid/partial charge rows */}
                {entry.kind === 'charge' && entry.sale &&
                  (entry.status === 'pending' || entry.status === 'partial') && (
                  <button
                    type="button"
                    onClick={() => entry.sale && onRecordPayment(entry.sale)}
                    className="mt-1.5 flex items-center gap-1 rounded-lg border border-border bg-background px-2 py-1 text-xs font-semibold text-secondary hover:border-primary/30 hover:text-primary transition-colors"
                  >
                    <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                    {t('sales.recordPayment')}
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

// ══════════════════════════════════════════════════════════════════════════════
// PAGE
// ══════════════════════════════════════════════════════════════════════════════

export function CustomersPage() {
  const { t }       = useTranslation()
  const navigate    = useNavigate()
  const { user, profile, activeBusiness } = useAuth()
  const isService = getBusinessConfig(getEffectiveType(profile?.type, profile?.subtype)).isServiceBased
  const { customers, status, errorMessage, reload } = useCustomers()
  const { notify } = useNotification()
  const { canAddCustomer } = useSubscription()

  const [dialogMode, setDialogMode] = useState<DialogMode>(null)
  const [selected,   setSelected]   = useState<Customer | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [search,     setSearch]     = useState('')
  const debouncedSearch = useDebounce(search, 150)

  // Ledger dialog
  const [ledgerCustomer, setLedgerCustomer] = useState<Customer | null>(null)
  const [ledgerSales,    setLedgerSales]    = useState<SaleWithItems[]>([])
  const [ledgerLoading,  setLedgerLoading]  = useState(false)

  // Record-payment dialog (opened from inside ledger)
  const [payDialogSale, setPayDialogSale] = useState<SaleWithItems | null>(null)
  const [payAmount,     setPayAmount]     = useState('')
  const [payMethod,     setPayMethod]     = useState<PaymentMethod>('cash')
  const [payDate,       setPayDate]       = useState(() => {
    const d = new Date()
    return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`
  })
  const [payNote,       setPayNote]       = useState('')
  const [paySubmitting, setPaySubmitting] = useState(false)
  const [payBalance,    setPayBalance]    = useState(0)

  async function openLedger(c: Customer) {
    setLedgerCustomer(c)
    setLedgerSales([])
    setLedgerLoading(true)
    const { data } = await getSalesByCustomer(c.id)
    setLedgerSales(data ?? [])
    setLedgerLoading(false)
  }

  function openPayDialog(sale: SaleWithItems) {
    const balance = sale.total - (sale.amount_paid ?? 0)
    setPayDialogSale(sale)
    setPayBalance(balance)
    setPayAmount(balance > 0 ? balance.toFixed(2) : '')
    setPayMethod('cash')
    const d = new Date()
    setPayDate(`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`)
    setPayNote('')
  }

  async function handleRecordPayment() {
    if (!user || !payDialogSale || !ledgerCustomer) return
    const amt = parseFloat(payAmount)
    if (isNaN(amt) || amt <= 0) {
      notify({ tone: 'danger', title: t('expenses.form.errors.invalidAmount') })
      return
    }
    if (amt > payBalance + 0.001) {
      notify({ tone: 'danger', title: t('sales.payment.overpay') })
      return
    }
    setPaySubmitting(true)
    const { error } = await recordSalePayment({
      owner_id:        user.id,
      sale_id:         payDialogSale.id,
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
    notify({ tone: 'success', title: t('sales.paymentRecorded') })
    setPayDialogSale(null)
    // Refresh ledger + outstanding in parallel
    await Promise.all([openLedger(ledgerCustomer), loadOutstanding()])
  }

  // ── Outstanding balances ("who owes me") ──────────────────────────────────
  const [outstanding,   setOutstanding]   = useState<Map<string, number>>(new Map())
  const [showOnlyOwing, setShowOnlyOwing] = useState(false)

  const loadOutstanding = useCallback(async () => {
    const { data } = await getOutstandingBalances(activeBusiness?.id)
    const map = new Map<string, number>()
    for (const row of data ?? []) map.set(row.customerId, row.amount)
    setOutstanding(map)
  }, [activeBusiness?.id])

  useEffect(() => { void loadOutstanding() }, [loadOutstanding])

  const totalOutstanding = useMemo(
    () => [...outstanding.values()].reduce((sum, n) => sum + n, 0),
    [outstanding]
  )
  const owingCount = useMemo(
    () => [...outstanding.values()].filter(n => n > 0).length,
    [outstanding]
  )
  useEffect(() => { if (owingCount === 0) setShowOnlyOwing(false) }, [owingCount])

  function openAdd()             { setSelected(null); setDialogMode('add') }
  function openEdit(c: Customer) { setSelected(c);    setDialogMode('edit') }
  function openDel(c: Customer)  { setSelected(c);    setDialogMode('delete') }
  function closeDialog()         { setDialogMode(null); setSelected(null) }

  const filtered = useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase()
    let list = customers
    if (q) list = list.filter(c =>
      c.name.toLowerCase().includes(q) ||
      (c.phone?.includes(q) ?? false)
    )
    if (showOnlyOwing) list = list.filter(c => (outstanding.get(c.id) ?? 0) > 0)
    return list
  }, [customers, debouncedSearch, showOnlyOwing, outstanding])

  async function handleAdd(input: CustomerInput) {
    if (!user) return
    setSubmitting(true)
    const { error } = await createCustomer(input, user.id, activeBusiness?.id)
    setSubmitting(false)
    if (error) { notify({ tone: 'danger', title: t('notification.error.title'), description: friendlyError(error) }); return }
    notify({ tone: 'success', title: isService ? t('customers.notifications.addedClient') : t('customers.notifications.added') })
    closeDialog(); await reload()
  }

  async function handleEdit(input: CustomerInput) {
    if (!user || !selected) return
    setSubmitting(true)
    const { error } = await updateCustomer(selected.id, input, user.id)
    setSubmitting(false)
    if (error) { notify({ tone: 'danger', title: t('notification.error.title'), description: friendlyError(error) }); return }
    notify({ tone: 'success', title: isService ? t('customers.notifications.updatedClient') : t('customers.notifications.updated') })
    closeDialog(); await reload()
  }

  async function handleDelete() {
    if (!user || !selected) return
    setSubmitting(true)
    const { error } = await deleteCustomer(selected.id, user.id)
    setSubmitting(false)
    if (error) { notify({ tone: 'danger', title: t('notification.error.title'), description: friendlyError(error) }); return }
    notify({ tone: 'success', title: isService ? t('customers.notifications.deletedClient') : t('customers.notifications.deleted') })
    closeDialog(); await reload()
  }

  // ── Loading ────────────────────────────────────────────────────────────────
  if (status === 'loading') {
    return (
      <div className="py-4 md:py-8 space-y-4">
        <div className="page-header">
          <Skeleton className="h-8 w-40" />
          <Skeleton className="h-9 w-32 rounded-xl" />
        </div>
        <div className="space-y-px rounded-2xl border border-border overflow-hidden">
          {[...Array(5)].map((_, i) => <Skeleton key={i} className="h-16 w-full rounded-none" />)}
        </div>
      </div>
    )
  }

  if (status === 'error') {
    return (
      <div className="py-4 md:py-8">
        <EmptyState icon={Users} title={t('notification.error.title')} description={errorMessage}
          action={<Button variant="secondary" onClick={() => void reload()}>{t('products.retry')}</Button>} />
      </div>
    )
  }

  const title = isService ? t('customers.titleClients') : t('customers.title')

  return (
    <>
      <div className="py-4 md:py-8 space-y-4">

        {/* Header */}
        <div className="page-header">
          <div>
            <Breadcrumb items={[{ label: title }]} />
            <h1 className="heading text-2xl md:text-3xl">{title}</h1>
            <p className="mt-1 text-sm text-secondary">
              {customers.length === 0
                ? t('customers.subtitle')
                : isService
                  ? t('customers.countClient', { count: customers.length })
                  : t('customers.count', { count: customers.length })}
            </p>
          </div>
          <Button
            size="sm"
            leadingIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
            onClick={openAdd}
            disabled={!canAddCustomer()}
            title={!canAddCustomer() ? t('subscription.customerLimitReached') : undefined}
          >
            {isService ? t('customers.addClient') : t('customers.add')}
          </Button>
        </div>

        {/* Outstanding banner */}
        {totalOutstanding > 0 && (
          <div className="rounded-2xl border border-warning/25 bg-warning-soft px-4 py-3">
            <div className="flex items-center gap-2">
              <Wallet className="h-4 w-4 text-warning shrink-0" aria-hidden="true" />
              <span className="text-sm font-bold text-text">
                {t('customers.outstanding.totalLabel')}: {fmtETB(totalOutstanding)}
              </span>
            </div>
            <p className="mt-0.5 text-xs text-secondary">
              {t('customers.outstanding.owesYou', { count: owingCount })}
            </p>
          </div>
        )}

        {/* Search + filter */}
        {customers.length > 0 && (
          <div className="space-y-2">
            <Input
              placeholder={t('contacts.searchPlaceholder')}
              value={search}
              onChange={e => setSearch(e.target.value)}
              aria-label={t('contacts.searchPlaceholder')}
            />
            {owingCount > 0 && (
              <label className="flex items-center gap-2 text-sm text-secondary select-none cursor-pointer">
                <input
                  type="checkbox"
                  checked={showOnlyOwing}
                  onChange={e => setShowOnlyOwing(e.target.checked)}
                  className="h-4 w-4 rounded border-border"
                />
                {t('customers.outstanding.filterOwed')}
              </label>
            )}
          </div>
        )}

        {/* Customer list */}
        {customers.length === 0 ? (
          <EmptyState
            icon={Users}
            title={isService ? t('customers.emptyClient.title') : t('customers.empty.title')}
            description={isService ? t('customers.emptyClient.desc') : t('customers.empty.desc')}
            action={
              <Button
                leadingIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
                onClick={openAdd}
                disabled={!canAddCustomer()}
              >
                {isService ? t('customers.addClient') : t('customers.add')}
              </Button>
            }
          />
        ) : filtered.length === 0 ? (
          <EmptyState icon={Users} title={t('contacts.noResults')} description={t('contacts.noResultsDesc')} />
        ) : (
          <div className="divide-y divide-border rounded-2xl border border-border overflow-hidden">
            {filtered.map(c => {
              const owed = outstanding.get(c.id) ?? 0
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => void openLedger(c)}
                  className="flex w-full items-center gap-3 bg-surface px-4 py-3.5 text-left transition-colors hover:bg-background"
                >
                  {/* Avatar initial */}
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary-soft text-sm font-bold text-primary">
                    {c.name.charAt(0).toUpperCase()}
                  </div>

                  {/* Info */}
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-text truncate">{c.name}</p>
                    <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0 text-xs text-secondary">
                      {c.phone && (
                        <span className="flex items-center gap-1">
                          <Phone className="h-3 w-3" aria-hidden="true" />{c.phone}
                        </span>
                      )}
                      {c.email && (
                        <span className="flex items-center gap-1">
                          <Mail className="h-3 w-3" aria-hidden="true" />{c.email}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Owed badge or action icons */}
                  <div className="shrink-0 flex items-center gap-2">
                    {owed > 0 ? (
                      <span className="rounded-xl bg-warning-soft px-2.5 py-1 text-xs font-bold text-warning tabular-nums">
                        {fmtETB(owed)}
                      </span>
                    ) : null}
                    <div className="flex items-center gap-0.5" onClick={e => e.stopPropagation()}>
                      <button
                        type="button"
                        onClick={() => navigate(`/app/pos?customer_id=${c.id}&customer_name=${encodeURIComponent(c.name)}`)}
                        aria-label={t('pos.newSaleFor', { name: c.name })}
                        title={t('pos.newSaleFor', { name: c.name })}
                        className="rounded-lg p-1.5 text-secondary hover:bg-primary-soft hover:text-primary transition-colors"
                      >
                        <ShoppingCart className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => openEdit(c)}
                        aria-label={t('contacts.actions.edit', { name: c.name })}
                        className="rounded-lg p-1.5 text-secondary hover:bg-background hover:text-text"
                      >
                        <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => openDel(c)}
                        aria-label={t('contacts.actions.delete', { name: c.name })}
                        className="rounded-lg p-1.5 text-secondary hover:bg-danger-soft hover:text-danger"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </button>
              )
            })}
          </div>
        )}
      </div>

      {/* ── Add ─────────────────────────────────────────────────────────── */}
      <Dialog
        open={dialogMode === 'add'}
        onOpenChange={o => { if (!o) closeDialog() }}
        title={isService ? t('customers.form.titleAddClient') : t('customers.form.titleAdd')}
        closeLabel={t('common.close')}
      >
        <CustomerForm mode="add" onSubmit={handleAdd} onCancel={closeDialog} submitting={submitting} />
      </Dialog>

      {/* ── Edit ────────────────────────────────────────────────────────── */}
      <Dialog
        open={dialogMode === 'edit' && selected !== null}
        onOpenChange={o => { if (!o) closeDialog() }}
        title={isService ? t('customers.form.titleEditClient') : t('customers.form.titleEdit')}
        closeLabel={t('common.close')}
      >
        {selected && (
          <CustomerForm mode="edit" initial={selected} onSubmit={handleEdit} onCancel={closeDialog} submitting={submitting} />
        )}
      </Dialog>

      {/* ── Delete ──────────────────────────────────────────────────────── */}
      <Dialog
        open={dialogMode === 'delete' && selected !== null}
        onOpenChange={o => { if (!o) closeDialog() }}
        title={t('contacts.delete.title')}
        description={t('contacts.delete.desc', { name: selected?.name ?? '' })}
        closeLabel={t('common.cancel')}
        footer={
          <>
            <Button variant="ghost" onClick={closeDialog} disabled={submitting}>{t('common.cancel')}</Button>
            <Button variant="danger" loading={submitting} onClick={() => void handleDelete()}>{t('common.delete')}</Button>
          </>
        }
      />

      {/* ── Customer ledger dialog ───────────────────────────────────────── */}
      <Dialog
        open={ledgerCustomer !== null}
        onOpenChange={o => { if (!o) setLedgerCustomer(null) }}
        title={ledgerCustomer?.name ?? ''}
        closeLabel={t('common.close')}
      >
        {ledgerCustomer && (
          <CustomerLedger
            customer={ledgerCustomer}
            sales={ledgerSales}
            loading={ledgerLoading}
            businessName={profile?.name ?? ''}
            businessPhone={activeBusiness?.phone ?? null}
            isService={isService}
            onRecordPayment={openPayDialog}
          />
        )}
      </Dialog>

      {/* ── Record payment dialog ────────────────────────────────────────── */}
      <Dialog
        open={payDialogSale !== null}
        onOpenChange={o => { if (!o && !paySubmitting) setPayDialogSale(null) }}
        title={t('sales.recordPayment')}
        closeLabel={t('common.cancel')}
        footer={
          <>
            <Button variant="ghost" onClick={() => setPayDialogSale(null)} disabled={paySubmitting}>
              {t('common.cancel')}
            </Button>
            <Button loading={paySubmitting} onClick={() => void handleRecordPayment()}>
              {t('sales.payment.submit')}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-4">
          <div className="rounded-2xl border border-border bg-background px-4 py-3 text-sm">
            <p className="text-secondary">{t('sales.balanceDue', { amount: fmtETB(payBalance) })}</p>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <MoneyInput label={t('sales.payment.amount')}
              value={payAmount} onChange={v => setPayAmount(v)} />
            <DatePicker label={t('sales.payment.date')}
              value={payDate} onChange={setPayDate} />
          </div>
          <Select
            label={t('sales.payment.method')}
            options={[
              { value: 'cash',          label: t('pos.payment.cash') },
              { value: 'telebirr',      label: t('pos.payment.telebirr') },
              { value: 'cbe_birr',      label: t('pos.payment.cbe_birr') },
              { value: 'bank_transfer', label: t('pos.payment.bank_transfer') },
            ]}
            value={payMethod}
            onChange={e => setPayMethod(e.target.value as PaymentMethod)}
          />
          <Input label={t('sales.payment.note')} value={payNote}
            onChange={e => setPayNote(e.target.value)} maxLength={1000} />
        </div>
      </Dialog>
    </>
  )
}
