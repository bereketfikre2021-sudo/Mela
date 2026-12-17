/**
 * NotificationsPage — per-workspace notification inbox.
 *
 * Shows notifications grouped by workspace. The active workspace is selected
 * by default; user can tap another workspace to view its notifications.
 * Past notifications from before account creation are suppressed at the
 * generation layer (NotificationContext).
 */
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import {
  AlertTriangle,
  BarChart2,
  CheckCheck,
  CreditCard,
  Receipt,
  Star,
  Trash2,
  User,
  X,
} from 'lucide-react'

import { Button }               from '../design-system/Button'
import { EmptyState }           from '../design-system/EmptyState'
import { Skeleton }             from '../design-system/LoadingState'
import { BusinessAvatar }       from '../components/BusinessAvatar'
import { useAuth }              from '../modules/auth/AuthContext'
import { notifGetForBusiness }  from '../modules/notifications/db'
import { useAppNotifications }  from '../modules/notifications/NotificationContext'
import type { AppNotification } from '../modules/notifications/types'

// ── Helpers ───────────────────────────────────────────────────────────────────

function timeAgo(ts: number, t: (key: string, opts?: Record<string, unknown>) => string): string {
  const diff  = Date.now() - ts
  const mins  = Math.floor(diff / 60_000)
  const hours = Math.floor(diff / 3_600_000)
  const days  = Math.floor(diff / 86_400_000)
  if (mins < 1)   return t('notifications.timeAgo.justNow')
  if (mins < 60)  return t('notifications.timeAgo.minutesAgo', { count: mins })
  if (hours < 24) return t('notifications.timeAgo.hoursAgo',   { count: hours })
  if (days < 7)   return t('notifications.timeAgo.daysAgo',    { count: days })
  return new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}

function KindIcon({ kind }: { kind: AppNotification['kind'] }) {
  const base = 'h-4 w-4 shrink-0'
  switch (kind) {
    case 'daily_summary':   return <BarChart2     className={`${base} text-primary`}   aria-hidden="true" />
    case 'low_stock':       return <AlertTriangle className={`${base} text-warning`}   aria-hidden="true" />
    case 'pending_payment': return <Receipt       className={`${base} text-warning`}   aria-hidden="true" />
    case 'subscription':    return <Star          className={`${base} text-warning`}   aria-hidden="true" />
    case 'payment_update':  return <CreditCard    className={`${base} text-success`}   aria-hidden="true" />
    default:                return <CheckCheck    className={`${base} text-secondary`} aria-hidden="true" />
  }
}

function iconBg(kind: AppNotification['kind']): string {
  switch (kind) {
    case 'daily_summary':   return 'bg-primary-soft'
    case 'low_stock':       return 'bg-warning-soft'
    case 'pending_payment': return 'bg-warning-soft'
    case 'subscription':    return 'bg-warning-soft'
    case 'payment_update':  return 'bg-success-soft'
    default:                return 'bg-background'
  }
}

// ── Page ──────────────────────────────────────────────────────────────────────

export function NotificationsPage() {
  const { t }             = useTranslation()
  const navigate          = useNavigate()
  const { businesses, activeBusiness } = useAuth()
  const { loading, markRead, markAllRead, deleteNotification } = useAppNotifications()

  // Selected workspace — default to active business
  const [selectedId, setSelectedId]             = useState<string | null>(activeBusiness?.id ?? null)
  const [wsNotifs,   setWsNotifs]               = useState<AppNotification[]>([])
  const [wsLoading,  setWsLoading]              = useState(false)

  // Load notifications for the selected workspace
  useEffect(() => {
    setWsLoading(true)
    notifGetForBusiness(selectedId).then(all => {
      setWsNotifs(all)
      setWsLoading(false)
    }).catch(() => setWsLoading(false))
  }, [selectedId])

  const unread = wsNotifs.filter(n => !n.read).length

  function handleClick(n: AppNotification) {
    void markRead(n.id).then(() => {
      setWsNotifs(prev => prev.map(x => x.id === n.id ? { ...x, read: true } : x))
    })
    switch (n.kind) {
      case 'daily_summary':  navigate('/app/daily-report');  break
      case 'low_stock':      navigate('/app/stock');         break
      case 'pending_payment':navigate('/app/customers');     break
      case 'subscription':
      case 'payment_update': navigate('/app/subscription'); break
      default: break
    }
  }

  function handleDelete(id: string) {
    void deleteNotification(id).then(() => {
      setWsNotifs(prev => prev.filter(n => n.id !== id))
    })
  }

  function handleMarkAllRead() {
    void markAllRead().then(() => {
      setWsNotifs(prev => prev.map(n => ({ ...n, read: true })))
    })
  }

  function handleClearAll() {
    void Promise.all(wsNotifs.map(n => deleteNotification(n.id))).then(() => {
      setWsNotifs([])
    })
  }

  return (
    <div className="mx-auto max-w-2xl px-4 py-6 space-y-4">

      {/* Header */}
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-xl font-bold text-text">{t('notifications.title')}</h1>
        {unread > 0 && (
          <Button variant="ghost" size="sm"
            leadingIcon={<CheckCheck className="h-4 w-4" />}
            onClick={handleMarkAllRead}>
            {t('notifications.markAllRead')}
          </Button>
        )}
      </div>

      {/* Workspace tabs */}
      <div className="flex gap-2 overflow-x-auto pb-1 -mx-1 px-1">
        {businesses.map(biz => {
          const isSelected = selectedId === biz.id
          const isPersonal = biz.type === 'personal'
          return (
            <button
              key={biz.id}
              type="button"
              onClick={() => setSelectedId(biz.id)}
              className={[
                'flex shrink-0 items-center gap-2 rounded-full border px-3 py-1.5 text-sm font-medium transition-all',
                isSelected
                  ? 'border-primary bg-primary text-white shadow-sm'
                  : 'border-border bg-surface text-secondary hover:border-primary/50 hover:text-text',
              ].join(' ')}
            >
              {isPersonal
                ? <User className="h-3.5 w-3.5" />
                : <BusinessAvatar business={biz} size="sm" className="h-5 w-5 rounded-full" />}
              <span className="max-w-[120px] truncate">{isPersonal ? 'Personal' : biz.name}</span>
            </button>
          )
        })}
      </div>

      {/* Loading */}
      {(loading || wsLoading) && (
        <div className="space-y-3">
          {[1, 2, 3].map(i => <Skeleton key={i} className="h-20 w-full rounded-xl" />)}
        </div>
      )}

      {/* Empty */}
      {!loading && !wsLoading && wsNotifs.length === 0 && (
        <EmptyState
          title={t('notifications.empty.title')}
          description={t('notifications.empty.desc')}
        />
      )}

      {/* Notification list */}
      {!loading && !wsLoading && wsNotifs.length > 0 && (
        <div className="space-y-2">
          {unread > 0 && (
            <p className="text-xs text-secondary px-1">
              {t('notifications.unreadCount', { count: unread })}
            </p>
          )}
          {wsNotifs.map(n => (
            <div
              key={n.id}
              className={[
                'flex items-start gap-3 rounded-xl border px-4 py-3 transition-colors',
                n.read
                  ? 'border-border bg-surface'
                  : 'border-primary/20 bg-primary-soft/30',
              ].join(' ')}
            >
              {/* Kind icon */}
              <div className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${iconBg(n.kind)}`}>
                <KindIcon kind={n.kind} />
              </div>

              {/* Content */}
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
                    {timeAgo(n.created_at, t)}
                  </span>
                </div>
                <p className="mt-0.5 text-xs text-secondary leading-relaxed line-clamp-2">
                  {n.body}
                </p>
              </button>

              {/* Delete */}
              <button
                type="button"
                aria-label={t('notifications.delete')}
                onClick={() => handleDelete(n.id)}
                className="mt-0.5 shrink-0 rounded-md p-1 text-muted transition-colors hover:bg-background hover:text-danger"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Clear all */}
      {wsNotifs.length >= 5 && (
        <div className="flex justify-center pt-2">
          <Button variant="ghost" size="sm"
            leadingIcon={<Trash2 className="h-4 w-4" />}
            onClick={handleClearAll}>
            {t('notifications.clearAll')}
          </Button>
        </div>
      )}
    </div>
  )
}
