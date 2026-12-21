/**
 * QuickExpenseForm — single-step expense entry.
 *
 * Shows amount first, note second, then category chips.
 * Only 5 chips are visible by default; a "More" button reveals the rest.
 */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  Banknote,
  Bike,
  Briefcase,
  ChevronDown,
  ChevronUp,
  CircleDollarSign,
  Dumbbell,
  Gift,
  GraduationCap,
  HandCoins,
  Heart,
  Home,
  Package,
  Paintbrush,
  PiggyBank,
  Plug,
  ShoppingCart,
  Stethoscope,
  Truck,
  UtensilsCrossed,
  Wrench,
  Zap,
} from 'lucide-react'
import { Button } from '../../design-system/Button'
import { Input } from '../../design-system/Input'
import { MoneyInput } from '../../design-system/MoneyInput'
import {
  EXPENSE_RECURRENCES,
  RECURRENCE_LABEL,
  type ExpenseCategory,
  type ExpenseInput,
  type ExpenseRecurrence,
} from './types'
import type { LucideIcon } from 'lucide-react'

// Number of chips visible before "More" button
const VISIBLE_COUNT = 5

// ── Context-aware tile sets ───────────────────────────────────────────────
// Personal: basics first, lifestyle in More
const PERSONAL_TILES: { key: string; category: ExpenseCategory; icon: LucideIcon; colour: string; labelKey: string; personal: boolean }[] = [
  // Top 5 — the most common personal expenses
  { key: 'rent',             category: 'rent',         icon: Home,           colour: 'text-blue-600',    labelKey: 'expenses.categories.rent',                   personal: true },
  { key: 'food',             category: 'food_ingredients', icon: UtensilsCrossed, colour: 'text-green-600', labelKey: 'expenses.categories.food_ingredients',   personal: true },
  { key: 'transport',        category: 'transport',    icon: Bike,           colour: 'text-orange-600',  labelKey: 'expenses.categories.transport',               personal: true },
  { key: 'utilities',        category: 'utilities',    icon: Plug,           colour: 'text-yellow-600',  labelKey: 'expenses.categories.utilities',               personal: true },
  { key: 'loans',            category: 'bank_charges', icon: Banknote,       colour: 'text-violet-600',  labelKey: 'expenses.personalCategories.loans',           personal: true },
  // More — lifestyle / other personal
  { key: 'health',           category: 'supplies',     icon: Stethoscope,    colour: 'text-rose-600',    labelKey: 'expenses.personalCategories.health',          personal: true },
  { key: 'education',        category: 'supplies',     icon: GraduationCap,  colour: 'text-sky-600',     labelKey: 'expenses.personalCategories.education',       personal: true },
  { key: 'family',           category: 'other',        icon: Heart,          colour: 'text-fuchsia-600', labelKey: 'expenses.personalCategories.family',          personal: true },
  { key: 'social',           category: 'other',        icon: Gift,           colour: 'text-lime-600',    labelKey: 'expenses.personalCategories.social',          personal: true },
  { key: 'fitness',          category: 'other',        icon: Dumbbell,       colour: 'text-emerald-600', labelKey: 'expenses.personalCategories.fitness',         personal: true },
  { key: 'other_personal',   category: 'other',        icon: HandCoins,      colour: 'text-gray-600',    labelKey: 'expenses.categories.other',                   personal: true },
]

// Business: basics first, operational in More
const BUSINESS_TILES: { key: string; category: ExpenseCategory; icon: LucideIcon; colour: string; labelKey: string; personal: boolean }[] = [
  // Top 5 — most common business expenses
  { key: 'rent',             category: 'rent',           icon: Home,            colour: 'text-blue-600',   labelKey: 'expenses.categories.rent',              personal: false },
  { key: 'utilities',        category: 'utilities',      icon: Plug,            colour: 'text-yellow-600', labelKey: 'expenses.categories.utilities',          personal: false },
  { key: 'transport',        category: 'transport',      icon: Truck,           colour: 'text-orange-600', labelKey: 'expenses.categories.transport',          personal: false },
  { key: 'supplies',         category: 'supplies',       icon: ShoppingCart,    colour: 'text-purple-600', labelKey: 'expenses.categories.supplies',           personal: false },
  { key: 'owner_withdrawal', category: 'owner_withdrawal', icon: Banknote,      colour: 'text-rose-600',   labelKey: 'expenses.categories.owner_withdrawal',   personal: false },
  // More — operational
  { key: 'salaries',         category: 'salaries',       icon: Briefcase,       colour: 'text-indigo-600', labelKey: 'expenses.categories.salaries',           personal: false },
  { key: 'food_ingredients', category: 'food_ingredients', icon: UtensilsCrossed, colour: 'text-green-600', labelKey: 'expenses.categories.food_ingredients', personal: false },
  { key: 'maintenance',      category: 'maintenance',    icon: Wrench,          colour: 'text-stone-600',  labelKey: 'expenses.categories.maintenance',        personal: false },
  { key: 'marketing',        category: 'marketing',      icon: Paintbrush,      colour: 'text-pink-600',   labelKey: 'expenses.categories.marketing',          personal: false },
  { key: 'equipment',        category: 'equipment',      icon: Zap,             colour: 'text-cyan-600',   labelKey: 'expenses.categories.equipment',          personal: false },
  { key: 'taxes_fees',       category: 'taxes_fees',     icon: CircleDollarSign, colour: 'text-red-600',   labelKey: 'expenses.categories.taxes_fees',         personal: false },
  { key: 'bank_charges',     category: 'bank_charges',   icon: PiggyBank,       colour: 'text-teal-600',   labelKey: 'expenses.categories.bank_charges',       personal: false },
  { key: 'packaging',        category: 'packaging',      icon: Package,         colour: 'text-amber-600',  labelKey: 'expenses.categories.packaging',          personal: false },
  { key: 'other_biz',        category: 'other',          icon: HandCoins,       colour: 'text-gray-600',   labelKey: 'expenses.categories.other',              personal: false },
]

interface QuickExpenseFormProps {
  onSubmit:      (input: ExpenseInput) => Promise<void>
  onCancel:      () => void
  submitting:    boolean
  personalMode?: boolean
}

export function QuickExpenseForm({
  onSubmit, onCancel, submitting, personalMode = false,
}: QuickExpenseFormProps) {
  const { t } = useTranslation()

  const tileSet = personalMode ? PERSONAL_TILES : BUSINESS_TILES
  const tiles   = tileSet.map(tile => ({ ...tile, label: t(tile.labelKey) }))

  const [category,      setCategory]      = useState<ExpenseCategory | null>(null)
  const [categoryLabel, setCategoryLabel] = useState<string>('')
  const [amount,        setAmount]        = useState('')
  const [note,          setNote]          = useState('')
  const [recurrence,    setRecurrence]    = useState<ExpenseRecurrence>('none')
  const [showAdvanced,  setShowAdvanced]  = useState(false)
  const [showAllChips,  setShowAllChips]  = useState(false)
  const [amountError,   setAmountError]   = useState('')
  const [capturedAt]                      = useState(() => new Date())

  const visibleTiles = showAllChips ? tiles : tiles.slice(0, VISIBLE_COUNT)
  const hasMore      = tiles.length > VISIBLE_COUNT

  async function handleSubmit() {
    const n = parseFloat(amount)
    if (!amount || isNaN(n) || n <= 0) {
      setAmountError(t('expenses.form.errors.invalidAmount'))
      return
    }
    // If no category chosen, silently use 'other'
    const resolvedCategory = category ?? 'other'
    const resolvedLabel    = categoryLabel || t('expenses.categories.other')
    const capDate     = capturedAt
    const expenseDate = `${capDate.getFullYear()}-${String(capDate.getMonth() + 1).padStart(2, '0')}-${String(capDate.getDate()).padStart(2, '0')}`
    const { nextRecurrenceDate } = await import('./types')
    const nextDue = recurrence !== 'none' ? nextRecurrenceDate(expenseDate, recurrence) : null
    await onSubmit({
      title:         resolvedLabel,
      amount:        parseFloat(n.toFixed(2)),
      category:      resolvedCategory,
      description:   note.trim() || null,
      expense_date:  expenseDate,
      receipt_url:   null,
      recurrence,
      next_due_date: nextDue,
    })
  }

  return (
    <div className="flex flex-col gap-5">

      {/* Amount */}
      <div>
        <label className="mb-1.5 block text-sm font-medium text-text">
          {t('expenses.form.amount')}
          <span className="ml-1 text-secondary">ETB</span>
        </label>
        <MoneyInput
          value={amount}
          onChange={v => { setAmount(v); setAmountError('') }}
          placeholder="0.00"
          autoFocus
          className={[
            'h-auto rounded-lg border bg-surface px-3 py-2.5 text-2xl font-semibold text-text',
            'placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-primary/30',
            amountError ? 'border-danger' : 'border-border',
          ].join(' ')}
        />
        {amountError && <p className="mt-1 text-xs text-danger">{amountError}</p>}
      </div>

      {/* Note */}
      <Input
        label={`${t('expenses.quick.note')} (${t('common.optional', 'optional')})`}
        helperText={t('expenses.quick.noteHelper')}
        value={note}
        onChange={e => setNote(e.target.value)}
        maxLength={200}
        placeholder={t('expenses.quick.notePlaceholder')}
      />

      {/* Category chips — max 5 visible, More button to expand */}
      <div>
        <p className="mb-2 text-sm font-medium text-text">{t('expenses.quick.pickCategory')}</p>
        <div className="flex flex-wrap gap-2">
          {visibleTiles.map(tile => {
            const active = category === tile.category && categoryLabel === tile.label
            const Icon   = tile.icon
            return (
              <button
                key={tile.key}
                type="button"
                onClick={() => { setCategory(tile.category); setCategoryLabel(tile.label) }}
                className={[
                  'flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-all',
                  active
                    ? 'border-primary bg-primary text-white shadow-sm'
                    : 'border-border bg-background text-secondary hover:border-primary/50 hover:text-text',
                ].join(' ')}
              >
                <Icon
                  className={`h-3.5 w-3.5 ${active ? 'text-white' : tile.colour}`}
                  aria-hidden="true"
                  strokeWidth={2}
                />
                {tile.label}
              </button>
            )
          })}

          {/* More / Less toggle */}
          {hasMore && (
            <button
              type="button"
              onClick={() => setShowAllChips(v => !v)}
              className="flex items-center gap-1 rounded-full border border-dashed border-border bg-background px-3 py-1.5 text-xs font-medium text-secondary transition-colors hover:border-primary/50 hover:text-primary"
            >
              {showAllChips ? (
                <><ChevronUp className="h-3 w-3" />{t('common.less', 'Less')}</>
              ) : (
                <><ChevronDown className="h-3 w-3" />{t('common.more', 'More')}</>
              )}
            </button>
          )}
        </div>
      </div>
      {/* Advanced: Recurrence */}
      <div>
        <button
          type="button"
          onClick={() => setShowAdvanced(v => !v)}
          className="flex items-center gap-1.5 text-xs font-medium text-secondary hover:text-primary transition-colors"
        >
          <ChevronDown className={`h-3.5 w-3.5 transition-transform ${showAdvanced ? 'rotate-180' : ''}`} />
          {t('common.advanced', 'Advanced options')}
        </button>
        {showAdvanced && (
          <div className="mt-3 space-y-1.5 rounded-xl border border-border bg-background p-3">
            <p className="text-xs font-medium text-secondary">
              {t('expenses.form.recurrence')}{' '}
              <span className="font-normal text-muted">({t('common.optional', 'optional')})</span>
            </p>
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
          </div>
        )}
      </div>

      {/* Actions */}
      <div className="flex gap-2 pt-1">
        <Button type="button" variant="ghost" onClick={onCancel} disabled={submitting} fullWidth>
          {t('common.cancel')}
        </Button>
        <Button loading={submitting} onClick={() => void handleSubmit()} fullWidth>
          {t('expenses.quick.add')}
        </Button>
      </div>
    </div>
  )
}
