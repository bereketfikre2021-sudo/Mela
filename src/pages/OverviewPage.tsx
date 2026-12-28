/**
 * OverviewPage — the daybook home screen.
 *
 * Composition (business + personal share one structure):
 *   1. Headline  — business/person name, closing countdown, and ONE hero
 *                 figure: today's net result, set large with tabular figures.
 *                 A single glance line (sales/income · expenses) sits beneath
 *                 it, so revenue and expenses never need duplicate tiles.
 *   2. Actions   — exactly one primary action (record the day's trade) and
 *                 one secondary (record an expense). No other CTAs compete.
 *   3. Attention — every alert consolidated into one severity-ordered stack
 *                 with a single banner geometry (danger > warning > info).
 *   4. Ledger    — money facts as labelled rows in flat panels: money in/out,
 *                 inventory value, personal tasks/goals, business transfers.
 *   5. Activity  — recent sales for the day.
 *
 * All financial figures come from modules/overview/financials.ts and the page's
 * existing hooks/handlers — unchanged. Presentational primitives live in
 * modules/overview/OverviewUi.tsx.
 */
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import {
  AlertTriangle,
  ArrowRightLeft,
  BarChart2,
  Briefcase,
  Building2,
  CheckSquare,
  ChevronDown,
  Clock,
  Coins,
  Gift,
  Home,
  Receipt,
  ShoppingBag,
  ShoppingCart,
  Target,
  TrendingUp,
  Truck,
  UserCog,
  Users,
  Wallet,
} from 'lucide-react'

import { Button } from '../design-system/Button'
import { Dialog } from '../design-system/Dialog'
import { Input } from '../design-system/Input'
import { Select } from '../design-system/Select'
import { Skeleton } from '../design-system/LoadingState'
import { StatusBadge } from '../design-system/StatusBadge'
import { useNotification } from '../design-system/Notification'
import { useAuth } from '../modules/auth/AuthContext'
import { BusinessAvatar } from '../components/BusinessAvatar'
import { getFundTransfers } from '../modules/subscriptions/api'
import type { FundTransfer } from '../modules/subscriptions/types'
import { getBusinessConfig, getEffectiveType } from '../modules/auth/businessConfig'
import { type FinancialSummary, getFinancialSummary } from '../modules/overview/financials'
import { periodRange } from '../modules/overview/dateRange'
import {
  AttentionBanner,
  HeaderLink,
  LedgerPanel,
  Panel,
  PanelHeader,
  SectionLabel,
  ShortcutButton,
} from '../modules/overview/OverviewUi'
import { useProducts } from '../modules/retail/useProducts'
import { SERVICE_STOCK_SENTINEL } from '../modules/retail/types'
import { getOutstandingBalances } from '../modules/retail/salesApi'
import { getSupplierOutstanding } from '../modules/suppliers/api'
import { getIncomeForPeriod } from '../modules/income/api'
import { createIncomeEntry } from '../modules/income/api'
import { INCOME_SOURCES, type IncomeSource } from '../modules/income/types'
import { createExpense } from '../modules/expenses/api'
import { QuickExpenseForm } from '../modules/expenses/QuickExpenseForm'
import { useAppNotifications } from '../modules/notifications/NotificationContext'
import { cacheGet, cacheSet } from '../lib/db'
import { tasksGetAll, taskAdd, goalsGetAll, goalAdd } from '../modules/personal/db'
import type { Task, TaskInput, TaskPriority, TaskRecurrence } from '../modules/personal/types'
import type { Goal, GoalInput, GoalKind } from '../modules/personal/types'
import { MoneyInput } from '../design-system/MoneyInput'
import type { ExpenseInput } from '../modules/expenses/types'
import type { IncomeInput } from '../modules/income/types'

// ── Income source icon map (Lucide, no emoji, token colours only) ──────────
type IncIconType = React.ComponentType<React.SVGProps<SVGSVGElement> & { strokeWidth?: string | number }>
const INCOME_SOURCE_ICONS: Record<IncomeSource, IncIconType> = {
  salary:            Briefcase,
  freelance:         Wallet,
  business:          Building2,
  rental:            Home,
  investment:        TrendingUp,
  gift:              Gift,
  business_transfer:  ArrowRightLeft,
  other:             Coins,
}

function IncomeQuickForm({ onSubmit, onCancel, submitting }: {
  onSubmit:   (input: IncomeInput) => Promise<void>
  onCancel:   () => void
  submitting: boolean
}) {
  const { t }                         = useTranslation()
  const [amount,      setAmount]      = useState('')
  const [source,      setSource]      = useState<IncomeSource>('salary')
  const [note,        setNote]        = useState('')
  const [amountError, setAmountError] = useState('')

  async function submit() {
    const n = parseFloat(amount)
    if (!amount || isNaN(n) || n <= 0) { setAmountError(t('expenses.form.errors.invalidAmount')); return }
    await onSubmit({ source, amount: parseFloat(n.toFixed(2)), note: note.trim() || null, received_at: new Date().toISOString() })
  }

  return (
    <div className="flex flex-col gap-5">
      <div>
        <label className="mb-1.5 block text-sm font-medium text-text">
          {t('income.amount')} <span className="ml-1 text-secondary">ETB</span>
        </label>
        <MoneyInput
          value={amount} onChange={v => { setAmount(v); setAmountError('') }}
          placeholder="0.00" autoFocus
          className={[
            'h-auto rounded-lg border bg-surface px-3 py-2.5 text-2xl font-semibold text-text',
            'placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-primary/30',
            amountError ? 'border-danger' : 'border-border',
          ].join(' ')}
        />
        {amountError && <p className="mt-1 text-xs text-danger">{amountError}</p>}
      </div>

      <Input
        label={`${t('expenses.quick.note')} (${t('common.optional', 'optional')})`}
        value={note} onChange={e => setNote(e.target.value)} maxLength={200}
        placeholder={t('income.notePlaceholder')}
      />

      <div>
        <p className="mb-2 text-sm font-medium text-text">{t('income.pickSource')}</p>
        <div className="flex flex-wrap gap-2">
          {INCOME_SOURCES.map(s => {
            const Icon = INCOME_SOURCE_ICONS[s]
            const active = source === s
            return (
              <button key={s} type="button" onClick={() => setSource(s)}
                aria-pressed={active}
                className={[
                  'flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors',
                  active
                    ? 'border-primary bg-primary text-white'
                    : 'border-border bg-background text-secondary hover:border-primary/40 hover:text-text',
                ].join(' ')}>
                <Icon className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
                {t(`income.sources.${s}`)}
              </button>
            )
          })}
        </div>
      </div>

      <div className="flex gap-2 pt-1">
        <Button type="button" variant="ghost" onClick={onCancel} disabled={submitting} fullWidth>
          {t('common.cancel')}
        </Button>
        <Button loading={submitting} onClick={() => void submit()} fullWidth>
          {t('income.addIncome')}
        </Button>
      </div>
    </div>
  )
}

// ── Formatting helpers ─────────────────────────────────────────────────────

function fmtETB(n: number) {
  return `ETB ${n.toLocaleString('en-ET', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

function fmtETBCompact(n: number, lang = 'en') {
  const kSuffix = lang === 'am' ? 'ሺ' : 'K'
  const mSuffix = lang === 'am' ? 'ሚሊ' : 'M'
  if (n >= 1_000_000) return `ETB ${(n / 1_000_000).toFixed(1)}${mSuffix}`
  if (n >= 1_000)     return `ETB ${(n / 1_000).toFixed(1)}${kSuffix}`
  return `ETB ${n.toFixed(0)}`
}

/** Locale-aware recent-sale timestamp; Amharic users get Amharic months. */
function fmtSaleDate(iso: string, lang = 'en') {
  return new Date(iso).toLocaleDateString(lang === 'am' ? 'am-ET' : 'en-ET', {
    month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit',
  })
}

// ── Page ───────────────────────────────────────────────────────────────────

export function OverviewPage() {
  const { t, i18n }    = useTranslation()
  const navigate = useNavigate()
  const { profile, activeBusiness, user, businesses } = useAuth()
  const effType   = getEffectiveType(profile?.type, profile?.subtype)
  const bizConfig = getBusinessConfig(effType)
  const { products } = useProducts()
  const isPersonal = effType === 'personal'
  // Language-aware compact formatter — threads through to all fmtETBCompact calls
  const lang = i18n.resolvedLanguage ?? 'en'
  const fmt = (n: number) => fmtETBCompact(n, lang)

  const [summary,    setSummary]    = useState<FinancialSummary | null>(null)
  const [loadStatus, setLoadStatus] = useState<'loading' | 'loaded' | 'error'>('loading')
  const [errorMsg,   setErrorMsg]   = useState('')

  const [customerOwing,  setCustomerOwing]  = useState<number>(0)
  const [supplierOwing,  setSupplierOwing]  = useState<number>(0)
  const [personalIncome, setPersonalIncome] = useState<number>(0)

  const [todayTasks,   setTodayTasks]   = useState<Task[]>([])
  const [activeGoals,  setActiveGoals]  = useState<Goal[]>([])
  const [incomingTransfers, setIncomingTransfers] = useState<FundTransfer[]>([])

  const { notifications } = useAppNotifications()
  const { notify } = useNotification()

  const latestSummary   = notifications.find(n => n.kind === 'daily_summary')
  const lowStockNotif   = notifications.find(n => n.kind === 'low_stock'       && !n.read)

  // ── Quick-add income dialog state (personal workspace) ──────────────────
  const [incomeDialogOpen, setIncomeDialogOpen] = useState(false)
  const [incomeSubmitting, setIncomeSubmitting] = useState(false)

  async function handleQuickAddIncome(input: IncomeInput) {
    if (!user) return
    setIncomeSubmitting(true)
    const { error } = await createIncomeEntry(input, user.id, activeBusiness?.id)
    setIncomeSubmitting(false)
    if (error) { notify({ tone: 'danger', title: t('notification.error.title') }); return }
    notify({ tone: 'success', title: t('income.notifications.added') })
    setIncomeDialogOpen(false)
    void loadFinancials()
  }

  // ── Quick-add expense dialog state (personal workspace) ──────────────────
  const [expenseDialogOpen, setExpenseDialogOpen] = useState(false)
  const [expenseSubmitting, setExpenseSubmitting] = useState(false)
  // Expense split-button popover (personal workspace only)
  const [expenseMenuOpen, setExpenseMenuOpen] = useState(false)
  const expenseMenuRef = useRef<HTMLDivElement>(null)

  async function handleQuickAddExpense(input: ExpenseInput) {
    if (!user) return
    setExpenseSubmitting(true)
    const { error } = await createExpense(input, user.id, activeBusiness?.id)
    setExpenseSubmitting(false)
    if (error) { notify({ tone: 'danger', title: t('notification.error.title') }); return }
    notify({ tone: 'success', title: t('expenses.notifications.added') })
    setExpenseDialogOpen(false)
    void loadFinancials()
  }

  // Close expense menu on outside click
  useEffect(() => {
    if (!expenseMenuOpen) return
    function handler(e: MouseEvent) {
      if (expenseMenuRef.current && !expenseMenuRef.current.contains(e.target as Node)) {
        setExpenseMenuOpen(false)
      }
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [expenseMenuOpen])

  // ── Quick-add task dialog state ───────────────────────────────────────────
  const EMPTY_TASK: TaskInput = { title: '', notes: null, priority: 'medium', due_date: null, recurrence: 'none', reminder_at: null }
  const [taskDialogOpen, setTaskDialogOpen] = useState(false)
  const [taskForm,       setTaskForm]       = useState<TaskInput>(EMPTY_TASK)
  const [taskTitleError, setTaskTitleError] = useState('')
  const [taskSubmitting, setTaskSubmitting] = useState(false)

  async function handleQuickAddTask() {
    if (!user) return
    if (!taskForm.title.trim()) { setTaskTitleError(t('validation.required')); return }
    setTaskSubmitting(true)
    await taskAdd(user.id, { ...taskForm, title: taskForm.title.trim() })
    setTaskSubmitting(false)
    notify({ tone: 'success', title: t('personal.tasks.added') })
    setTaskDialogOpen(false)
    setTaskForm(EMPTY_TASK)
    // Refresh today's tasks on the home page
    if (user) {
      const all = await tasksGetAll(user.id)
      const today = new Date().toISOString().slice(0, 10)
      setTodayTasks(all.filter(tk => !tk.completed && tk.due_date === today))
    }
  }

  // ── Quick-add goal dialog state ───────────────────────────────────────────
  const EMPTY_GOAL: GoalInput = { title: '', kind: 'financial', target_value: 0, unit: 'ETB', target_date: null, notes: null, reminder_at: null }
  const [goalDialogOpen,  setGoalDialogOpen]  = useState(false)
  const [goalForm,        setGoalForm]        = useState<GoalInput>(EMPTY_GOAL)
  const [goalTitleError,  setGoalTitleError]  = useState('')
  const [goalTargetError, setGoalTargetError] = useState('')
  const [goalSubmitting,  setGoalSubmitting]  = useState(false)

  async function handleQuickAddGoal() {
    if (!user) return
    let hasErr = false
    if (!goalForm.title.trim())     { setGoalTitleError(t('validation.required'));  hasErr = true }
    if (!goalForm.target_value || goalForm.target_value <= 0) { setGoalTargetError(t('validation.required')); hasErr = true }
    if (hasErr) return
    setGoalSubmitting(true)
    await goalAdd(user.id, { ...goalForm, title: goalForm.title.trim() })
    setGoalSubmitting(false)
    notify({ tone: 'success', title: t('personal.goals.added') })
    setGoalDialogOpen(false)
    setGoalForm(EMPTY_GOAL)
    // Refresh active goals on the home page
    if (user) {
      const all = await goalsGetAll(user.id)
      setActiveGoals(all.filter(g => !g.completed))
    }
  }

  const loadFinancials = useCallback(async () => {
    const range    = periodRange('today')
    const cacheKey = `overview_financials_${activeBusiness?.id ?? 'default'}`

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
      setSummary({
        paidRevenue: 0, pendingRevenue: 0, cogs: null, grossProfit: null,
        cogsIncomplete: false, totalExpenses: 0, netProfit: 0,
        inventoryCostValue: null, inventoryCostIncomplete: false,
        inventoryRetailValue: null, sales: [], expenses: [],
      })
      setLoadStatus('loaded')
      return
    }

    const [summaryRes, customerRes, supplierRes, incomeRes] = await Promise.all([
      getFinancialSummary(range, activeBusiness?.id),
      getOutstandingBalances(activeBusiness?.id),
      getSupplierOutstanding(activeBusiness?.id),
      isPersonal ? getIncomeForPeriod(range.fromTs, range.toTs, activeBusiness?.id) : Promise.resolve({ data: [], error: null }),
    ])
    if (summaryRes.error) {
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
    const custTotal  = (customerRes.data ?? []).reduce((sum, r) => sum + r.amount, 0)
    const suppTotal  = (supplierRes.data ?? []).reduce((sum, r) => sum + r.amount, 0)
    const persIncome = isPersonal && incomeRes.data
      ? incomeRes.data.reduce((sum, e) => sum + e.amount, 0)
      : 0

    setSummary(summaryRes.data)
    setCustomerOwing(custTotal)
    setSupplierOwing(suppTotal)
    if (isPersonal) setPersonalIncome(persIncome)
    setLoadStatus('loaded')

    void cacheSet(cacheKey, {
      summary:        summaryRes.data,
      customerOwing:  custTotal,
      supplierOwing:  suppTotal,
      personalIncome: persIncome,
    })
  }, [isPersonal, activeBusiness?.id])

  useEffect(() => { void loadFinancials() }, [loadFinancials])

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

  const lowStockItems = products.filter(p =>
    p.low_stock_threshold && p.low_stock_threshold > 0 && p.stock_quantity <= p.low_stock_threshold
  )
  const today = new Date()
  // M13 fix: parse YYYY-MM-DD as local midnight, not UTC midnight.
  // new Date('2024-01-15') is treated as UTC by JS, shifting the day boundary.
  function localDateFromISO(iso: string): Date {
    const [y, m, d] = iso.split('-').map(Number)
    return new Date(y, m - 1, d)
  }
  const expiringItems = products.filter(p => {
    if (!p.expiry_date) return false
    const expiry   = localDateFromISO(p.expiry_date)
    const warnDays = p.expiry_warning_days ?? 30
    const warnDate = new Date(expiry.getTime() - warnDays * 24 * 60 * 60 * 1000)
    return today >= warnDate && today <= expiry
  })
  const expiredItems = products.filter(p => {
    if (!p.expiry_date) return false
    return localDateFromISO(p.expiry_date) < today
  })

  /** Localised "+N more" tail for truncated banner item lists. */
  const moreTail = (n: number) => `+${n} ${t('home.moreItems')}`

  // ── Loading — mirrors the final layout (headline, actions, panels, list) ──
  if (loadStatus === 'loading') {
    return (
      <div className="space-y-4 pb-6">
        <div className="space-y-2">
          <Skeleton className="h-4 w-40" />
          <Skeleton className="h-9 w-56" />
          <Skeleton className="h-4 w-72" />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Skeleton className="h-12 rounded-xl" />
          <Skeleton className="h-12 rounded-xl" />
        </div>
        <Skeleton className="h-14 rounded-xl" />
        <div className="grid gap-4 lg:grid-cols-2">
          <Skeleton className="h-44 rounded-xl" />
          <Skeleton className="h-44 rounded-xl" />
        </div>
      </div>
    )
  }

  // ── Error ──────────────────────────────────────────────────────────────
  if (loadStatus === 'error') {
    return (
      <div className="py-10 text-center">
        <p className="text-sm text-danger">{errorMsg || t('notification.error.desc')}</p>
        <Button variant="secondary" className="mt-4" onClick={() => void loadFinancials()}>
          {t('products.retry')}
        </Button>
      </div>
    )
  }

  const s = summary!
  const isLoss = (isPersonal ? personalIncome - s.totalExpenses : s.netProfit) < 0

  const displayRevenue   = isPersonal ? personalIncome      : s.paidRevenue
  const displayNetProfit = isPersonal ? personalIncome - s.totalExpenses : s.netProfit

  const showInventory   = !bizConfig.isServiceBased
  const costValueStr    = s.inventoryCostValue !== null ? fmt(s.inventoryCostValue) : null
  const retailValueStr  = s.inventoryRetailValue !== null ? fmt(s.inventoryRetailValue) : null
  const customerBalance = Math.max(customerOwing, s.pendingRevenue)

  // Net-result caption: how the headline figure is derived. Always visible —
  // the old hover-only tooltip was unreachable on touch devices.
  const netCaption = isPersonal
    ? t('home.personalSummary', { income: fmt(personalIncome), expenses: fmt(s.totalExpenses) })
    : t('home.todaySummary',    { sales:    fmt(displayRevenue), expenses: fmt(s.totalExpenses) })
  const profitPartial =
    (!isPersonal && s.cogsIncomplete && s.grossProfit !== null) ||
    (!isPersonal && s.grossProfit === null && s.sales.length > 0)

  // Closing-time countdown (businesses that set a closing hour)
  const closingLabel: ReactNode | null = (() => {
    if (isPersonal || !profile?.closing_time) return null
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
      <p className="mt-1 flex items-center gap-1.5 text-xs text-secondary">
        <Clock className="h-3.5 w-3.5" aria-hidden="true" />
        {t('home.closingIn', { time: label, closing: profile.closing_time })}
      </p>
    )
  })()

  // ── Ledger groups ────────────────────────────────────────────────────────
  const moneyGroupRows = [
    customerBalance > 0 && {
      label: t('home.customersOwe'),
      value: fmt(customerBalance),
      tone: 'warning' as const,
      onClick: () => navigate(isPersonal ? '/app/income' : '/app/sales'),
    },
    s.pendingRevenue > 0 && !isPersonal && {
      label: t('home.pendingRevenue'),
      value: fmt(s.pendingRevenue),
      tone: 'warning' as const,
      caption: t('home.pendingRevenueHint'),
      onClick: () => navigate('/app/sales'),
    },
    supplierOwing > 0 && {
      label: t('home.youOweSuppliers'),
      value: fmt(supplierOwing),
      tone: 'danger' as const,
      onClick: () => navigate('/app/purchases'),
    },
  ].filter(Boolean) as { label: string; value: string; tone: 'warning' | 'danger'; onClick: () => void; caption?: string }[]

  const inventoryGroupRows = showInventory
    ? ([
        costValueStr !== null && {
          label: t('home.inventoryCostValue'),
          value: costValueStr,
          caption: s.inventoryCostIncomplete ? t('home.inventoryPartial') : undefined,
        },
        retailValueStr !== null && {
          label: t('home.inventoryRetailValue'),
          value: retailValueStr,
          tone: 'success' as const,
        },
      ].filter(Boolean) as { label: string; value: string; tone?: 'text' | 'success'; caption?: string }[])
    : []

  const hasLedgerContent = moneyGroupRows.length > 0 || inventoryGroupRows.length > 0

  const shortcuts = !isPersonal
    ? [
        { icon: <Users className="h-4 w-4" aria-hidden="true" />,       label: bizConfig.isServiceBased ? t('nav.clients') : t('nav.customers'), route: '/app/customers' },
        { icon: <UserCog className="h-4 w-4" aria-hidden="true" />,     label: t('nav.staff'),              route: '/app/staff'     },
        { icon: <Truck className="h-4 w-4" aria-hidden="true" />,       label: t('home.quickSuppliers'),    route: '/app/suppliers' },
        { icon: <ShoppingBag className="h-4 w-4" aria-hidden="true" />, label: t('home.quickReceiveStock'), route: '/app/purchases' },
      ]
    : []

  const connectedBusinesses = isPersonal ? businesses.filter(b => b.type !== 'personal') : []

  return (
    <>
    <div className="space-y-4 pb-4">

      {/* ── Headline: name, closing time, today's net result ─────────────── */}
      <header>
        <h1 className="heading text-xl truncate">{profile?.name ?? ''}</h1>
        {closingLabel}
        <div className="mt-4">
          <p className="text-sm text-secondary">
            {isLoss ? t('overview.metric.netLoss') : t('overview.metric.netProfit')}
          </p>
          <p className={[
            'text-figures mt-1 truncate',
            isLoss ? 'text-3xl text-danger' : 'text-3xl text-text',
          ].join(' ')}>
            {fmt(Math.abs(displayNetProfit))}
          </p>
          <p className="mt-1.5 text-sm text-secondary">{netCaption}</p>
          {profitPartial && (
            <p className="mt-1 text-xs text-warning">{t('overview.metric.partial')}</p>
          )}
        </div>
      </header>

      {/* ── Actions: one primary, one secondary ───────────────────────────── */}
      {/* gap-2 on mobile prevents "Add expense" clipping at 375px; gap-3 on sm+ restores rhythm. */}
      <div className="grid grid-cols-2 gap-2 sm:gap-3">
        {!isPersonal ? (
          <>
            <Button
              size="lg" fullWidth
              leadingIcon={<ShoppingCart className="h-4 w-4" aria-hidden="true" />}
              onClick={() => navigate('/app/pos')}
            >
              {t(`businessTypes.newSaleLabel.${effType}`)}
            </Button>
            <Button
              size="lg" fullWidth variant="secondary"
              leadingIcon={<Receipt className="h-4 w-4" aria-hidden="true" />}
              onClick={() => setExpenseDialogOpen(true)}
            >
              {t('home.addExpense')}
            </Button>
          </>
        ) : (
          <>
            <Button
              size="lg" fullWidth
              leadingIcon={<TrendingUp className="h-4 w-4" aria-hidden="true" />}
              onClick={() => setIncomeDialogOpen(true)}
            >
              {t('home.addIncome')}
            </Button>
            {/* Expense split button — personal workspace */}
            <div ref={expenseMenuRef} className="relative">
              <Button
                size="lg" fullWidth variant="secondary"
                leadingIcon={<Receipt className="h-4 w-4" aria-hidden="true" />}
                trailingIcon={<ChevronDown className={`h-4 w-4 transition-transform duration-150 ${expenseMenuOpen ? 'rotate-180' : ''}`} aria-hidden="true" />}
                onClick={() => setExpenseMenuOpen(v => !v)}
                aria-haspopup="true"
                aria-expanded={expenseMenuOpen}
              >
                {t('nav.expenses')}
              </Button>
              {expenseMenuOpen && (
                <div
                  role="menu"
                  className="absolute left-0 right-0 top-[calc(100%+6px)] z-30 overflow-hidden rounded-xl border border-border bg-surface shadow-layer"
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => { setExpenseMenuOpen(false); setExpenseDialogOpen(true) }}
                    className="flex w-full items-center gap-3 px-4 py-3 text-sm text-text transition-colors hover:bg-background focus-visible:outline-none focus-visible:bg-background"
                  >
                    <Receipt className="h-4 w-4 shrink-0 text-secondary" aria-hidden="true" />
                    {t('home.addExpense')}
                  </button>
                  <div className="border-t border-border" />
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => { setExpenseMenuOpen(false); navigate('/app/expenses') }}
                    className="flex w-full items-center gap-3 px-4 py-3 text-sm text-text transition-colors hover:bg-background focus-visible:outline-none focus-visible:bg-background"
                  >
                    <BarChart2 className="h-4 w-4 shrink-0 text-secondary" aria-hidden="true" />
                    {t('home.manageExpenses')}
                  </button>
                </div>
              )}
            </div>
          </>
        )}
      </div>

      {/* ── Stat cards 2×2 ────────────────────────────────────────────────── */}
      {!isPersonal && (
        <div className="grid grid-cols-2 gap-2">
          {/* Revenue */}
          <button
            type="button"
            onClick={() => navigate('/app/sales')}
            className="flex flex-col rounded-xl border border-border bg-surface px-4 py-3 text-left transition-colors hover:border-primary/30 active:scale-[0.98]"
          >
            <span className="text-xs text-secondary">{t('home.todaySales')}</span>
            <span className="mt-1 text-figures text-lg font-bold text-text truncate">{fmt(displayRevenue)}</span>
          </button>
          {/* Expenses */}
          <button
            type="button"
            onClick={() => navigate('/app/expenses')}
            className="flex flex-col rounded-xl border border-border bg-surface px-4 py-3 text-left transition-colors hover:border-primary/30 active:scale-[0.98]"
          >
            <span className="text-xs text-secondary">{t('home.todayExpenses')}</span>
            <span className="mt-1 text-figures text-lg font-bold text-text truncate">{fmt(s.totalExpenses)}</span>
          </button>
          {/* Gross profit — only when COGS data exists */}
          {s.grossProfit !== null ? (
            <div className="flex flex-col rounded-xl border border-border bg-surface px-4 py-3">
              <span className="text-xs text-secondary">{t('overview.metric.grossProfit')}</span>
              <span className={`mt-1 text-figures text-lg font-bold truncate ${s.grossProfit < 0 ? 'text-danger' : 'text-text'}`}>
                {fmt(s.grossProfit)}
              </span>
              {s.cogsIncomplete && <span className="mt-0.5 text-[10px] text-warning">{t('overview.metric.partial')}</span>}
            </div>
          ) : (
            <div className="flex flex-col rounded-xl border border-border bg-surface px-4 py-3">
              <span className="text-xs text-secondary">{t('home.pendingRevenue')}</span>
              <span className="mt-1 text-figures text-lg font-bold text-text truncate">
                {s.pendingRevenue > 0 ? fmt(s.pendingRevenue) : '—'}
              </span>
            </div>
          )}
          {/* Net profit / loss */}
          <div className="flex flex-col rounded-xl border border-border bg-surface px-4 py-3">
            <span className="text-xs text-secondary">
              {isLoss ? t('overview.metric.netLoss') : t('overview.metric.netProfit')}
            </span>
            <span className={`mt-1 text-figures text-lg font-bold truncate ${isLoss ? 'text-danger' : 'text-success'}`}>
              {fmt(Math.abs(displayNetProfit))}
            </span>
          </div>
        </div>
      )}



      {/* ── Attention: severity-ordered alert stack ───────────────────────── */}
      {!isPersonal && (
        <div className="space-y-2">
          {expiredItems.length > 0 && (
            <AttentionBanner
              tone="danger" onClick={() => navigate('/app/stock')}
              icon={<AlertTriangle className="h-4 w-4" aria-hidden="true" />}
              title={t('home.expiredBanner', { count: expiredItems.length })}
              desc={
                expiredItems.slice(0, 3).map(p => p.name).join(', ')
                + (expiredItems.length > 3 ? ` ${moreTail(expiredItems.length - 3)}` : '')
              }
            />
          )}
          {!bizConfig.isServiceBased && lowStockItems.length > 0 && (
            <AttentionBanner
              tone="danger" onClick={() => navigate('/app/stock')}
              icon={<AlertTriangle className="h-4 w-4" aria-hidden="true" />}
              title={t('home.lowStockBanner', { count: lowStockItems.length })}
            />
          )}
          {/* Notification-driven low-stock alert only when the richer stock-derived
              banner is absent — same destination, no duplicated banners. */}
          {lowStockNotif && lowStockItems.length === 0 && (
            <AttentionBanner
              tone="warning" onClick={() => navigate('/app/stock')}
              icon={<AlertTriangle className="h-4 w-4" aria-hidden="true" />}
              title={lowStockNotif.title}
              desc={lowStockNotif.body}
            />
          )}
          {expiredItems.length === 0 && expiringItems.length > 0 && (
            <AttentionBanner
              tone="warning" onClick={() => navigate('/app/stock')}
              icon={<AlertTriangle className="h-4 w-4" aria-hidden="true" />}
              title={t('home.expiringBanner', { count: expiringItems.length })}
              desc={
                expiringItems.slice(0, 3).map(p => p.name).join(', ')
                + (expiringItems.length > 3 ? ` ${moreTail(expiringItems.length - 3)}` : '')
              }
            />
          )}
          {!bizConfig.isServiceBased && s.sales.length > 0 &&
            products.some(p => !p.is_service && p.stock_quantity !== SERVICE_STOCK_SENTINEL && (p.cost_price === null || p.cost_price === undefined)) && (
            <AttentionBanner
              tone="warning" onClick={() => navigate('/app/stock')}
              icon={<AlertTriangle className="h-4 w-4" aria-hidden="true" />}
              title={t('home.cogsMissingTitle')}
              desc={t('home.cogsMissingDesc')}
            />
          )}
          {latestSummary && (
            <AttentionBanner
              tone="info" onClick={() => navigate('/app/daily-report')}
              icon={<BarChart2 className="h-4 w-4" aria-hidden="true" />}
              title={latestSummary.title}
              desc={latestSummary.body}
            />
          )}
        </div>
      )}

      {/* ── Ledger + activity: single column on mobile, paired panels ≥ lg ── */}
      <div className="grid gap-4 lg:grid-cols-2 lg:items-start">

        <div className="space-y-4">

          {/* Money in / out + inventory value — one ledger panel */}
          {!isPersonal && hasLedgerContent && (
            <LedgerPanel
              groups={[
                ...(moneyGroupRows.length > 0
                  ? [{ label: t('home.receivablesSection'), rows: moneyGroupRows }]
                  : []),
                ...(inventoryGroupRows.length > 0
                  ? [{ label: t('home.inventorySection'), rows: inventoryGroupRows }]
                  : []),
              ]}
            />
          )}

          {/* Secondary navigation shortcuts */}
          {!isPersonal && shortcuts.length > 0 && (
            <div className="space-y-2">
              <SectionLabel>{t('home.otherOptions')}</SectionLabel>
              <div className="grid grid-cols-2 gap-2">
                {shortcuts.map(a => (
                  <ShortcutButton
                    key={a.route}
                    icon={a.icon}
                    label={a.label}
                    onClick={() => navigate(a.route)}
                  />
                ))}
              </div>
            </div>
          )}

          {/* Personal: today's tasks */}
          {isPersonal && (
            <div>
              <div className="mb-1 flex items-center justify-between gap-3">
                <p className="text-sm font-semibold text-text">
                  {t('personal.overview.todayTasks', { count: todayTasks.length })}
                </p>
                <HeaderLink onClick={() => navigate('/app/tasks')}>{t('overview.viewAll')}</HeaderLink>
              </div>
              <Panel>
                <div className="flex items-center justify-between py-2">
                  <p className="text-xs text-secondary">{t('personal.overview.tasksDueToday')}</p>
                  <button
                    type="button"
                    onClick={() => { setTaskForm(EMPTY_TASK); setTaskTitleError(''); setTaskDialogOpen(true) }}
                    className="inline-flex items-center gap-1.5 rounded-md text-xs font-semibold text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
                  >
                    <CheckSquare className="h-3.5 w-3.5" aria-hidden="true" />
                    {t('personal.tasks.add')}
                  </button>
                </div>
                {todayTasks.length === 0 ? (
                  <p className="border-t border-border py-3 text-sm text-secondary">
                    {t('personal.overview.noTasksToday')}
                  </p>
                ) : (
                  <ul className="divide-y divide-border">
                    {todayTasks.slice(0, 4).map(task => (
                      <li key={task.id} className="flex items-center gap-2.5 py-2.5">
                        <span
                          className={`h-2 w-2 shrink-0 rounded-full ${
                            task.priority === 'high' ? 'bg-danger' : task.priority === 'medium' ? 'bg-warning' : 'bg-muted'
                          }`}
                          aria-hidden="true"
                        />
                        <span className="min-w-0 flex-1 truncate text-sm text-text">{task.title}</span>
                        <span className="shrink-0 text-xs text-secondary">{t(`personal.tasks.priority.${task.priority}`)}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </Panel>
              {todayTasks.length > 4 && (
                <p className="mt-1.5 px-0.5 text-xs text-secondary">
                  {moreTail(todayTasks.length - 4)}
                </p>
              )}
            </div>
          )}

          {/* Personal: active goals */}
          {isPersonal && activeGoals.length > 0 && (
            <div>
              <div className="mb-1 flex items-center justify-between gap-3">
                <p className="text-sm font-semibold text-text">
                  {t('personal.overview.activeGoals', { count: activeGoals.length })}
                </p>
                <HeaderLink onClick={() => navigate('/app/goals')}>{t('overview.viewAll')}</HeaderLink>
              </div>
              <Panel className="py-3">
                <div className="mb-3 flex items-center justify-between">
                  <p className="text-xs text-secondary">{t('personal.goals.title')}</p>
                  <button
                    type="button"
                    onClick={() => { setGoalForm(EMPTY_GOAL); setGoalTitleError(''); setGoalTargetError(''); setGoalDialogOpen(true) }}
                    className="inline-flex items-center gap-1.5 rounded-md text-xs font-semibold text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
                  >
                    <Target className="h-3.5 w-3.5" aria-hidden="true" />
                    {t('personal.goals.add')}
                  </button>
                </div>
                <div className="space-y-3">
                  {activeGoals.slice(0, 3).map(goal => {
                    const p = goal.target_value > 0 ? Math.min(100, Math.round((goal.current_value / goal.target_value) * 100)) : 0
                    return (
                      <div key={goal.id}>
                        <div className="flex justify-between gap-2 text-xs mb-1.5">
                          <span className="min-w-0 truncate font-medium text-text">{goal.title}</span>
                          <span className="shrink-0 text-secondary tabular-nums">{p}%</span>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-primary-soft">
                          <div
                            className={`h-full rounded-full ${p >= 100 ? 'bg-success' : 'bg-primary'}`}
                            style={{ width: `${p}%` }}
                          />
                        </div>
                      </div>
                    )
                  })}
                </div>
              </Panel>
            </div>
          )}
        </div>

        <div className="space-y-4">

          {/* Business: recent sales for the day */}
          {!isPersonal && (
            <section>
              <PanelHeader
                title={<span className="text-xs font-medium text-secondary">{t('overview.recentSales')}</span>}
                action={<HeaderLink onClick={() => navigate('/app/sales')}>{t('overview.viewAll')}</HeaderLink>}
              />
              {s.sales.length === 0 ? (
                <Panel className="py-6 text-center">
                  <p className="text-sm text-secondary">{t('overview.noSales')}</p>
                  <Button variant="secondary" size="sm" className="mt-3" onClick={() => navigate('/app/pos')}>
                    {t('home.newSale')}
                  </Button>
                </Panel>
              ) : (
                <Panel>
                  <ul className="divide-y divide-border">
                    {s.sales.slice(0, 5).map(sale => (
                      <li key={sale.id} className="grid py-2.5 [grid-template-columns:1fr_auto_auto] items-center gap-x-2">
                        <div className="min-w-0 overflow-hidden">
                          <p className="truncate text-sm font-medium text-text">{sale.sale_number}</p>
                          <p className="text-xs text-secondary">{fmtSaleDate(sale.sold_at, lang)}</p>
                        </div>
                        <StatusBadge tone={sale.payment_status === 'paid' ? 'success' : 'warning'} dot>
                          {t(`sales.status.${sale.payment_status}`)}
                        </StatusBadge>
                        <span className="whitespace-nowrap text-sm font-semibold tabular-nums text-text">
                          <span className="sm:hidden">{fmt(sale.total)}</span>
                          <span className="hidden sm:inline">{fmtETB(sale.total)}</span>
                        </span>
                      </li>
                    ))}
                  </ul>
                </Panel>
              )}
              <Button
                variant="secondary" fullWidth className="mt-3"
                leadingIcon={<BarChart2 className="h-4 w-4" aria-hidden="true" />}
                onClick={() => navigate('/app/reports')}
              >
                {t('home.viewFullReport')}
              </Button>
            </section>
          )}

          {/* Personal: business money + recent transfers — one panel */}
          {isPersonal && connectedBusinesses.length > 0 && (
            <div>
              <PanelHeader title={t('personal.overview.businessMoney')} />
              <Panel className="py-3">
                <p className="mb-2 text-xs text-secondary">{t('personal.overview.businessMoneyDesc')}</p>
                <ul className="divide-y divide-border">
                  {connectedBusinesses.map(biz => (
                    <li key={biz.id} className="flex items-center justify-between gap-3 py-2.5">
                      <div className="flex min-w-0 items-center gap-2">
                        <BusinessAvatar business={biz} size="sm" />
                        <span className="min-w-0 truncate text-sm text-text">{biz.name}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => navigate('/app/transfers')}
                        className="shrink-0 rounded-md text-xs font-semibold text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
                      >
                        {t('personal.overview.receive')}
                      </button>
                    </li>
                  ))}
                </ul>
                {incomingTransfers.length > 0 && (
                  <div className="mt-3 border-t border-border pt-2">
                    <p className="py-2 text-xs font-medium text-secondary">{t('personal.overview.recentTransfers')}</p>
                    <ul className="divide-y divide-border">
                      {incomingTransfers.slice(0, 3).map(tx => (
                        <li key={tx.id} className="flex items-center justify-between gap-2 py-2.5">
                          <div className="min-w-0">
                            <p className="truncate text-sm text-text">
                              {t('personal.overview.fromBusiness', { name: tx.business_name })}
                            </p>
                            <p className="text-xs text-secondary">{tx.transfer_date}</p>
                          </div>
                          <span className="shrink-0 text-sm font-semibold text-success tabular-nums">
                            +{fmt(tx.amount)}
                          </span>
                        </li>
                      ))}
                    </ul>
                    <button
                      type="button"
                      onClick={() => navigate('/app/transfers')}
                      className="mt-2 text-xs font-semibold text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
                    >
                      {t('overview.viewAll')}
                    </button>
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => navigate('/app/transfers')}
                  className="mt-3 text-xs font-semibold text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
                >
                  {t('personal.overview.transfer')}
                </button>
              </Panel>
            </div>
          )}

          {/* Personal fallback when there are no business panels at all: keep
              the right column meaningful on desktop without inventing content. */}
          {isPersonal && connectedBusinesses.length === 0 && incomingTransfers.length === 0 && (
            <Panel className="py-4">
              <p className="text-xs text-secondary">{t('personal.overview.businessMoneyDesc')}</p>
            </Panel>
          )}
        </div>
      </div>

    </div>

    {/* ── Quick-add task dialog ──────────────────────────────────────────── */}
    <Dialog
      open={taskDialogOpen}
      onOpenChange={o => { if (!o) setTaskDialogOpen(false) }}
      title={t('personal.tasks.add')}
      footer={
        <>
          <Button variant="ghost" onClick={() => setTaskDialogOpen(false)} disabled={taskSubmitting}>{t('common.cancel')}</Button>
          <Button loading={taskSubmitting} onClick={() => void handleQuickAddTask()}>{t('common.save')}</Button>
        </>
      }
    >
      <div className="space-y-4">
        <Input
          label={t('personal.tasks.form.title')}
          value={taskForm.title}
          onChange={e => { setTaskForm(f => ({ ...f, title: e.target.value })); setTaskTitleError('') }}
          error={taskTitleError}
          autoComplete="off"
          maxLength={200}
          autoFocus
        />
        <Input
          label={t('personal.tasks.form.notes')}
          value={taskForm.notes ?? ''}
          onChange={e => setTaskForm(f => ({ ...f, notes: e.target.value || null }))}
          maxLength={500}
        />
        <div className="grid grid-cols-2 gap-3">
          <Select
            label={t('personal.tasks.form.priority')}
            options={[
              { value: 'low',    label: t('personal.tasks.priority.low')    },
              { value: 'medium', label: t('personal.tasks.priority.medium') },
              { value: 'high',   label: t('personal.tasks.priority.high')   },
            ]}
            value={taskForm.priority}
            onChange={e => setTaskForm(f => ({ ...f, priority: e.target.value as TaskPriority }))}
          />
          <Select
            label={t('personal.tasks.form.recurrence')}
            options={[
              { value: 'none',    label: t('personal.tasks.recurrence.none')    },
              { value: 'daily',   label: t('personal.tasks.recurrence.daily')   },
              { value: 'weekly',  label: t('personal.tasks.recurrence.weekly')  },
              { value: 'monthly', label: t('personal.tasks.recurrence.monthly') },
            ]}
            value={taskForm.recurrence}
            onChange={e => setTaskForm(f => ({ ...f, recurrence: e.target.value as TaskRecurrence }))}
          />
        </div>
        <Input
          label={t('personal.tasks.form.dueDate')}
          type="date"
          value={taskForm.due_date ?? ''}
          onChange={e => setTaskForm(f => ({ ...f, due_date: e.target.value || null }))}
        />
      </div>
    </Dialog>

    {/* ── Quick-add goal dialog ──────────────────────────────────────────── */}
    <Dialog
      open={goalDialogOpen}
      onOpenChange={o => { if (!o) setGoalDialogOpen(false) }}
      title={t('personal.goals.add')}
      footer={
        <>
          <Button variant="ghost" onClick={() => setGoalDialogOpen(false)} disabled={goalSubmitting}>{t('common.cancel')}</Button>
          <Button loading={goalSubmitting} onClick={() => void handleQuickAddGoal()}>{t('common.save')}</Button>
        </>
      }
    >
      <div className="space-y-4">
        <Input
          label={t('personal.goals.form.title')}
          value={goalForm.title}
          onChange={e => { setGoalForm(f => ({ ...f, title: e.target.value })); setGoalTitleError('') }}
          error={goalTitleError}
          autoComplete="off"
          maxLength={200}
          autoFocus
        />
        <Select
          label={t('personal.goals.form.kind')}
          options={[
            { value: 'financial', label: t('personal.goals.kind.financial') },
            { value: 'numeric',   label: t('personal.goals.kind.numeric')   },
          ]}
          value={goalForm.kind}
          onChange={e => {
            const kind = e.target.value as GoalKind
            setGoalForm(f => ({ ...f, kind, unit: kind === 'financial' ? 'ETB' : f.unit }))
          }}
        />
        <div className="grid grid-cols-2 gap-3">
          {goalForm.kind === 'financial' ? (
            <MoneyInput
              label={t('personal.goals.form.target')}
              value={String(goalForm.target_value || '')}
              onChange={v => { setGoalForm(f => ({ ...f, target_value: Number(v) })); setGoalTargetError('') }}
              error={goalTargetError}
            />
          ) : (
            <Input
              label={t('personal.goals.form.target')}
              inputMode="decimal"
              value={String(goalForm.target_value || '')}
              onChange={e => { setGoalForm(f => ({ ...f, target_value: Number(e.target.value) })); setGoalTargetError('') }}
              error={goalTargetError}
            />
          )}
          <Input
            label={t('personal.goals.form.unit')}
            value={goalForm.unit}
            onChange={e => setGoalForm(f => ({ ...f, unit: e.target.value }))}
            placeholder={goalForm.kind === 'financial' ? 'ETB' : t('personal.goals.form.unitPlaceholder')}
            disabled={goalForm.kind === 'financial'}
          />
        </div>
        <Input
          label={t('personal.goals.form.targetDate')}
          type="date"
          value={goalForm.target_date ?? ''}
          onChange={e => setGoalForm(f => ({ ...f, target_date: e.target.value || null }))}
        />
      </div>
    </Dialog>

    {/* ── Quick-add income dialog ──────────────────────────────────────────── */}
    <Dialog
      open={incomeDialogOpen}
      onOpenChange={o => { if (!o) setIncomeDialogOpen(false) }}
      title={t('income.addIncome')}
      closeLabel={t('common.close')}
    >
      <IncomeQuickForm
        onSubmit={async (input) => { await handleQuickAddIncome(input) }}
        onCancel={() => setIncomeDialogOpen(false)}
        submitting={incomeSubmitting}
      />
    </Dialog>

    {/* ── Quick-add expense dialog ──────────────────────────────────────────── */}
    <Dialog
      open={expenseDialogOpen}
      onOpenChange={o => { if (!o) setExpenseDialogOpen(false) }}
      title={t('home.addExpense')}
      closeLabel={t('common.close')}
    >
      <QuickExpenseForm
        onSubmit={async (input) => { await handleQuickAddExpense(input) }}
        onCancel={() => setExpenseDialogOpen(false)}
        submitting={expenseSubmitting}
        personalMode
      />
    </Dialog>
  </>
  )
}
