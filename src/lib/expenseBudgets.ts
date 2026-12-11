/**
 * expenseBudgets — per-category monthly spend targets stored in localStorage.
 *
 * Key: mela_budgets_{businessId}_{YYYY-MM}
 * Value: Record<ExpenseCategory, number>
 */
import type { ExpenseCategory } from '../modules/expenses/types'

type BudgetMap = Partial<Record<ExpenseCategory, number>>

function key(businessId: string): string {
  const d = new Date()
  return `mela_budgets_${businessId}_${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`
}

export function getBudgets(businessId: string): BudgetMap {
  try {
    const raw = localStorage.getItem(key(businessId))
    if (!raw) return {}
    return JSON.parse(raw) as BudgetMap
  } catch {
    return {}
  }
}

export function setBudget(businessId: string, category: ExpenseCategory, amount: number | null): void {
  try {
    const budgets = getBudgets(businessId)
    if (amount === null || amount <= 0) {
      delete budgets[category]
    } else {
      budgets[category] = amount
    }
    localStorage.setItem(key(businessId), JSON.stringify(budgets))
  } catch { /* ignore */ }
}
