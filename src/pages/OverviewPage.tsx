/**
 * OverviewPage — Home dashboard (F5 update).
 *
 * Primary daily stat cards (2×2 grid):
 *   Revenue · Net Profit · Expenses · Inventory Cost Value
 *
 * Secondary sections (product businesses only):
 *   Inventory valuation (Cost vs Retail)
 *   Receivables / Payables (Customers Owe / You Owe Suppliers)
 *
 * All calculations come from existing services:
 *   - F1 profit formula from financials.ts
 *   - F4 inventory values from financials.ts
 *   - F2 supplier outstanding from suppliers/api.ts
 *   - F3 customer outstanding from salesApi.ts (getOutstandingBalances)
 */
import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import {
  AlertTriangle,
  ArrowRight,
  BarChart2,
  CheckSquare,
  HelpCircle,
  PackageSearch,
  Receipt,
  ShoppingBag,
  ShoppingCart,
  Target,
  TrendingDown,
  TrendingUp,
  Truck,
  Users,
} from 'lucide-react'

import { Button } from '../design-system/Button'
import { Skeleton } from '../design-system/LoadingState'
import { StatusBadge } from '../design-system/StatusBadge'
import { useAuth } from '../modules/auth/AuthContext'
import { BusinessAvatar } from '../components/BusinessAvatar'
import { getFundTransfers } from '../modules/subscriptions/api'
import type { FundTransfer } from '../modules/subscriptions/types'
import { getBusinessConfig, getEffectiveType } from '../modules/auth/businessConfig'
import { type FinancialSummary, getFinancialSummary } from '../modules/overview/financials'
import { periodRange } from '../modules/overview/dateRange'
import { useProducts } from '../modules/retail/useProducts'
import { getOutstandingBalances } from '../modules/retail/salesApi'
import { getSupplierOutstanding } from '../modules/suppliers/api'
import { getIncomeForPeriod } from '../modules/income/api'
import { useAppNotifications } from '../modules/notifications/NotificationContext'
import { cacheGet, cacheSet } from '../lib/db'
import { tasksGetAll, goalsGetAll } from '../modules/personal/db'
import type { Task } from '../modules/personal/types'
import type { Goal } from '../modules/personal/types'

// ── Formatting helpers ────────────────────────────────────────────────────────

function fmtETB(n: number) {
  return `ETB ${n.toLocaleString('en-ET', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

function fmtETBCompact(n: number) {
  if (n >= 1_000_000) return `ETB ${(n / 1_000_000).toFixed(1)}M`
  if (n >= 1_000)     return `ETB ${(n / 1_000).toFixed(1)}K`
  return `ETB ${n.toFixed(0)}`
}

function fmtSaleDate(iso: string) {
  return new Date(iso).toLocaleDateString('en-ET', {
    month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit',
  })
}

// ── Sub-components ────────────────────────────────────────────────────────────

/** Primary stat card — matches existing design exactly, now 2-col grid. */
function StatCard({
  icon,
  iconBg,
  iconColor,
  label,
  value,
  hint,
  sub,
  subTone,
}: {
  icon: React.ReactNode
  iconBg: string
  iconColor: string
  label: string
  value: string
  hint?: string
  sub?: string
  subTone?: 'warning' | 'muted'
}) {
  return (
    <div className="flex flex-col rounded-xl border border-border bg-surface p-3">
      <div className="flex items-start justify-between gap-1">
        <div className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${iconBg}`}>
          <span className={iconColor}>{icon}</span>
        </div>
        {hint && (
          <div className="group relative">
            <HelpCircle className="h-3.5 w-3.5 text-muted cursor-help" aria-label={hint} />
            <div className="pointer-events-none invisible absolute right-0 top-5 z-10 w-44 rounded-lg border border-border bg-surface p-2 text-xs text-secondary shadow-lg group-hover:visible">
              {hint}
            </div>
          </div>
        )}
      </div>
      <p className="mt-2 text-[11px] font-medium uppercase tracking-wide text-secondary truncate">
        {label}
      </p>
      <p className="mt-0.5 text-lg font-bold text-figures text-text truncate">
        {value}
      </p>
      {sub && (
        <p className={`mt-0.5 text-[10px] ${subTone === 'warning' ? 'text-warning' : 'text-muted'}`}>
          {sub}
        </p>
      )}
    </div>
  )
}

/** Two-column info row for inventory valuation / receivables sections. */
function InfoRow({
  label,
  value,
  hint,
  tone,
}: {
  label: string
  value: string | null
  hint?: string
  tone?: 'default' | 'warning' | 'success'
}) {
  const valueColor =
    tone === 'warning' ? 'text-warning' :
    tone === 'success' ? 'text-success' :
    'text-text'

  return (
    <div className="flex items-center justify-between gap-2 py-2">
      <div className="flex items-center gap-1.5 min-w-0">
        <span className="text-sm text-secondary truncate">{label}</span>
        {hint && (
          <div className="group relative shrink-0">
            <HelpCircle className="h-3 w-3 text-muted cursor-help" aria-label={hint} />
            <div className="pointer-events-none invisible absolute left-0 top-5 z-10 w-44 rounded-lg border border-border bg-surface p-2 text-xs text-secondary shadow-lg group-hover:visible">
              {hint}
            </div>
          </div>
        )}
      </div>
      <span className={`shrink-0 text-sm font-semibold ${value === null ? 'text-muted' : valueColor}`}>
        {value ?? '—'}
      </span>
    </div>
  )
}

// ── Page ──────────────────────────────────────────────────────────────────────

export function OverviewPage() {
  const { t }    = useTranslation()
  const navigate = useNavigate()
  const { profile, activeBusiness, user, businesses } = useAuth()
  const effType    = getEffectiveType(profile?.type, profile?.subtype)
  const bizConfig = getBusinessConfig(effType)
  const { products } = useProducts()

  const isPersonal = effType === 'personal'

  const [summary,    setSummary]    = useState<FinancialSummary | null>(null)
  const [loadStatus, setLoadStatus] = useState<'loading' | 'loaded' | 'error'>('loading')
  const [errorMsg,   setErrorMsg]   = useState('')

  const [customerOwing,  setCustomerOwing]  = useState<number>(0)
  const [supplierOwing,  setSupplierOwing]  = useState<number>(0)
  const [personalIncome, setPersonalIncome] = useState<number>(0)

  // Personal: tasks due today + active goals
  const [todayTasks,   setTodayTasks]   = useState<Task[]>([])
  const [activeGoals,  setActiveGoals]  = useState<Goal[]>([])
  const [incomingTransfers, setIncomingTransfers] = useState<FundTransfer[]>([])

  const { notifications } = useAppNotifications()

  // Most recent daily summary notification — shown as a card on the dashboard
  const latestSummary    = notifications.find(n => n.kind === 'daily_summary')
  const lowStockNotif    = notifications.find(n => n.kind === 'low_stock'       && !n.read)
  const pendingPayNotif  = notifications.find(n => n.kind === 'pending_payment' && !n.read)

  const loadFinancials = useCallback(async () => {
    const range   = periodRange('today')
    const cacheKey = `overview_financials_${activeBusiness?.id ?? 'default'}`

    // ── Offline: serve cache immediately ──────────────────────────────────
    if (!navigator.onLine) {
      const cached = await cacheGet<{
        summary: FinancialSummary
        customerOwing: number
        supplierOwing: number
        personalIncome: number
      }>(cacheKey)
      if (cached) {
        setSummary(cached.summary)
        setCustomerOwing(cached.customerOwing)
        setSupplierOwing(cached.supplierOwing)
        if (isPersonal) setPersonalIncome(cached.personalIncome)
        setLoadStatus('loaded')
        return
      }
      // No cache at all offline — show zeros rather than spinning
      setSummary({
        paidRevenue: 0, pendingRevenue: 0, cogs: null, grossProfit: null,
        cogsIncomplete: false, totalExpenses: 0, netProfit: 0,
        inventoryCostValue: null, inventoryCostIncomplete: false,
        inventoryRetailValue: null, sales: [], expenses: [],
      })
      setLoadStatus('loaded')
      return
    }

    // ── Online: fetch from Supabase ────────────────────────────────────────
    const [summaryRes, customerRes, supplierRes, incomeRes] = await Promise.all([
      getFinancialSummary(range, activeBusiness?.id),
      getOutstandingBalances(activeBusiness?.id),
      getSupplierOutstanding(activeBusiness?.id),
      isPersonal ? getIncomeForPeriod(range.fromTs, range.toTs, activeBusiness?.id) : Promise.resolve({ data: [], error: null }),
    ])
    if (summaryRes.error) {
      // Network error while online — fall back to cache before showing error
      const cached = await cacheGet<{
        summary: FinancialSummary
        customerOwing: number
        supplierOwing: number
        personalIncome: number
      }>(cacheKey)
      if (cached) {
        setSummary(cached.summary)
        setCustomerOwing(cached.customerOwing)
        setSupplierOwing(cached.supplierOwing)
        if (isPersonal) setPersonalIncome(cached.personalIncome)
        setLoadStatus('loaded')
        return
      }
      setErrorMsg(summaryRes.error.message)
      setLoadStatus('error')
      return
    }
    const custTotal = (customerRes.data ?? []).reduce((sum, r) => sum + r.amount, 0)
    const suppTotal = (supplierRes.data ?? []).reduce((sum, r) => sum + r.amount, 0)
    const persIncome = isPersonal && incomeRes.data
      ? incomeRes.data.reduce((sum, e) => sum + e.amount, 0)
      : 0

    setSummary(summaryRes.data)
    setCustomerOwing(custTotal)
    setSupplierOwing(suppTotal)
    if (isPersonal) setPersonalIncome(persIncome)
    setLoadStatus('loaded')

    // Persist to cache for next offline visit
    void cacheSet(cacheKey, {
      summary:        summaryRes.data,
      customerOwing:  custTotal,
      supplierOwing:  suppTotal,
      personalIncome: persIncome,
    })
  }, [isPersonal, activeBusiness?.id])

  useEffect(() => { void loadFinancials() }, [loadFinancials])

  // Load personal tasks + goals (non-fatal, IndexedDB)
  useEffect(() => {
    if (!isPersonal || !user) return
    const today = (() => {
      const d = new Date()
      return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`
    })()
    tasksGetAll(user.id).then(all => {
      setTodayTasks(all.filter(t => !t.completed && t.due_date === today))
    }).catch(() => {})
    goalsGetAll(user.id).then(all => {
      setActiveGoals(all.filter(g => !g.completed))
    }).catch(() => {})
    if (isPersonal) {
      getFundTransfers(null, 10).then(({ data }) => {
        if (data) setIncomingTransfers(data.filter(t => t.status === 'completed'))
      }).catch(() => {})
    }
  }, [isPersonal, user])

  // Low-stock products
  const lowStockItems = products.filter(p =>
    p.low_stock_threshold && p.low_stock_threshold > 0 && p.stock_quantity <= p.low_stock_threshold
  )
  // Expiring products — within warning window
  const today = new Date()
  const expiringItems = products.filter(p => {
    if (!p.expiry_date) return false
    const expiry  = new Date(p.expiry_date)
    const warnDays = p.expiry_warning_days ?? 30
    const warnDate = new Date(expiry.getTime() - warnDays * 24 * 60 * 60 * 1000)
    return today >= warnDate && today <= expiry
  })
  const expiredItems = products.filter(p => {
    if (!p.expiry_date) return false
    return new Date(p.expiry_date) < today
  })

  // ── Loading ────────────────────────────────────────────────────────────────
  if (loadStatus === 'loading') {
    return (
      <div className="py-6 md:py-10 space-y-5">
        <Skeleton className="h-8 w-52" />
        <div className="grid grid-cols-2 gap-3">
          {[...Array(4)].map((_, i) => <Skeleton key={i} className="h-24 w-full rounded-xl" />)}
        </div>
        <Skeleton className="h-12 w-full rounded-xl" />
        <Skeleton className="h-28 w-full rounded-xl" />
        <Skeleton className="h-28 w-full rounded-xl" />
        <Skeleton className="h-48 w-full rounded-xl" />
      </div>
    )
  }

  // ── Error ──────────────────────────────────────────────────────────────────
  if (loadStatus === 'error') {
    return (
      <div className="py-6 md:py-10 text-center">
        <p className="text-sm text-danger">{errorMsg || t('notification.error.desc')}</p>
        <Button variant="secondary" className="mt-4" onClick={() => void loadFinancials()}>
          {t('products.retry')}
        </Button>
      </div>
    )
  }

  const s = summary!
  const isLoss = (isPersonal ? personalIncome - s.totalExpenses : s.netProfit) < 0

  // For personal accounts: revenue = income_entries total, profit = income - expenses
  const displayRevenue   = isPersonal ? personalIncome      : s.paidRevenue
  const displayNetProfit = isPersonal ? personalIncome - s.totalExpenses : s.netProfit

  // Inventory values — only shown for product businesses
  const showInventory = !bizConfig.isServiceBased
  const costValueStr   = s.inventoryCostValue !== null ? fmtETBCompact(s.inventoryCostValue) : null
  const retailValueStr = s.inventoryRetailValue !== null ? fmtETBCompact(s.inventoryRetailValue) : null

  // Show receivables/payables section only when there's something to show
  // (non-zero values, so the section doesn't clutter the dashboard for new businesses)
  const showReceivables = customerOwing > 0 || supplierOwing > 0

  return (
    <div className="py-6 md:py-10 space-y-5">

      {/* ── Header ─────────────────────────────────────────────────────────── */}
      <div>
        <h1 className="heading text-2xl">{profile?.name ?? ''}</h1>
        {isPersonal ? (
          <p className="mt-0.5 text-sm text-secondary">
            {t('home.personalSummary', {
              income: fmtETBCompact(personalIncome),
              expenses: fmtETBCompact(s.totalExpenses),
            })}
          </p>
        ) : (
          <>
            <p className="mt-0.5 text-sm text-secondary">
              {t('home.todaySummary', {
                sales: fmtETBCompact(displayRevenue),
                expenses: fmtETBCompact(s.totalExpenses),
              })}
            </p>
            {/* Closing time countdown — business only */}
            {profile?.closing_time && (() => {
              const [hh, mm] = profile.closing_time.split(':').map(Number)
              const now = new Date()
              const closing = new Date(now)
              closing.setHours(hh, mm, 0, 0)
              if (closing <= now) closing.setDate(closing.getDate() + 1)
              const diffMs = closing.getTime() - now.getTime()
              const diffH  = Math.floor(diffMs / 3_600_000)
              const diffM  = Math.floor((diffMs % 3_600_000) / 60_000)
              const label  = diffH > 0 ? `${diffH}h ${diffM}m` : `${diffM}m`
              return (
                <p className="mt-1 text-xs text-muted flex items-center gap-1">
                  <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
                  {t('home.closingIn', { time: label, closing: profile.closing_time })}
                </p>
              )
            })()}
          </>
        )}
      </div>

      {/* ── Transfer to Personal button — business only ─────────────────────── */}
      {!isPersonal && (
        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => navigate('/app/transfers')}
            className="text-xs font-medium text-primary border border-primary/30 rounded-lg px-3 py-1.5 hover:bg-primary-soft transition-colors"
          >
            {t('transfers.initiateShort')}
          </button>
        </div>
      )}

      {/* ── Stat cards ──────────────────────────────────────────────────────── */}
      <div className="grid grid-cols-2 gap-3">        {/* 1. Revenue / Income */}
        <StatCard
          icon={<TrendingUp className="h-4 w-4" aria-hidden="true" />}
          iconBg="bg-primary-soft"
          iconColor="text-primary"
          label={isPersonal ? t('home.todayIncome') : t('home.todaySales')}
          value={fmtETBCompact(displayRevenue)}
        />

        {/* 2. Expenses */}
        <StatCard
          icon={<TrendingDown className="h-4 w-4" aria-hidden="true" />}
          iconBg="bg-danger-soft"
          iconColor="text-danger"
          label={t('home.todayExpenses')}
          value={fmtETBCompact(s.totalExpenses)}
        />

        {/* Personal card 3+4: Balance + Tasks */}
        {isPersonal && (
          <>
            <StatCard
              icon={isLoss
                ? <TrendingDown className="h-4 w-4" aria-hidden="true" />
                : <TrendingUp className="h-4 w-4" aria-hidden="true" />}
              iconBg={isLoss ? 'bg-danger-soft' : 'bg-success-soft'}
              iconColor={isLoss ? 'text-danger' : 'text-success'}
              label={isLoss ? t('overview.metric.netLoss') : t('overview.metric.netProfit')}
              value={fmtETBCompact(Math.abs(displayNetProfit))}
            />
            <StatCard
              icon={<CheckSquare className="h-4 w-4" aria-hidden="true" />}
              iconBg={todayTasks.length > 0 ? 'bg-warning-soft' : 'bg-success-soft'}
              iconColor={todayTasks.length > 0 ? 'text-warning' : 'text-success'}
              label={t('personal.overview.tasksDueToday')}
              value={String(todayTasks.length)}
              hint={t('personal.overview.tasksDueTodayHint')}
            />
          </>
        )}

        {/* Business card 3: Gross Profit | Pending Revenue */}
        {!isPersonal && !bizConfig.isServiceBased ? (
          s.grossProfit !== null ? (
            <StatCard
              icon={<TrendingUp className="h-4 w-4" aria-hidden="true" />}
              iconBg={s.grossProfit < 0 ? 'bg-danger-soft' : 'bg-success-soft'}
              iconColor={s.grossProfit < 0 ? 'text-danger' : 'text-success'}
              label={t('overview.metric.grossProfit')}
              value={fmtETBCompact(s.grossProfit)}
              hint={t('home.grossProfitHint')}
              sub={s.cogsIncomplete ? t('overview.metric.partial') : undefined}
              subTone="warning"
            />
          ) : (
            <StatCard
              icon={<Receipt className="h-4 w-4" aria-hidden="true" />}
              iconBg="bg-warning-soft"
              iconColor="text-warning"
              label={t('home.pendingRevenue')}
              value={s.pendingRevenue > 0 ? fmtETBCompact(s.pendingRevenue) : t('home.noneOutstanding')}
              hint={t('home.pendingRevenueHint')}
            />
          )
        ) : null}

        {/* Business card 4: Net Profit / Net Loss */}
        {!isPersonal && (
          <StatCard
            icon={<TrendingUp className="h-4 w-4" aria-hidden="true" />}
            iconBg={isLoss ? 'bg-danger-soft' : 'bg-success-soft'}
            iconColor={isLoss ? 'text-danger' : 'text-success'}
            label={isLoss ? t('overview.metric.netLoss') : t('overview.metric.netProfit')}
            value={fmtETBCompact(Math.abs(displayNetProfit))}
            hint={t('home.netProfitHint')}
            sub={!bizConfig.isServiceBased && s.cogsIncomplete && s.grossProfit === null ? t('overview.metric.partial') : undefined}
            subTone="warning"
          />
        )}

        {/* Service card 5: Customers owe */}
        {!isPersonal && bizConfig.isServiceBased && (
          <StatCard
            icon={<Receipt className="h-4 w-4" aria-hidden="true" />}
            iconBg="bg-warning-soft"
            iconColor="text-warning"
            label={t('home.customersOwe')}
            value={customerOwing > 0 ? fmtETBCompact(customerOwing) : t('home.noneOutstanding')}
            hint={t('home.customersOweHint')}
          />
        )}
      </div>

      {/* ── Personal quick actions ───────────────────────────────────────── */}
      {isPersonal && (
        <div className="space-y-2">
          <div className="grid grid-cols-2 gap-2">
            <Button size="lg" fullWidth
              leadingIcon={<TrendingUp className="h-4 w-4" aria-hidden="true" />}
              onClick={() => navigate('/app/income')}>
              {t('home.addIncome')}
            </Button>
            <Button size="lg" fullWidth variant="secondary"
              leadingIcon={<TrendingDown className="h-4 w-4" aria-hidden="true" />}
              onClick={() => navigate('/app/expenses')}>
              {t('home.addExpense')}
            </Button>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Button size="lg" fullWidth variant="secondary"
              leadingIcon={<CheckSquare className="h-4 w-4" aria-hidden="true" />}
              onClick={() => navigate('/app/tasks')}>
              {t('personal.tasks.add')}
            </Button>
            <Button size="lg" fullWidth variant="secondary"
              leadingIcon={<Target className="h-4 w-4" aria-hidden="true" />}
              onClick={() => navigate('/app/goals')}>
              {t('personal.goals.add')}
            </Button>
          </div>
        </div>
      )}

      {/* ── Personal: today's tasks ──────────────────────────────────────── */}
      {isPersonal && (
        <div className="rounded-xl border border-border bg-surface px-4 py-3">
          <div className="flex items-center justify-between mb-3">
            <p className="text-sm font-semibold text-text">{t('personal.overview.todayTasks', { count: todayTasks.length })}</p>
            <button type="button" onClick={() => navigate('/app/tasks')}
              className="text-xs font-medium text-primary hover:underline flex items-center gap-1">
              {t('overview.viewAll')} <ArrowRight className="h-3 w-3" aria-hidden="true" />
            </button>
          </div>
          {todayTasks.length === 0 ? (
            <p className="text-sm text-muted text-center py-2">{t('personal.overview.noTasksToday')}</p>
          ) : (
            <div className="space-y-2">
              {todayTasks.slice(0, 4).map(task => (
                <div key={task.id} className="flex items-center gap-2.5">
                  <span className={`h-2 w-2 shrink-0 rounded-full ${task.priority === 'high' ? 'bg-danger' : task.priority === 'medium' ? 'bg-warning' : 'bg-muted'}`} aria-hidden="true" />
                  <span className="text-sm text-text truncate flex-1">{task.title}</span>
                  <span className="text-xs text-muted shrink-0">{t(`personal.tasks.priority.${task.priority}`)}</span>
                </div>
              ))}
              {todayTasks.length > 4 && (
                <p className="text-xs text-muted">+{todayTasks.length - 4} {t('personal.overview.more')}</p>
              )}
            </div>
          )}
        </div>
      )}

      {/* ── Personal: active goals ───────────────────────────────────────── */}
      {isPersonal && activeGoals.length > 0 && (
        <div className="rounded-xl border border-border bg-surface px-4 py-3">
          <div className="flex items-center justify-between mb-3">
            <p className="text-sm font-semibold text-text">{t('personal.overview.activeGoals', { count: activeGoals.length })}</p>
            <button type="button" onClick={() => navigate('/app/goals')}
              className="text-xs font-medium text-primary hover:underline flex items-center gap-1">
              {t('overview.viewAll')} <ArrowRight className="h-3 w-3" aria-hidden="true" />
            </button>
          </div>
          <div className="space-y-3">
            {activeGoals.slice(0, 3).map(goal => {
              const p = goal.target_value > 0 ? Math.min(100, Math.round((goal.current_value / goal.target_value) * 100)) : 0
              return (
                <div key={goal.id}>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="font-medium text-text truncate">{goal.title}</span>
                    <span className="shrink-0 ml-2 text-secondary">{p}%</span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-primary-soft">
                    <div className={`h-full rounded-full transition-all ${p >= 100 ? 'bg-success' : 'bg-primary'}`} style={{ width: `${p}%` }} />
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}

      {/* ── Connected businesses (informational) ─── */}
      {isPersonal && businesses.filter(b => b.type !== 'personal').length > 0 && (
        <div className="rounded-xl border border-border bg-surface px-4 py-3">
          <div className="flex items-center justify-between mb-3">
            <div>
              <p className="text-sm font-semibold text-text">{t('personal.overview.businessMoney')}</p>
              <p className="text-xs text-secondary mt-0.5">{t('personal.overview.businessMoneyDesc')}</p>
            </div>
            <button onClick={() => navigate('/app/transfers')} className="text-xs text-primary font-medium hover:underline">
              {t('personal.overview.transfer')}
            </button>
          </div>
          <div className="space-y-2">
            {businesses.filter(b => b.type !== 'personal').map(biz => (
              <div key={biz.id} className="flex items-center justify-between gap-3 py-2 border-t border-border first:border-t-0">
                <div className="flex items-center gap-2 min-w-0">
                  <BusinessAvatar business={biz} size="sm" />
                  <span className="text-sm text-text truncate">{biz.name}</span>
                </div>
                <button
                  type="button"
                  onClick={() => navigate('/app/transfers')}
                  className="shrink-0 text-xs font-medium text-primary border border-primary/30 rounded-lg px-2.5 py-1 hover:bg-primary-soft transition-colors"
                >
                  {t('personal.overview.receive')}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ── Personal: incoming transfers ─────────────────────────────────── */}
      {isPersonal && incomingTransfers.length > 0 && (
        <div className="rounded-xl border border-border bg-surface px-4 py-3">
          <div className="flex items-center justify-between mb-3">
            <p className="text-sm font-semibold text-text">{t('personal.overview.recentTransfers')}</p>
            <button onClick={() => navigate('/app/transfers')} className="text-xs text-primary font-medium hover:underline">
              {t('overview.viewAll')}
            </button>
          </div>
          <div className="space-y-2">
            {incomingTransfers.slice(0, 3).map(tx => (
              <div key={tx.id} className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-sm text-text truncate">{t('personal.overview.fromBusiness', { name: tx.business_name })}</p>
                  <p className="text-xs text-secondary">{tx.transfer_date}</p>
                </div>
                <span className="shrink-0 text-sm font-semibold text-success">+ETB {tx.amount.toLocaleString('en-ET')}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ── In-app notification cards (business only) ───────────────────────── */}

      {/* Daily Report card — business only, not personal */}
      {!isPersonal && latestSummary && (
        <button
          type="button"
          onClick={() => navigate('/app/daily-report')}
          className="w-full flex items-start justify-between rounded-xl border border-primary/30 bg-primary-soft px-4 py-3 text-left"
        >
          <div className="flex items-start gap-3">
            <BarChart2 className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
            <div>
              <p className="text-sm font-semibold text-primary">{latestSummary.title}</p>
              <p className="mt-0.5 text-xs text-secondary">{latestSummary.body}</p>
            </div>
          </div>
          <ArrowRight className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
        </button>
      )}

      {/* Low-stock notification */}
      {lowStockNotif && (
        <button type="button" onClick={() => navigate('/app/stock')}
          className="w-full flex items-center justify-between rounded-xl border border-warning/30 bg-warning-soft px-4 py-3 text-left">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-warning shrink-0" aria-hidden="true" />
            <div>
              <p className="text-sm font-semibold text-text">{lowStockNotif.title}</p>
              <p className="text-xs text-secondary">{lowStockNotif.body}</p>
            </div>
          </div>
          <ArrowRight className="h-4 w-4 text-warning shrink-0" aria-hidden="true" />
        </button>
      )}

      {/* Pending payment notification */}
      {pendingPayNotif && (
        <button type="button" onClick={() => navigate('/app/sales')}
          className="w-full flex items-center justify-between rounded-xl border border-warning/30 bg-warning-soft px-4 py-3 text-left">
          <div className="flex items-center gap-2">
            <Receipt className="h-4 w-4 text-warning shrink-0" aria-hidden="true" />
            <div>
              <p className="text-sm font-semibold text-text">{pendingPayNotif.title}</p>
              <p className="text-xs text-secondary">{pendingPayNotif.body}</p>
            </div>
          </div>
          <ArrowRight className="h-4 w-4 text-warning shrink-0" aria-hidden="true" />
        </button>
      )}

      {/* ── Pending payments banner ─────────────────────────────────────────── */}
      {s.pendingRevenue > 0 && (
        <button type="button" onClick={() => navigate('/app/sales')}
          className="w-full flex items-center justify-between rounded-xl border border-warning-soft bg-warning-soft px-4 py-3 text-left">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-warning shrink-0" aria-hidden="true" />
            <span className="text-sm font-medium text-text">
              {t('home.pendingBanner', { amount: fmtETB(s.pendingRevenue) })}
            </span>
          </div>
          <ArrowRight className="h-4 w-4 text-warning shrink-0" aria-hidden="true" />
        </button>
      )}

      {/* ── COGS incomplete banner — only when current products are missing cost prices ── */}
      {!isPersonal && !bizConfig.isServiceBased && s.sales.length > 0 &&
        products.some(p => !p.is_service && p.stock_quantity !== 999999 && (p.cost_price === null || p.cost_price === undefined)) && (
        <button type="button" onClick={() => navigate('/app/stock')}
          className="w-full flex items-start justify-between rounded-xl border border-warning/30 bg-warning-soft px-4 py-3 text-left">
          <div className="flex items-start gap-2">
            <AlertTriangle className="h-4 w-4 text-warning shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <p className="text-sm font-semibold text-text">{t('home.cogsMissingTitle')}</p>
              <p className="text-xs text-secondary">{t('home.cogsMissingDesc')}</p>
            </div>
          </div>
          <ArrowRight className="h-4 w-4 text-warning shrink-0 mt-0.5" aria-hidden="true" />
        </button>
      )}

      {/* ── Inventory valuation section (product businesses only) ───────────── */}
      {showInventory && (retailValueStr !== null || costValueStr !== null) && (
        <div className="rounded-xl border border-border bg-surface px-4 py-1">
          <p className="pt-3 pb-1 text-xs font-semibold uppercase tracking-wide text-secondary">
            {t('home.inventorySection')}
          </p>
          <div className="divide-y divide-border">
            <InfoRow
              label={t('home.inventoryCostValue')}
              value={costValueStr}
              hint={t('home.inventoryCostHint')}
            />
            <InfoRow
              label={t('home.inventoryRetailValue')}
              value={retailValueStr}
              hint={t('home.inventoryRetailHint')}
              tone="success"
            />
          </div>
          {s.inventoryCostIncomplete && (
            <p className="pb-2 text-[11px] text-warning">{t('home.inventoryPartial')}</p>
          )}
        </div>
      )}

      {/* ── Receivables / Payables section ──────────────────────────────────── */}
      {showReceivables && (
        <div className="rounded-xl border border-border bg-surface px-4 py-1">
          <p className="pt-3 pb-1 text-xs font-semibold uppercase tracking-wide text-secondary">
            {t('home.receivablesSection')}
          </p>
          <div className="divide-y divide-border">
            {customerOwing > 0 && (
              <button type="button" onClick={() => navigate('/app/customers')}
                className="flex w-full items-center justify-between gap-2 py-2 text-left hover:opacity-80">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="text-sm text-secondary truncate">{t('home.customersOwe')}</span>
                  <div className="group relative shrink-0">
                    <HelpCircle className="h-3 w-3 text-muted cursor-help" aria-label={t('home.customersOweHint')} />
                    <div className="pointer-events-none invisible absolute left-0 top-5 z-10 w-44 rounded-lg border border-border bg-surface p-2 text-xs text-secondary shadow-lg group-hover:visible">
                      {t('home.customersOweHint')}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="text-sm font-semibold text-warning">{fmtETBCompact(customerOwing)}</span>
                  <ArrowRight className="h-3 w-3 text-secondary" aria-hidden="true" />
                </div>
              </button>
            )}
            {supplierOwing > 0 && (
              <button type="button" onClick={() => navigate('/app/purchases')}
                className="flex w-full items-center justify-between gap-2 py-2 text-left hover:opacity-80">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="text-sm text-secondary truncate">{t('home.youOweSuppliers')}</span>
                  <div className="group relative shrink-0">
                    <HelpCircle className="h-3 w-3 text-muted cursor-help" aria-label={t('home.youOweSuppliersHint')} />
                    <div className="pointer-events-none invisible absolute left-0 top-5 z-10 w-44 rounded-lg border border-border bg-surface p-2 text-xs text-secondary shadow-lg group-hover:visible">
                      {t('home.youOweSuppliersHint')}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="text-sm font-semibold text-danger">{fmtETBCompact(supplierOwing)}</span>
                  <ArrowRight className="h-3 w-3 text-secondary" aria-hidden="true" />
                </div>
              </button>
            )}
          </div>
        </div>
      )}

      {/* ── Low-stock banner (product businesses only) ──────────────────────── */}
      {!bizConfig.isServiceBased && lowStockItems.length > 0 && (
        <button type="button" onClick={() => navigate('/app/stock')}
          className="w-full flex items-center justify-between rounded-xl border border-danger-soft bg-danger-soft px-4 py-3 text-left">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-danger shrink-0" aria-hidden="true" />
            <span className="text-sm font-medium text-text">
              {t('home.lowStockBanner', { count: lowStockItems.length })}
            </span>
          </div>
          <ArrowRight className="h-4 w-4 text-danger shrink-0" aria-hidden="true" />
        </button>
      )}

      {/* ── Expired products banner ──────────────────────────────────────────── */}
      {expiredItems.length > 0 && (
        <button type="button" onClick={() => navigate('/app/stock')}
          className="w-full flex items-start justify-between rounded-xl border border-danger bg-danger-soft px-4 py-3 text-left gap-2">
          <div className="flex items-start gap-2 min-w-0">
            <AlertTriangle className="h-4 w-4 text-danger shrink-0 mt-0.5" aria-hidden="true" />
            <div className="min-w-0">
              <p className="text-sm font-medium text-danger">
                {t('home.expiredBanner', { count: expiredItems.length })}
              </p>
              <p className="mt-0.5 text-xs text-secondary truncate">
                {expiredItems.slice(0,3).map(p => p.name).join(', ')}
                {expiredItems.length > 3 && ` +${expiredItems.length - 3} more`}
              </p>
            </div>
          </div>
          <ArrowRight className="h-4 w-4 text-danger shrink-0 mt-0.5" aria-hidden="true" />
        </button>
      )}

      {/* ── Expiring soon banner ─────────────────────────────────────────────── */}
      {expiredItems.length === 0 && expiringItems.length > 0 && (
        <button type="button" onClick={() => navigate('/app/stock')}
          className="w-full flex items-start justify-between rounded-xl border border-warning-soft bg-warning-soft px-4 py-3 text-left gap-2">
          <div className="flex items-start gap-2 min-w-0">
            <AlertTriangle className="h-4 w-4 text-warning shrink-0 mt-0.5" aria-hidden="true" />
            <div className="min-w-0">
              <p className="text-sm font-medium text-text">
                {t('home.expiringBanner', { count: expiringItems.length })}
              </p>
              <p className="mt-0.5 text-xs text-secondary truncate">
                {expiringItems.slice(0,3).map(p => p.name).join(', ')}
                {expiringItems.length > 3 && ` +${expiringItems.length - 3} more`}
              </p>
            </div>
          </div>
          <ArrowRight className="h-4 w-4 text-warning shrink-0 mt-0.5" aria-hidden="true" />
        </button>
      )}

      {/* ── Primary action — business only ──────────────────────────────────── */}
      {!isPersonal && (
        <Button fullWidth size="lg"
          leadingIcon={<ShoppingCart className="h-5 w-5" aria-hidden="true" />}
          onClick={() => navigate('/app/pos')}>
          {t(`businessTypes.newSaleLabel.${effType}`)}
        </Button>
      )}

      {/* ── Other options — business only ───────────────────────────────────── */}
      {!isPersonal && (
      <div className="space-y-2">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-secondary">{t('home.otherOptions')}</h2>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {[
            ...(!bizConfig.isServiceBased ? [
              { icon: <ShoppingBag className="h-5 w-5" aria-hidden="true" />, label: t('home.quickReceiveStock'), route: '/app/purchases' },
              { icon: <Truck className="h-5 w-5" aria-hidden="true" />, label: t('home.quickSuppliers'), route: '/app/suppliers' },
              { icon: <PackageSearch className="h-5 w-5" aria-hidden="true" />, label: t('nav.inventory'), route: '/app/inventory' },
              { icon: <Users className="h-5 w-5" aria-hidden="true" />, label: t('nav.customers'), route: '/app/customers' },
            ] : [
              { icon: <TrendingDown className="h-5 w-5" aria-hidden="true" />, label: t('nav.expenses'), route: '/app/expenses' },
              { icon: <Users className="h-5 w-5" aria-hidden="true" />, label: t('nav.clients'), route: '/app/customers' },
              { icon: <PackageSearch className="h-5 w-5" aria-hidden="true" />, label: t('nav.services'), route: '/app/products' },
              { icon: <Users className="h-5 w-5" aria-hidden="true" />, label: t('nav.staff'), route: '/app/staff' },
            ]),
          ].map(a => (
            <button key={a.route} type="button" onClick={() => navigate(a.route)}
              className="flex flex-col items-center gap-2 rounded-xl border border-border bg-surface py-4 text-center text-secondary transition-colors hover:bg-background hover:text-text">
              {a.icon}
              <span className="text-xs font-medium leading-tight">{a.label}</span>
            </button>
          ))}
        </div>
      </div>
      )}

      {/* ── Recent sales — business only ─────────────────────────────────── */}
      {!isPersonal && (
      <section>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-secondary">
            {t('overview.recentSales')}
          </h2>
          <button type="button" onClick={() => navigate('/app/sales')}
            className="flex items-center gap-1 text-xs font-medium text-primary hover:underline">
            {t('overview.viewAll')}
            <ArrowRight className="h-3 w-3" aria-hidden="true" />
          </button>
        </div>
        {s.sales.length === 0 ? (
          <div className="rounded-xl border border-border px-4 py-8 text-center">
            <p className="text-sm text-secondary">{t('overview.noSales')}</p>
            <Button variant="secondary" size="sm" className="mt-3" onClick={() => navigate('/app/pos')}>
              {t('home.newSale')}
            </Button>
          </div>
        ) : (
          <div className="divide-y divide-border rounded-xl border border-border overflow-hidden">
            {s.sales.slice(0, 5).map(sale => (
              <div key={sale.id} className="flex items-center gap-3 bg-surface px-4 py-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-text">{sale.sale_number}</p>
                  <p className="text-xs text-secondary">{fmtSaleDate(sale.sold_at)}</p>
                </div>
                <StatusBadge tone={sale.payment_status === 'paid' ? 'success' : 'warning'} dot>
                  {t(`sales.status.${sale.payment_status}`)}
                </StatusBadge>
                <span className="shrink-0 text-sm text-figures font-medium">{fmtETB(sale.total)}</span>
              </div>
            ))}
          </div>
        )}
      </section>
      )}

      {/* ── View full report — business only ─────────────────────────────────── */}
      {!isPersonal && (
      <Button
        variant="secondary"
        fullWidth
        leadingIcon={<BarChart2 className="h-4 w-4" aria-hidden="true" />}
        onClick={() => navigate('/app/reports')}>
        {t('home.viewFullReport')}
      </Button>
      )}
    </div>
  )
}
