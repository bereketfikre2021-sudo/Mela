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
  BookOpen,
  Briefcase,
  Building2,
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
  EXPENSE_CATEGORIES,
  EXPENSE_RECURRENCES,
  RECURRENCE_LABEL,
  type ExpenseCategory,
  type ExpenseInput,
  type ExpenseRecurrence,
} from './types'
import type { LucideIcon } from 'lucide-react'

// ── Category icon map ─────────────────────────────────────────────────────
const CATEGORY_META: Record<ExpenseCategory, { icon: LucideIcon; colour: string }> = {
  rent:             { icon: Home,              colour: 'text-blue-600'    },
  utilities:        { icon: Plug,              colour: 'text-yellow-600'  },
  transport:        { icon: Bike,              colour: 'text-orange-600'  },
  food_ingredients: { icon: UtensilsCrossed,   colour: 'text-green-600'   },
  supplies:         { icon: ShoppingCart,      colour: 'text-purple-600'  },
  salaries:         { icon: Briefcase,         colour: 'text-indigo-600'  },
  marketing:        { icon: Paintbrush,        colour: 'text-pink-600'    },
  maintenance:      { icon: Wrench,            colour: 'text-stone-600'   },
  packaging:        { icon: Package,           colour: 'text-amber-600'   },
  bank_charges:     { icon: PiggyBank,         colour: 'text-teal-600'    },
  taxes_fees:       { icon: CircleDollarSign,  colour: 'text-red-600'     },
  equipment:        { icon: Zap,               colour: 'text-cyan-600'    },
  other:            { icon: HandCoins,         colour: 'text-gray-600'    },
  owner_withdrawal: { icon: Banknote,          colour: 'text-rose-600'    },
}

// Extra personal tiles
const PERSONAL_EXTRA_KEYS: { key: string; category: ExpenseCategory; icon: LucideIcon; colour: string }[] = [
  { key: 'health',    category: 'supplies',     icon: Stethoscope,   colour: 'text-rose-600'    },
  { key: 'education', category: 'supplies',     icon: GraduationCap, colour: 'text-sky-600'     },
  { key: 'family',    category: 'other',        icon: Heart,         colour: 'text-fuchsia-600' },
  { key: 'social',    category: 'other',        icon: Gift,          colour: 'text-lime-600'    },
  { key: 'fitness',   category: 'other',        icon: Dumbbell,      colour: 'text-emerald-600' },
  { key: 'loans',     category: 'bank_charges', icon: Banknote,      colour: 'text-violet-600'  },
  { key: 'business',  category: 'other',        icon: Building2,     colour: 'text-slate-600'   },
  { key: 'delivery',  category: 'transport',    icon: Truck,         colour: 'text-orange-600'  },
  { key: 'reading',   category: 'supplies',     icon: BookOpen,      colour: 'text-indigo-600'  },
]

// Number of chips visible before "More" button
const VISIBLE_COUNT = 5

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

  const standardTiles = EXPENSE_CATEGORIES.map(c => ({
    key:      c,
    category: c as ExpenseCategory,
    icon:     CATEGORY_META[c].icon,
    colour:   CATEGORY_META[c].colour,
    label:    t(`expenses.categories.${c}`),
  }))
  const personalExtraTiles = PERSONAL_EXTRA_KEYS.map(e => ({
    key:      e.key,
    category: e.category,
    icon:     e.icon,
    colour:   e.colour,
    label:    t(`expenses.personalCategories.${e.key}`),
  }))
  const tiles = personalMode
    ? [...personalExtraTiles, ...standardTiles.filter(st => !['salaries', 'marketing', 'packaging'].includes(st.key))]
    : standardTiles

  const [category,      setCategory]      = useState<ExpenseCategory>(tiles[0].category)
  const [categoryLabel, setCategoryLabel] = useState<string>(tiles[0].label)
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
    const capDate    = capturedAt
    const expenseDate = `${capDate.getFullYear()}-${String(capDate.getMonth() + 1).padStart(2, '0')}-${String(capDate.getDate()).padStart(2, '0')}`
    const { nextRecurrenceDate } = await import('./types')
    const nextDue = recurrence !== 'none' ? nextRecurrenceDate(expenseDate, recurrence) : null
    await onSubmit({
      title:         categoryLabel || t(`expenses.categories.${category}`),
      amount:        parseFloat(n.toFixed(2)),
      category,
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
