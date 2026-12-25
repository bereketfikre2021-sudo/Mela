/**
 * ReportsPage — redesigned 2026.
 *
 * Personal workspace: a personal finance dashboard — income vs expenses,
 * savings rate, income by source, expense breakdown, task completion,
 * and goal progress. No sale/product tables.
 *
 * Business workspace: redesigned analytics with the same data as before
 * but a cleaner layout — prominent KPI tiles, proportional bars,
 * grouped sections with inline charts.
 */
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import {
  AlertTriangle,
  ArrowRight,
  BarChart2,
  CheckSquare,
  CreditCard,
  Target,
  TrendingDown,
  TrendingUp,
  Wallet,
  Layers,
  Receipt,
  Users,
} from 'lucide-react'

import { Button } from '../design-system/Button'
import { EmptyState } from '../design-system/EmptyState'
import { Skeleton } from '../design-system/LoadingState'
import { DatePicker } from '../design-system/DatePicker'
import { type Period, periodRange } from '../modules/overview/dateRange'
import { type ReportData, getReportData } from '../modules/reports/reportData'
import { useSubscription } from '../modules/subscriptions/SubscriptionContext'
import { useAuth } from '../modules/auth/AuthContext'
import { getBusinessConfig, getEffectiveType } from '../modules/auth/businessConfig'
import { Breadcrumb } from '../components/Breadcrumb'
import { ExportButton } from '../components/ExportButton'
import { xlsxETB } from '../lib/exportXlsx'
import { tasksGetAll, goalsGetAll } from '../modules/personal/db'
import type { Task, Goal } from '../modules/personal/types'

// ── Helpers ────────────────────────────────────────────────────────────────

function fmtETB(n: number) {
  return `ETB ${n.toLocaleString('en-ET', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}
function fmtETBCompact(n: number) {
  if (Math.abs(n) >= 1_000_000) return `ETB ${(n / 1_000_000).toFixed(1)}M`
  if (Math.abs(n) >= 1_000)     return `ETB ${(n / 1_000).toFixed(1)}K`
  return `ETB ${n.toFixed(0)}`
}
function fmtQty(n: number) {
  return n % 1 === 0 ? n.toFixed(0) : n.toFixed(2)
}
function fmtMonth(yyyyMM: string, lang = 'en') {
  const [y, m] = yyyyMM.split('-')
  return new Date(Number(y), Number(m) - 1, 1)
    .toLocaleDateString(lang === 'am' ? 'am-ET' : 'en-ET', { year: 'numeric', month: 'long' })
}
function fmtDate(yyyyMMDD: string, lang = 'en') {
  const [y, m, d] = yyyyMMDD.split('-')
  return new Date(Number(y), Number(m) - 1, Number(d))
    .toLocaleDateString(lang === 'am' ? 'am-ET' : 'en-ET', { month: 'short', day: 'numeric' })
}

// ── Shared primitives ──────────────────────────────────────────────────────

/** Horizontal proportional bar with optional label on the right. */
function Bar({
  value, max, label, color = 'bg-primary',
}: {
  value: number; max: number; label?: string; color?: string
}) {
  const pct = max > 0 ? Math.min(100, Math.round((value / max) * 100)) : 0
  return (
    <div className="flex items-center gap-2.5">
      <div className="h-2 flex-1 overflow-hidden rounded-full bg-primary-soft">
        <div
          className={`h-full rounded-full transition-all duration-500 ${color}`}
          style={{ width: `${pct}%` }}
          role="meter"
          aria-label={label}
          aria-valuenow={pct}
          aria-valuemin={0}
          aria-valuemax={100}
        />
      </div>
      <span className="w-9 shrink-0 text-right text-xs tabular-nums text-secondary">{pct}%</span>
    </div>
  )
}

/** KPI tile used in the summary grid. */
function KpiTile({
  label, value, sub, icon, variant = 'default',
}: {
  label: string
  value: string
  sub?: string
  icon?: React.ReactNode
  variant?: 'default' | 'primary' | 'success' | 'danger' | 'warning'
}) {
  const styles = {
    default:  'bg-surface border border-border',
    primary:  'bg-primary text-white',
    success:  'bg-success-soft border border-success/20',
    danger:   'bg-danger-soft border border-danger/20',
    warning:  'bg-warning-soft border border-warning/20',
  }
  const labelColor = {
    default:  'text-secondary',
    primary:  'text-white/70',
    success:  'text-success/70',
    danger:   'text-danger/70',
    warning:  'text-warning/70',
  }
  const valueColor = {
    default:  'text-text',
    primary:  'text-white',
    success:  'text-success',
    danger:   'text-danger',
    warning:  'text-warning',
  }
  const subColor = {
    default:  'text-muted',
    primary:  'text-white/60',
    success:  'text-success/60',
    danger:   'text-danger/60',
    warning:  'text-warning/60',
  }
  return (
    <div className={`rounded-xl p-4 ${styles[variant]}`}>
      {icon && <div className="mb-2">{icon}</div>}
      <p className={`text-xs font-medium ${labelColor[variant]}`}>{label}</p>
      <p className={`mt-1 text-2xl font-bold tabular-nums leading-tight ${valueColor[variant]}`}>{value}</p>
      {sub && <p className={`mt-0.5 text-xs ${subColor[variant]}`}>{sub}</p>}
    </div>
  )
}

/** Row in a data section. */
function DataRow({
  label, value, sub, tone,
}: {
  label: string; value: string; sub?: string; tone?: 'danger' | 'success' | 'warning' | 'muted'
}) {
  const vc = tone === 'danger' ? 'text-danger' : tone === 'success' ? 'text-success' : tone === 'warning' ? 'text-warning' : tone === 'muted' ? 'text-muted' : 'text-text'
  return (
    <div className="flex items-baseline justify-between gap-4 px-4 py-3">
      <span className="text-sm text-text">{label}</span>
      <div className="shrink-0 text-right">
        <span className={`text-sm font-semibold tabular-nums ${vc}`}>{value}</span>
        {sub && <p className="mt-0.5 text-xs text-secondary">{sub}</p>}
      </div>
    </div>
  )
}

/** Section container with optional title. */
function Section({ title, children, action }: { title?: string; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="space-y-2">
      {title && (
        <div className="flex items-center justify-between gap-2 px-0.5">
          <h2 className="text-xs font-medium text-secondary">{title}</h2>
          {action}
        </div>
      )}
      {children}
    </div>
  )
}

type PeriodId = Exclude<Period, 'custom'>
const PERIOD_IDS: PeriodId[] = ['today', 'week', 'month']

function PeriodSelector({
  period,
  onChange,
}: {
  period: Period
  onChange: (p: Period) => void
}) {
  const { t } = useTranslation()
  return (
    <div className="flex gap-1.5 overflow-x-auto scrollbar-none">
      {PERIOD_IDS.map(id => (
        <button
          key={id}
          type="button"
          onClick={() => onChange(id)}
          className={[
            'shrink-0 rounded-xl px-4 py-2 text-xs font-semibold transition-all duration-150',
            period === id
              ? 'bg-primary text-white shadow-sm'
              : 'bg-surface border border-border text-secondary hover:text-text hover:border-primary/30',
          ].join(' ')}
        >
          {t(`reports.period.${id}`)}
        </button>
      ))}
      <button
        type="button"
        onClick={() => onChange('custom')}
        className={[
          'shrink-0 rounded-xl px-4 py-2 text-xs font-semibold transition-all duration-150',
          period === 'custom'
            ? 'bg-primary text-white shadow-sm'
            : 'bg-surface border border-border text-secondary hover:text-text hover:border-primary/30',
        ].join(' ')}
      >
        {t('reports.period.custom')}
      </button>
    </div>
  )
}

/** Tab strip. */
function TabStrip<T extends string>({
  tabs,
  active,
  onChange,
}: {
  tabs: { id: T; label: string; icon?: React.ReactNode }[]
  active: T
  onChange: (id: T) => void
}) {
  return (
    <div className="flex gap-1 overflow-x-auto scrollbar-none rounded-xl border border-border bg-background p-1">
      {tabs.map(tab => (
        <button
          key={tab.id}
          type="button"
          onClick={() => onChange(tab.id)}
          className={[
            'shrink-0 flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition-all duration-150',
            active === tab.id
              ? 'bg-surface text-text shadow-sm border border-border'
              : 'text-secondary hover:text-text',
          ].join(' ')}
        >
          {tab.icon && <span className="opacity-70">{tab.icon}</span>}
          {tab.label}
        </button>
      ))}
    </div>
  )
}

function UpgradePrompt({ navigate }: { navigate: (path: string) => void }) {
  const { t } = useTranslation()
  return (
    <EmptyState
      title={t('subscription.upgradeRequired')}
      description={t('subscription.reportsUpgradeDesc')}
      action={<Button size="sm" onClick={() => navigate('/app/subscription')}>{t('subscription.upgradeButton')}</Button>}
    />
  )
}

// ══════════════════════════════════════════════════════════════════════════════
// PERSONAL REPORTS
// ══════════════════════════════════════════════════════════════════════════════

type PersonalTab = 'overview' | 'cashflow' | 'goals' | 'expenses'

function PersonalReports({
  r,
  hasAdvancedReports,
  navigate,
  tasks,
  goals,
}: {
  r: ReportData
  hasAdvancedReports: boolean
  navigate: (p: string) => void
  tasks: Task[]
  goals: Goal[]
}) {
  const { t, i18n } = useTranslation()
  const lang = i18n.resolvedLanguage ?? 'en'
  const [tab, setTab] = useState<PersonalTab>('overview')

  const totalIncome   = r.paidRevenue
  const totalExpenses = r.totalExpenses
  const balance       = totalIncome - totalExpenses
  const savingsRate   = totalIncome > 0 ? Math.round((balance / totalIncome) * 100) : null
  const maxExpCat     = r.expensesByCategory[0]?.totalAmount ?? 1
  const maxIncSrc     = r.incomeBySource[0]?.totalAmount ?? 1

  // Task stats
  const doneTasks    = tasks.filter(t => t.completed)
  const pendingTasks = tasks.filter(t => !t.completed)
  const highPriority = pendingTasks.filter(t => t.priority === 'high')

  // Goal stats
  const activeGoals    = goals.filter(g => !g.completed)
  const completedGoals = goals.filter(g => g.completed)
  const nearGoals      = activeGoals.filter(g => {
    const p = g.target_value > 0 ? (g.current_value / g.target_value) : 0
    return p >= 0.75
  })

  const personalTabs: { id: PersonalTab; label: string; icon: React.ReactNode }[] = [
    { id: 'overview',  label: t('reports.tab.overview'),  icon: <BarChart2 className="h-3.5 w-3.5" /> },
    { id: 'cashflow',  label: t('reports.tab.cashflow'),  icon: <Wallet className="h-3.5 w-3.5" />   },
    { id: 'goals',     label: t('reports.tab.goals'),     icon: <Target className="h-3.5 w-3.5" />   },
    { id: 'expenses',  label: t('reports.tab.expenses'),  icon: <Receipt className="h-3.5 w-3.5" />  },
  ]

  return (
    <div className="space-y-5">
      <TabStrip tabs={personalTabs} active={tab} onChange={setTab} />

      {/* ── OVERVIEW ──────────────────────────────────────────────────────── */}
      {tab === 'overview' && (
        <div className="space-y-5">
          {/* KPI grid */}
          <div className="grid grid-cols-2 gap-3">
            <KpiTile
              variant="primary"
              label={t('overview.metric.revenue')}
              value={fmtETBCompact(totalIncome)}
              icon={<TrendingUp className="h-4 w-4 text-white/80" />}
            />
            <KpiTile
              variant="danger"
              label={t('overview.metric.expenses')}
              value={fmtETBCompact(totalExpenses)}
              icon={<TrendingDown className="h-4 w-4 text-danger/80" />}
            />
            <KpiTile
              variant={balance >= 0 ? 'success' : 'danger'}
              label={balance >= 0 ? t('reports.personal.surplus') : t('reports.personal.deficit')}
              value={fmtETBCompact(Math.abs(balance))}
              sub={balance >= 0 ? t('reports.personal.moneySaved') : t('reports.personal.overspent')}
            />
            <KpiTile
              variant={savingsRate !== null && savingsRate >= 20 ? 'success' : savingsRate !== null && savingsRate < 0 ? 'danger' : 'warning'}
              label={t('reports.personal.savingsRate')}
              value={savingsRate !== null ? `${savingsRate}%` : '—'}
              sub={savingsRate !== null && savingsRate >= 20 ? t('reports.personal.greatJob') : savingsRate !== null && savingsRate >= 0 ? t('reports.personal.roomToSave') : t('reports.personal.spendingOverIncome')}
            />
          </div>

          {/* Income vs expenses visual balance */}
          {(totalIncome > 0 || totalExpenses > 0) && (
            <Section title={t('reports.section.incomeVsExpenses')}>
              <div className="rounded-xl border border-border bg-surface p-4 space-y-4">
                <div className="space-y-2">
                  <div className="flex justify-between text-xs text-secondary mb-1">
                    <span>{t('reports.tab.income')}</span>
                    <span className="tabular-nums font-semibold text-text">{fmtETBCompact(totalIncome)}</span>
                  </div>
                  <div className="h-3 w-full overflow-hidden rounded-full bg-primary-soft">
                    <div className="h-full rounded-full bg-primary transition-all duration-500" style={{ width: '100%' }} />
                  </div>
                  <div className="flex justify-between text-xs text-secondary mt-3 mb-1">
                    <span>{t('reports.tab.expenses')}</span>
                    <span className="tabular-nums font-semibold text-text">{fmtETBCompact(totalExpenses)}</span>
                  </div>
                  <div className="h-3 w-full overflow-hidden rounded-full bg-danger-soft">
                    <div
                      className="h-full rounded-full bg-danger transition-all duration-500"
                      style={{ width: `${totalIncome > 0 ? Math.min(100, Math.round((totalExpenses / totalIncome) * 100)) : 100}%` }}
                    />
                  </div>
                </div>
              </div>
            </Section>
          )}

          {/* Top income sources */}
          {r.incomeBySource.length > 0 && (
            <Section title={t('reports.section.incomeSources')}>
              <div className="rounded-xl border border-border bg-surface divide-y divide-border overflow-hidden">
                {r.incomeBySource.slice(0, 5).map(src => (
                  <div key={src.source} className="px-4 py-3 space-y-2">
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-sm font-medium text-text">{t(`income.sources.${src.source}`)}</span>
                      <div className="text-right shrink-0">
                        <span className="text-sm font-bold tabular-nums text-text">{fmtETBCompact(src.totalAmount)}</span>
                        <span className="ml-2 text-xs text-muted">{src.transactionCount}×</span>
                      </div>
                    </div>
                    <Bar value={src.totalAmount} max={maxIncSrc} label={t(`income.sources.${src.source}`)} color="bg-primary" />
                  </div>
                ))}
              </div>
            </Section>
          )}

          {/* Task snapshot */}
          <Section
            title={t('reports.tab.goals')}
            action={<button type="button" onClick={() => navigate('/app/tasks')} className="flex items-center gap-1 text-xs font-semibold text-primary hover:underline">{t('reports.tasks.viewAll')} <ArrowRight className="h-3 w-3" /></button>}
          >
            <div className="grid grid-cols-3 gap-2">
              {[
                { label: t('reports.tasks.pending'),     value: String(pendingTasks.length),  variant: pendingTasks.length > 0 ? 'warning' as const : 'default' as const },
                { label: t('reports.tasks.highPriority'), value: String(highPriority.length), variant: highPriority.length > 0 ? 'danger' as const : 'default' as const },
                { label: t('reports.tasks.completed'),   value: String(doneTasks.length),     variant: 'success' as const },
              ].map(item => (
                <div key={item.label} className={[
                  'rounded-xl p-3 text-center',
                  item.variant === 'warning' ? 'bg-warning-soft border border-warning/20' :
                  item.variant === 'danger'  ? 'bg-danger-soft border border-danger/20' :
                  item.variant === 'success' ? 'bg-success-soft border border-success/20' :
                  'bg-surface border border-border',
                ].join(' ')}>
                  <p className={[
                    'text-2xl font-bold tabular-nums',
                    item.variant === 'warning' ? 'text-warning' :
                    item.variant === 'danger'  ? 'text-danger' :
                    item.variant === 'success' ? 'text-success' :
                    'text-text',
                  ].join(' ')}>{item.value}</p>
                  <p className="mt-0.5 text-xs font-medium text-secondary">{item.label}</p>
                </div>
              ))}
            </div>
          </Section>

          {totalIncome === 0 && totalExpenses === 0 && (
            <div className="rounded-xl border border-border px-6 py-10 text-center bg-surface">
              <p className="text-sm font-semibold text-text">{t('reports.personal.noData')}</p>
              <p className="mt-1 text-sm text-secondary">{t('reports.personal.noDataDesc')}</p>
              <div className="mt-4 flex justify-center gap-2">
                <Button size="sm" onClick={() => navigate('/app/income')} leadingIcon={<TrendingUp className="h-3.5 w-3.5" />}>
                  {t('reports.personal.addIncome')}
                </Button>
                <Button size="sm" variant="secondary" onClick={() => navigate('/app/expenses')} leadingIcon={<TrendingDown className="h-3.5 w-3.5" />}>
                  {t('reports.personal.addExpense')}
                </Button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ── CASH FLOW ─────────────────────────────────────────────────────── */}
      {tab === 'cashflow' && (
        <div className="space-y-5">
          {!hasAdvancedReports ? <UpgradePrompt navigate={navigate} /> : (
            <>
              {/* Daily breakdown */}
              {(r.dailyIncome.length > 0 || r.dailySales.length > 0) && (
                <Section title={t('reports.section.dayByDay')}>
                  <div className="rounded-xl border border-border bg-surface divide-y divide-border overflow-hidden">
                    {/* Merge daily income + daily expenses by date */}
                    {(() => {
                      // Build a unified day map
                      const days = new Map<string, { income: number; expenses: number }>()
                      for (const d of r.dailyIncome) {
                        const row = days.get(d.date) ?? { income: 0, expenses: 0 }
                        row.income += d.totalAmount
                        days.set(d.date, row)
                      }
                      // Pull expense daily totals from raw expenses
                      for (const e of r.expenses) {
                        const row = days.get(e.expense_date) ?? { income: 0, expenses: 0 }
                        row.expenses += e.amount
                        days.set(e.expense_date, row)
                      }
                      const sorted = [...days.entries()].sort((a, b) => b[0].localeCompare(a[0]))
                      if (sorted.length === 0) return (
                        <div className="px-4 py-8 text-center">
                          <p className="text-sm text-secondary">{t('reports.personal.noCashFlow')}</p>
                        </div>
                      )
                      return sorted.slice(0, 14).map(([date, { income, expenses }]) => {
                        const net = income - expenses
                        return (
                          <div key={date} className="flex items-center gap-3 px-4 py-3">
                            <div className="min-w-0 flex-1">
                              <p className="text-sm font-medium text-text">{fmtDate(date, lang)}</p>
                              <div className="mt-1 flex gap-3 text-xs text-secondary">
                                {income > 0 && <span className="text-success">+{fmtETBCompact(income)}</span>}
                                {expenses > 0 && <span className="text-danger">−{fmtETBCompact(expenses)}</span>}
                              </div>
                            </div>
                            <span className={`shrink-0 text-sm font-bold tabular-nums ${net >= 0 ? 'text-success' : 'text-danger'}`}>
                              {net >= 0 ? '+' : ''}{fmtETBCompact(net)}
                            </span>
                          </div>
                        )
                      })
                    })()}
                  </div>
                </Section>
              )}

              {r.monthlyIncome.length > 0 && (
                <Section title={t('reports.section.monthly')}>
                  <div className="rounded-xl border border-border bg-surface divide-y divide-border overflow-hidden">
                    {r.monthlyIncome.map(mo => {
                      const monthExpenses = r.monthlyExpenses.find(e => e.month === mo.month)?.totalAmount ?? 0
                      const net = mo.totalAmount - monthExpenses
                      return (
                        <div key={mo.month} className="px-4 py-3">
                          <div className="flex items-center justify-between gap-3 mb-2">
                            <span className="text-sm font-semibold text-text">{fmtMonth(mo.month, lang)}</span>
                            <span className={`text-sm font-bold tabular-nums ${net >= 0 ? 'text-success' : 'text-danger'}`}>
                              {net >= 0 ? '+' : ''}{fmtETBCompact(net)}
                            </span>
                          </div>
                          <div className="flex gap-3 text-xs text-secondary">
                            <span>In: <span className="font-semibold text-text">{fmtETBCompact(mo.totalAmount)}</span></span>
                            <span>Out: <span className="font-semibold text-text">{fmtETBCompact(monthExpenses)}</span></span>
                            <span>{mo.transactionCount} {t('reports.entries')}</span>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                </Section>
              )}

              {r.dailyIncome.length === 0 && r.monthlyIncome.length === 0 && (
                <div className="rounded-xl border border-border px-6 py-10 text-center bg-surface">
                  <p className="text-sm text-secondary">{t('reports.personal.noCashFlow')}</p>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* ── GOALS ─────────────────────────────────────────────────────────── */}
      {tab === 'goals' && (
        <div className="space-y-5">
          {/* Stats strip */}
          <div className="grid grid-cols-3 gap-2">
            {[
              { label: t('reports.goals.active'),  value: String(activeGoals.length),    variant: 'default' as const },
              { label: t('reports.goals.nearDone'), value: String(nearGoals.length),      variant: nearGoals.length > 0 ? 'warning' as const : 'default' as const },
              { label: t('reports.goals.done'),     value: String(completedGoals.length), variant: completedGoals.length > 0 ? 'success' as const : 'default' as const },
            ].map(item => (
              <div key={item.label} className={[
                'rounded-xl p-3 text-center',
                item.variant === 'warning' ? 'bg-warning-soft border border-warning/20' :
                item.variant === 'success' ? 'bg-success-soft border border-success/20' :
                'bg-surface border border-border',
              ].join(' ')}>
                <p className={[
                  'text-2xl font-bold tabular-nums',
                  item.variant === 'warning' ? 'text-warning' :
                  item.variant === 'success' ? 'text-success' : 'text-text',
                ].join(' ')}>{item.value}</p>
                <p className="mt-0.5 text-xs font-medium text-secondary">{item.label}</p>
              </div>
            ))}
          </div>

          {activeGoals.length > 0 && (
            <Section title={t('reports.section.activeGoals')}>
              <div className="rounded-xl border border-border bg-surface divide-y divide-border overflow-hidden">
                {activeGoals.map(goal => {
                  const pct = goal.target_value > 0
                    ? Math.min(100, Math.round((goal.current_value / goal.target_value) * 100))
                    : 0
                  const isNear    = pct >= 75
                  const barColor  = pct >= 100 ? 'bg-success' : isNear ? 'bg-warning' : 'bg-primary'
                  const daysLeft  = goal.target_date
                    ? Math.ceil((new Date(goal.target_date).getTime() - Date.now()) / 86_400_000)
                    : null
                  return (
                    <div key={goal.id} className="px-4 py-3.5 space-y-2.5">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-text truncate">{goal.title}</p>
                          {goal.target_date && (
                            <p className={`text-xs mt-0.5 ${daysLeft !== null && daysLeft < 7 ? 'text-danger' : 'text-secondary'}`}>
                              {daysLeft !== null && daysLeft >= 0
                                ? t('reports.goals.daysLeft', { count: daysLeft })
                                : daysLeft !== null && daysLeft < 0
                                ? t('reports.goals.overdue')
                                : ''}
                            </p>
                          )}
                        </div>
                        <div className="text-right shrink-0">
                          <p className="text-sm font-bold tabular-nums text-text">
                            {goal.current_value.toLocaleString()} <span className="text-xs font-normal text-secondary">/ {goal.target_value.toLocaleString()} {goal.unit}</span>
                          </p>
                          <p className={`text-xs font-semibold ${isNear ? 'text-warning' : 'text-secondary'}`}>{pct}%</p>
                        </div>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-primary-soft">
                        <div className={`h-full rounded-full transition-all duration-500 ${barColor}`} style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  )
                })}
              </div>
            </Section>
          )}

          {/* Completed goals */}
          {completedGoals.length > 0 && (
            <Section title={t('reports.section.completedGoals')}>
              <div className="rounded-xl border border-border bg-surface divide-y divide-border overflow-hidden">
                {completedGoals.slice(0, 5).map(goal => (
                  <div key={goal.id} className="flex items-center gap-3 px-4 py-3">
                    <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-success-soft">
                      <CheckSquare className="h-3.5 w-3.5 text-success" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-text truncate">{goal.title}</p>
                      <p className="text-xs text-secondary">{goal.target_value.toLocaleString()} {goal.unit}</p>
                    </div>
                  </div>
                ))}
              </div>
            </Section>
          )}

          {activeGoals.length === 0 && completedGoals.length === 0 && (
            <div className="rounded-xl border border-border px-6 py-10 text-center bg-surface">
              <Target className="mx-auto h-8 w-8 text-muted mb-3" />
              <p className="text-sm font-semibold text-text">{t('reports.personal.noGoals')}</p>
              <p className="mt-1 text-sm text-secondary">{t('reports.personal.noGoalsDesc')}</p>
              <Button size="sm" className="mt-4" onClick={() => navigate('/app/goals')}>
                {t('reports.personal.setGoal')}
              </Button>
            </div>
          )}

          {/* Pending tasks quick view */}
          {pendingTasks.length > 0 && (
            <Section
              title={t('reports.section.pendingTasks')}
              action={
                <button type="button" onClick={() => navigate('/app/tasks')}
                  className="flex items-center gap-1 text-xs font-semibold text-primary hover:underline">
                  {t('reports.goals.viewAll')} <ArrowRight className="h-3 w-3" />
                </button>
              }
            >
              <div className="rounded-xl border border-border bg-surface divide-y divide-border overflow-hidden">
                {pendingTasks.slice(0, 5).map(task => (
                  <div key={task.id} className="flex items-center gap-3 px-4 py-3">
                    <span className={`h-2 w-2 shrink-0 rounded-full ${
                      task.priority === 'high' ? 'bg-danger' :
                      task.priority === 'medium' ? 'bg-warning' : 'bg-muted'
                    }`} />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm text-text truncate">{task.title}</p>
                      {task.due_date && <p className="text-xs text-secondary">{fmtDate(task.due_date, lang)}</p>}
                    </div>
                    <span className={`shrink-0 rounded-lg px-2 py-0.5 text-xs font-semibold ${
                      task.priority === 'high' ? 'bg-danger-soft text-danger' :
                      task.priority === 'medium' ? 'bg-warning-soft text-warning' :
                      'bg-background text-muted'
                    }`}>
                      {t(`reports.tasks.priority.${task.priority}`)}
                    </span>
                  </div>
                ))}
              </div>
            </Section>
          )}
        </div>
      )}

      {/* ── EXPENSES ──────────────────────────────────────────────────────── */}
      {tab === 'expenses' && (
        <div className="space-y-5">
          {!hasAdvancedReports ? <UpgradePrompt navigate={navigate} /> : (
            <>
              {r.expensesByCategory.length > 0 ? (
                <>
                  <Section title={t('reports.section.byCategory')}>
                    <div className="rounded-xl border border-border bg-surface divide-y divide-border overflow-hidden">
                      {r.expensesByCategory.map(cat => (
                        <div key={cat.category} className="px-4 py-3 space-y-2">
                          <div className="flex items-center justify-between gap-3">
                            <span className="text-sm font-medium text-text">
                              {t(`expenses.categories.${cat.category}`)}
                            </span>
                            <div className="text-right shrink-0">
                              <span className="text-sm font-bold tabular-nums text-text">{fmtETBCompact(cat.totalAmount)}</span>
                              <span className="ml-2 text-xs text-muted">{cat.transactionCount}×</span>
                            </div>
                          </div>
                          <Bar value={cat.totalAmount} max={maxExpCat} label={t(`expenses.categories.${cat.category}`)} color="bg-danger" />
                        </div>
                      ))}
                    </div>
                  </Section>

                  {/* Monthly */}
                  {r.monthlyExpenses.length > 0 && (
                    <Section title="Monthly">
                      <div className="rounded-xl border border-border bg-surface divide-y divide-border overflow-hidden">
                        {r.monthlyExpenses.map(mo => (
                          <DataRow key={mo.month} label={fmtMonth(mo.month, lang)} value={fmtETB(mo.totalAmount)} />
                        ))}
                      </div>
                    </Section>
                  )}
                </>
              ) : (
                <div className="rounded-xl border border-border px-6 py-10 text-center bg-surface">
                  <p className="text-sm text-secondary">{t('reports.personal.noExpenses')}</p>
                  <Button size="sm" className="mt-4" variant="secondary" onClick={() => navigate('/app/expenses')}>
                    {t('reports.personal.addExpense')}
                  </Button>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  )
}

// ══════════════════════════════════════════════════════════════════════════════
// BUSINESS REPORTS
// ══════════════════════════════════════════════════════════════════════════════

type BusinessTab = 'summary' | 'sales' | 'breakdown' | 'expenses' | 'staff'

function BusinessReports({
  r,
  hasAdvancedReports,
  navigate,
  isService,
  activeBusiness,
  user,
}: {
  r: ReportData
  hasAdvancedReports: boolean
  navigate: (p: string) => void
  isService: boolean
  activeBusiness: { id: string } | null
  user: { id: string } | null
}) {
  const { t, i18n } = useTranslation()
  const lang = i18n.resolvedLanguage ?? 'en'
  const [tab, setTab] = useState<BusinessTab>('summary')

  const maxProductQty = r.topProductsByQuantity[0]?.totalQuantity ?? 1
  const maxProductRev = r.topProductsByRevenue[0]?.totalRevenue   ?? 1
  const maxExpenseCat = r.expensesByCategory[0]?.totalAmount      ?? 1

  const primaryTabs: { id: BusinessTab; label: string; icon: React.ReactNode }[] = [
    { id: 'summary',  label: t('reports.tab.summary'),                                       icon: <BarChart2 className="h-3.5 w-3.5" /> },
    { id: 'sales',    label: isService ? t('reports.tab.services') : t('reports.tab.sales'), icon: <CreditCard className="h-3.5 w-3.5" /> },
    { id: 'expenses', label: t('reports.tab.expenses'),                                       icon: <TrendingDown className="h-3.5 w-3.5" /> },
  ]
  const moreTabs: { id: BusinessTab; label: string; icon: React.ReactNode }[] = [
    { id: 'breakdown', label: isService ? t('reports.tab.topServices') : t('reports.tab.topProducts'), icon: <Layers className="h-3.5 w-3.5" /> },
    { id: 'staff',     label: t('reports.tab.staff'),                                                   icon: <Users className="h-3.5 w-3.5" /> },
  ]
  const bizTabs = [...primaryTabs, ...moreTabs]

  return (
    <div className="space-y-5">
      <TabStrip tabs={bizTabs} active={tab} onChange={setTab} />

      {/* ── SUMMARY ───────────────────────────────────────────────────────── */}
      {tab === 'summary' && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-3">
            <KpiTile
              variant="primary"
              label={isService ? t('reports.metric.serviceRevenue') : t('overview.metric.revenue')}
              value={fmtETBCompact(r.paidRevenue)}
              sub={r.pendingRevenue > 0 ? `+${fmtETBCompact(r.pendingRevenue)} ${t('reports.pending')}` : undefined}
              icon={<TrendingUp className="h-4 w-4 text-white/80" />}
            />
            <KpiTile
              variant="danger"
              label={t('overview.metric.expenses')}
              value={fmtETBCompact(r.totalExpenses)}
              icon={<TrendingDown className="h-4 w-4 text-danger/80" />}
            />
            <KpiTile
              variant={r.netProfit >= 0 ? 'success' : 'danger'}
              label={r.netProfit >= 0 ? t('overview.metric.netProfit') : t('overview.metric.netLoss')}
              value={fmtETBCompact(Math.abs(r.netProfit))}
            />
            <KpiTile
              variant="default"
              label={t('reports.transactions')}
              value={String(r.totalSaleTransactions)}
              sub={r.pendingTransactions > 0 ? `${r.pendingTransactions} ${t('reports.pending')}` : undefined}
            />
          </div>

          {!isService && (r.cogs !== null || r.grossProfit !== null) && (
            <Section title={t('reports.section.profitBreakdown')}>
              <div className="rounded-xl border border-border bg-surface divide-y divide-border overflow-hidden">
                <DataRow label={t('overview.metric.cogs')}
                  value={r.cogs !== null ? fmtETB(r.cogs) : '—'}
                  tone={r.cogs === null ? 'muted' : undefined}
                  sub={r.cogsIncomplete ? t('overview.metric.partial') : undefined}
                />
                <DataRow label={t('overview.metric.grossProfit')}
                  value={r.grossProfit !== null ? fmtETB(r.grossProfit) : '—'}
                  tone={r.grossProfit !== null && r.grossProfit < 0 ? 'danger' : r.grossProfit === null ? 'muted' : undefined}
                  sub={r.cogsIncomplete ? t('overview.metric.partial') : undefined}
                />
                <DataRow label={t('overview.metric.expenses')} value={fmtETB(r.totalExpenses)} tone="danger" />
                <DataRow
                  label={r.netProfit >= 0 ? t('overview.metric.netProfit') : t('overview.metric.netLoss')}
                  value={fmtETB(Math.abs(r.netProfit))}
                  tone={r.netProfit >= 0 ? 'success' : 'danger'}
                />
              </div>
            </Section>
          )}

          {r.totalSaleTransactions === 0 && r.totalExpenses === 0 && (
            <div className="rounded-xl border border-border px-6 py-10 text-center bg-surface">
              <p className="text-sm font-semibold text-text">{t('reports.empty.title')}</p>
              <p className="mt-1 text-sm text-secondary">{t('reports.empty.desc')}</p>
            </div>
          )}
        </div>
      )}

      {/* ── SALES ─────────────────────────────────────────────────────────── */}
      {tab === 'sales' && (
        <div className="space-y-5">
          {!hasAdvancedReports ? <UpgradePrompt navigate={navigate} /> : (
            <>
              {/* Payment method split */}
              {r.salesByPaymentMethod.length > 0 && (
                <Section title={t('reports.section.byPaymentMethod')}>
                  <div className="rounded-xl border border-border bg-surface divide-y divide-border overflow-hidden">
                    {r.salesByPaymentMethod.map(pm => (
                      <div key={pm.method} className="flex items-center justify-between gap-3 px-4 py-3">
                        <div>
                          <p className="text-sm font-medium text-text">{t(`pos.payment.${pm.method}`)}</p>
                          <p className="text-xs text-secondary">{pm.transactionCount} {t('reports.transactions')}</p>
                        </div>
                        <span className="text-sm font-bold tabular-nums text-text">{fmtETBCompact(pm.revenue)}</span>
                      </div>
                    ))}
                  </div>
                </Section>
              )}

              {/* Daily */}
              {r.dailySales.length > 0 && (
                <Section title={isService ? t('reports.section.dailyServices') : t('reports.section.dailySales')}>
                  <div className="rounded-xl border border-border bg-surface divide-y divide-border overflow-hidden">
                    {r.dailySales.map(day => (
                      <div key={day.date} className="flex items-center justify-between gap-3 px-4 py-3">
                        <div>
                          <p className="text-sm font-medium text-text">{fmtDate(day.date, lang)}</p>
                          <p className="text-xs text-secondary">{day.transactionCount} {t('reports.transactions')}</p>
                        </div>
                        <div className="text-right">
                          <p className="text-sm font-bold tabular-nums text-text">{fmtETBCompact(day.revenue)}</p>
                          {day.pending > 0 && <p className="text-xs text-warning">+{fmtETBCompact(day.pending)} {t('reports.pending')}</p>}
                        </div>
                      </div>
                    ))}
                  </div>
                </Section>
              )}

              {/* Monthly */}
              {r.monthlySales.length > 0 && (
                <Section title={isService ? t('reports.section.monthlyServices') : t('reports.section.monthlySales')}>
                  <div className="rounded-xl border border-border bg-surface divide-y divide-border overflow-hidden">
                    {r.monthlySales.map(mo => (
                      <div key={mo.month} className="flex items-center justify-between gap-3 px-4 py-3">
                        <div>
                          <p className="text-sm font-medium text-text">{fmtMonth(mo.month, lang)}</p>
                          <p className="text-xs text-secondary">{mo.transactionCount} {t('reports.transactions')}</p>
                        </div>
                        <span className="text-sm font-bold tabular-nums text-text">{fmtETBCompact(mo.revenue)}</span>
                      </div>
                    ))}
                  </div>
                </Section>
              )}

              {r.dailySales.length === 0 && r.monthlySales.length === 0 && (
                <div className="rounded-xl border border-border px-6 py-10 text-center bg-surface">
                  <p className="text-sm text-secondary">{t('reports.empty.desc')}</p>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* ── BREAKDOWN ─────────────────────────────────────────────────────── */}
      {tab === 'breakdown' && (
        <div className="space-y-5">
          {!hasAdvancedReports ? <UpgradePrompt navigate={navigate} /> : (
            <>
              {r.topProductsByQuantity.length > 0 && (
                <Section title={isService ? t('reports.section.topServicesByQty') : t('reports.section.topProductsByQty')}>
                  <div className="rounded-xl border border-border bg-surface divide-y divide-border overflow-hidden">
                    {r.topProductsByQuantity.map((p, i) => (
                      <div key={p.productName} className="px-4 py-3 space-y-2">
                        <div className="flex items-center justify-between gap-3">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span className="shrink-0 w-5 text-xs font-bold text-muted tabular-nums">{i + 1}</span>
                            <span className="truncate text-sm font-medium text-text">{p.productName}</span>
                          </div>
                          <div className="text-right shrink-0">
                            <span className="text-sm font-bold tabular-nums text-text">{fmtQty(p.totalQuantity)}</span>
                            <span className="ml-1 text-xs text-muted">{t('reports.products.units')}</span>
                          </div>
                        </div>
                        <Bar value={p.totalQuantity} max={maxProductQty} label={p.productName} color="bg-primary" />
                      </div>
                    ))}
                  </div>
                </Section>
              )}

              {r.topProductsByRevenue.length > 0 && (
                <Section title={isService ? t('reports.section.topServicesByRevenue') : t('reports.section.topProductsByRevenue')}>
                  <div className="rounded-xl border border-border bg-surface divide-y divide-border overflow-hidden">
                    {r.topProductsByRevenue.map((p, i) => (
                      <div key={p.productName} className="px-4 py-3 space-y-2">
                        <div className="flex items-center justify-between gap-3">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span className="shrink-0 w-5 text-xs font-bold text-muted tabular-nums">{i + 1}</span>
                            <span className="truncate text-sm font-medium text-text">{p.productName}</span>
                          </div>
                          <span className="shrink-0 text-sm font-bold tabular-nums text-text">{fmtETBCompact(p.totalRevenue)}</span>
                        </div>
                        <Bar value={p.totalRevenue} max={maxProductRev} label={p.productName} color="bg-success" />
                      </div>
                    ))}
                  </div>
                </Section>
              )}

              {r.topProductsByQuantity.length === 0 && (
                <div className="rounded-xl border border-border px-6 py-10 text-center bg-surface">
                  <p className="text-sm text-secondary">{t('reports.empty.desc')}</p>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* ── EXPENSES ──────────────────────────────────────────────────────── */}
      {tab === 'expenses' && (
        <div className="space-y-5">
          {!hasAdvancedReports ? <UpgradePrompt navigate={navigate} /> : (
            <>
              {r.expensesByCategory.length > 0 ? (
                <>
                  <Section title={t('reports.section.expensesByCategory')}>
                    <div className="rounded-xl border border-border bg-surface divide-y divide-border overflow-hidden">
                      {r.expensesByCategory.map(cat => (
                        <div key={cat.category} className="px-4 py-3 space-y-2">
                          <div className="flex items-center justify-between gap-3">
                            <span className="text-sm font-medium text-text">{t(`expenses.categories.${cat.category}`)}</span>
                            <div className="text-right shrink-0">
                              <span className="text-sm font-bold tabular-nums text-text">{fmtETBCompact(cat.totalAmount)}</span>
                              <span className="ml-2 text-xs text-muted">{cat.transactionCount}×</span>
                            </div>
                          </div>
                          <Bar value={cat.totalAmount} max={maxExpenseCat} label={t(`expenses.categories.${cat.category}`)} color="bg-danger" />
                        </div>
                      ))}
                    </div>
                  </Section>

                  {r.monthlyExpenses.length > 0 && (
                    <Section title={t('reports.section.monthlyExpenses')}>
                      <div className="rounded-xl border border-border bg-surface divide-y divide-border overflow-hidden">
                        {r.monthlyExpenses.map(mo => (
                          <DataRow key={mo.month} label={fmtMonth(mo.month, lang)} value={fmtETB(mo.totalAmount)} />
                        ))}
                      </div>
                    </Section>
                  )}
                </>
              ) : (
                <div className="rounded-xl border border-border px-6 py-10 text-center bg-surface">
                  <p className="text-sm text-secondary">{t('reports.empty.desc')}</p>
                </div>
              )}
            </>
          )}
        </div>
      )}
      {/* ── STAFF PERFORMANCE ─────────────────────────────────────────────── */}
      {tab === 'staff' && (
        <div className="space-y-5">
          {!hasAdvancedReports ? <UpgradePrompt navigate={navigate} /> : (
            <StaffPerformanceTab
              activeBusiness={activeBusiness}
              user={user}
              reportRange={r}
            />
          )}
        </div>
      )}
    </div>
  )
}

// ── StaffPerformanceTab ───────────────────────────────────────────────────────

function StaffPerformanceTab({
  activeBusiness,
  user,
}: {
  activeBusiness: { id: string } | null
  user: { id: string } | null
  reportRange: ReportData
}) {
  const { t } = useTranslation()
  const [rows,    setRows]    = useState<import('../modules/staff/api').StaffPerformanceRow[]>([])
  const [loading, setLoading] = useState(false)
  const [loaded,  setLoaded]  = useState(false)

  // Load on first render
  useEffect(() => {
    if (loaded || !activeBusiness || !user) return
    setLoading(true)
    const now   = new Date()
    const start = new Date(now.getFullYear(), now.getMonth(), 1).toISOString()
    const end   = now.toISOString()
    import('../modules/staff/api').then(({ getStaffPerformance }) =>
      getStaffPerformance(user.id, activeBusiness.id, start, end)
    ).then(({ data }) => {
      if (data) setRows(data)
      setLoading(false)
      setLoaded(true)
    })
  }, [activeBusiness, user, loaded])

  function fmtETB2(n: number) {
    return `ETB ${n.toLocaleString('en-ET', { minimumFractionDigits: 2 })}`
  }

  if (loading) {
    return (
      <div className="space-y-3">
        {[1, 2, 3].map(i => <Skeleton key={i} className="h-20 w-full rounded-xl" />)}
      </div>
    )
  }

  if (!rows.length) {
    return (
      <div className="rounded-xl border border-border bg-surface px-6 py-10 text-center">
        <p className="text-sm font-medium text-text">{t('reports.staff.noData')}</p>
        <p className="mt-1 text-xs text-secondary">{t('reports.staff.noDataDesc')}</p>
      </div>
    )
  }

  const maxRevenue = rows.reduce((m, r) => Math.max(m, r.total_revenue), 1)

  return (
    <div className="space-y-3">
      {rows.map(row => (
        <div key={row.staff_id ?? 'owner'} className="rounded-xl border border-border bg-surface p-4">
          <div className="flex items-start justify-between gap-3 mb-3">
            <div className="flex items-center gap-3">
              <div className={[
                'flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-sm font-bold',
                row.staff_id ? 'bg-primary-soft text-primary' : 'bg-background text-secondary border border-border',
              ].join(' ')}>
                {row.staff_name.slice(0, 1).toUpperCase()}
              </div>
              <div>
                <p className="text-sm font-semibold text-text">{row.staff_name}</p>
                <p className="text-xs text-muted">{row.staff_id ? t('reports.staff.member') : t('reports.staff.owner')}</p>
              </div>
            </div>
            <div className="text-right shrink-0">
              <p className="text-sm font-bold text-success">{fmtETB2(row.total_revenue)}</p>
              <p className="text-xs text-muted">{row.sales_count} {t('reports.tab.sales').toLowerCase()}</p>
            </div>
          </div>

          {/* Revenue bar */}
          <div className="mb-3">
            <div className="h-2 w-full overflow-hidden rounded-full bg-primary-soft">
              <div
                className="h-full rounded-full bg-primary transition-all"
                style={{ width: `${Math.round((row.total_revenue / maxRevenue) * 100)}%` }}
              />
            </div>
          </div>

          {/* Expenses row */}
          {Number(row.expenses_count) > 0 && (
            <div className="flex items-center justify-between border-t border-border pt-3 mt-1">
              <p className="text-xs text-secondary">{t('reports.staff.expensesRecorded')}</p>
              <div className="text-right">
                <p className="text-xs font-semibold text-danger">{fmtETB2(row.total_expenses)}</p>
                <p className="text-xs text-muted">{row.expenses_count} {t('reports.entries')}</p>
              </div>
            </div>
          )}
        </div>
      ))}
      <p className="text-center text-xs text-muted pb-1">{t('reports.staff.currentMonth')}</p>
    </div>
  )
}

// ══════════════════════════════════════════════════════════════════════════════
// PAGE SHELL
// ══════════════════════════════════════════════════════════════════════════════

export function ReportsPage() {
  const { t }                  = useTranslation()
  const { hasAdvancedReports } = useSubscription()
  const navigate               = useNavigate()
  const { profile, activeBusiness, user } = useAuth()
  const effType    = getEffectiveType(profile?.type, profile?.subtype)
  const isService  = getBusinessConfig(effType).isServiceBased
  const isPersonal = effType === 'personal'

  const [period,     setPeriod]     = useState<Period>('month')
  const [customFrom, setCustomFrom] = useState('')
  const [customTo,   setCustomTo]   = useState('')
  const [report,     setReport]     = useState<ReportData | null>(null)
  const [loadStatus, setLoadStatus] = useState<'loading' | 'loaded' | 'error'>('loading')
  const [errorMsg,   setErrorMsg]   = useState('')

  // Personal extras — loaded from IndexedDB regardless of period
  const [tasks, setTasks] = useState<Task[]>([])
  const [goals, setGoals] = useState<Goal[]>([])

  function load(p: Period, cf?: string, ct?: string) {
    setLoadStatus('loading')
    const range = periodRange(p, cf, ct)
    getReportData(range, isPersonal, activeBusiness?.id).then(({ data, error }) => {
      if (error) { setErrorMsg(error.message); setLoadStatus('error'); return }
      setReport(data); setLoadStatus('loaded')
    })
  }

  useEffect(() => { load(period) }, [period])

  // Load tasks + goals for personal workspace
  useEffect(() => {
    if (!isPersonal || !user) return
    tasksGetAll(user.id).then(setTasks).catch(() => {})
    goalsGetAll(user.id).then(setGoals).catch(() => {})
  }, [isPersonal, user])

  function applyCustom() {
    if (!customFrom || !customTo) return
    load('custom', customFrom, customTo)
  }

  // ── Loading ──────────────────────────────────────────────────────────────
  if (loadStatus === 'loading') {
    return (
      <div className="py-4 space-y-4">
        <Skeleton className="h-8 w-40" />
        <div className="flex gap-2">
          {[...Array(4)].map((_, i) => <Skeleton key={i} className="h-9 w-20 rounded-xl" />)}
        </div>
        <div className="grid grid-cols-2 gap-3">
          {[...Array(4)].map((_, i) => <Skeleton key={i} className="h-24 w-full rounded-xl" />)}
        </div>
        {[...Array(2)].map((_, i) => <Skeleton key={i} className="h-32 w-full rounded-xl" />)}
      </div>
    )
  }

  // ── Error ────────────────────────────────────────────────────────────────
  if (loadStatus === 'error') {
    return (
      <div className="py-10 text-center">
        <p className="text-sm text-danger">{errorMsg || t('notification.error.desc')}</p>
        <Button variant="secondary" className="mt-4" onClick={() => load(period, customFrom, customTo)}>
          {t('products.retry')}
        </Button>
      </div>
    )
  }

  const r = report!

  return (
    <div className="py-4 md:py-8 space-y-5">

      {/* Header */}
        <div className="page-header">
          <div className="page-header-title">
            <Breadcrumb items={[{ label: t('reports.title') }]} />
            <h1 className="heading text-2xl">{isPersonal ? t('reports.personal.title') : t('reports.title')}</h1>
            <p className="mt-0.5 text-xs text-secondary">
              {isPersonal ? t('reports.personal.subtitle') : t('reports.subtitle')}
            </p>
          </div>
          <div className="page-header-actions">
            {isPersonal && (
              <Button size="sm" onClick={() => navigate('/app/income')}
                leadingIcon={<TrendingUp className="h-3.5 w-3.5" />}>
                {t('reports.personal.addIncome')}
              </Button>
            )}
            {!isPersonal && r && (
              <ExportButton
                filename={`mela-report-${period}.xlsx`}
                label={t('reports.apply')}
                buildSheets={() => {
                const sheets = []
                // Sales sheet
                if (r.sales.length > 0) {
                  sheets.push({
                    name: 'Sales',
                    headers: ['Sale #', 'Date', 'Customer', 'Payment', 'Status', 'Total'],
                    rows: r.sales.map(s => [
                      s.sale_number,
                      new Date(s.sold_at).toLocaleDateString('en-ET'),
                      s.customer_name ?? '',
                      s.payment_method,
                      s.payment_status,
                      xlsxETB(s.total),
                    ]),
                  })
                }
                // Expenses sheet
                if (r.expenses.length > 0) {
                  sheets.push({
                    name: 'Expenses',
                    headers: ['Date', 'Title', 'Category', 'Amount'],
                    rows: r.expenses.map(e => [
                      e.expense_date,
                      e.title,
                      e.category,
                      xlsxETB(e.amount),
                    ]),
                  })
                }
                // Summary sheet
                sheets.push({
                  name: 'Summary',
                  headers: ['Metric', 'Value'],
                  rows: [
                    ['Revenue',    xlsxETB(r.paidRevenue)],
                    ['Expenses',   xlsxETB(r.totalExpenses)],
                    ['Net Profit', xlsxETB(r.netProfit)],
                    ['Transactions', String(r.totalSaleTransactions)],
                  ],
                })
                return sheets
              }}
            />
          )}
          {isPersonal && r && (
            <ExportButton
              filename={`mela-personal-report-${period}.xlsx`}
              buildSheets={() => {
                const sheets = []
                if (r.incomeEntries.length > 0) {
                  sheets.push({
                    name: 'Income',
                    headers: ['Date', 'Source', 'Amount', 'Note'],
                    rows: r.incomeEntries.map(e => [
                      new Date(e.received_at).toLocaleDateString('en-ET'),
                      e.source,
                      xlsxETB(e.amount),
                      e.note ?? '',
                    ]),
                  })
                }
                if (r.expenses.length > 0) {
                  sheets.push({
                    name: 'Expenses',
                    headers: ['Date', 'Title', 'Category', 'Amount'],
                    rows: r.expenses.map(e => [
                      e.expense_date,
                      e.title,
                      e.category,
                      xlsxETB(e.amount),
                    ]),
                  })
                }
                return sheets
              }}
            />
          )}
        </div>
      </div>

      {/* ── Period selector ───────────────────────────────────────────────── */}
      <PeriodSelector period={period} onChange={setPeriod} />

      {/* Custom date pickers */}
      {period === 'custom' && (
        <div className="flex flex-wrap items-end gap-2 rounded-xl border border-border bg-surface px-4 py-3">
          <DatePicker value={customFrom} onChange={setCustomFrom} />
          <DatePicker value={customTo}   onChange={setCustomTo}   />
          <Button size="sm" onClick={applyCustom} disabled={!customFrom || !customTo}>
            {t('reports.apply')}
          </Button>
        </div>
      )}

      {/* COGS notice — business only */}
      {!isPersonal && !isService && r.cogsIncomplete && (
        <div className="flex items-start gap-2.5 rounded-xl border border-warning/30 bg-warning-soft px-4 py-3">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
          <span className="text-sm text-warning">{t('overview.cogsIncompleteNote')}</span>
        </div>
      )}

      {/* ── Branch: personal vs business ──────────────────────────────────── */}
      {isPersonal ? (
        <PersonalReports
          r={r}
          hasAdvancedReports={hasAdvancedReports}
          navigate={navigate}
          tasks={tasks}
          goals={goals}
        />
      ) : (
        <BusinessReports
          r={r}
          hasAdvancedReports={hasAdvancedReports}
          navigate={navigate}
          isService={isService}
          activeBusiness={activeBusiness ?? null}
          user={user ?? null}
        />
      )}

    </div>
  )
}
