import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ChevronDown } from 'lucide-react'

import { LanguageSwitcher } from '../components/LanguageSwitcher'
import { BottomNav, type NavItem } from '../design-system/BottomNav'
import { cn } from '../design-system/cn'
import { TopBar } from '../design-system/TopBar'
import { useKeyboardHeight } from '../hooks/useKeyboardHeight'

export interface AppShellProps {
  brand: ReactNode
  navItems?: NavItem[]
  activeId?: string
  onNavigate?: (id: string) => void
  trailingExtra?: ReactNode
  fullWidth?: boolean
  children: ReactNode
}

/** A single desktop nav button — plain or with a dropdown. */
function DesktopNavItem({
  item,
  activeId,
  onNavigate,
}: {
  item: NavItem
  activeId: string
  onNavigate: (id: string) => void
}) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLLIElement>(null)
  const Icon = item.icon

  const isActive =
    activeId === item.id ||
    (item.children?.some(c => c.id === activeId) ?? false)

  // Close on outside click
  useEffect(() => {
    if (!open) return
    function handler(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [open])

  // Plain item — no dropdown
  if (!item.children) {
    return (
      <li ref={ref}>
        <button
          type="button"
          onClick={() => onNavigate(item.id)}
          aria-current={isActive ? 'page' : undefined}
          className={cn(
            'inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors',
            isActive
              ? 'bg-primary text-white'
              : 'text-secondary hover:bg-background hover:text-text'
          )}
        >
          <Icon className="h-3.5 w-3.5" aria-hidden="true" />
          {item.label}
        </button>
      </li>
    )
  }

  // Dropdown item
  return (
    <li ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen(v => !v)}
        aria-haspopup="true"
        aria-expanded={open}
        className={cn(
          'inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors',
          isActive ? 'bg-primary text-white' : 'text-secondary hover:bg-background hover:text-text'
        )}
      >
        <Icon className="h-3.5 w-3.5" aria-hidden="true" />
        {item.label}
        <ChevronDown className={cn('h-3.5 w-3.5 transition-transform', open && 'rotate-180')} aria-hidden="true" />
      </button>

      {open && (
        <div
          role="menu"
          className="absolute left-0 top-full z-50 mt-1 min-w-[160px] overflow-hidden rounded-xl border border-border/60 bg-surface/90 shadow-layer backdrop-blur-md"
        >
          {item.children.map(child => {
            const childActive = activeId === child.id
            return (
              <button
                key={child.id}
                type="button"
                role="menuitem"
                onClick={() => { onNavigate(child.id); setOpen(false) }}
                className={cn(
                  'flex w-full items-center px-4 py-2.5 text-sm transition-colors',
                  childActive ? 'bg-primary-soft font-medium text-primary' : 'text-text hover:bg-background'
                )}
              >
                {child.label}
              </button>
            )
          })}
        </div>
      )}
    </li>
  )
}

export function AppShell({
  brand,
  navItems = [],
  activeId = '',
  onNavigate,
  trailingExtra,
  fullWidth = false,
  children,
}: AppShellProps) {
  // Writes --keyboard-height to #root so bottom-pinned elements can offset
  // themselves when the iOS virtual keyboard opens.
  useKeyboardHeight()

  const hasNav = navItems.length > 0

  const desktopNav = hasNav ? (
    <ul className="flex items-center gap-1">
      {navItems.map(item => (
        <DesktopNavItem
          key={item.id}
          item={item}
          activeId={activeId}
          onNavigate={onNavigate ?? (() => {})}
        />
      ))}
    </ul>
  ) : null

  return (
    /*
     * Outer shell: fixed to the full dynamic viewport height so the iOS
     * Safari chrome (top URL bar + bottom gesture strip) never pushes
     * content off-screen.  All scrolling happens inside the <main> below.
     *
     * safe-area-inset-left / right guard against landscape notch on iPhone.
     */
    <div
      className="fixed inset-0 overflow-hidden bg-background text-text"
      style={{
        paddingLeft:  'env(safe-area-inset-left)',
        paddingRight: 'env(safe-area-inset-right)',
      }}
    >
      {/* Skip to main content — keyboard/screen-reader navigation */}
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[9999] focus:rounded-lg focus:bg-surface focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-text focus:shadow-layer focus:outline-none"
      >
        Skip to main content
      </a>

      {/* TopBar already applies pt-[env(safe-area-inset-top)] internally */}
      <TopBar
        brand={brand}
        nav={desktopNav}
        trailing={
          <div className="flex items-center gap-2">
            <LanguageSwitcher />
            {trailingExtra}
          </div>
        }
      />

      {/*
       * Scrollable content area.
       * - overflow-y-auto  : only this container scrolls, not the page body
       * - overscroll-none  : prevents pull-to-refresh hijacking on iOS
       * - flex-1 / h-0     : fills the remaining height between TopBar and
       *                      BottomNav without escaping the fixed outer shell
       * - pb padding keeps content above the BottomNav + keyboard if open
       */}
      <main
        id="main-content"
        className={cn(
          'flex-1 overflow-y-auto overflow-x-hidden overscroll-none',
          // On mobile with BottomNav: pad bottom enough for the nav bar
          // (≈4rem) + safe-area + any open keyboard.  On md+ the bottom nav
          // is hidden, so only a modest bottom pad is needed.
          fullWidth
            ? 'h-[calc(100%-3.5rem)]'          // 3.5rem = TopBar h-14
            : 'h-[calc(100%-3.5rem)]',
        )}
        style={
          fullWidth
            ? undefined
            : {
                // Mobile: 7rem nav clearance + safe-area-bottom + keyboard.
                // md+: 3.5rem modest padding, keyboard irrelevant on desktop.
                paddingBottom: hasNav
                  ? 'calc(7rem + env(safe-area-inset-bottom) + var(--keyboard-height, 0px))'
                  : 'calc(1rem + env(safe-area-inset-bottom))',
              }
        }
      >
        <div className={fullWidth ? 'w-full' : 'mx-auto w-full max-w-5xl overflow-x-hidden px-3 pt-4 sm:px-4 sm:pt-6'}>
          {children}
        </div>
      </main>

      {/* BottomNav: already adds pb-[env(safe-area-inset-bottom)] internally */}
      {hasNav && (
        <BottomNav
          items={navItems}
          activeId={activeId}
          onSelect={onNavigate ?? (() => {})}
          className="md:hidden"
        />
      )}
    </div>
  )
}
