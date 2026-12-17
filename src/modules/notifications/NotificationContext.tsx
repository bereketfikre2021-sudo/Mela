/**
 * NotificationContext — Phase 14 (rev 3).
 *
 * Fixes:
 *   1. Daily summaries only generated from the account creation date onward —
 *      new users no longer see reports for days before they registered.
 *   2. Notifications are scoped strictly per workspace. Global notifications
 *      (subscription, payment_update) are stored with business_id = owner_id
 *      so they appear in the Personal workspace, not every workspace.
 *   3. NotificationsPage groups notifications by workspace.
 */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'

import {
  notifDelete,
  notifDeleteBeforeDate,
  notifGetForBusiness,
  notifMarkAllRead,
  notifMarkRead,
  notifSuppress,
  notifGetSuppressedIds,
  notifAdd,
} from './db'
import type { AppNotification } from './types'
import { useAuth } from '../auth/AuthContext'
import { getFinancialSummary } from '../overview/financials'
import { getProducts } from '../retail/api'
import { SERVICE_STOCK_SENTINEL } from '../retail/types'
import { getOutstandingBalances } from '../retail/salesApi'
import { getPaymentHistory, getSubscription } from '../subscriptions/api'

// ── Context value ─────────────────────────────────────────────────────────────

export interface AppNotificationContextValue {
  notifications: AppNotification[]
  unreadCount: number
  loading: boolean
  addNotification: (n: Omit<AppNotification, 'id' | 'created_at' | 'read'>) => Promise<void>
  markRead: (id: string) => Promise<void>
  markAllRead: () => Promise<void>
  deleteNotification: (id: string) => Promise<void>
  refresh: () => Promise<void>
}

const AppNotificationContext = createContext<AppNotificationContextValue>({
  notifications: [],
  unreadCount: 0,
  loading: false,
  addNotification: async () => { /* no-op */ },
  markRead: async () => { /* no-op */ },
  markAllRead: async () => { /* no-op */ },
  deleteNotification: async () => { /* no-op */ },
  refresh: async () => { /* no-op */ },
})

export function useAppNotifications(): AppNotificationContextValue {
  return useContext(AppNotificationContext)
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function todayStr(): string {
  return new Date().toISOString().slice(0, 10)
}

function fmtETB(n: number): string {
  return `ETB ${n.toLocaleString('en-ET', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

// ── Provider ──────────────────────────────────────────────────────────────────

export function AppNotificationProvider({ children }: { children: ReactNode }) {
  const { profile, activeBusiness, user, status } = useAuth()
  const [notifications, setNotifications] = useState<AppNotification[]>([])
  const [loading,       setLoading]       = useState(false)
  const intervalRef                        = useRef<ReturnType<typeof setInterval> | null>(null)

  const refresh = useCallback(async () => {
    setLoading(true)
    const all = await notifGetForBusiness(activeBusiness?.id ?? null)
    setNotifications(all)
    setLoading(false)
  }, [activeBusiness?.id])

  const addNotification = useCallback(async (
    n: Omit<AppNotification, 'id' | 'created_at' | 'read'>
  ) => {
    const item: AppNotification = {
      ...n,
      business_id: n.business_id ?? activeBusiness?.id ?? null,
      id:         crypto.randomUUID(),
      created_at: Date.now(),
      read:       false,
    }
    await safeAdd(item)
    await refresh()
  }, [refresh, activeBusiness?.id])

  const markRead = useCallback(async (id: string) => {
    await notifMarkRead(id)
    await refresh()
  }, [refresh])

  const markAllRead = useCallback(async () => {
    await notifMarkAllRead()
    await refresh()
  }, [refresh])

  const deleteNotification = useCallback(async (id: string) => {
    await notifDelete(id)
    await notifSuppress(id)   // prevent regeneration
    await refresh()
  }, [refresh])

  // ── Helper: add only if not suppressed ──────────────────────────────────
  const safeAdd = useCallback(async (item: AppNotification): Promise<void> => {
    const suppressed = await notifGetSuppressedIds()
    if (suppressed.has(item.id)) return
    await notifAdd(item)
  }, [])

  // ── Daily report ─────────────────────────────────────────────────────────
  // Generates a report for today (after closing time) AND missed days since
  // account creation — never before the account was created.
  const checkDailySummary = useCallback(async () => {
    const now = new Date()
    const hh  = now.getHours()
    const mm  = now.getMinutes()

    let triggerH = 22, triggerM = 0
    if (profile?.closing_time) {
      const parts = profile.closing_time.split(':').map(Number)
      triggerH = parts[0] ?? 22
      triggerM = parts[1] ?? 0
    }

    const nowMinutes     = hh * 60 + mm
    const triggerMinutes = triggerH * 60 + triggerM

    const existing = await notifGetForBusiness(activeBusiness?.id ?? null)

    function localDateStr(d: Date): string {
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    }

    const bizId = activeBusiness?.id ?? 'default'

    // Determine the earliest date we should generate reports for.
    // Use the business creation date (or account created_at from user metadata),
    // capped at 7 days back so the inbox doesn't flood on first load.
    const businessCreatedAt = activeBusiness?.created_at
      ? new Date(activeBusiness.created_at)
      : (user?.created_at ? new Date(user.created_at) : new Date())

    // Start of the creation day in local time
    const creationDay = new Date(businessCreatedAt)
    creationDay.setHours(0, 0, 0, 0)

    // Max lookback: 7 days
    const maxLookback = new Date(now)
    maxLookback.setDate(now.getDate() - 6)
    maxLookback.setHours(0, 0, 0, 0)

    // Effective start = later of (creation day, 7 days ago)
    const startDay = creationDay > maxLookback ? creationDay : maxLookback

    for (let daysBack = 0; daysBack <= 6; daysBack++) {
      const date = new Date(now)
      date.setDate(now.getDate() - daysBack)
      date.setHours(0, 0, 0, 0)

      // Skip if before account/business creation
      if (date < startDay) continue

      // Skip today if we haven't reached closing time yet
      if (daysBack === 0 && nowMinutes < triggerMinutes) continue

      const dateStr = localDateStr(date)
      const key = `daily_summary_${bizId}_${dateStr}`
      if (existing.some(n => n.id === key)) continue

      const dayStart = new Date(date)
      dayStart.setHours(0, 0, 0, 0)
      const dayEnd = new Date(date)
      dayEnd.setHours(23, 59, 59, 999)

      const offset = -dayStart.getTimezoneOffset()
      const sign   = offset >= 0 ? '+' : '-'
      const absOff = Math.abs(offset)
      const tzStr  = `${sign}${String(Math.floor(absOff / 60)).padStart(2, '0')}:${String(absOff % 60).padStart(2, '0')}`

      const specificRange = {
        fromTs:   `${localDateStr(dayStart)}T00:00:00${tzStr}`,
        toTs:     `${localDateStr(dayEnd)}T23:59:59${tzStr}`,
        fromDate: dateStr,
        toDate:   dateStr,
      }

      const { data, error } = await getFinancialSummary(specificRange, activeBusiness?.id)
      if (error || !data) continue

      const { paidRevenue, totalExpenses, netProfit, sales } = data

      const dateLabel = date.toLocaleDateString('en-ET', {
        weekday: 'short', month: 'short', day: 'numeric',
      })

      const item: AppNotification = {
        id:          key,
        business_id: activeBusiness?.id ?? null,
        kind:        'daily_summary',
        title:       `Daily Report — ${dateLabel}`,
        body:        `${sales.length} sale${sales.length !== 1 ? 's' : ''} · Revenue ${fmtETB(paidRevenue)} · Expenses ${fmtETB(totalExpenses)} · Net ${fmtETB(netProfit)}`,
        // Mark past days as already read so they don't spike the unread count
        read:        daysBack > 0,
        created_at:  dayEnd.getTime(),
        data:        { revenue: paidRevenue, expenses: totalExpenses, netProfit, saleCount: sales.length, date: dateStr },
      }

      await safeAdd(item)
    }
    await refresh()
  }, [profile?.closing_time, activeBusiness?.id, activeBusiness?.created_at, user?.created_at, refresh])

  // ── Low-stock check (once per day) ───────────────────────────────────────
  const checkLowStock = useCallback(async () => {
    const bizId = activeBusiness?.id ?? 'default'
    const key = `low_stock_${bizId}_${todayStr()}`
    const existing = await notifGetForBusiness(activeBusiness?.id ?? null)
    if (existing.some(n => n.id === key)) return

    const { data: products } = await getProducts(activeBusiness?.id)
    if (!products) return

    const low = products.filter(p =>
      !p.is_service && p.stock_quantity !== SERVICE_STOCK_SENTINEL &&
      p.low_stock_threshold && p.low_stock_threshold > 0 &&
      p.stock_quantity <= p.low_stock_threshold && p.stock_quantity > 0
    )
    const out = products.filter(p =>
      !p.is_service && p.stock_quantity !== SERVICE_STOCK_SENTINEL &&
      p.stock_quantity === 0 && p.low_stock_threshold && p.low_stock_threshold > 0
    )
    if (low.length === 0 && out.length === 0) return

    const parts: string[] = []
    if (out.length > 0) parts.push(`${out.length} out of stock`)
    if (low.length > 0) parts.push(`${low.length} running low`)

    const item: AppNotification = {
      id:          key,
      business_id: activeBusiness?.id ?? null,
      kind:        'low_stock',
      title:       'Stock alert',
      body:        parts.join(' · ') + '. Check your stock page.',
      read:        false,
      created_at:  Date.now(),
      data:        { lowCount: low.length, outCount: out.length },
    }
    await safeAdd(item)
    await refresh()
  }, [activeBusiness?.id, refresh])

  // ── Pending payments check (once per day) ────────────────────────────────
  const checkPendingPayments = useCallback(async () => {
    const bizId = activeBusiness?.id ?? 'default'
    const key = `pending_payment_${bizId}_${todayStr()}`
    const existing = await notifGetForBusiness(activeBusiness?.id ?? null)
    if (existing.some(n => n.id === key)) return

    const { data: balances } = await getOutstandingBalances(activeBusiness?.id)
    if (!balances || balances.length === 0) return

    const total = balances.reduce((s, r) => s + r.amount, 0)
    if (total <= 0) return

    const item: AppNotification = {
      id:          key,
      business_id: activeBusiness?.id ?? null,
      kind:        'pending_payment',
      title:       'Pending payments',
      body:        `${balances.length} customer${balances.length !== 1 ? 's' : ''} owe you ${fmtETB(total)} total.`,
      read:        false,
      created_at:  Date.now(),
      data:        { count: balances.length, total },
    }
    await safeAdd(item)
    await refresh()
  }, [activeBusiness?.id, refresh])

  // ── Subscription status check ────────────────────────────────────────────
  const checkSubscription = useCallback(async () => {
    if (!activeBusiness?.id) return
    const { data: sub } = await getSubscription(activeBusiness.id)
    if (!sub) return

    // Subscription notifications stored against the active business only —
    // not null — so they don't bleed into every workspace's inbox.
    const existing = await notifGetForBusiness(activeBusiness.id)

    if (sub.status === 'active' && sub.current_period_end) {
      const key = `sub_active_${activeBusiness.id}_${sub.current_period_end.slice(0, 10)}`
      if (!existing.some(n => n.id === key)) {
        const ends = new Date(sub.current_period_end).toLocaleDateString('en-ET', {
          month: 'short', day: 'numeric', year: 'numeric',
        })
        await safeAdd({
          id:          key,
          business_id: activeBusiness.id,
          kind:        'subscription',
          title:       'Premium active',
          body:        `Your Premium subscription is active until ${ends}.`,
          read:        false,
          created_at:  Date.now(),
          data:        { status: 'active', ends: sub.current_period_end },
        })
        await refresh()
      }
    }

    if (sub.status === 'active' && sub.current_period_end) {
      const daysLeft = Math.ceil(
        (new Date(sub.current_period_end).getTime() - Date.now()) / (1000 * 60 * 60 * 24)
      )
      if (daysLeft <= 7 && daysLeft > 0) {
        const key = `sub_expiring_${activeBusiness.id}_${sub.current_period_end.slice(0, 10)}`
        if (!existing.some(n => n.id === key)) {
          await safeAdd({
            id:          key,
            business_id: activeBusiness.id,
            kind:        'subscription',
            title:       'Subscription expiring soon',
            body:        `Your Premium plan expires in ${daysLeft} day${daysLeft !== 1 ? 's' : ''}. Renew to keep access.`,
            read:        false,
            created_at:  Date.now(),
            data:        { status: 'expiring', daysLeft },
          })
          await refresh()
        }
      }
    }

    if (sub.status === 'grace' || sub.status === 'expired') {
      const key = `sub_${activeBusiness.id}_${sub.status}_${todayStr()}`
      if (!existing.some(n => n.id === key)) {
        await safeAdd({
          id:          key,
          business_id: activeBusiness.id,
          kind:        'subscription',
          title:       sub.status === 'grace' ? 'Grace period — renew now' : 'Subscription expired',
          body:        sub.status === 'grace'
            ? 'Your subscription has ended. You have a short grace period — renew to avoid losing access.'
            : 'Your Premium subscription has expired. Renew to restore full access.',
          read:        false,
          created_at:  Date.now(),
          data:        { status: sub.status },
        })
        await refresh()
      }
    }
  }, [activeBusiness?.id, refresh])

  // ── Payment submission status check ─────────────────────────────────────
  const checkPaymentUpdates = useCallback(async () => {
    if (!activeBusiness?.id) return
    const { data: payments } = await getPaymentHistory(activeBusiness.id)
    if (!payments || payments.length === 0) return

    // Scoped to this business — no longer global
    const existing = await notifGetForBusiness(activeBusiness.id)

    for (const p of payments) {
      if (p.status === 'approved' || p.status === 'rejected') {
        const key = `payment_${p.id}_${p.status}`
        if (existing.some(n => n.id === key)) continue

        await safeAdd({
          id:          key,
          business_id: activeBusiness.id,
          kind:        'payment_update',
          title:       p.status === 'approved' ? 'Payment approved' : 'Payment rejected',
          body:        p.status === 'approved'
            ? `Your payment of ${fmtETB(p.amount_etb)} was approved. Your Premium subscription is now active.`
            : `Your payment of ${fmtETB(p.amount_etb)} was not approved. ${p.reviewer_notes ? p.reviewer_notes : 'Please contact support or resubmit.'}`,
          read:        false,
          created_at:  Date.now(),
          data:        { paymentId: p.id, status: p.status, amount: p.amount_etb },
        })
      }
    }
    await refresh()
  }, [activeBusiness?.id, refresh])

  // ── Load on auth ──────────────────────────────────────────────────────────
  useEffect(() => {
    if (status === 'authenticated') {
      // Purge any notifications that were created before the user's account.
      // This handles new users who got notifications from prior IndexedDB state.
      if (user?.created_at) {
        const accountStart = new Date(user.created_at).getTime()
        void notifDeleteBeforeDate(accountStart)
      }
      void refresh()
      void checkLowStock()
      void checkPendingPayments()
      void checkSubscription()
      void checkPaymentUpdates()
      void checkDailySummary()
    } else if (status === 'unauthenticated') {
      setNotifications([])
    }
  }, [status, refresh, checkLowStock, checkPendingPayments, checkSubscription, checkPaymentUpdates, checkDailySummary, user?.created_at])

  // Poll every minute for the Z-report trigger
  useEffect(() => {
    if (status !== 'authenticated') return
    intervalRef.current = setInterval(() => { void checkDailySummary() }, 60_000)
    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current)
    }
  }, [status, profile?.closing_time, checkDailySummary])

  const unreadCount = useMemo(
    () => notifications.filter(n => !n.read).length,
    [notifications]
  )

  const value = useMemo<AppNotificationContextValue>(
    () => ({
      notifications,
      unreadCount,
      loading,
      addNotification,
      markRead,
      markAllRead,
      deleteNotification,
      refresh,
    }),
    [notifications, unreadCount, loading, addNotification, markRead, markAllRead, deleteNotification, refresh]
  )

  return (
    <AppNotificationContext.Provider value={value}>
      {children}
    </AppNotificationContext.Provider>
  )
}
