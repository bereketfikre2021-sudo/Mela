/**
 * MoneyInput — a controlled numeric input that shows thousands-comma
 * formatting while the user types (e.g. "1,250,000") but exposes a plain
 * numeric string as its value so callers can parse it with parseFloat()
 * without any extra stripping.
 *
 * Props mirror <Input> exactly so it can be dropped in as a replacement.
 * The only behavioural difference is that `value` / `onChange` work with
 * the raw numeric string (no commas), while the visible text is formatted.
 *
 * Usage:
 *   <MoneyInput
 *     label="Selling price"
 *     helperText="ETB"
 *     value={sellingPrice}          // "1250000"  (no commas)
 *     onChange={v => setSelling(v)} // receives "1250000" (no commas)
 *   />
 */

import { useCallback, useId, type ChangeEvent, type FocusEvent, type ReactNode } from 'react'
import { cn } from './cn'

export interface MoneyInputProps {
  value: string
  onChange: (raw: string) => void
  label?: string
  helperText?: string
  error?: string
  placeholder?: string
  disabled?: boolean
  id?: string
  className?: string
  /** Forwarded to onBlur on the underlying <input> */
  onBlur?: (e: FocusEvent<HTMLInputElement>) => void
  autoFocus?: boolean
  /** aria-label for inputs without a visible label */
  'aria-label'?: string
  leadingIcon?: ReactNode
}

/** Format a raw numeric string with commas every 3 integer digits.
 *  Preserves a trailing decimal point and up to 2 decimal places. */
function format(raw: string): string {
  if (!raw) return ''
  // Allow one leading minus (not needed for money but defensive)
  const isNeg = raw.startsWith('-')
  const abs = isNeg ? raw.slice(1) : raw

  // Split on the first decimal point — keep at most 2 dp
  const [intPart, decPart] = abs.split('.')
  const intFormatted = (intPart || '').replace(/\B(?=(\d{3})+(?!\d))/g, ',')

  let result = intFormatted
  if (abs.includes('.')) {
    result += '.' + (decPart ?? '').slice(0, 2)
  }
  return isNeg ? '-' + result : result
}

/** Strip commas so we always store / pass a plain numeric string. */
function strip(display: string): string {
  return display.replace(/,/g, '')
}

export function MoneyInput({
  value,
  onChange,
  label,
  helperText,
  error,
  placeholder = '0',
  disabled,
  id,
  className,
  onBlur,
  autoFocus,
  leadingIcon,
  'aria-label': ariaLabel,
}: MoneyInputProps) {
  const generatedId = useId()
  const inputId = id ?? generatedId
  const helperId = `${inputId}-helper`
  const errorId  = `${inputId}-error`
  const describedBy =
    [error ? errorId : null, helperText ? helperId : null].filter(Boolean).join(' ') || undefined

  const handleChange = useCallback(
    (e: ChangeEvent<HTMLInputElement>) => {
      // Strip commas the browser or previous formatting may have inserted,
      // then allow only digits and a single decimal point.
      const raw = strip(e.target.value).replace(/[^0-9.]/g, '')
      // Prevent multiple decimal points
      const parts = raw.split('.')
      const clean = parts.length > 2 ? parts[0] + '.' + parts.slice(1).join('') : raw
      onChange(clean)
    },
    [onChange],
  )

  return (
    <div className="w-full">
      {label && (
        <label htmlFor={inputId} className="mb-1.5 block text-sm font-medium text-text">
          {label}
        </label>
      )}
      <div className="relative flex items-center">
        {leadingIcon && (
          <span className="pointer-events-none absolute left-3 flex text-muted" aria-hidden="true">
            {leadingIcon}
          </span>
        )}
        <input
          id={inputId}
          // Use text so the browser doesn't strip commas or fight with us
          type="text"
          inputMode="decimal"
          aria-label={ariaLabel}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          disabled={disabled}
          autoFocus={autoFocus}
          placeholder={placeholder}
          // Display the formatted (comma-separated) version
          value={format(value)}
          onChange={handleChange}
          onBlur={onBlur}
          className={cn(
            // text-base (16px) prevents iOS Safari auto-zoom on focus.
            'h-10 w-full rounded-xl border bg-surface px-3 text-base text-text placeholder:text-muted',
            'transition-colors focus:outline-none focus:ring-2 focus:ring-primary/30',
            leadingIcon && 'pl-10',
            error ? 'border-danger focus:ring-danger/20' : 'border-border',
            className,
          )}
        />
      </div>
      {error ? (
        <p id={errorId} className="mt-1.5 text-xs text-danger">{error}</p>
      ) : helperText ? (
        <p id={helperId} className="mt-1.5 text-xs text-secondary">{helperText}</p>
      ) : null}
    </div>
  )
}
