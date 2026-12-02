/**
 * NotificationsPage — full notification inbox.
 *
 * Shows all in-app notifications with kind icons, read/unread state,
 * mark-all-read, and per-item delete.
 */
import { useNavigate } from 'react-router-dom'
import {
  AlertTriangle,
  BarChart2,
  CheckCheck,
  CreditCard,
  Receipt,
  Star,
  Trash2,
  X,
} from 'lucide-react'

import { Button }               from '../design-system/Button'
import { EmptyState }           from '../design-system/EmptyState'
import { Skeleton }             from '../design-system/LoadingState'
import { useAppNotifications }  from '../modules/notifications/NotificationContext'
import type { AppNotification } from '../modules/notifications/types'

// ── Helpers ───────────────────────────────────────────────────────────────────

function timeAgo(ts: number): string {
  const diff  = Date.now() - ts
  const mins  = Math.floor(diff / 60_000)
  const hours = Math.floor(diff / 3_600_000)
  const days  = Math.floor(diff / 86_400_000)
  if (mins < 1)  return 'Just now'
  if (mins < 60) return `${mins}m ago`
  if (hours < 24) return `${hours}h ago`
  if (days < 7)  return `${days}d ago`
  return new Date(ts).toLocaleDateString('en-ET', { month: 'short', day: 'numeric' })
}

function KindIcon({ kind }: { kind: AppNotification['kind'] }) {
  const base = 'h-4 w-4 shrink-0'
  switch (kind) {
    case 'daily_summary':
      return <BarChart2  className={`${base} text-primary`}  aria-hidden="true" />
    case 'low_stock':
      return <AlertTriangle className={`${base} text-warning`} aria-hidden="true" />
    case 'pending_payment':
      return <Receipt    className={`${base} text-warning`}  aria-hidden="true" />
    case 'subscription':
      return <Star       className={`${base} text-warning`}  aria-hidden="true" />
    case 'payment_update':
      return <CreditCard className={`${base} text-success`}  aria-hidden="true" />
    default:
      return <CheckCheck className={`${base} text-secondary`} aria-hidden="true" />
  }
}

function iconBg(kind: AppNotification['kind']): string {
  switch (kind) {
    case 'daily_summary':  return 'bg-primary-soft'
    case 'low_stock':      return 'bg-warning-soft'
    case 'pending_payment':return 'bg-warning-soft'
    case 'subscription':   return 'bg-warning-soft'
    case 'payment_update': return 'bg-success-soft'
    default:               return 'bg-background'
  }
}

// ── Page ──────────────────────────────────────────────────────────────────────

export function NotificationsPage() {
  const navigate    = useNavigate()
  const {
    notifications,
    unreadCount,
    loading,
    markRead,
    markAllRead,
    deleteNotification,
  } = useAppNotifications()

  function handleClick(n: AppNotification) {
    void markRead(n.id)
    // Navigate to relevant page based on kind
    switch (n.kind) {
      case 'daily_summary':  navigate('/app/reports'); break
      case 'low_stock':      navigate('/app/stock');   break
      case 'pending_payment':navigate('/app/customers'); break
      case 'subscription':
      case 'payment_update': navigate('/app/subscription'); break
      default: break
    }
  }

  return (
    <div className="mx-auto max-w-2xl px-4 py-6 space-y-4">

      {/* Header */}
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-text">Notifications</h1>
          {unreadCount > 0 && (
            <p className="mt-0.5 text-sm text-secondary">
              {unreadCount} unread
            </p>
          )}
        </div>
        <div className="flex items-center gap-2">
          {unreadCount > 0 && (
            <Button
              variant="ghost"
              size="sm"
              leadingIcon={<CheckCheck className="h-4 w-4" />}
              onClick={() => void markAllRead()}
            >
              Mark all read
            </Button>
          )}
        </div>
      </div>

      {/* Loading */}
      {loading && (
        <div className="space-y-3">
          {[1, 2, 3].map(i => (
            <Skeleton key={i} className="h-20 w-full rounded-xl" />
          ))}
        </div>
      )}

      {/* Empty */}
      {!loading && notifications.length === 0 && (
        <EmptyState
          title="No notifications yet"
          description="Z-reports, payment updates, stock alerts and subscription news will appear here."
        />
      )}

      {/* List */}
      {!loading && notifications.length > 0 && (
        <div className="space-y-2">
          {notifications.map(n => (
            <div
              key={n.id}
              className={[
                'flex items-start gap-3 rounded-xl border px-4 py-3 transition-colors',
                n.read
                  ? 'border-border bg-surface'
                  : 'border-primary/20 bg-primary-soft/30',
              ].join(' ')}
            >
              {/* Icon */}
              <div className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${iconBg(n.kind)}`}>
                <KindIcon kind={n.kind} />
              </div>

              {/* Content — tappable */}
              <button
                type="button"
                className="min-w-0 flex-1 text-left"
                onClick={() => handleClick(n)}
              >
                <div className="flex items-start justify-between gap-2">
                  <p className={`text-sm font-semibold leading-snug ${n.read ? 'text-secondary' : 'text-text'}`}>
                    {n.title}
                  </p>
                  <span className="shrink-0 text-[11px] text-muted mt-0.5">
                    {timeAgo(n.created_at)}
                  </span>
                </div>
                <p className="mt-0.5 text-xs text-secondary leading-relaxed line-clamp-2">
                  {n.body}
                </p>
              </button>

              {/* Delete */}
              <button
                type="button"
                aria-label={`Delete notification: ${n.title}`}
                onClick={() => void deleteNotification(n.id)}
                className="mt-0.5 shrink-0 rounded-md p-1 text-muted transition-colors hover:bg-background hover:text-danger"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Clear all — only when there are many */}
      {notifications.length >= 5 && (
        <div className="flex justify-center pt-2">
          <Button
            variant="ghost"
            size="sm"
            leadingIcon={<Trash2 className="h-4 w-4" />}
            onClick={() => {
              void Promise.all(notifications.map(n => deleteNotification(n.id)))
            }}
          >
            Clear all notifications
          </Button>
        </div>
      )}
    </div>
  )
}
