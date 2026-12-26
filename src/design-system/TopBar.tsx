import { type ReactNode } from 'react'
import { cn } from './cn'

export interface TopBarProps {
  brand?: ReactNode
  trailing?: ReactNode
  nav?: ReactNode
  className?: string
}

export function TopBar({ brand, trailing, nav, className }: TopBarProps) {
  return (
    <header className={cn(
      'sticky top-0 z-20 bg-surface/90 backdrop-blur-md',
      'border-b border-border/50',
      'pt-[env(safe-area-inset-top)]',
      className
    )}>
      <div className="mx-auto flex h-13 max-w-5xl items-center gap-3 px-3 sm:px-4" style={{ height: '3.25rem' }}>
        {/* Brand */}
        <div className="flex shrink-0 items-center">{brand}</div>

        {/* Desktop nav — centred pill strip */}
        {nav && (
          <nav
            className="hidden flex-1 md:flex md:items-center md:justify-center"
            aria-label="Primary"
          >
            {nav}
          </nav>
        )}

        {/* Spacer */}
        {!nav && <div className="flex-1" />}
        {nav && <div className="flex-1 md:hidden" />}

        {/* Trailing */}
        {trailing && (
          <div className="flex shrink-0 items-center gap-1">
            {trailing}
          </div>
        )}
      </div>
    </header>
  )
}
