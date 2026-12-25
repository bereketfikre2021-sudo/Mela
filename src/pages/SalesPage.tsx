import { useCallback, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowRight, CheckCircle2, Plus, Receipt } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '../design-system/Button'
import { DatePicker } from '../design-system/DatePicker'
import { Dialog } from '../design-system/Dialog'
import { EmptyState } from '../design-system/EmptyState'
import { Input } from '../design-system/Input'
import { MoneyInput } from '../design-system/MoneyInput'
import { Select } from '../design-system/Select'
import { Skeleton } from '../design-system/LoadingState'
import { StatusBadge } from '../design-system/StatusBadge'
import { useSales } from '../modules/retail/useSales'
import { friendlyError } from '../lib/errorMessage'
import { getSale, getSalePayments, recordSalePayment } from '../modules/retail/salesApi'
import { useNotification } from '../design-system/Notification'
import { useAuth } from '../modules/auth/AuthContext'
import type { PaymentMethod, PaymentStatus, SalePayment, SaleWithItems } from '../modules/retail/types'
import { Breadcrumb } from '../components/Breadcrumb'
import { InvoiceButton } from '../components/InvoiceButton'

type Period = 'today' | 'week' | 'month' | 'all'

function fmtPrice(n: number) {
  return `ETB ${n.toLocaleString('en-ET', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

function fmtDate(iso: string, lang = 'en') {
  return new Date(iso).toLocaleDateString(lang === 'am' ? 'am-ET' : 'en-ET', {
    year: 'numeric', month: 'short', day: 'numeric',
    hour: '2-digit', minute: '2-digit',
  })
}

function fmtShortDate(iso: string, lang = 'en') {
  return new Date(iso).toLocaleDateString(lang === 'am' ? 'am-ET' : 'en-ET', { year: 'numeric', month: 'short', day: 'numeric' })
}

function todayISO() { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}` }

function statusTone(s: PaymentStatus): 'success' | 'warning' | 'danger' | 'neutral' {
  if (s === 'paid')      return 'success'
  if (s === 'partial')   return 'warning'
  if (s === 'pending')   return 'warning'
  return 'neutral'
}

function startOf(period: Period): Date | null {
  const now = new Date()
  if (period === 'today') return new Date(now.getFullYear(), now.getMonth(), now.getDate())
  if (period === 'week')  { const d = new Date(now); d.setDate(d.getDate() - 6); d.setHours(0,0,0,0); return d }
  if (period === 'month') return new Date(now.getFullYear(), now.getMonth(), 1)
  return null
}

export function SalesPage() {
  const { t, i18n }       = useTranslation()
  const navigate    = useNavigate()
  const { user, profile, activeBusiness }    = useAuth()
  const { notify }  = useNotification()
  const { sales, status, errorMessage, reload } = useSales()
  const [period,    setPeriod]    = useState<Period>('today')
  const [selected,  setSelected]  = useState<SaleWithItems | null>(null)

  const lang = i18n.resolvedLanguage ?? 'en'

  // ── Payment history state ──────────────────────────────────────────────────
  const [payHistory,        setPayHistory]        = useState<SalePayment[]>([])
  const [payHistoryLoading, setPayHistoryLoading] = useState(false)

  // ── Record payment dialog state ────────────────────────────────────────────
  const [payOpen,       setPayOpen]       = useState(false)
  const [payAmount,     setPayAmount]     = useState('')
  const [payMethod,     setPayMethod]     = useState<PaymentMethod>('cash')
  const [payDate,       setPayDate]       = useState(todayISO())
  const [payNote,       setPayNote]       = useState('')
  const [paySubmitting, setPaySubmitting] = useState(false)
  const [payBalance,    setPayBalance]    = useState(0)

  const loadPayHistory = useCallback(async (saleId: string) => {
    setPayHistoryLoading(true)
    const { data } = await getSalePayments(saleId)
    setPayHistory(data ?? [])
    setPayHistoryLoading(false)
  }, [])

  async function openDetail(sale: SaleWithItems) {
    setSelected(sale)
    setPayHistory([])
    await loadPayHistory(sale.id)
  }

  async function refreshSelected() {
    if (!selected) return
    setPayHistoryLoading(true)
    await loadPayHistory(selected.id)
    setPayHistoryLoading(false)
  }

  // Issue 1: pre-fill with remaining balance
  function openPayDialog() {
    const balance = selected ? selected.total - (selected.amount_paid ?? 0) : 0
    setPayBalance(balance)
    setPayAmount(balance > 0 ? balance.toFixed(2) : '')
    setPayMethod('cash')
    setPayDate(todayISO())
    setPayNote('')
    setPayOpen(true)
  }

  async function handleRecordPayment() {
    if (!user || !selected) return
    const amt = parseFloat(payAmount)
    if (isNaN(amt) || amt <= 0) {
      notify({ tone: 'danger', title: t('expenses.form.errors.invalidAmount') })
      return
    }
    const balance = payBalance
    if (amt > balance + 0.001) {
      notify({ tone: 'danger', title: t('sales.payment.overpay') })
      return
    }
    setPaySubmitting(true)
    const { error } = await recordSalePayment({
      owner_id:        user.id,
      sale_id:         selected.id,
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
    setPayOpen(false)
    // Refresh payment history and reload the sale to get the updated status
    const [, freshSaleRes] = await Promise.all([
      refreshSelected(),
      getSale(selected.id),
    ])
    if (freshSaleRes.data) setSelected(freshSaleRes.data)
    void reload()
  }

  const filtered = useMemo(() => {
    const cutoff = startOf(period)
    if (!cutoff) return sales
    return sales.filter(s => new Date(s.sold_at) >= cutoff)
  }, [sales, period])

  const paymentMethodOptions: { value: PaymentMethod; label: string }[] = [
    { value: 'cash',          label: t('pos.payment.cash') },
    { value: 'telebirr',      label: t('pos.payment.telebirr') },
    { value: 'bank_transfer', label: t('pos.payment.bank_transfer') },
  ]

  const periods: { key: Period; label: string }[] = [
    { key: 'today', label: t('sales.filter.today') },
    { key: 'week',  label: t('sales.filter.week')  },
    { key: 'month', label: t('sales.filter.month') },
    { key: 'all',   label: t('sales.filter.all')   },
  ]

  if (status === 'loading') {
    return (
      <div className="py-6 md:py-10 space-y-4">
        <Skeleton className="h-8 w-40" />
        <Skeleton className="h-10 w-full rounded-lg" />
        <div className="space-y-px rounded-xl border border-border overflow-hidden">
          {[...Array(5)].map((_, i) => <Skeleton key={i} className="h-12 w-full rounded-none" />)}
        </div>
      </div>
    )
  }

  if (status === 'error') {
    return (
      <div className="py-4 md:py-8">
        <EmptyState
          icon={Receipt}
          title={t('notification.error.title')}
          description={errorMessage || t('notification.error.desc')}
          action={<Button variant="secondary" onClick={() => void reload()}>{t('products.retry')}</Button>}
        />
      </div>
    )
  }

  return (
    <>
      <div className="py-6 md:py-10 space-y-4">
        {/* Header */}
        <div className="page-header">
          <div>
            <Breadcrumb items={[{ label: t('sales.title') }]} />
            <h1 className="text-2xl font-bold text-text">{t('sales.title')}</h1>
          </div>
          <Button size="sm" leadingIcon={<Plus className="h-4 w-4" />} onClick={() => navigate('/app/pos')}>
            {t('nav.newSale')}
          </Button>
        </div>

        {/* Period filter */}
        <div className="flex gap-1 rounded-xl border border-border bg-background p-1">
          {periods.map(p => (
            <button key={p.key} type="button" onClick={() => setPeriod(p.key)}
              className={['flex-1 rounded-md py-1.5 text-sm font-medium transition-colors',
                period === p.key ? 'bg-surface text-text shadow-sm' : 'text-secondary hover:text-text'].join(' ')}>
              {p.label}
            </button>
          ))}
        </div>

        {filtered.length > 0 && (
          <p className="text-sm text-secondary">{t('sales.count', { count: filtered.length })}</p>
        )}

        {/* Issue 2: card-list layout */}
        {filtered.length === 0 ? (
          <EmptyState icon={Receipt} title={t('sales.empty.title')}
            description={period === 'today' ? t('sales.empty.todayDesc') : t('sales.empty.desc')}
            action={<Button size="sm" leadingIcon={<Plus className="h-4 w-4" />} onClick={() => navigate('/app/pos')}>{t('nav.newSale')}</Button>}
          />
        ) : (
          <div className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-surface">
            {filtered.map(sale => (
              <button key={sale.id} type="button" onClick={() => void openDetail(sale)}
                className="flex w-full items-center gap-3 px-4 py-3.5 text-left transition-colors hover:bg-background">
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold text-text">{sale.sale_number}</p>
                  <p className="text-xs text-secondary">
                    {sale.customer_name
                      ? <><span className="font-medium text-text">{sale.customer_name}</span> · </>
                      : null}
                    {fmtDate(sale.sold_at, lang)}
                  </p>
                </div>
                <div className="shrink-0 text-right">
                  <p className="text-sm font-bold text-success">{fmtPrice(sale.total)}</p>
                  <StatusBadge tone={statusTone(sale.payment_status)}>{t(`sales.status.${sale.payment_status}`)}</StatusBadge>
                </div>
                <ArrowRight className="h-4 w-4 shrink-0 text-muted" />
              </button>
            ))}
          </div>
        )}

        {/* View full report link */}
        <div className="mt-6 flex justify-end">
          <button type="button" onClick={() => navigate('/app/reports')}
            className="flex items-center gap-1.5 text-sm font-medium text-primary hover:underline">
            {t('sales.viewFullReport')} <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* ── Sale detail dialog ───────────────────────────────────────────── */}
      <Dialog open={selected !== null} onOpenChange={open => { if (!open) { setSelected(null); setPayHistory([]) } }}
        title={selected?.sale_number ?? ''} closeLabel={t('common.close')}>
        {selected && (
          <div className="flex flex-col gap-4">
            {/* Invoice action row */}
            <div className="flex items-center justify-between">
              <StatusBadge tone={statusTone(selected.payment_status)} dot>
                {t(`sales.status.${selected.payment_status}`)}
              </StatusBadge>
              <div className="flex items-center gap-2">
                {/* Request payment — pending/partial sales only */}
                {(selected.payment_status === 'pending' || selected.payment_status === 'partial') && (() => {
                  const balance = selected.total - (selected.amount_paid ?? 0)
                  const canShare = typeof navigator !== 'undefined' && 'share' in navigator
                  const phone = activeBusiness?.phone ?? profile?.phone ?? null
                  const bizName = profile?.name ?? ''
                  const msg = [
                    `Dear ${selected.customer_name ?? 'Customer'},`,
                    '',
                    `Payment request from ${bizName}.`,
                    `Amount due: ETB ${balance.toLocaleString('en-ET', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
                    `Reference: ${selected.sale_number}`,
                    phone ? `Pay to: ${phone}` : '',
                    '',
                    'Thank you!',
                  ].filter(Boolean).join('\n')

                  async function requestPayment() {
                    if (canShare) {
                      try { await navigator.share({ title: `Payment request — ${selected!.sale_number}`, text: msg }) } catch { /* cancelled */ }
                    } else {
                      await navigator.clipboard.writeText(msg).catch(() => {})
                    }
                  }

                  return (
                    <button type="button" onClick={() => void requestPayment()}
                      className="flex items-center gap-1.5 rounded-xl border border-primary/20 bg-primary-soft px-3 py-1.5 text-xs font-semibold text-primary hover:bg-primary/10 transition-colors">
                      {canShare ? '↗ Request payment' : '📋 Copy request'}
                    </button>
                  )
                })()}
                <InvoiceButton
                  sale={selected}
                  businessName={profile?.name ?? ''}
                  businessPhone={activeBusiness?.phone ?? null}
                  size="sm"
                />
              </div>
            </div>

            {/* Meta */}
            <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
              <div>
                <dt className="text-secondary">{t('sales.col.date')}</dt>
                <dd className="font-medium">{fmtDate(selected.sold_at, lang)}</dd>
              </div>
              <div>
                <dt className="text-secondary">{t('sales.col.payment')}</dt>
                <dd className="font-medium">{t(`pos.payment.${selected.payment_method}`)}</dd>
              </div>
              {selected.customer_name && (
                <div>
                  <dt className="text-secondary">{t('sales.detail.customer')}</dt>
                  <dd className="font-medium">{selected.customer_name}</dd>
                </div>
              )}
              {selected.notes && (
                <div className="col-span-2">
                  <dt className="text-secondary">{t('sales.detail.notes')}</dt>
                  <dd className="font-medium">{selected.notes}</dd>
                </div>
              )}
            </dl>

            {/* Items */}
            <div className="overflow-x-auto rounded-xl border border-border">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border bg-background">
                    <th className="px-3 py-2 text-left text-xs font-medium uppercase tracking-wide text-secondary">{t('sales.detail.product')}</th>
                    <th className="px-3 py-2 text-right text-xs font-medium uppercase tracking-wide text-secondary">{t('sales.detail.qty')}</th>
                    <th className="px-3 py-2 text-right text-xs font-medium uppercase tracking-wide text-secondary">{t('sales.detail.unitPrice')}</th>
                    <th className="px-3 py-2 text-right text-xs font-medium uppercase tracking-wide text-secondary">{t('sales.detail.lineTotal')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {selected.sale_items.map(item => (
                    <tr key={item.id}>
                      <td className="px-3 py-2">{item.product_name}</td>
                      <td className="px-3 py-2 text-right">{item.quantity}</td>
                      <td className="px-3 py-2 text-right">{fmtPrice(item.unit_price)}</td>
                      <td className="px-3 py-2 text-right">{fmtPrice(item.line_total)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="border-t border-border bg-background font-semibold">
                    <td colSpan={3} className="px-3 py-2 text-right text-secondary text-xs uppercase tracking-wide">{t('sales.detail.total')}</td>
                    <td className="px-3 py-2 text-right">{fmtPrice(selected.total)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>

            {/* Payment status panel */}
            {selected.payment_status !== 'paid' && selected.payment_status !== 'cancelled' && (() => {
              const amtPaid = selected.amount_paid ?? 0
              const balance = selected.total - amtPaid
              return (
                <div className="rounded-xl border border-border bg-background px-4 py-3">
                  <div className="page-header">
                    <div className="text-sm text-secondary space-y-0.5">
                      {amtPaid > 0 && (
                        <p>{t('sales.amountPaid', { amount: fmtPrice(amtPaid) })}</p>
                      )}
                      <p className="font-medium text-text">{t('sales.balanceDue', { amount: fmtPrice(balance) })}</p>
                    </div>
                    <Button size="sm" onClick={openPayDialog}>
                      {t('sales.recordPayment')}
                    </Button>
                  </div>
                </div>
              )
            })()}

            {/* Payment history */}
            <div>
              <h3 className="mb-2 text-sm font-semibold text-secondary uppercase tracking-wide">
                {t('sales.paymentHistory')}
              </h3>
              {payHistoryLoading ? (
                <div className="space-y-1">
                  {[1,2].map(i => <Skeleton key={i} className="h-10 w-full rounded" />)}
                </div>
              ) : payHistory.length === 0 ? (
                <p className="text-sm text-secondary">{t('sales.noPayments')}</p>
              ) : (
                <div className="divide-y divide-border rounded-xl border border-border overflow-hidden">
                  {payHistory.map(pay => (
                    <div key={pay.id} className="flex items-center justify-between gap-3 bg-surface px-4 py-2.5">
                      <div>
                        <p className="text-sm font-medium text-text">{fmtShortDate(pay.payment_date, lang)}</p>
                        <p className="text-xs text-secondary">
                          {t(`pos.payment.${pay.payment_method}`)}
                          {pay.note ? ` · ${pay.note}` : ''}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <CheckCircle2 className="h-3.5 w-3.5 text-success" aria-hidden="true" />
                        <span className="text-sm font-semibold text-text">{fmtPrice(pay.amount)}</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </Dialog>

      {/* ── Record payment dialog ────────────────────────────────────────── */}
      {/* Issue 1: submit button moved to footer prop */}
      <Dialog open={payOpen} onOpenChange={o => { if (!o && !paySubmitting) setPayOpen(false) }}
        title={t('sales.recordPayment')} closeLabel={t('common.cancel')}
        footer={
          <>
            <Button variant="ghost" onClick={() => setPayOpen(false)} disabled={paySubmitting}>
              {t('common.cancel')}
            </Button>
            <Button loading={paySubmitting} onClick={() => void handleRecordPayment()}>
              {t('sales.payment.submit')}
            </Button>
          </>
        }>
        <div className="flex flex-col gap-4">
          {/* Balance summary — captured at open time, stable during typing */}
          <div className="rounded-xl border border-border bg-background px-4 py-3 text-sm">
            <p className="text-secondary">{t('sales.balanceDue', { amount: fmtPrice(payBalance) })}</p>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <MoneyInput label={t('sales.payment.amount')}
              value={payAmount} onChange={v => setPayAmount(v)} />
            <DatePicker label={t('sales.payment.date')}
              value={payDate} onChange={setPayDate} />
          </div>

          <Select label={t('sales.payment.method')} options={paymentMethodOptions}
            value={payMethod} onChange={e => setPayMethod(e.target.value as PaymentMethod)} />

          <Input label={t('sales.payment.note')} value={payNote}
            onChange={e => setPayNote(e.target.value)} maxLength={1000} />
        </div>
      </Dialog>
    </>
  )
}
