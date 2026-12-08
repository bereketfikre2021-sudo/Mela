/**
 * In-app notification types — Phase 14.
 */

export type NotificationKind =
  | 'daily_summary'    // End-of-day Z-report
  | 'low_stock'        // Product below threshold
  | 'pending_payment'  // Outstanding customer payments
  | 'activity'         // General activity (staff action, etc.)
  | 'subscription'     // Subscription status change (activated, expiring, expired)
  | 'payment_update'   // Payment submission status change (approved / rejected)

export interface AppNotification {
  id: string
  /** Business this notification belongs to. null = global (subscription, payment). */
  business_id: string | null
  kind: NotificationKind
  title: string
  body: string
  read: boolean
  created_at: number
  data?: Record<string, unknown>
}
