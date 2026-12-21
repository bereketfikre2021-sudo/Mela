/**
 * OverviewPage — Home dashboard (redesigned 2026).
 *
 * Key layout changes:
 *  - Hero CTA strip (Record Sale / Record Service) pinned at the top — always visible
 *  - Gradient accent stat cards with visual hierarchy
 *  - Color-coded quick-action tiles
 *  - Frosted daily-report banner
 *  - Cleaner section spacing throughout
 */
import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import {
  AlertTriangle,
  ArrowRight,
  ArrowRightLeft,
  BarChart2,
  Briefcase,
  Building2,
  CheckSquare,
  Coins,
  Gift,
  HelpCircle,
  Home,
  Receipt,
  ShoppingBag,
  ShoppingCart,
  Target,
  TrendingDown,
  TrendingUp,
  Truck,
  Users,
  Wallet,
  CreditCard,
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

// ── Income source icon map (Lucide, no emoji) ───────────────────────────
import type React from 'react'
type IncIconType = React.ComponentType<React.SVGProps<SVGSVGElement> & { strokeWidth?: string | number }>
const INCOME_SOURCE_ICONS: Record<IncomeSource, { icon: IncIconType; colour: string }> = {
  salary:            { icon: Briefcase as IncIconType,      colour: 'text-blue-600'   },
  freelance:         { icon: Wallet as IncIconType,         colour: 'text-purple-600' },
  business:          { icon: Building2 as IncIconType,      colour: 'text-indigo-600' },
  rental:            { icon: Home as IncIconType,           colour: 'text-green-600'  },
  investment:        { icon: TrendingUp as IncIconType,     colour: 'text-teal-600'   },
  gift:              { icon: Gift as IncIconType,           colour: 'text-pink-600'   },
  business_transfer: { icon: ArrowRightLeft as IncIconType, colour: 'text-primary'    },
  other:             { icon: Coins as IncIconType,          colour: 'text-gray-600'   },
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
            const { icon: Icon, colour } = INCOME_SOURCE_ICONS[s]
            const active = source === s
            return (
              <button key={s} type="button" onClick={() => setSource(s)}
                className={[
                  'flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-all',
                  active ? 'border-primary bg-primary text-white shadow-sm' : 'border-border bg-background text-secondary hover:border-primary/50 hover:text-text',
                ].join(' ')}>
                <Icon className={`h-3.5 w-3.5 ${active ? 'text-white' : colour}`} strokeWidth={2} aria-hidden="true" />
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

// ── Sub-components ─────────────────────────────────────────────────────────

/**
 * Hero CTA button — large, pill-shaped, high-contrast.
 * Used for the two primary actions at the top of the dashboard.
 */
function HeroCTA({
  icon,
  label,
  sublabel,
  onClick,
  accent = false,
}: {
  icon: React.ReactNode
  label: string
  sublabel: string
  onClick: () => void
  accent?: boolean
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={[
        'flex flex-1 flex-col items-center justify-center gap-1.5 rounded-2xl px-3 py-4',
        'transition-all duration-150 active:scale-[0.97] select-none',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50',
        accent
          ? 'bg-primary text-white shadow-md hover:bg-primary-interactive'
          : 'bg-primary-soft text-primary border border-primary/15 hover:bg-primary-soft/70',
      ].join(' ')}
    >
      <span className={[
        'flex h-10 w-10 items-center justify-center rounded-xl',
        accent ? 'bg-white/15' : 'bg-primary/10',
      ].join(' ')}>
        {icon}
      </span>
      <span className="text-sm font-bold leading-tight text-center">{label}</span>
      <span className={['text-[10px] font-medium leading-tight text-center', accent ? 'text-white/70' : 'text-primary/60'].join(' ')}>
        {sublabel}
      </span>
    </button>
  )
}

/**
 * Stat card — redesigned with accent bar + cleaner typography.
 */
function StatCard({
  icon,
  accentClass,
  label,
  value,
  hint,
  sub,
  subTone,
}: {
  icon: React.ReactNode
  accentClass: string   // Tailwind classes for the left accent bar colour
  label: string
  value: string
  hint?: string
  sub?: string
  subTone?: 'warning' | 'muted'
}) {
  return (
    <div className="relative flex flex-col overflow-hidden rounded-2xl border border-border bg-surface p-3.5 shadow-sm">
      {/* Left accent bar */}
      <span className={`absolute inset-y-0 left-0 w-1 rounded-l-2xl ${accentClass}`} aria-hidden="true" />

      <div className="flex items-start justify-between gap-1 pl-1">
        <span className="text-secondary">{icon}</span>
        {hint && (
          <div className="group relative shrink-0">
            <HelpCircle className="h-3.5 w-3.5 text-muted cursor-help" aria-label={hint} />
            <div className="pointer-events-none invisible absolute right-0 top-5 z-10 w-44 rounded-xl border border-border bg-surface p-2.5 text-xs text-secondary shadow-lg group-hover:visible">
              {hint}
            </div>
          </div>
        )}
      </div>

      <p className="mt-2.5 pl-1 text-[10px] font-semibold uppercase tracking-widest text-secondary truncate">
        {label}
      </p>
      <p className="mt-0.5 pl-1 text-xl font-bold tabular-nums text-text truncate">
        {value}
      </p>
      {sub && (
        <p className={`mt-0.5 pl-1 text-[10px] font-medium ${subTone === 'warning' ? 'text-warning' : 'text-muted'}`}>
          {sub}
        </p>
      )}
    </div>
  )
}

/** Two-column info row for inventory / receivables sections. */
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
    <div className="flex items-center justify-between gap-2 py-2.5">
      <div className="flex items-center gap-1.5 min-w-0">
        <span className="text-sm text-secondary truncate">{label}</span>
        {hint && (
          <div className="group relative shrink-0">
            <HelpCircle className="h-3 w-3 text-muted cursor-help" aria-label={hint} />
            <div className="pointer-events-none invisible absolute left-0 top-5 z-10 w-44 rounded-xl border border-border bg-surface p-2.5 text-xs text-secondary shadow-lg group-hover:visible">
              {hint}
            </div>
          </div>
        )}
      </div>
      <span className={`shrink-0 text-sm font-bold tabular-nums ${value === null ? 'text-muted' : valueColor}`}>
        {value ?? '—'}
      </span>
    </div>
  )
}

/** Quick-action tile — icon card for secondary navigation. */
function QuickTile({
  icon,
  label,
  iconBg,
  iconColor,
  onClick,
}: {
  icon: React.ReactNode
  label: string
  iconBg: string
  iconColor: string
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex flex-col items-center gap-2.5 rounded-2xl border border-border bg-surface py-4 px-2 text-center transition-all duration-150 active:scale-[0.97] hover:border-primary/20 hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
    >
      <span className={`flex h-10 w-10 items-center justify-center rounded-xl ${iconBg}`}>
        <span className={iconColor}>{icon}</span>
      </span>
      <span className="text-xs font-semibold leading-tight text-text">{label}</span>
    </button>
  )
}

// ── Page ───────────────────────────────────────────────────────────────────

export function OverviewPage() {
  const { t }    = useTranslation()
  const navigate = useNavigate()
  const { profile, activeBusiness, user, businesses } = useAuth()
  const effType   = getEffectiveType(profile?.type, profile?.subtype)
  const bizConfig = getBusinessConfig(effType)
  const { products } = useProducts()

  const isPersonal = effType === 'personal'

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
  const pendingPayNotif = notifications.find(n => n.kind === 'pending_payment' && !n.read)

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

  // ── Loading ────────────────────────────────────────────────────────────
  if (loadStatus === 'loading') {
    return (
      <div className="py-4 space-y-4">
        <Skeleton className="h-20 w-full rounded-2xl" />
        <div className="grid grid-cols-2 gap-3">
          {[...Array(2)].map((_, i) => <Skeleton key={i} className="h-14 w-full rounded-2xl" />)}
        </div>
        <div className="grid grid-cols-2 gap-3">
          {[...Array(4)].map((_, i) => <Skeleton key={i} className="h-24 w-full rounded-2xl" />)}
        </div>
        <Skeleton className="h-14 w-full rounded-2xl" />
        <Skeleton className="h-28 w-full rounded-2xl" />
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
  const costValueStr    = s.inventoryCostValue !== null ? fmtETBCompact(s.inventoryCostValue) : null
  const retailValueStr  = s.inventoryRetailValue !== null ? fmtETBCompact(s.inventoryRetailValue) : null
  const showReceivables = customerOwing > 0 || supplierOwing > 0

  return (
    <>
    <div className="py-4 md:py-8 space-y-4">

      {/* ── Header ──────────────────────────────────────────────────────── */}
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="heading text-xl truncate">{profile?.name ?? ''}</h1>
          {isPersonal ? (
            <p className="mt-0.5 text-xs text-secondary">
              {t('home.personalSummary', {
                income:   fmtETBCompact(personalIncome),
                expenses: fmtETBCompact(s.totalExpenses),
              })}
            </p>
          ) : (
            <p className="mt-0.5 text-xs text-secondary">
              {t('home.todaySummary', {
                sales:    fmtETBCompact(displayRevenue),
                expenses: fmtETBCompact(s.totalExpenses),
              })}
            </p>
          )}
          {/* Closing time countdown */}
          {!isPersonal && profile?.closing_time && (() => {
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
                <svg xmlns="http://www.w3.org/2000/svg" width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
                {t('home.closingIn', { time: label, closing: profile.closing_time })}
              </p>
            )
          })()}
        </div>

        {/* Transfer to Personal button */}
        {!isPersonal && (
          <button
            type="button"
            onClick={() => navigate('/app/transfers')}
            className="shrink-0 text-xs font-semibold text-primary border border-primary/25 rounded-xl px-3 py-1.5 hover:bg-primary-soft transition-colors"
          >
            {t('transfers.initiateShort')}
          </button>
        )}
      </div>

      {/* ══════════════════════════════════════════════════════════════════
          HERO CTA STRIP — always visible, no scroll needed
          Business: Record Sale  |  Record Service Payment
          Personal: Add Income   |  Add Expense
      ══════════════════════════════════════════════════════════════════ */}
      {!isPersonal ? (
        <div className="grid grid-cols-2 gap-3">
          <HeroCTA
            accent
            icon={<ShoppingCart className="h-5 w-5" aria-hidden="true" />}
            label={t(`businessTypes.newSaleLabel.${effType}`)}
            sublabel={bizConfig.isServiceBased ? t('home.newServiceSale') : t('home.newSale')}
            onClick={() => navigate('/app/pos')}
          />
          <HeroCTA
            icon={<CreditCard className="h-5 w-5" aria-hidden="true" />}
            label={t('home.pendingRevenue')}
            sublabel={
              s.pendingRevenue > 0
                ? fmtETBCompact(s.pendingRevenue)
                : t('home.noneOutstanding')
            }
            onClick={() => navigate('/app/sales')}
          />
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3">
          <HeroCTA
            accent
            icon={<TrendingUp className="h-5 w-5" aria-hidden="true" />}
            label={t('home.addIncome')}
            sublabel="Tap to record"
            onClick={() => setIncomeDialogOpen(true)}
          />
          <HeroCTA
            icon={<TrendingDown className="h-5 w-5" aria-hidden="true" />}
            label={t('home.addExpense')}
            sublabel="Tap to record"
            onClick={() => setExpenseDialogOpen(true)}
          />
        </div>
      )}

      {/* ── Stat cards 2×2 ──────────────────────────────────────────────── */}
      <div className="grid grid-cols-2 gap-3">

        {/* 1. Revenue / Income */}
        <StatCard
          icon={<TrendingUp className="h-4 w-4" aria-hidden="true" />}
          accentClass="bg-primary"
          label={isPersonal ? t('home.todayIncome') : t('home.todaySales')}
          value={fmtETBCompact(displayRevenue)}
        />

        {/* 2. Expenses */}
        <StatCard
          icon={<TrendingDown className="h-4 w-4" aria-hidden="true" />}
          accentClass="bg-danger"
          label={t('home.todayExpenses')}
          value={fmtETBCompact(s.totalExpenses)}
        />

        {/* Personal card 3+4 */}
        {isPersonal && (
          <>
            <StatCard
              icon={isLoss
                ? <TrendingDown className="h-4 w-4" aria-hidden="true" />
                : <TrendingUp className="h-4 w-4" aria-hidden="true" />}
              accentClass={isLoss ? 'bg-danger' : 'bg-success'}
              label={isLoss ? t('overview.metric.netLoss') : t('overview.metric.netProfit')}
              value={fmtETBCompact(Math.abs(displayNetProfit))}
            />
            <StatCard
              icon={<CheckSquare className="h-4 w-4" aria-hidden="true" />}
              accentClass={todayTasks.length > 0 ? 'bg-warning' : 'bg-success'}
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
              accentClass={s.grossProfit < 0 ? 'bg-danger' : 'bg-success'}
              label={t('overview.metric.grossProfit')}
              value={fmtETBCompact(s.grossProfit)}
              hint={t('home.grossProfitHint')}
              sub={s.cogsIncomplete ? t('overview.metric.partial') : undefined}
              subTone="warning"
            />
          ) : (
            <StatCard
              icon={<Receipt className="h-4 w-4" aria-hidden="true" />}
              accentClass="bg-warning"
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
            accentClass={isLoss ? 'bg-danger' : 'bg-success'}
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
            accentClass="bg-warning"
            label={t('home.customersOwe')}
            value={customerOwing > 0 ? fmtETBCompact(customerOwing) : t('home.noneOutstanding')}
            hint={t('home.customersOweHint')}
          />
        )}
      </div>

      {/* ── Personal quick actions (extra) ──────────────────────────────── */}
      {isPersonal && (
        <div className="grid grid-cols-2 gap-2">
          <Button size="lg" fullWidth variant="secondary"
            leadingIcon={<CheckSquare className="h-4 w-4" aria-hidden="true" />}
            onClick={() => { setTaskForm(EMPTY_TASK); setTaskTitleError(''); setTaskDialogOpen(true) }}>
            {t('personal.tasks.add')}
          </Button>
          <Button size="lg" fullWidth variant="secondary"
            leadingIcon={<Target className="h-4 w-4" aria-hidden="true" />}
            onClick={() => { setGoalForm(EMPTY_GOAL); setGoalTitleError(''); setGoalTargetError(''); setGoalDialogOpen(true) }}>
            {t('personal.goals.add')}
          </Button>
        </div>
      )}

      {/* ── Daily Report card (frosted) ──────────────────────────────────── */}
      {!isPersonal && latestSummary && (
        <button
          type="button"
          onClick={() => navigate('/app/daily-report')}
          className="w-full flex items-center justify-between gap-3 rounded-2xl border border-primary/20 bg-gradient-to-r from-primary-soft to-surface px-4 py-3.5 text-left shadow-sm hover:shadow-md transition-shadow"
        >
          <div className="flex items-center gap-3 min-w-0">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/10">
              <BarChart2 className="h-4 w-4 text-primary" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="text-sm font-bold text-primary truncate">{latestSummary.title}</p>
              <p className="mt-0.5 text-xs text-secondary truncate">{latestSummary.body}</p>
            </div>
          </div>
          <ArrowRight className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
        </button>
      )}

      {/* ── Alert banners ────────────────────────────────────────────────── */}

      {/* Low-stock notification */}
      {lowStockNotif && (
        <button type="button" onClick={() => navigate('/app/stock')}
          className="w-full flex items-center justify-between gap-3 rounded-2xl border border-warning/30 bg-warning-soft px-4 py-3 text-left hover:shadow-sm transition-shadow">
          <div className="flex items-center gap-2.5 min-w-0">
            <AlertTriangle className="h-4 w-4 text-warning shrink-0" aria-hidden="true" />
            <div className="min-w-0">
              <p className="text-sm font-semibold text-text truncate">{lowStockNotif.title}</p>
              <p className="text-xs text-secondary truncate">{lowStockNotif.body}</p>
            </div>
          </div>
          <ArrowRight className="h-4 w-4 text-warning shrink-0" aria-hidden="true" />
        </button>
      )}

      {/* Pending payment notification */}
      {pendingPayNotif && (
        <button type="button" onClick={() => navigate('/app/sales')}
          className="w-full flex items-center justify-between gap-3 rounded-2xl border border-warning/30 bg-warning-soft px-4 py-3 text-left hover:shadow-sm transition-shadow">
          <div className="flex items-center gap-2.5 min-w-0">
            <Receipt className="h-4 w-4 text-warning shrink-0" aria-hidden="true" />
            <div className="min-w-0">
              <p className="text-sm font-semibold text-text truncate">{pendingPayNotif.title}</p>
              <p className="text-xs text-secondary truncate">{pendingPayNotif.body}</p>
            </div>
          </div>
          <ArrowRight className="h-4 w-4 text-warning shrink-0" aria-hidden="true" />
        </button>
      )}

      {/* ── Money in / out: customer receivables + supplier payables ──────── */}
      {showReceivables && (
        <div className="rounded-2xl border border-border bg-surface px-4 py-1 shadow-sm">
          <p className="pt-3 pb-1 text-[10px] font-bold uppercase tracking-widest text-secondary">
            {t('home.receivablesSection')}
          </p>
          <div className="divide-y divide-border">
            {customerOwing > 0 && (
              <button type="button" onClick={() => navigate('/app/customers')}
                className="flex w-full items-center justify-between gap-2 py-2.5 text-left hover:opacity-80 transition-opacity">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="text-sm text-secondary truncate">{t('home.customersOwe')}</span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="text-sm font-bold text-warning tabular-nums">{fmtETBCompact(customerOwing)}</span>
                  <ArrowRight className="h-3 w-3 text-secondary" aria-hidden="true" />
                </div>
              </button>
            )}
            {supplierOwing > 0 && (
              <button type="button" onClick={() => navigate('/app/purchases')}
                className="flex w-full items-center justify-between gap-2 py-2.5 text-left hover:opacity-80 transition-opacity">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="text-sm text-secondary truncate">{t('home.youOweSuppliers')}</span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="text-sm font-bold text-danger tabular-nums">{fmtETBCompact(supplierOwing)}</span>
                  <ArrowRight className="h-3 w-3 text-secondary" aria-hidden="true" />
                </div>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Pending payments banner */}
      {s.pendingRevenue > 0 && (
        <button type="button" onClick={() => navigate('/app/sales')}
          className="w-full flex items-center justify-between gap-3 rounded-2xl border border-warning/30 bg-warning-soft px-4 py-3 text-left hover:shadow-sm transition-shadow">
          <div className="flex items-center gap-2.5 min-w-0">
            <AlertTriangle className="h-4 w-4 text-warning shrink-0" aria-hidden="true" />
            <span className="text-sm font-medium text-text truncate">
              {t('home.pendingBanner', { amount: fmtETB(s.pendingRevenue) })}
            </span>
          </div>
          <ArrowRight className="h-4 w-4 text-warning shrink-0" aria-hidden="true" />
        </button>
      )}

      {/* COGS incomplete banner */}
      {!isPersonal && !bizConfig.isServiceBased && s.sales.length > 0 &&
        products.some(p => !p.is_service && p.stock_quantity !== SERVICE_STOCK_SENTINEL && (p.cost_price === null || p.cost_price === undefined)) && (
        <button type="button" onClick={() => navigate('/app/stock')}
          className="w-full flex items-start justify-between gap-3 rounded-2xl border border-warning/30 bg-warning-soft px-4 py-3 text-left hover:shadow-sm transition-shadow">
          <div className="flex items-start gap-2.5 min-w-0">
            <AlertTriangle className="h-4 w-4 text-warning shrink-0 mt-0.5" aria-hidden="true" />
            <div className="min-w-0">
              <p className="text-sm font-semibold text-text">{t('home.cogsMissingTitle')}</p>
              <p className="text-xs text-secondary">{t('home.cogsMissingDesc')}</p>
            </div>
          </div>
          <ArrowRight className="h-4 w-4 text-warning shrink-0 mt-0.5" aria-hidden="true" />
        </button>
      )}

      {/* ── Inventory valuation (product businesses only) ────────────────── */}
      {showInventory && (retailValueStr !== null || costValueStr !== null) && (
        <div className="rounded-2xl border border-border bg-surface px-4 py-1 shadow-sm">
          <p className="pt-3 pb-1 text-[10px] font-bold uppercase tracking-widest text-secondary">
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

      {/* ── Quick-action tiles (business only) ───────────────────────────── */}
      {!isPersonal && (
        <div className="space-y-2">
          <h2 className="text-[10px] font-bold uppercase tracking-widest text-secondary px-0.5">
            {t('home.otherOptions')}
          </h2>
          <div className="grid grid-cols-4 gap-2">
            {[
              { icon: <Users className="h-5 w-5" />,       label: bizConfig.isServiceBased ? t('nav.clients') : t('nav.customers'), route: '/app/customers', iconBg: 'bg-success-soft', iconColor: 'text-success'  },
              { icon: <Users className="h-5 w-5" />,       label: t('nav.staff'),              route: '/app/staff',     iconBg: 'bg-warning-soft', iconColor: 'text-warning'  },
              { icon: <Truck className="h-5 w-5" />,       label: t('home.quickSuppliers'),    route: '/app/suppliers', iconBg: 'bg-info-soft',    iconColor: 'text-info'     },
              { icon: <ShoppingBag className="h-5 w-5" />, label: t('home.quickReceiveStock'), route: '/app/purchases', iconBg: 'bg-primary-soft', iconColor: 'text-primary'  },
            ].map(a => (
              <QuickTile
                key={a.route}
                icon={a.icon}
                label={a.label}
                iconBg={a.iconBg}
                iconColor={a.iconColor}
                onClick={() => navigate(a.route)}
              />
            ))}
          </div>
        </div>
      )}

      {/* ── Expired / expiring banners ───────────────────────────────────── */}
      {expiredItems.length > 0 && (
        <button type="button" onClick={() => navigate('/app/stock')}
          className="w-full flex items-start justify-between gap-3 rounded-2xl border border-danger bg-danger-soft px-4 py-3 text-left hover:shadow-sm transition-shadow">
          <div className="flex items-start gap-2.5 min-w-0">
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

      {expiredItems.length === 0 && expiringItems.length > 0 && (
        <button type="button" onClick={() => navigate('/app/stock')}
          className="w-full flex items-start justify-between gap-3 rounded-2xl border border-warning/30 bg-warning-soft px-4 py-3 text-left hover:shadow-sm transition-shadow">
          <div className="flex items-start gap-2.5 min-w-0">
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

      {/* ── Low-stock banner (product businesses only) ───────────────────── */}
      {!bizConfig.isServiceBased && lowStockItems.length > 0 && (
        <button type="button" onClick={() => navigate('/app/stock')}
          className="w-full flex items-center justify-between gap-3 rounded-2xl border border-danger/20 bg-danger-soft px-4 py-3 text-left hover:shadow-sm transition-shadow">
          <div className="flex items-center gap-2.5 min-w-0">
            <AlertTriangle className="h-4 w-4 text-danger shrink-0" aria-hidden="true" />
            <span className="text-sm font-medium text-text truncate">
              {t('home.lowStockBanner', { count: lowStockItems.length })}
            </span>
          </div>
          <ArrowRight className="h-4 w-4 text-danger shrink-0" aria-hidden="true" />
        </button>
      )}

      {/* ── Personal: today's tasks ──────────────────────────────────────── */}
      {isPersonal && (
        <div className="rounded-2xl border border-border bg-surface px-4 py-3 shadow-sm">
          <div className="flex items-center justify-between mb-3">
            <p className="text-sm font-bold text-text">{t('personal.overview.todayTasks', { count: todayTasks.length })}</p>
            <button type="button" onClick={() => navigate('/app/tasks')}
              className="text-xs font-semibold text-primary hover:underline flex items-center gap-1">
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
        <div className="rounded-2xl border border-border bg-surface px-4 py-3 shadow-sm">
          <div className="flex items-center justify-between mb-3">
            <p className="text-sm font-bold text-text">{t('personal.overview.activeGoals', { count: activeGoals.length })}</p>
            <button type="button" onClick={() => navigate('/app/goals')}
              className="text-xs font-semibold text-primary hover:underline flex items-center gap-1">
              {t('overview.viewAll')} <ArrowRight className="h-3 w-3" aria-hidden="true" />
            </button>
          </div>
          <div className="space-y-3">
            {activeGoals.slice(0, 3).map(goal => {
              const p = goal.target_value > 0 ? Math.min(100, Math.round((goal.current_value / goal.target_value) * 100)) : 0
              return (
                <div key={goal.id}>
                  <div className="flex justify-between text-xs mb-1.5">
                    <span className="font-semibold text-text truncate">{goal.title}</span>
                    <span className="shrink-0 ml-2 text-secondary">{p}%</span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-primary-soft">
                    <div className={`h-full rounded-full transition-all duration-500 ${p >= 100 ? 'bg-success' : 'bg-primary'}`} style={{ width: `${p}%` }} />
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}

      {/* ── Connected businesses (personal) ─────────────────────────────── */}
      {isPersonal && businesses.filter(b => b.type !== 'personal').length > 0 && (
        <div className="rounded-2xl border border-border bg-surface px-4 py-3 shadow-sm">
          <div className="flex items-center justify-between mb-3">
            <div>
              <p className="text-sm font-bold text-text">{t('personal.overview.businessMoney')}</p>
              <p className="text-xs text-secondary mt-0.5">{t('personal.overview.businessMoneyDesc')}</p>
            </div>
            <button onClick={() => navigate('/app/transfers')} className="text-xs font-semibold text-primary hover:underline">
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
                  className="shrink-0 text-xs font-semibold text-primary border border-primary/25 rounded-xl px-2.5 py-1 hover:bg-primary-soft transition-colors"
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
        <div className="rounded-2xl border border-border bg-surface px-4 py-3 shadow-sm">
          <div className="flex items-center justify-between mb-3">
            <p className="text-sm font-bold text-text">{t('personal.overview.recentTransfers')}</p>
            <button onClick={() => navigate('/app/transfers')} className="text-xs font-semibold text-primary hover:underline">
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
                <span className="shrink-0 text-sm font-bold text-success tabular-nums">+ETB {tx.amount.toLocaleString('en-ET')}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ── Recent sales ─────────────────────────────────────────────────── */}
      {!isPersonal && (
        <section>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-[10px] font-bold uppercase tracking-widest text-secondary">
              {t('overview.recentSales')}
            </h2>
            <button type="button" onClick={() => navigate('/app/sales')}
              className="flex items-center gap-1 text-xs font-semibold text-primary hover:underline">
              {t('overview.viewAll')}
              <ArrowRight className="h-3 w-3" aria-hidden="true" />
            </button>
          </div>
          {s.sales.length === 0 ? (
            <div className="rounded-2xl border border-border px-4 py-8 text-center bg-surface">
              <p className="text-sm text-secondary">{t('overview.noSales')}</p>
              <Button variant="secondary" size="sm" className="mt-3" onClick={() => navigate('/app/pos')}>
                {t('home.newSale')}
              </Button>
            </div>
          ) : (
            <div className="divide-y divide-border rounded-2xl border border-border overflow-hidden shadow-sm">
              {s.sales.slice(0, 5).map(sale => (
                <div key={sale.id} className="flex items-center gap-3 bg-surface px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-text">{sale.sale_number}</p>
                    <p className="text-xs text-secondary">{fmtSaleDate(sale.sold_at)}</p>
                  </div>
                  <StatusBadge tone={sale.payment_status === 'paid' ? 'success' : 'warning'} dot>
                    {t(`sales.status.${sale.payment_status}`)}
                  </StatusBadge>
                  <span className="shrink-0 text-sm font-bold tabular-nums text-text">{fmtETB(sale.total)}</span>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* ── View full report ─────────────────────────────────────────────── */}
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

    {/* ── Quick-add expense dialog ─────────────────────────────────────────── */}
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
