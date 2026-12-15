import { supabase } from '../../lib/supabase'
import type { Supplier, SupplierInput } from './types'

type Result<T> = Promise<{ data: T; error: null } | { data: null; error: { message: string } }>
function noClient(): { data: null; error: { message: string } } {
  return { data: null, error: { message: 'Supabase is not configured.' } }
}

export async function getSuppliers(businessId?: string): Result<Supplier[]> {
  if (!supabase) return noClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { data: [], error: null }
  let q = supabase.from('suppliers').select('*').eq('owner_id', user.id).order('name', { ascending: true }).limit(10000)
  if (businessId) q = q.eq('business_id', businessId)
  const { data, error } = await q
  if (error) return { data: null, error: { message: error.message } }
  return { data: (data as Supplier[]) ?? [], error: null }
}

export async function createSupplier(input: SupplierInput, ownerId: string, businessId?: string): Result<Supplier> {
  if (!supabase) return noClient()
  const { data, error } = await supabase.from('suppliers').insert({ ...input, owner_id: ownerId, ...(businessId ? { business_id: businessId } : {}) }).select('*').single()
  if (error) return { data: null, error: { message: error.message } }
  return { data: data as Supplier, error: null }
}

export async function updateSupplier(id: string, patch: Partial<SupplierInput>, ownerId: string): Result<Supplier> {
  if (!supabase) return noClient()
  const { data, error } = await supabase.from('suppliers').update(patch).eq('id', id).eq('owner_id', ownerId).select('*').single()
  if (error) return { data: null, error: { message: error.message } }
  return { data: data as Supplier, error: null }
}

export async function deleteSupplier(id: string, ownerId: string): Promise<{ error: { message: string } | null }> {
  if (!supabase) return { error: { message: 'Supabase is not configured.' } }
  const { error } = await supabase.from('suppliers').delete().eq('id', id).eq('owner_id', ownerId)
  return { error: error ? { message: error.message } : null }
}

export interface SupplierOutstanding { supplierId: string; amount: number }

export async function getSupplierOutstanding(businessId?: string): Result<SupplierOutstanding[]> {
  if (!supabase) return noClient()
  // Include purchases with no supplier (supplier_id IS NULL) — the user may still
  // owe that money even without a named supplier recorded.
  // amount_paid defaults to 0 when the column exists; if the column is missing
  // from the live DB (migration 0021 not yet applied) the query will error —
  // we catch that and retry without amount_paid, treating everything as unpaid.
  let q = supabase.from('purchases').select('supplier_id, total_cost, amount_paid').limit(10000)
  if (businessId) q = q.eq('business_id', businessId)
  let { data, error } = await q

  // Fallback: if amount_paid column doesn't exist yet, fetch without it
  if (error && error.message?.includes('amount_paid')) {
    let q2 = supabase.from('purchases').select('supplier_id, total_cost').limit(10000)
    if (businessId) q2 = q2.eq('business_id', businessId)
    const res2 = await q2
    if (res2.error) return { data: null, error: { message: res2.error.message } }
    data = (res2.data ?? []).map((r: { supplier_id: string | null; total_cost: number }) => ({ ...r, amount_paid: 0 })) as typeof data
    error = null
  }

  if (error) return { data: null, error: { message: error.message } }
  const rows = (data as { supplier_id: string | null; total_cost: number; amount_paid: number }[]) ?? []
  const map = new Map<string, number>()
  for (const r of rows) {
    const balance = (r.total_cost ?? 0) - (r.amount_paid ?? 0)
    if (balance > 0) {
      const key = r.supplier_id ?? '__no_supplier__'
      map.set(key, (map.get(key) ?? 0) + balance)
    }
  }
  return { data: [...map.entries()].map(([supplierId, amount]) => ({ supplierId, amount })), error: null }
}
