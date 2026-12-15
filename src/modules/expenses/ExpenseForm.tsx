import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '../../design-system/Button'
import { Input } from '../../design-system/Input'
import { MoneyInput } from '../../design-system/MoneyInput'
import { Select, type SelectOption } from '../../design-system/Select'
import {
  EXPENSE_CATEGORIES, EXPENSE_RECURRENCES, RECURRENCE_LABEL,
  nextRecurrenceDate,
  type Expense, type ExpenseCategory, type ExpenseInput, type ExpenseRecurrence,
} from './types'

interface ExpenseFormProps {
  mode: 'add' | 'edit'
  initial?: Expense
  onSubmit: (input: ExpenseInput) => Promise<void>
  onCancel: () => void
  submitting: boolean
}

function toDateInput(iso: string): string {
  // expense_date is YYYY-MM-DD; keep it as-is for <input type="date">
  return iso.slice(0, 10)
}

function todayISO(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`
}

/** Shared expense form used by add and edit dialogs. */
export function ExpenseForm({ mode, initial, onSubmit, onCancel, submitting }: ExpenseFormProps) {
  const { t } = useTranslation()

  const [title,       setTitle]       = useState(initial?.title ?? '')
  const [amount,      setAmount]      = useState(initial?.amount.toString() ?? '')
  const [category,    setCategory]    = useState<ExpenseCategory>(initial?.category ?? 'other')
  const [date,        setDate]        = useState(initial ? toDateInput(initial.expense_date) : todayISO())
  const [recurrence,  setRecurrence]  = useState<ExpenseRecurrence>(initial?.recurrence ?? 'none')
  const [errors,      setErrors]      = useState<Record<string, string>>({})
  const [showAdvanced, setShowAdvanced] = useState((initial?.recurrence ?? 'none') !== 'none')
  const categoryOptions: SelectOption[] = EXPENSE_CATEGORIES.map(c => ({
    value: c,
    label: t(`expenses.categories.${c}`),
  }))

  function validate(field: string, value: string): string {
    if (field === 'title')  return value.trim().length === 0 ? t('validation.required') : ''
    if (field === 'amount') {
      const n = parseFloat(value)
      return isNaN(n) || n <= 0 ? t('expenses.form.errors.invalidAmount') : ''
    }
    if (field === 'date')   return value.trim().length === 0 ? t('validation.required') : ''
    return ''
  }

  function blur(field: string, value: string) {
    setErrors(prev => ({ ...prev, [field]: validate(field, value) }))
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    const next: Record<string, string> = {
      title:  validate('title',  title),
      amount: validate('amount', amount),
      date:   validate('date',   date),
    }
    setErrors(next)
    if (Object.values(next).some(Boolean)) return

    await onSubmit({
      title:        title.trim(),
      amount:       parseFloat(parseFloat(amount).toFixed(2)),
      category,
      description:  initial?.description?.trim() || null,
      expense_date: date,
      receipt_url:  initial?.receipt_url ?? null,
      recurrence,
      next_due_date: recurrence !== 'none' ? nextRecurrenceDate(date, recurrence) : null,
    })
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
      <Input
        label={t('expenses.form.title')}
        value={title}
        onChange={e => setTitle(e.target.value)}
        onBlur={e => blur('title', e.target.value)}
        error={errors.title}
        autoComplete="off"
        maxLength={200}
        autoFocus
      />

      <div className="grid grid-cols-2 gap-3">
        <MoneyInput
          label={t('expenses.form.amount')}
          helperText="ETB"
          value={amount}
          onChange={v => setAmount(v)}
          onBlur={e => blur('amount', e.target.value.replace(/,/g, ''))}
          error={errors.amount}
        />
        <Input
          label={t('expenses.form.date')}
          type="date"
          value={date}
          onChange={e => setDate(e.target.value)}
          onBlur={e => blur('date', e.target.value)}
          error={errors.date}
        />
      </div>

      <Select
        label={t('expenses.form.category')}
        options={categoryOptions}
        value={category}
        onChange={e => setCategory(e.target.value as ExpenseCategory)}
      />

      {/* ── Advanced: Recurrence ─────────────────────────────────────── */}
      <div>
        <button
          type="button"
          onClick={() => setShowAdvanced(v => !v)}
          className="flex items-center gap-1.5 text-xs font-medium text-secondary hover:text-primary transition-colors"
        >
          <span className={`inline-block transition-transform ${showAdvanced ? 'rotate-90' : ''}`}>▶</span>
          {t('common.advanced', 'Advanced options')}
        </button>

        {showAdvanced && (
          <div className="mt-3 space-y-1.5 rounded-xl border border-border bg-background p-3">
            <p className="text-xs font-medium text-secondary">{t('expenses.form.recurrence')}</p>
            <div className="flex flex-wrap gap-1.5">
              {EXPENSE_RECURRENCES.map(r => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setRecurrence(r)}
                  className={[
                    'rounded-xl border px-3 py-1.5 text-xs font-semibold transition-all',
                    recurrence === r
                      ? 'border-primary bg-primary text-white'
                      : 'border-border bg-surface text-secondary hover:border-primary/40 hover:text-text',
                  ].join(' ')}
                >
                  {RECURRENCE_LABEL[r]}
                </button>
              ))}
            </div>
            {recurrence !== 'none' && (
              <p className="text-xs text-primary">
                ↻ {t('expenses.form.nextDue', 'Next due')}: {nextRecurrenceDate(date || todayISO(), recurrence)}
              </p>
            )}
          </div>
        )}
      </div>

      <div className="flex justify-end gap-2 pt-2">
        <Button type="button" variant="ghost" onClick={onCancel} disabled={submitting}>
          {t('common.cancel')}
        </Button>
        <Button type="submit" loading={submitting}>
          {mode === 'add' ? t('expenses.form.submitAdd') : t('expenses.form.submitEdit')}
        </Button>
      </div>
    </form>
  )
}
