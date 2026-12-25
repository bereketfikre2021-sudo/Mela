/**
 * OverviewUi — presentational primitives for the Overview (home) screen.
 *
 * Scope: this screen only. Financial math stays in ./financials.ts and in the
 * page's existing hooks/handlers; nothing here fetches or computes money.
 *
 * Visual language (matches the MELA token system):
 *  - Flat surface panels with a 1px border; no per-card shadows. Elevation
 *    stays reserved for dialogs/toasts (shadow-layer).
 *  - `rounded-xl` is the largest radius used on content surfaces, per the
 *    radius token scale in tailwind.config.ts.
 *  - Section labels are sentence-case 12px secondary text so Amharic labels
 *    remain legible (no uppercase tracking-widest micro-labels, which break
 *    Ethiopic script stacking).
 */
import { type ReactNode } from 'react'
import { ArrowRight } from 'lucide-react'
import { cn } from '../../design-system/cn'

/** Sentence-case section / group label. */
export function SectionLabel({ children, className }: { children: ReactNode; className?: string }) {
  return <h2 className={cn('px-0.5 text-xs font-medium text-secondary', className)}>{children}</h2>
}

/** Flat content panel; rows inside carry their own dividers. */
export function Panel({ children, className }: { children: ReactNode; className?: string }) {
  return <section className={cn('rounded-xl border border-border bg-surface px-4 py-1', className)}>{children}</section>
}

type LedgerTone = 'text' | 'warning' | 'danger' | 'success'

const ledgerTones: Record<LedgerTone, string> = {
  text:     'text-text',
  warning:  'text-warning',
  danger:   'text-danger',
  success:  'text-success',
}

export interface LedgerRowProps {
  label: ReactNode
  /** Already-formatted display string; null renders an em dash. */
  value: string | null
  tone?: LedgerTone
  /** Optional visible small print under the label (mobile-safe; never a tooltip). */
  caption?: string
  onClick?: () => void
}

/** One money fact: label left, tabular value right. A navigable row when onClick is set. */
export function LedgerRow({ label, value, tone = 'text', caption, onClick }: LedgerRowProps) {
  /*
   * Grid layout: label takes remaining space, value column has a fixed minimum
   * width of 6rem (96px) so it never collapses regardless of label length.
   * This is more reliable than flex + shrink-0 at narrow widths because
   * min-w-0 on a flex child can still be overridden by long text in nested spans.
   */
  const inner = (
    <>
      {/* Label column — truncates when space is tight */}
      <span className="min-w-0 overflow-hidden">
        <span className="block truncate text-sm text-secondary">{label}</span>
        {caption && <span className="mt-0.5 block truncate text-xs text-secondary">{caption}</span>}
      </span>
      {/* Value column — fixed minimum, always right-aligned */}
      <span className="flex items-center justify-end gap-1 pl-3">
        <span className={cn('whitespace-nowrap text-sm font-semibold tabular-nums', value === null ? 'text-secondary' : ledgerTones[tone])}>
          {value ?? '—'}
        </span>
        {onClick && <ArrowRight className="h-3.5 w-3.5 shrink-0 text-muted" aria-hidden="true" />}
      </span>
    </>
  )

  const gridClass = 'grid w-full py-2.5 text-left [grid-template-columns:1fr_auto]'

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        className={cn(gridClass, 'transition-colors rounded-sm hover:bg-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 focus-visible:ring-inset')}
      >
        {inner}
      </button>
    )
  }
  return <div className={gridClass}>{inner}</div>
}

export interface LedgerGroup {
  /** Optional group label rendered above its rows. */
  label?: string
  rows: LedgerRowProps[]
}

/** A ledger panel: one or more labelled groups of money facts. */
export function LedgerPanel({ groups, className }: { groups: LedgerGroup[]; className?: string }) {
  return (
    <Panel className={className}>
      {groups.map((group, gi) => (
        <div key={gi}>
          {group.label && <p className="py-2 text-xs font-medium text-secondary">{group.label}</p>}
          <div className="divide-y divide-border">
            {group.rows.map((row, ri) => (
              <LedgerRow key={ri} {...row} />
            ))}
          </div>
          {gi < groups.length - 1 && <div className="py-2" />}
        </div>
      ))}
    </Panel>
  )
}

/** Panel header with an optional trailing action (e.g. "View all"). */
export function PanelHeader({ title, action }: { title: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-1 flex items-center justify-between gap-3">
      <p className="min-w-0 truncate text-sm font-semibold text-text">{title}</p>
      {action}
    </div>
  )
}

/** Compact text action used in panel headers. */
export function HeaderLink({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="shrink-0 inline-flex items-center gap-1 rounded-md text-xs font-semibold text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
    >
      {children}
      <ArrowRight className="h-3 w-3" aria-hidden="true" />
    </button>
  )
}

type BannerTone = 'warning' | 'danger' | 'info'

const bannerTones: Record<BannerTone, string> = {
  warning: 'bg-warning-soft hover:bg-warning-soft/70',
  danger:  'bg-danger-soft hover:bg-danger-soft/70',
  info:    'bg-primary-soft hover:bg-primary-soft/70',
}

const bannerIconTones: Record<BannerTone, string> = {
  warning: 'text-warning',
  danger:  'text-danger',
  info:    'text-primary',
}

/**
 * Unified attention banner. One geometry, one border treatment (none — the
 * soft tint is the surface), colour tied strictly to severity:
 * expired/low-stock = danger, everything actionable-but-early = warning,
 * informational (daily report ready) = info.
 */
export function AttentionBanner({
  tone,
  icon,
  title,
  desc,
  onClick,
}: {
  tone: BannerTone
  icon: ReactNode
  title: ReactNode
  desc?: ReactNode
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'flex w-full items-start gap-3 rounded-xl px-4 py-3 text-left transition-colors',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50',
        bannerTones[tone]
      )}
    >
      <span className={cn('mt-0.5 shrink-0', bannerIconTones[tone])}>{icon}</span>
      <span className="min-w-0 flex-1">
        <span className={cn('block text-sm font-semibold', tone === 'danger' ? 'text-danger' : 'text-text')}>{title}</span>
        {desc && <span className="mt-0.5 block text-xs text-secondary">{desc}</span>}
      </span>
      <ArrowRight className={cn('mt-0.5 h-4 w-4 shrink-0', bannerIconTones[tone])} aria-hidden="true" />
    </button>
  )
}

/** Quiet navigation shortcut — replaces the old colour-coded icon tiles. */
export function ShortcutButton({ icon, label, onClick }: { icon: ReactNode; label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex items-center gap-2.5 rounded-lg border border-border bg-surface px-3 py-2.5 text-left transition-colors hover:border-primary/30 hover:bg-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
    >
      <span className="shrink-0 text-secondary">{icon}</span>
      <span className="min-w-0 truncate text-sm font-medium text-text">{label}</span>
    </button>
  )
}
