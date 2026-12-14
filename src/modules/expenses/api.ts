import { supabase } from '../../lib/supabase'
import type { Expense, ExpenseInput, ExpenseRecurrence } from './types'
import { nextRecurrenceDate } from './types'

type Result<T> = Promise<{ data: T; error: null } | { data: null; error: { message: string } }>
function noClient(): { data: null; error: { message: string } } {
  return { data: null, error: { message: 'Supabase is not configured.' } }
}

export async function getExpenses(businessId?: string): Result<Expense[]> {
  if (!supabase) return noClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { data: [], error: null }
  let q = supabase.from('expenses').select('*').eq('owner_id', user.id).order('expense_date', { ascending: false }).order('created_at', { ascending: false }).limit(10000)
  if (businessId) q = q.eq('business_id', businessId)
  const { data, error } = await q
  if (error) return { data: null, error: { message: error.message } }
  return { data: (data as Expense[]) ?? [], error: null }
}

export async function createExpense(
  input: ExpenseInput,
  ownerId: string,
  businessId?: string,
  performedBy?: string | null
): Result<Expense> {
  if (!supabase) return noClient()
  const { data, error } = await supabase.from('expenses').insert({
    title:         input.title,
    amount:        input.amount,
    category:      input.category,
    description:   input.description ?? null,
    expense_date:  input.expense_date,
    receipt_url:   input.receipt_url ?? null,
    recurrence:    input.recurrence ?? 'none',
    next_due_date: input.next_due_date ?? null,
    owner_id:      ownerId,
    ...(businessId   ? { business_id:  businessId   } : {}),
    ...(performedBy  ? { performed_by: performedBy  } : {}),
  }).select('*').single()
  if (error) return { data: null, error: { message: error.message } }
  return { data: data as Expense, error: null }
}

export async function updateExpense(id: string, patch: Partial<ExpenseInput>, ownerId: string): Result<Expense> {
  if (!supabase) return noClient()
  const { data, error } = await supabase.from('expenses').update(patch).eq('id', id).eq('owner_id', ownerId).select('*').single()
  if (error) return { data: null, error: { message: error.message } }
  return { data: data as Expense, error: null }
}

export async function deleteExpense(id: string, ownerId: string): Promise<{ error: { message: string } | null }> {
  if (!supabase) return { error: { message: 'Supabase is not configured.' } }
  const { error } = await supabase.from('expenses').delete().eq('id', id).eq('owner_id', ownerId)
  return { error: error ? { message: error.message } : null }
}

/**
 * Record one occurrence of a recurring expense.
 *
 * 1. Inserts a new one-time expense for today (the actual transaction)
 * 2. Advances next_due_date on the template row to the next period
 *
 * Both writes are independent — if the advance fails the new row is still
 * recorded (better than losing the transaction). The UI reloads after either.
 */
export async function recordRecurrence(
  template: Expense,
  ownerId: string,
  businessId?: string,
): Result<Expense> {
  if (!supabase) return noClient()

  const today = (() => {
    const d = new Date()
    return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`
  })()

  // 1. Insert the new occurrence (one-time, no recurrence chain)
  const { data: newRow, error: insertErr } = await supabase
    .from('expenses')
    .insert({
      title:        template.title,
      amount:       template.amount,
      category:     template.category,
      description:  template.description,
      expense_date: today,
      receipt_url:  null,
      recurrence:   'none' as ExpenseRecurrence,
      next_due_date: null,
      owner_id:     ownerId,
      ...(businessId ? { business_id: businessId } : {}),
    })
    .select('*')
    .single()

  if (insertErr) return { data: null, error: { message: insertErr.message } }

  // 2. Advance the template's next_due_date (non-fatal if it fails)
  const newNext = nextRecurrenceDate(today, template.recurrence)
  await supabase
    .from('expenses')
    .update({ next_due_date: newNext })
    .eq('id', template.id)
    .eq('owner_id', ownerId)

  return { data: newRow as Expense, error: null }
}
