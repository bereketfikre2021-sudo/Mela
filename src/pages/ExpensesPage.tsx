import { useMemo, useState } from 'react'
import { Pencil, Plus, Receipt, RefreshCw, Trash2 } from 'lucide-react'
import { useDebounce } from '../lib/useDebounce'
import { useTranslation } from 'react-i18next'
import { DatePicker } from '../design-system/DatePicker'

import { Button } from '../design-system/Button'
import { Dialog } from '../design-system/Dialog'
import { EmptyState } from '../design-system/EmptyState'
import { Input } from '../design-system/Input'
import { MoneyInput } from '../design-system/MoneyInput'
import { Skeleton } from '../design-system/LoadingState'
import { useNotification } from '../design-system/Notification'
import { Select } from '../design-system/Select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../design-system/Table'
import { useAuth } from '../modules/auth/AuthContext'
import { Breadcrumb } from '../components/Breadcrumb'
import { createExpense, deleteExpense, recordRecurrence, updateExpense } from '../modules/expenses/api'
import { friendlyError } from '../lib/errorMessage'
import { enqueueExpense } from '../lib/offlineQueue'
import { useSyncContext } from '../context/SyncContext'
import { ExpenseForm } from '../modules/expenses/ExpenseForm'
import { QuickExpenseForm } from '../modules/expenses/QuickExpenseForm'
import { EXPENSE_CATEGORIES, RECURRENCE_LABEL, type Expense, type ExpenseCategory } from '../modules/expenses/types'
import { useExpenses } from '../modules/expenses/useExpenses'
import { ExportButton } from '../components/ExportButton'
import { xlsxETB } from '../lib/exportXlsx'
import { getBudgets, setBudget } from '../lib/expenseBudgets'
import { useStaff } from '../modules/staff/StaffContext'

type DialogMode = 'add' | 'edit' | 'delete' | null

function fmtAmount(n: number) {
  return `ETB ${n.toLocaleString('en-ET', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

function fmtDate(iso: string) {
  // expense_date is YYYY-MM-DD; format for display without timezone shift
  const [y, m, d] = iso.slice(0, 10).split('-')
  return new Date(Number(y), Number(m) - 1, Number(d))
    .toLocaleDateString('en-ET', { year: 'numeric', month: 'short', day: 'numeric' })
}

/** Expense management page — Phase 3.1. */
export function ExpensesPage() {
  const { t }             = useTranslation()
  const { user, profile, activeBusiness } = useAuth()
  const { currentStaffMember } = useStaff()
  const { expenses, status, errorMessage, reload } = useExpenses()
  const { notify } = useNotification()

  const isPersonal = profile?.type === 'personal'

  const [dialogMode, setDialogMode] = useState<DialogMode>(null)
  const [selected,   setSelected]   = useState<Expense | null>(null)
  const [submitting, setSubmitting] = useState(false)

  // ── Budget tracking ────────────────────────────────────────────────────────
  const bizId = activeBusiness?.id ?? 'personal'
  const [budgets,       setBudgets]       = useState(() => getBudgets(bizId))
  const [budgetOpen,    setBudgetOpen]    = useState(false)
  const [budgetCat,     setBudgetCat]     = useState<ExpenseCategory>('rent')
  const [budgetAmount,  setBudgetAmount]  = useState('')

  function saveBudget() {
    const n = parseFloat(budgetAmount)
    setBudget(bizId, budgetCat, isNaN(n) || n <= 0 ? null : n)
    setBudgets(getBudgets(bizId))
    setBudgetAmount('')
  }

  // Filters
  const [search,      setSearch]      = useState('')
  const debouncedSearch = useDebounce(search, 150)
  const [filterCat,   setFilterCat]   = useState<ExpenseCategory | ''>('')
  const [filterFrom,  setFilterFrom]  = useState('')
  const [filterTo,    setFilterTo]    = useState('')

  function openAdd()              { setSelected(null);  setDialogMode('add') }
  function openEdit(e: Expense)   { setSelected(e);     setDialogMode('edit') }
  function openDelete(e: Expense) { setSelected(e);     setDialogMode('delete') }
  function closeDialog()          { setDialogMode(null); setSelected(null) }

  const { isOnline, refreshCount } = useSyncContext()

  // ── Filtered list ──────────────────────────────────────────────────────────
  const filtered = useMemo(() => {
    return expenses.filter(e => {
      if (debouncedSearch.trim() && !e.title.toLowerCase().includes(debouncedSearch.trim().toLowerCase())) return false
      if (filterCat && e.category !== filterCat) return false
      if (filterFrom && e.expense_date < filterFrom) return false
      if (filterTo   && e.expense_date > filterTo)   return false
      return true
    })
  }, [expenses, search, filterCat, filterFrom, filterTo])

  const totalFiltered = filtered.reduce((s, e) => s + e.amount, 0)

  // ── Mutations ──────────────────────────────────────────────────────────────
  async function handleAdd(input: Parameters<typeof createExpense>[0]) {
    if (!user) return
    setSubmitting(true)
    if (!isOnline) {
      await enqueueExpense({ ...input, owner_id: user.id })
      await refreshCount()
      setSubmitting(false)
      notify({ tone: 'warning', title: t('sync.savedOffline'), description: t('sync.savedOfflineDesc') })
      closeDialog()
      return
    }
    const { error } = await createExpense(input, user.id, activeBusiness?.id, currentStaffMember?.id ?? null)
    setSubmitting(false)
    if (error) { notify({ tone: 'danger', title: t('notification.error.title'), description: friendlyError(error) }); return }
    notify({ tone: 'success', title: t('expenses.notifications.added') })
    closeDialog(); await reload()
  }

  async function handleEdit(input: Parameters<typeof createExpense>[0]) {
    if (!user || !selected) return
    setSubmitting(true)
    const { error } = await updateExpense(selected.id, input, user.id)
    setSubmitting(false)
    if (error) { notify({ tone: 'danger', title: t('notification.error.title'), description: friendlyError(error) }); return }
    notify({ tone: 'success', title: t('expenses.notifications.updated') })
    closeDialog(); await reload()
  }

  async function handleDelete() {
    if (!user || !selected) return
    setSubmitting(true)
    const { error } = await deleteExpense(selected.id, user.id)
    setSubmitting(false)
    if (error) { notify({ tone: 'danger', title: t('notification.error.title'), description: friendlyError(error) }); return }
    notify({ tone: 'success', title: t('expenses.notifications.deleted') })
    closeDialog(); await reload()
  }

  const categoryFilterOptions = [
    { value: '', label: t('expenses.filter.allCategories') },
    ...EXPENSE_CATEGORIES.map(c => ({ value: c, label: t(`expenses.categories.${c}`) })),
  ]

  // ── Recurring: expenses due today ──────────────────────────────────────────
  const todayStr = (() => {
    const d = new Date()
    return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`
  })()

  const dueToday = useMemo(
    () => expenses.filter(e =>
      e.recurrence !== 'none' &&
      e.next_due_date !== null &&
      e.next_due_date <= todayStr
    ),
    [expenses, todayStr]
  )

  const [recordingId, setRecordingId] = useState<string | null>(null)

  async function handleRecordRecurrence(template: Expense) {
    if (!user) return
    setRecordingId(template.id)
    const { error } = await recordRecurrence(template, user.id, activeBusiness?.id)
    setRecordingId(null)
    if (error) {
      notify({ tone: 'danger', title: t('notification.error.title'), description: friendlyError(error) })
      return
    }
    notify({ tone: 'success', title: `${template.title} recorded` })
    await reload()
  }

  // ── Loading ────────────────────────────────────────────────────────────────
  if (status === 'loading') {
    return (
      <div className="py-4 md:py-8">
        <div className="page-header">
          <Skeleton className="h-8 w-40" />
          <Skeleton className="h-9 w-32 rounded-md" />
        </div>
        <div className="space-y-px rounded-xl border border-border overflow-hidden">
          {[...Array(5)].map((_, i) => <Skeleton key={i} className="h-12 w-full rounded-none" />)}
        </div>
      </div>
    )
  }

  // ── Error ──────────────────────────────────────────────────────────────────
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

  // ── Header + filters ───────────────────────────────────────────────────────
  const header = (
    <div className="mb-6">
      <div className="page-header">
        <div>
          <Breadcrumb items={[{ label: t('expenses.title') }]} />
          <h1 className="heading text-2xl md:text-3xl">{t('expenses.title')}</h1>
          <p className="mt-1 text-sm text-secondary">
            {expenses.length === 0
              ? t('expenses.subtitle')
              : t('expenses.count', { count: expenses.length })}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            size="sm"
            leadingIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
            onClick={openAdd}
          >
            {t('expenses.addExpense')}
          </Button>
          {expenses.length > 0 && (
            <ExportButton
              filename="mela-expenses.xlsx"
              buildSheets={() => [{
                name: 'Expenses',
                headers: ['Date', 'Title', 'Category', 'Amount (ETB)', 'Description', 'Recurring'],
                rows: filtered.map(e => [
                  e.expense_date,
                  e.title,
                  e.category,
                  xlsxETB(e.amount),
                  e.description ?? '',
                  e.recurrence !== 'none' ? RECURRENCE_LABEL[e.recurrence] : '',
                ]),
              }]}
            />
          )}
          <button
            type="button"
            onClick={() => setBudgetOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-surface px-3 py-1.5 text-xs font-semibold text-secondary hover:border-primary/30 hover:text-primary transition-colors"
          >
            🎯 {t('expenses.budget.title')}
          </button>
        </div>
      </div>

      {expenses.length > 0 && (
        <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
          <Input
            placeholder={t('expenses.filter.search')}
            value={search}
            onChange={e => setSearch(e.target.value)}
            aria-label={t('expenses.filter.search')}
          />
          <Select
            options={categoryFilterOptions}
            value={filterCat}
            onChange={e => setFilterCat(e.target.value as ExpenseCategory | '')}
            aria-label={t('expenses.filter.category')}
          />
          <DatePicker
            value={filterFrom}
            onChange={setFilterFrom}
            aria-label={t('expenses.filter.from')}
          />
          <DatePicker
            value={filterTo}
            onChange={setFilterTo}
            aria-label={t('expenses.filter.to')}
          />
        </div>
      )}
    </div>
  )

  // ── Empty (no expenses at all) ─────────────────────────────────────────────
  if (expenses.length === 0) {
    return (
      <>
        <div className="py-4 md:py-8">
          {header}
          <EmptyState
            icon={Receipt}
            title={t('expenses.empty.title')}
            description={t('expenses.empty.desc')}
            action={
              <Button leadingIcon={<Plus className="h-4 w-4" aria-hidden="true" />} onClick={openAdd}>
                {t('expenses.addExpense')}
              </Button>
            }
          />
        </div>
        <Dialog open={dialogMode === 'add'} onOpenChange={o => { if (!o) closeDialog() }}
          title={t('expenses.form.titleAdd')} closeLabel={t('common.close')}>
          <QuickExpenseForm onSubmit={handleAdd} onCancel={closeDialog} submitting={submitting} personalMode={isPersonal} />
        </Dialog>
      </>
    )
  }

  // ── No results after filtering ─────────────────────────────────────────────
  const noResults = filtered.length === 0

  return (
    <>
      <div className="py-4 md:py-8">
        {header}

        {/* ── Recurring expenses due today ───────────────────────────────── */}
        {dueToday.length > 0 && (
          <div className="mb-4 rounded-2xl border border-primary/20 bg-primary-soft p-4 space-y-3">
            <div className="flex items-center gap-2">
              <RefreshCw className="h-4 w-4 text-primary shrink-0" aria-hidden="true" />
              <p className="text-sm font-bold text-primary">
                {t('expenses.recurring.due', { count: dueToday.length, defaultValue: '{{count}} recurring expense(s) due' })}
              </p>
            </div>
            <div className="space-y-2">
              {dueToday.map(exp => (
                <div key={exp.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-primary/15 bg-surface px-3 py-2.5">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-text truncate">{exp.title}</p>
                    <p className="text-xs text-secondary">
                      {fmtAmount(exp.amount)} · {t(`expenses.recurring.label.${exp.recurrence}`)}
                    </p>
                  </div>
                  <Button
                    size="sm"
                    loading={recordingId === exp.id}
                    onClick={() => void handleRecordRecurrence(exp)}
                  >
                    {t('expenses.recurring.record')}
                  </Button>
                </div>
              ))}
            </div>
          </div>
        )}

        {noResults ? (
          <EmptyState
            icon={Receipt}
            title={t('expenses.empty.noResults')}
            description={t('expenses.empty.noResultsDesc')}
          />
        ) : (
          <>
            {/* Summary row */}
            <div className="mb-3 flex items-center justify-between text-sm">
              <span className="text-secondary">
                {filtered.length !== expenses.length
                  ? t('expenses.filteredCount', { count: filtered.length, total: expenses.length })
                  : t('expenses.count', { count: expenses.length })}
              </span>
              <span className="text-figures font-semibold">{fmtAmount(totalFiltered)}</span>
            </div>

            <div className="overflow-x-auto rounded-xl border border-border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t('expenses.col.title')}</TableHead>
                    <TableHead className="hidden sm:table-cell">{t('expenses.col.category')}</TableHead>
                    <TableHead className="hidden md:table-cell">{t('expenses.col.date')}</TableHead>
                    <TableHead className="text-right">{t('expenses.col.amount')}</TableHead>
                    <TableHead className="w-20" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filtered.map(exp => (
                    <TableRow key={exp.id}>
                      <TableCell>
                        <p className="font-medium">{exp.title}</p>
                        {exp.description && (
                          <p className="mt-0.5 truncate text-xs text-secondary max-w-full">{exp.description}</p>
                        )}
                        {exp.receipt_url && (
                          <a href={exp.receipt_url} target="_blank" rel="noopener noreferrer"
                            className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                            onClick={e => e.stopPropagation()}>
                            📎 {t('expenses.receipt', 'View receipt')}
                          </a>
                        )}
                        {exp.recurrence !== 'none' && (
                          <span className="mt-1 inline-flex items-center gap-1 rounded-lg bg-primary-soft px-1.5 py-0.5 text-[10px] font-semibold text-primary">
                            ↻ {t(`expenses.recurring.label.${exp.recurrence}`)}
                          </span>
                        )}
                      </TableCell>
                      <TableCell className="hidden text-secondary sm:table-cell">
                        {t(`expenses.categories.${exp.category}`)}
                      </TableCell>
                      <TableCell className="hidden text-secondary md:table-cell">
                        {fmtDate(exp.expense_date)}
                      </TableCell>
                      <TableCell className="text-right text-figures">
                        {fmtAmount(exp.amount)}
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center justify-end gap-1">
                          <button type="button" onClick={() => openEdit(exp)}
                            aria-label={t('expenses.actions.edit', { title: exp.title })}
                            className="rounded p-1.5 text-secondary hover:bg-background hover:text-text">
                            <Pencil className="h-4 w-4" aria-hidden="true" />
                          </button>
                          <button type="button" onClick={() => openDelete(exp)}
                            aria-label={t('expenses.actions.delete', { title: exp.title })}
                            className="rounded p-1.5 text-secondary hover:bg-danger-soft hover:text-danger">
                            <Trash2 className="h-4 w-4" aria-hidden="true" />
                          </button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </>
        )}
      </div>

      {/* ── Add ─────────────────────────────────────────────────────────────── */}
      <Dialog open={dialogMode === 'add'} onOpenChange={o => { if (!o) closeDialog() }}
        title={t('expenses.form.titleAdd')} closeLabel={t('common.close')}>
        <QuickExpenseForm onSubmit={handleAdd} onCancel={closeDialog} submitting={submitting} personalMode={isPersonal} />
      </Dialog>

      {/* ── Edit ────────────────────────────────────────────────────────────── */}
      <Dialog open={dialogMode === 'edit' && selected !== null}
        onOpenChange={o => { if (!o) closeDialog() }}
        title={t('expenses.form.titleEdit')} closeLabel={t('common.close')}>
        {selected && (
          <ExpenseForm mode="edit" initial={selected} onSubmit={handleEdit}
            onCancel={closeDialog} submitting={submitting} />
        )}
      </Dialog>

      {/* ── Delete ──────────────────────────────────────────────────────────── */}
      <Dialog open={dialogMode === 'delete' && selected !== null}
        onOpenChange={o => { if (!o) closeDialog() }}
        title={t('expenses.delete.title')}
        description={t('expenses.delete.desc', { title: selected?.title ?? '' })}
        closeLabel={t('common.cancel')}
        footer={
          <>
            <Button variant="ghost" onClick={closeDialog} disabled={submitting}>{t('common.cancel')}</Button>
            <Button variant="danger" loading={submitting} onClick={() => void handleDelete()}>{t('common.delete')}</Button>
          </>
        }
      />

      {/* ── Monthly budgets dialog ───────────────────────────────────────── */}
      <Dialog open={budgetOpen} onOpenChange={o => { if (!o) setBudgetOpen(false) }}
        title={t('expenses.budget.dialogTitle')} closeLabel={t('expenses.budget.dialogClose')}>
        <div className="space-y-4">
          <p className="text-sm text-secondary">{t('expenses.budget.dialogDesc')}</p>

          {/* Set a budget */}
          <div className="space-y-2">
            <Select
              label={t('expenses.budget.categoryLabel')}
              options={EXPENSE_CATEGORIES.filter(c => c !== 'owner_withdrawal').map(c => ({
                value: c, label: t(`expenses.categories.${c}`),
              }))}
              value={budgetCat}
              onChange={e => setBudgetCat(e.target.value as ExpenseCategory)}
            />
            <div className="flex gap-2">
              <MoneyInput
                label={t('expenses.budget.amountLabel')}
                placeholder={t('expenses.budget.amountPlaceholder')}
                value={budgetAmount}
                onChange={v => setBudgetAmount(v)}
              />
              <div className="flex items-end">
                <Button size="sm" onClick={saveBudget}>{t('expenses.budget.save')}</Button>
              </div>
            </div>
          </div>

          {/* Current budgets */}
          {Object.keys(budgets).length > 0 && (
            <div className="rounded-2xl border border-border bg-surface divide-y divide-border overflow-hidden">
              {(Object.entries(budgets) as [ExpenseCategory, number][]).map(([cat, limit]) => {
                const thisMonth = (() => {
                  const d = new Date()
                  const prefix = `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`
                  return expenses
                    .filter(e => e.category === cat && e.expense_date.startsWith(prefix))
                    .reduce((s, e) => s + e.amount, 0)
                })()
                const pct = Math.min(100, Math.round((thisMonth / limit) * 100))
                const over = thisMonth > limit
                return (
                  <div key={cat} className="px-4 py-3 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-medium text-text">{t(`expenses.categories.${cat}`)}</span>
                      <div className="flex items-center gap-2">
                        <span className={`text-xs font-semibold tabular-nums ${over ? 'text-danger' : 'text-secondary'}`}>
                          ETB {thisMonth.toFixed(0)} / {limit.toFixed(0)}
                        </span>
                        <button type="button"
                          onClick={() => { setBudget(bizId, cat, null); setBudgets(getBudgets(bizId)) }}
                          className="text-xs text-muted hover:text-danger">×</button>
                      </div>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-primary-soft">
                      <div className={`h-full rounded-full transition-all duration-500 ${
                        over ? 'bg-danger' : pct >= 80 ? 'bg-warning' : 'bg-primary'
                      }`} style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </Dialog>
    </>
  )
}
