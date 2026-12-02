/**
 * NotificationBell — top-bar notification icon with unread badge.
 * Clicking navigates to the full notifications page.
 */
import { useNavigate } from 'react-router-dom'
import { useAppNotifications } from '../modules/notifications/NotificationContext'

export function NotificationBell() {
  const navigate           = useNavigate()
  const { unreadCount }    = useAppNotifications()

  return (
    <button
      type="button"
      aria-label={unreadCount > 0 ? `${unreadCount} unread notifications` : 'Notifications'}
      onClick={() => navigate('/app/notifications')}
      className="relative flex h-8 w-8 items-center justify-center rounded-lg text-secondary transition-colors hover:bg-background hover:text-text"
    >
      {/* Bell icon — inline SVG, no emoji */}
      <svg
        xmlns="http://www.w3.org/2000/svg"
        width="18"
        height="18"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
        <path d="M13.73 21a2 2 0 0 1-3.46 0" />
      </svg>

      {/* Unread badge */}
      {unreadCount > 0 && (
        <span
          aria-hidden="true"
          className="absolute -right-0.5 -top-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-danger text-[10px] font-bold leading-none text-white"
        >
          {unreadCount > 9 ? '9+' : unreadCount}
        </span>
      )}
    </button>
  )
}
