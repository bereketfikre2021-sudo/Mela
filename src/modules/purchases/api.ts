import { supabase } from '../../lib/supabase'
import type { Purchase, PurchaseWithItems, ReceivePurchasePayload, RecordSupplierPaymentPayload, RecordSupplierPaymentResult, SupplierPayment } from './types'

type Result<T> = Promise<{ data: T; error: null } | { data: null; error: { message: string } }>
function noClient(): { data: null; error: { message: string } } {
  return { data: null, error: { message: 'Supabase is not configured.' } }
}

export async function getPurchases(businessId?: string): Result<Purchase[]> {
  if (!supabase) return noClient()
  let q = supabase.from('purchases').select('*').order('purchase_date', { ascending: false }).order('created_at', { ascending: false }).limit(10000)
  if (businessId) q = q.eq('business_id', businessId)
  const { data, error } = await q
  if (error) return { data: null, error: { message: error.message } }
  return { data: (data as Purchase[]) ?? [], error: null }
}

export async function getPurchase(id: string): Result<PurchaseWithItems> {
  if (!supabase) return noClient()
  const { data, error } = await supabase.from('purchases').select('*, purchase_items(*)').eq('id', id).single()
  if (error) return { data: null, error: { message: error.message } }
  return { data: data as PurchaseWithItems, error: null }
}

export async function receivePurchase(payload: ReceivePurchasePayload): Result<{ purchase_id: string; total_cost: number; already_exists: boolean }> {
  if (!supabase) return noClient()
  const { data, error } = await supabase.rpc('receive_purchase', {
    p_owner_id:        payload.owner_id,
    p_business_id:     payload.business_id,
    p_supplier_id:     payload.supplier_id,
    p_purchase_date:   payload.purchase_date,
    p_notes:           payload.notes,
    p_idempotency_key: payload.idempotency_key,
    p_items:           payload.items,
  })
  if (error) return { data: null, error: { message: error.message } }
  // After RPC, patch payment_due_date if provided (column not in RPC yet)
  if (!error && payload.payment_due_date && data) {
    const purchaseId = (data as { purchase_id: string }).purchase_id
    await supabase.from('purchases').update({ payment_due_date: payload.payment_due_date }).eq('id', purchaseId)
  }
  return { data: data as { purchase_id: string; total_cost: number; already_exists: boolean }, error: null }
}

/** Fetch purchases that are overdue (unpaid and past their due date). */
export async function getOverduePurchases(businessId?: string): Result<Purchase[]> {
  if (!supabase) return noClient()
  const today = (() => {
    const d = new Date()
    return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`
  })()
  let q = supabase
    .from('purchases')
    .select('*')
    .not('payment_due_date', 'is', null)
    .lte('payment_due_date', today)
    .order('payment_due_date', { ascending: true })
    .limit(100)
  if (businessId) q = q.eq('business_id', businessId)
  const { data, error } = await q
  if (error) return { data: null, error: { message: error.message } }
  // Filter client-side to unpaid/partial only
  const rows = (data as Purchase[]) ?? []
  return {
    data: rows.filter(p => (p.amount_paid ?? 0) < p.total_cost),
    error: null,
  }
}

export async function recordSupplierPayment(payload: RecordSupplierPaymentPayload): Result<RecordSupplierPaymentResult> {
  if (!supabase) return noClient()
  const { data, error } = await supabase.rpc('record_supplier_payment', {
    p_owner_id:        payload.owner_id,
    p_purchase_id:     payload.purchase_id,
    p_amount:          payload.amount,
    p_payment_method:  payload.payment_method,
    p_payment_date:    payload.payment_date,
    p_note:            payload.note,
    p_idempotency_key: payload.idempotency_key,
  })
  if (error) return { data: null, error: { message: error.message } }
  return { data: data as RecordSupplierPaymentResult, error: null }
}

export async function getSupplierPayments(purchaseId: string): Result<SupplierPayment[]> {
  if (!supabase) return noClient()
  const { data, error } = await supabase.from('supplier_payments').select('*').eq('purchase_id', purchaseId).order('payment_date', { ascending: false }).order('created_at', { ascending: false }).limit(1000)
  if (error) return { data: null, error: { message: error.message } }
  return { data: (data as SupplierPayment[]) ?? [], error: null }
}
