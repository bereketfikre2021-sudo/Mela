import { useCallback, useEffect, useId, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'
import { cn } from './cn'
import { Button } from './Button'

export interface DialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  title?: string
  description?: string
  children?: ReactNode
  footer?: ReactNode
  closeLabel?: string
  className?: string
}

const FOCUSABLE =
  'a[href], button:not([disabled]), textarea, input, select, [tabindex]:not([tabindex="-1"])'

export function Dialog({
  open,
  onOpenChange,
  title,
  description,
  children,
  footer,
  closeLabel = 'Close',
  className,
}: DialogProps) {
  const containerRef       = useRef<HTMLDivElement>(null)
  const titleId            = useId()
  const descId             = useId()
  const previouslyFocused  = useRef<HTMLElement | null>(null)

  // Stable ref so the effect never re-runs just because the caller
  // passes a new inline arrow function on every render.
  // This is the root cause of the keyboard jump: when the effect
  // re-runs it restores focus to the previously-focused element
  // (outside the dialog) in its cleanup, dismissing the keyboard.
  const onOpenChangeRef = useRef(onOpenChange)
  useEffect(() => { onOpenChangeRef.current = onOpenChange })

  const handleClose = useCallback(() => onOpenChangeRef.current(false), [])

  // Track open transitions with a ref so we only run setup/teardown
  // when open actually changes, not on every parent re-render.
  const prevOpenRef = useRef(false)

  useEffect(() => {
    const wasOpen = prevOpenRef.current
    prevOpenRef.current = open

    // Opening
    if (open && !wasOpen) {
      previouslyFocused.current = document.activeElement as HTMLElement | null

      // Only lock body scroll on desktop — on mobile it causes layout shift
      if (window.matchMedia('(min-width: 640px)').matches) {
        document.body.style.overflow = 'hidden'
      }

      // Auto-focus first field on desktop only
      const isDesktop = window.matchMedia('(min-width: 640px)').matches
      if (isDesktop) {
        window.setTimeout(() => {
          const target =
            containerRef.current?.querySelector<HTMLElement>('[autofocus]') ??
            containerRef.current?.querySelector<HTMLElement>(
              'input:not([type="hidden"]), select, textarea'
            )
          target?.focus()
        }, 50)
      }
    }

    // Closing
    if (!open && wasOpen) {
      document.body.style.overflow = ''
      previouslyFocused.current?.focus()
      previouslyFocused.current = null
    }
  }) // runs after every render, but only acts when open actually changed

  // Keyboard handler — stable, registered once
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (!prevOpenRef.current) return

      if (e.key === 'Escape') {
        onOpenChangeRef.current(false)
        return
      }

      if (e.key === 'Tab') {
        const focusables = containerRef.current?.querySelectorAll<HTMLElement>(FOCUSABLE)
        if (!focusables || focusables.length === 0) return
        const first = focusables[0]
        const last  = focusables[focusables.length - 1]
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault()
          last.focus()
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault()
          first.focus()
        }
      }
    }

    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, []) // empty deps — registers once, reads state via refs

  return createPortal(
    <div
      className={cn(
        'fixed inset-0 z-50 flex items-end justify-center sm:items-center',
        open ? 'pointer-events-auto' : 'pointer-events-none invisible'
      )}
      role="presentation"
      aria-hidden={!open}
    >
      {/* Backdrop */}
      <div
        className={cn(
          'absolute inset-0 bg-black/40 transition-opacity duration-200',
          open ? 'opacity-100' : 'opacity-0'
        )}
        onClick={handleClose}
        aria-hidden="true"
      />

      {/* Panel */}
      <div
        ref={containerRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={title ? titleId : undefined}
        aria-describedby={description ? descId : undefined}
        className={cn(
          'relative z-10 flex w-full max-w-lg flex-col rounded-t-2xl bg-surface shadow-layer',
          'max-h-[92svh] sm:max-h-[90vh]',
          'transition-transform duration-200 sm:rounded-2xl',
          open ? 'translate-y-0 opacity-100' : 'translate-y-4 opacity-0',
          className
        )}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-border px-5 py-4">
          <div>
            {title && (
              <h2 id={titleId} className="text-lg font-semibold text-text">
                {title}
              </h2>
            )}
            {description && (
              <p id={descId} className="mt-1 text-sm text-secondary">
                {description}
              </p>
            )}
          </div>
          <Button
            variant="ghost"
            size="sm"
            className="-mr-2 shrink-0 px-2"
            aria-label={closeLabel}
            onClick={handleClose}
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>

        {/* Body — overflow-y-scroll keeps scroll container stable so the
             browser never re-triggers scroll-anchor when React reconciles
             children on each keystroke. overscroll-contain stops the
             scroll event propagating to the page. */}
        <div
          className="flex-1 overflow-y-scroll overscroll-contain px-5 py-4"
          style={{ WebkitOverflowScrolling: 'touch' } as React.CSSProperties}
        >
          {children}
        </div>

        {/* Footer */}
        {footer && (
          <div className="flex flex-wrap items-center gap-2 border-t border-border px-5 py-4">
            {footer}
          </div>
        )}
      </div>
    </div>,
    document.body
  )
}
