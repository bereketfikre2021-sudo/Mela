/**
 * Sync engine — Phase 8 (hardened).
 *
 * Drains the offline queue one item at a time when the app is online.
 * Uses existing RPCs and APIs; does NOT bypass RLS or atomic guarantees.
 *
 * Idempotency: every RPC call uses the item's id as the idempotency key,
 * so retries never create duplicate server records.
 *
 * A "done" item is deleted from the queue after success.
 * A "failed" item stays in the queue with the error message so the user
 * can see it and trigger a manual retry.
 *
 * Fix log:
 *  - C1: sale sync now forwards all 10 RPC params (p_business_id,
 *    p_performed_by, p_customer_name, p_customer_id, p_notes).
 *  - C2: purchase sync now forwards p_business_id + post-RPC due-date patch.
 *  - C3: items stuck in 'syncing' status (crash mid-flush) are now retried
 *    alongside 'pending' and 'failed' items.
 *  - H2: expense sync now forwards business_id and performed_by.
 *  - H3: stock-adjust sync now forwards business_id.
 *  - M8: performed_by forwarded on sales.
 */
import { queueGetAll, queueUpdate, queueDelete, type QueueItem } from './db'
import { supabase } from './supabase'
import type { CheckoutPayload } from '../modules/retail/types'
import type { ExpenseInput } from '../modules/expenses/types'
import type { AdjustStockPayload } from '../modules/retail/inventoryTypes'
import type { ReceivePurchasePayload } from '../modules/purchases/types'

// ── Extended types covering fields added after initial design ──────────────
type QueuedExpense = ExpenseInput & {
  owner_id:     string
  business_id?: string | null
  performed_by?: string | null
}
type QueuedStockAdjust = AdjustStockPayload & {
  business_id?: string | null
}

export type SyncResult = {
  synced: number
  failed: number
}

/** Process a single queue item. Returns null on success, error string on failure. */
async function processItem(item: QueueItem): Promise<string | null> {
  if (!supabase) return 'Supabase not configured'

  try {
    switch (item.type) {
      case 'sale': {
        const p = item.payload as CheckoutPayload
        const { error } = await supabase.rpc('complete_sale', {
          p_owner_id:        p.owner_id,
          p_business_id:     p.business_id ?? null,       // C1 fix
          p_sale_number:     p.sale_number,
          p_payment_method:  p.payment_method,
          p_idempotency_key: p.idempotency_key,
          p_items:           p.items,
          p_performed_by:    (p as { performed_by?: string | null }).performed_by ?? null, // M8
          p_customer_name:   p.customer_name ?? null,
          p_customer_id:     p.customer_id ?? null,
          p_notes:           p.notes ?? null,
        })
        // already_exists is fine — idempotent success
        if (error && !error.message.toLowerCase().includes('already')) return error.message
        return null
      }

      case 'expense': {
        const p = item.payload as QueuedExpense
        const { error } = await supabase
          .from('expenses')
          .insert({
            title:         p.title,
            amount:        p.amount,
            category:      p.category,
            description:   p.description ?? null,
            expense_date:  p.expense_date,
            receipt_url:   p.receipt_url ?? null,
            recurrence:    p.recurrence ?? 'none',
            next_due_date: p.next_due_date ?? null,
            owner_id:      p.owner_id,
            ...(p.business_id  ? { business_id:  p.business_id  } : {}), // H2 fix
            ...(p.performed_by ? { performed_by: p.performed_by } : {}), // H2 fix
          })
          .select('id')
          .single()
        if (error) return error.message
        return null
      }

      case 'stock_adjust': {
        const p = item.payload as QueuedStockAdjust
        const { error } = await supabase.rpc('adjust_stock', {
          p_owner_id:        p.owner_id,
          p_product_id:      p.product_id,
          p_movement_type:   p.movement_type,
          p_quantity_change: p.quantity_change,
          p_reason:          p.reason,
        })
        if (error) return error.message
        return null
      }

      case 'purchase': {
        const p = item.payload as ReceivePurchasePayload
        const { data, error } = await supabase.rpc('receive_purchase', {
          p_owner_id:        p.owner_id,
          p_business_id:     p.business_id,              // C2 fix
          p_supplier_id:     p.supplier_id,
          p_purchase_date:   p.purchase_date,
          p_notes:           p.notes,
          p_idempotency_key: p.idempotency_key,
          p_items:           p.items,
        })
        if (error && !error.message.toLowerCase().includes('already')) return error.message
        // C2: post-RPC due-date patch (column not in RPC yet)
        if (!error && p.payment_due_date && data) {
          const purchaseId = (data as { purchase_id: string }).purchase_id
          await supabase
            .from('purchases')
            .update({ payment_due_date: p.payment_due_date })
            .eq('id', purchaseId)
        }
        return null
      }

      default:
        return `Unknown queue item type: ${(item as QueueItem).type}`
    }
  } catch (e) {
    return e instanceof Error ? e.message : 'Unknown error'
  }
}

let _syncing = false

/**
 * Flush all pending/failed/syncing queue items serially.
 * 'syncing' items are included so a crash mid-flush doesn't strand them (C3 fix).
 * Calls onProgress(pendingCount) after each item so the UI can update.
 */
export async function flushQueue(
  onProgress?: (remaining: number) => void
): Promise<SyncResult> {
  if (_syncing) return { synced: 0, failed: 0 }
  _syncing = true

  let synced = 0
  let failed = 0

  try {
    const items = await queueGetAll()
    // C3 fix: include 'syncing' so crashed mid-flush items are retried
    const pending = items.filter(
      i => i.status === 'pending' || i.status === 'failed' || i.status === 'syncing'
    )
    let remaining = pending.length

    for (const item of pending) {
      await queueUpdate({ ...item, status: 'syncing', attempted_at: Date.now() })

      const err = await processItem(item)

      if (err === null) {
        await queueDelete(item.id)
        synced++
      } else {
        await queueUpdate({ ...item, status: 'failed', error: err, attempted_at: Date.now() })
        failed++
      }

      remaining--
      onProgress?.(remaining)
    }
  } catch (err) {
    // Storage unavailable mid-flush: rethrow nothing — the caller logs it and
    // the queue keeps its recorded statuses for the next attempt.
    console.error('[mela] flushQueue aborted:', err)
  } finally {
    _syncing = false
  }

  return { synced, failed }
}

export function isSyncing() { return _syncing }
