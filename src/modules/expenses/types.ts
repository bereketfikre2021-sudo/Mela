/**
 * Expense module domain types — Phase 3.1 + recurring expenses.
 */

export type ExpenseRecurrence = 'none' | 'daily' | 'weekly' | 'monthly' | 'yearly'

export const EXPENSE_RECURRENCES: ExpenseRecurrence[] = [
  'none', 'daily', 'weekly', 'monthly', 'yearly',
]

/** Human-readable label for each recurrence option. */
export const RECURRENCE_LABEL: Record<ExpenseRecurrence, string> = {
  none:    'One-time',
  daily:   'Daily',
  weekly:  'Weekly',
  monthly: 'Monthly',
  yearly:  'Yearly',
}

/** Advance a date by one recurrence period. Returns YYYY-MM-DD. */
export function nextRecurrenceDate(from: string, recurrence: ExpenseRecurrence): string {
  const d = new Date(from)
  switch (recurrence) {
    case 'daily':   d.setDate(d.getDate() + 1);       break
    case 'weekly':  d.setDate(d.getDate() + 7);       break
    case 'monthly': d.setMonth(d.getMonth() + 1);     break
    case 'yearly':  d.setFullYear(d.getFullYear() + 1); break
    default:        break
  }
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`
}

export type ExpenseCategory =
  | 'rent'
  | 'utilities'
  | 'transport'
  | 'supplies'
  | 'salaries'
  | 'marketing'
  | 'maintenance'
  | 'food_ingredients'
  | 'packaging'
  | 'bank_charges'
  | 'taxes_fees'
  | 'equipment'
  | 'other'
  | 'owner_withdrawal'

export const EXPENSE_CATEGORIES: ExpenseCategory[] = [
  'rent', 'utilities', 'salaries', 'food_ingredients', 'supplies',
  'transport', 'packaging', 'bank_charges', 'taxes_fees',
  'equipment', 'marketing', 'maintenance', 'other', 'owner_withdrawal',
]

export interface Expense {
  id: string
  owner_id: string
  title: string
  amount: number
  category: ExpenseCategory
  description: string | null
  expense_date: string        // ISO date string (YYYY-MM-DD)
  receipt_url: string | null  // Supabase Storage public URL
  recurrence: ExpenseRecurrence
  next_due_date: string | null // YYYY-MM-DD — null when recurrence = 'none'
  created_at: string
  updated_at: string
  fund_transfer_id: string | null
  is_owner_withdrawal: boolean
}

export interface ExpenseInput {
  title: string
  amount: number
  category: ExpenseCategory
  description: string | null
  expense_date: string
  receipt_url?: string | null
  recurrence?: ExpenseRecurrence
  next_due_date?: string | null
}
