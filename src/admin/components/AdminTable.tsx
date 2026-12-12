/**
 * Admin UI primitives — MELA brand, 2026 refresh.
 * Matches the main app's design token palette and rounded-2xl style language.
 */
import type { ReactNode } from 'react'

// ── Design tokens (mirrors index.css) ────────────────────────────────────────
export const C = {
  primary:        '#123D35',
  primaryHover:   '#1C6B53',
  primarySoft:    '#D9F0E4',
  bg:             '#F7F7F2',
  surface:        '#FFFFFF',
  border:         '#E7E5DC',
  text:           '#252A27',
  secondary:      '#58685F',
  muted:          '#87968D',
  warning:        '#8E5A16',
  warningSoft:    '#F3E7C9',
  danger:         '#9A3A24',
  dangerSoft:     '#F1DDD3',
}

// ── Card ──────────────────────────────────────────────────────────────────────

export function Card({ children, className = '', noPad = false }: {
  children: ReactNode; className?: string; noPad?: boolean
}) {
  return (
    <div
      className={`rounded-2xl bg-white overflow-hidden ${noPad ? '' : ''} ${className}`}
      style={{ border: `1px solid ${C.border}`, boxShadow: '0 1px 6px rgba(18,61,53,0.06)' }}
    >
      {children}
    </div>
  )
}

export function CardHeader({ title, sub, action }: { title: string; sub?: string; action?: ReactNode }) {
  return (
    <div className="flex items-center justify-between px-5 py-4" style={{ borderBottom: `1px solid ${C.border}` }}>
      <div>
        <h2 className="text-sm font-bold text-gray-900 tracking-tight">{title}</h2>
        {sub && <p className="text-xs mt-0.5" style={{ color: C.secondary }}>{sub}</p>}
      </div>
      {action && <div className="text-xs">{action}</div>}
    </div>
  )
}

// ── Stat card — left accent bar style ─────────────────────────────────────────

export function StatCard({ label, value, sub, icon, color = 'green', onClick }: {
  label: string
  value: string | number
  sub?: string
  icon?: ReactNode
  color?: 'green' | 'blue' | 'yellow' | 'red' | 'purple'
  onClick?: () => void
}) {
  const palette = {
    green:  { bar: C.primaryHover, iconBg: C.primarySoft,  iconText: C.primaryHover, valText: C.text },
    blue:   { bar: '#1d4ed8',      iconBg: '#dbeafe',       iconText: '#1d4ed8',      valText: C.text },
    yellow: { bar: C.warning,      iconBg: C.warningSoft,   iconText: C.warning,      valText: C.text },
    red:    { bar: C.danger,       iconBg: C.dangerSoft,    iconText: C.danger,       valText: C.text },
    purple: { bar: '#6d28d9',      iconBg: '#ede9fe',       iconText: '#6d28d9',      valText: C.text },
  }[color]

  return (
    <div
      className={`relative overflow-hidden rounded-2xl bg-white p-5 ${onClick ? 'cursor-pointer transition-shadow hover:shadow-md' : ''}`}
      style={{ border: `1px solid ${C.border}`, boxShadow: '0 1px 6px rgba(18,61,53,0.06)' }}
      onClick={onClick}
    >
      {/* Left accent bar */}
      <div className="absolute inset-y-0 left-0 w-1 rounded-l-2xl" style={{ backgroundColor: palette.bar }} />
      <div className="pl-2 flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-[10px] font-bold uppercase tracking-widest" style={{ color: C.secondary }}>{label}</p>
          <p className="mt-1.5 text-3xl font-bold tabular-nums leading-none" style={{ color: palette.valText }}>{value}</p>
          {sub && <p className="mt-1.5 text-xs" style={{ color: C.muted }}>{sub}</p>}
        </div>
        {icon && (
          <div className="shrink-0 flex h-11 w-11 items-center justify-center rounded-xl"
            style={{ backgroundColor: palette.iconBg, color: palette.iconText }}>
            {icon}
          </div>
        )}
      </div>
    </div>
  )
}

// ── Table ─────────────────────────────────────────────────────────────────────

export function AdminTable({ children }: { children: ReactNode }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">{children}</table>
    </div>
  )
}

export function AThead({ children }: { children: ReactNode }) {
  return (
    <thead>
      <tr style={{ borderBottom: `1px solid ${C.border}`, backgroundColor: C.bg }}>
        {children}
      </tr>
    </thead>
  )
}

export function ATh({ children, right }: { children?: ReactNode; right?: boolean }) {
  return (
    <th className={`px-4 py-3 text-[10px] font-bold uppercase tracking-widest ${right ? 'text-right' : 'text-left'}`}
      style={{ color: C.secondary }}>
      {children}
    </th>
  )
}

export function ATbody({ children }: { children: ReactNode }) {
  return <tbody>{children}</tbody>
}

export function ATr({ children, onClick }: { children: ReactNode; onClick?: () => void }) {
  return (
    <tr
      onClick={onClick}
      className={[
        'transition-colors',
        onClick ? 'cursor-pointer hover:bg-[#F7F7F2]' : '',
      ].join(' ')}
      style={{ borderBottom: `1px solid ${C.border}` }}
    >
      {children}
    </tr>
  )
}

export function ATd({ children, right, muted, mono }: {
  children: ReactNode; right?: boolean; muted?: boolean; mono?: boolean
}) {
  return (
    <td className={[
      'px-4 py-3.5',
      right ? 'text-right' : '',
      muted ? 'text-xs' : '',
      mono ? 'font-mono text-xs' : '',
    ].join(' ')}
      style={{ color: muted ? C.muted : C.text }}>
      {children}
    </td>
  )
}

// ── Badge ─────────────────────────────────────────────────────────────────────

export function Badge({
  color, children, dot = false,
}: {
  color: 'green' | 'yellow' | 'red' | 'gray' | 'blue' | 'purple'
  children: ReactNode
  dot?: boolean
}) {
  const styles = {
    green:  { bg: C.primarySoft,  text: C.primaryHover },
    yellow: { bg: C.warningSoft,  text: C.warning },
    red:    { bg: C.dangerSoft,   text: C.danger },
    gray:   { bg: '#F3F4F6',      text: '#6B7280' },
    blue:   { bg: '#DBEAFE',      text: '#1D4ED8' },
    purple: { bg: '#EDE9FE',      text: '#6D28D9' },
  }[color]
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold"
      style={{ backgroundColor: styles.bg, color: styles.text }}>
      {dot && (
        <span className="h-1.5 w-1.5 rounded-full flex-shrink-0"
          style={{ backgroundColor: styles.text }} />
      )}
      {children}
    </span>
  )
}

// ── Button ────────────────────────────────────────────────────────────────────

export function AdminBtn({
  children, onClick, variant = 'primary', size = 'md', disabled = false, type = 'button', loading = false,
}: {
  children: ReactNode
  onClick?: () => void
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost'
  size?: 'sm' | 'md'
  disabled?: boolean
  type?: 'button' | 'submit'
  loading?: boolean
}) {
  const base = 'inline-flex items-center justify-center gap-1.5 rounded-xl font-semibold transition-all active:scale-[0.97] disabled:opacity-50 disabled:pointer-events-none select-none'
  const sizes = { sm: 'h-8 px-3 text-xs', md: 'h-9 px-4 text-sm' }
  const variantClass = {
    secondary: 'hover:opacity-80',
    danger:    'text-white hover:opacity-90',
    ghost:     'hover:opacity-80',
    primary:   'text-white hover:opacity-90',
  }[variant]
  const variantStyle: React.CSSProperties =
    variant === 'primary'   ? { backgroundColor: C.primaryHover, color: '#fff' } :
    variant === 'secondary' ? { backgroundColor: C.primarySoft,  color: C.primaryHover, border: `1px solid rgba(18,61,53,0.15)` } :
    variant === 'danger'    ? { backgroundColor: C.danger,        color: '#fff' } :
    { backgroundColor: 'transparent', color: C.secondary, border: `1px solid ${C.border}` }

  return (
    <button type={type} onClick={onClick} disabled={disabled || loading}
      className={`${base} ${variantClass} ${sizes[size]}`}
      style={variantStyle}>
      {loading ? <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" /> : children}
    </button>
  )
}

// ── Form inputs ───────────────────────────────────────────────────────────────

export function AdminInput({
  label, value, onChange, type = 'text', placeholder, helperText, error, readOnly,
}: {
  label?: string; value: string; onChange?: (v: string) => void
  type?: string; placeholder?: string; helperText?: string; error?: string; readOnly?: boolean
}) {
  return (
    <div>
      {label && <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide" style={{ color: C.secondary }}>{label}</label>}
      <input
        type={type}
        value={value}
        onChange={e => onChange?.(e.target.value)}
        placeholder={placeholder}
        readOnly={readOnly}
        className="h-10 w-full rounded-xl px-3 text-sm outline-none transition-all"
        style={{
          border: error ? `1px solid ${C.danger}` : `1px solid ${C.border}`,
          backgroundColor: readOnly ? C.bg : C.surface,
          color: C.text,
        }}
      />
      {error      && <p className="mt-1 text-xs" style={{ color: C.danger }}>{error}</p>}
      {helperText && !error && <p className="mt-1 text-xs" style={{ color: C.muted }}>{helperText}</p>}
    </div>
  )
}

export function AdminSelect({
  label, value, onChange, options,
}: {
  label?: string; value: string; onChange: (v: string) => void
  options: { value: string; label: string }[]
}) {
  return (
    <div>
      {label && <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide" style={{ color: C.secondary }}>{label}</label>}
      <select
        value={value}
        onChange={e => onChange(e.target.value)}
        className="h-10 w-full rounded-xl px-3 text-sm outline-none appearance-none"
        style={{ border: `1px solid ${C.border}`, backgroundColor: C.surface, color: C.text }}
      >
        {options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </div>
  )
}

// ── Empty state ───────────────────────────────────────────────────────────────

export function AdminEmpty({ icon, title, sub }: { icon: ReactNode; title: string; sub?: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 py-16 text-center">
      <div className="flex h-14 w-14 items-center justify-center rounded-2xl"
        style={{ backgroundColor: C.primarySoft, color: C.primaryHover }}>
        {icon}
      </div>
      <div>
        <p className="text-sm font-semibold" style={{ color: C.text }}>{title}</p>
        {sub && <p className="mt-0.5 text-xs" style={{ color: C.muted }}>{sub}</p>}
      </div>
    </div>
  )
}

// ── View all link ─────────────────────────────────────────────────────────────

export function ViewAllLink({ onClick, label = 'View all' }: { onClick: () => void; label?: string }) {
  return (
    <button type="button" onClick={onClick}
      className="flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold transition-colors hover:opacity-70"
      style={{ color: C.primaryHover }}>
      {label}
      <svg className="h-3.5 w-3.5" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
        <path fillRule="evenodd" d="M7.21 14.77a.75.75 0 01.02-1.06L11.168 10 7.23 6.29a.75.75 0 111.04-1.08l4.5 4.25a.75.75 0 010 1.08l-4.5 4.25a.75.75 0 01-1.06-.02z" clipRule="evenodd" />
      </svg>
    </button>
  )
}

// ── Section divider ────────────────────────────────────────────────────────────

export function SectionLabel({ children }: { children: ReactNode }) {
  return (
    <p className="text-[10px] font-bold uppercase tracking-widest px-0.5"
      style={{ color: C.muted }}>{children}</p>
  )
}
