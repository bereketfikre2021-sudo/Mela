/**
 * DatePicker — branded date picker using native input styled to match the design system.
 * On mobile shows the native date picker (best UX). Styled to match other inputs.
 */
import { useId } from 'react'
import { Calendar } from 'lucide-react'
import { cn } from './cn'

interface DatePickerProps {
  label?: string
  helperText?: string
  error?: string
  value: string        // YYYY-MM-DD
  onChange: (value: string) => void
  min?: string
  max?: string
  placeholder?: string
}

export function DatePicker({ label, helperText, error, value, onChange, min, max, placeholder }: DatePickerProps) {
  const id = useId()
  return (
    <div className="w-full">
      {label && (
        <label htmlFor={id} className="mb-1.5 block text-sm font-medium text-text">
          {label}
        </label>
      )}
      <div className="relative flex items-center">
        <Calendar className="pointer-events-none absolute left-3 h-4 w-4 text-muted" />
        <input
          id={id}
          type="date"
          value={value}
          min={min}
          max={max}
          onChange={e => onChange(e.target.value)}
          placeholder={placeholder}
          className={cn(
            'h-10 w-full rounded-xl border bg-surface pl-10 pr-3 text-sm text-text',
            'focus:outline-none focus:ring-2 focus:ring-primary/30',
            error ? 'border-danger' : 'border-border hover:border-primary/50',
            !value && 'text-muted'
          )}
        />
      </div>
      {error ? (
        <p className="mt-1.5 text-xs text-danger">{error}</p>
      ) : helperText ? (
        <p className="mt-1.5 text-xs text-secondary">{helperText}</p>
      ) : null}
    </div>
  )
}
