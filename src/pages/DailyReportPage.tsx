/**
 * DailyReportPage — full detail view for a single day's activity.
 *
 * Accessed from:
 *  - The Daily Report card on the home dashboard
 *  - The notifications inbox (daily_summary kind)
 *
 * Shows: financial summary, every sale with items, every expense,
 * payment method breakdown, pending payments, and stock alerts.
 *
 * URL: /app/daily-report?date=YYYY-MM-DD  (defaults to today)
 */
import { useCallback, useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import {
  AlertTriangle,
  ArrowLeft,
  BarChart2,
  CheckCircle2,
  Clock,
  Receipt,
  TrendingDown,
  TrendingUp,
} from 'lucide-react'

import { Button }          from '../design-system/Button'
import { Skeleton }        from '../design-system/LoadingState'
import { StatusBadge }     from '../design-system/StatusBadge'
import { useAuth }         from '../modules/auth/AuthContext'
import { getBusinessConfig, getEffectiveType } from '../modules/auth/businessConfig'
import { getFinancialSummary } from '../modules/overview/financials'
import type { FinancialSummary } from '../modules/overview/financials'

// ── Helpers ───────────────────────────────────────────────────────────────────

function fmtETB(n: number) {
  return `ETB ${n.toLocaleString('en-ET', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

function localToday(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`
}

function dateLabel(dateStr: string): string {
  const [y, m, d] = dateStr.split('-')
  return new Date(Number(y), Number(m)-1, Number(d))
    .toLocaleDateString(undefined, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })
}

function fmtTime(iso: string): string {
  return new Date(iso).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })
}

function buildDayRange(dateStr: string): { fromTs: string; toTs: string; fromDate: string; toDate: string } {
  const [y, m, d] = dateStr.split('-').map(Number)
  const start = new Date(y, m-1, d, 0, 0, 0, 0)
  const offset = -start.getTimezoneOffset()
  const sign   = offset >= 0 ? '+' : '-'
  const absOff = Math.abs(offset)
  const tz     = `${sign}${String(Math.floor(absOff/60)).padStart(2,'0')}:${String(absOff%60).padStart(2,'0')}`
  return {
    fromTs:   `${dateStr}T00:00:00${tz}`,
    toTs:     `${dateStr}T23:59:59${tz}`,
    fromDate: dateStr,
    toDate:   dateStr,
  }
}

// ── Stat tile ─────────────────────────────────────────────────────────────────
function Tile({ icon, label, value, tone }: {
  icon: React.ReactNode; label: string; value: string; tone?: 'primary' | 'danger' | 'success' | 'warning'
}) {
  const bg: Record<string, string> = {
    primary: 'bg-primary text-white',
    danger:  'bg-danger-soft border border-danger/20',
    success: 'bg-success-soft border border-success/20',
    warning: 'bg-warning-soft border border-warning/20',
  }
  const textColor: Record<string, string> = {
    primary: 'text-white/70',
    danger:  'text-danger/70',
    success: 'text-success/70',
    warning: 'text-warning/70',
  }
  const valueColor: Record<string, string> = {
    primary: 'text-white',
    danger:  'text-danger',
    success: 'text-success',
    warning: 'text-warning',
  }
  const t = tone ?? 'primary'
  return (
    <div className={`rounded-2xl p-4 ${bg[t]}`}>
      <p className={`text-xs font-semibold uppercase tracking-wide ${textColor[t]}`}>{label}</p>
      <p className={`mt-1 text-2xl font-bold ${valueColor[t]}`}>{value}</p>
      <div className={`mt-2 ${textColor[t]}`}>{icon}</div>
    </div>
  )
}

// ── Page ──────────────────────────────────────────────────────────────────────

export function DailyReportPage() {
  const { t }          = useTranslation()
  const navigate       = useNavigate()
  const [params]       = useSearchParams()
  const { profile, activeBusiness } = useAuth()
  const dateStr        = params.get('date') ?? localToday()
  const bizConfig      = getBusinessConfig(getEffectiveType(profile?.type ?? 'retail', (profile as any)?.subtype ?? null))
  const isService      = bizConfig.isServiceBased

  const [data,   setData]   = useState<FinancialSummary | null>(null)
  const [status, setStatus] = useState<'loading' | 'loaded' | 'error'>('loading')
  const [errMsg, setErrMsg] = useState('')

  const load = useCallback(async () => {
    setStatus('loading')
    const range = buildDayRange(dateStr)
    const { data: d, error } = await getFinancialSummary(range, activeBusiness?.id)
    if (error) { setErrMsg(error.message); setStatus('error'); return }
    setData(d)
    setStatus('loaded')
  }, [dateStr, activeBusiness?.id])

  useEffect(() => { void load() }, [load])

  if (status === 'loading') return (
    <div className="py-6 space-y-4 max-w-2xl mx-auto px-4">
      <Skeleton className="h-8 w-48" />
      <div className="grid grid-cols-2 gap-3">
        {[...Array(4)].map((_, i) => <Skeleton key={i} className="h-24 rounded-2xl" />)}
      </div>
      {[...Array(3)].map((_, i) => <Skeleton key={i} className="h-16 rounded-xl" />)}
    </div>
  )

  if (status === 'error') return (
    <div className="py-6 max-w-2xl mx-auto px-4 text-center">
      <p className="text-sm text-danger">{errMsg}</p>
      <Button variant="secondary" className="mt-4" onClick={() => void load()}>
        {t('products.retry')}
      </Button>
    </div>
  )

  const s = data!
  const isLoss = s.netProfit < 0

  // Payment method breakdown
  const pmMap: Record<string, { count: number; total: number }> = {}
  for (const sale of s.sales) {
    const pm = sale.payment_method
    if (!pmMap[pm]) pmMap[pm] = { count: 0, total: 0 }
    pmMap[pm].count++
    pmMap[pm].total += sale.total
  }

  return (
    <div className="max-w-2xl mx-auto px-4 py-6 space-y-6">

      {/* ── Header ── */}
      <div className="flex items-start gap-3">
        <button type="button" onClick={() => navigate(-1)}
          className="mt-1 rounded-lg p-1.5 text-secondary hover:bg-background">
          <ArrowLeft className="h-5 w-5" aria-hidden="true" />
        </button>
        <div>
          <h1 className="text-xl font-bold text-text">{t('dailyReport.title')}</h1>
          <p className="mt-0.5 text-sm text-secondary flex items-center gap-1.5">
            <Clock className="h-3.5 w-3.5" aria-hidden="true" />
            {dateLabel(dateStr)}
          </p>
        </div>
      </div>

      {/* ── Key metrics ── */}
      <div className="grid grid-cols-2 gap-3">
        <Tile
          icon={<TrendingUp className="h-4 w-4" aria-hidden="true" />}
          label={isService ? t('reports.metric.serviceRevenue') : t('overview.metric.revenue')}
          value={fmtETB(s.paidRevenue)}
          tone="primary"
        />
        <Tile
          icon={<TrendingDown className="h-4 w-4" aria-hidden="true" />}
          label={t('overview.metric.expenses')}
          value={fmtETB(s.totalExpenses)}
          tone="danger"
        />
        {s.grossProfit !== null && (
          <Tile
            icon={<BarChart2 className="h-4 w-4" aria-hidden="true" />}
            label={t('overview.metric.grossProfit')}
            value={fmtETB(s.grossProfit)}
            tone={s.grossProfit < 0 ? 'danger' : 'success'}
          />
        )}
        <Tile
          icon={<CheckCircle2 className="h-4 w-4" aria-hidden="true" />}
          label={t('overview.metric.netProfit')}
          value={fmtETB(s.netProfit)}
          tone={isLoss ? 'danger' : 'success'}
        />
      </div>

      {/* ── Pending payments banner ── */}
      {s.pendingRevenue > 0 && (
        <div className="flex items-center gap-3 rounded-xl border border-warning/30 bg-warning-soft px-4 py-3">
          <AlertTriangle className="h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
          <div>
            <p className="text-sm font-semibold text-text">{t('dailyReport.pendingPayments')}</p>
            <p className="text-xs text-secondary">{fmtETB(s.pendingRevenue)} {t('dailyReport.pendingDesc')}</p>
          </div>
        </div>
      )}

      {/* ── Payment method breakdown ── */}
      {Object.keys(pmMap).length > 0 && (
        <section>
          <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-secondary">
            {t('dailyReport.byPaymentMethod')}
          </h2>
          <div className="divide-y divide-border rounded-xl border border-border bg-surface">
            {Object.entries(pmMap).map(([method, info]) => (
              <div key={method} className="flex items-center justify-between gap-4 px-4 py-3">
                <div>
                  <p className="text-sm font-medium text-text">{t(`pos.payment.${method}`, method)}</p>
                  <p className="text-xs text-secondary">{info.count} {t('dailyReport.transactions')}</p>
                </div>
                <span className="text-sm font-semibold text-figures">{fmtETB(info.total)}</span>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* ── Sales list ── */}
      <section>
        <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-secondary">
          {t('dailyReport.sales')} ({s.sales.length})
        </h2>
        {s.sales.length === 0 ? (
          <div className="rounded-xl border border-border px-4 py-8 text-center">
            <p className="text-sm text-secondary">{t('dailyReport.noSales')}</p>
          </div>
        ) : (
          <div className="space-y-2">
            {s.sales.map(sale => (
              <div key={sale.id} className="rounded-xl border border-border bg-surface px-4 py-3">
                {/* Sale header */}
                <div className="flex items-center justify-between gap-3 mb-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <Receipt className="h-4 w-4 shrink-0 text-secondary" aria-hidden="true" />
                    <span className="text-sm font-semibold text-text truncate">{sale.sale_number}</span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <StatusBadge tone={sale.payment_status === 'paid' ? 'success' : 'warning'} dot>
                      {t(`sales.status.${sale.payment_status}`)}
                    </StatusBadge>
                    <span className="text-sm font-bold text-figures">{fmtETB(sale.total)}</span>
                  </div>
                </div>
                {/* Sale meta */}
                <div className="flex flex-wrap gap-x-4 gap-y-0.5 text-xs text-secondary mb-2">
                  <span>{fmtTime(sale.sold_at)}</span>
                  <span>{t(`pos.payment.${sale.payment_method}`, sale.payment_method)}</span>
                  {sale.customer_name && <span>{sale.customer_name}</span>}
                </div>
                {/* Line items */}
                {sale.sale_items.length > 0 && (
                  <div className="space-y-1 border-t border-border pt-2">
                    {sale.sale_items.map(item => (
                      <div key={item.id} className="flex justify-between text-xs">
                        <span className="text-text">{item.product_name} × {item.quantity}</span>
                        <span className="text-figures text-secondary">{fmtETB(item.line_total)}</span>
                      </div>
                    ))}
                  </div>
                )}
                {sale.notes && (
                  <p className="mt-1.5 text-xs text-muted italic">{sale.notes}</p>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* ── Expenses list ── */}
      {s.expenses.length > 0 && (
        <section>
          <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-secondary">
            {t('dailyReport.expenses')} ({s.expenses.length})
          </h2>
          <div className="divide-y divide-border rounded-xl border border-border bg-surface">
            {s.expenses.map(exp => (
              <div key={exp.id} className="flex items-center justify-between gap-4 px-4 py-3">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-text truncate">{exp.title}</p>
                  <p className="text-xs text-secondary">{t(`expenses.categories.${exp.category}`)}</p>
                </div>
                <span className="shrink-0 text-sm font-semibold text-danger">{fmtETB(exp.amount)}</span>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* ── View full reports ── */}
      <Button variant="secondary" fullWidth
        leadingIcon={<BarChart2 className="h-4 w-4" aria-hidden="true" />}
        onClick={() => navigate('/app/reports')}>
        {t('home.viewFullReport')}
      </Button>
    </div>
  )
}
