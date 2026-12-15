import { forwardRef, useId, type InputHTMLAttributes, type ReactNode } from 'react'

import { cn } from './cn'

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string
  /** Helper text shown below the field. */
  helperText?: string
  /** Error message; switches the field to the error state and sets aria-invalid. */
  error?: string
  leadingIcon?: ReactNode
  trailingIcon?: ReactNode
}

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  { label, helperText, error, leadingIcon, trailingIcon, id, className, ...props },
  ref
) {
  const generatedId = useId()
  const inputId = id ?? generatedId
  const helperId = `${inputId}-helper`
  const errorId = `${inputId}-error`
  const describedBy = [error ? errorId : null, helperText ? helperId : null].filter(Boolean).join(' ') || undefined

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
          ref={ref}
          id={inputId}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          className={cn(
            // text-base (16px) prevents iOS Safari auto-zoom on focus.
            // The @media override in index.css is defeated by Tailwind utilities,
            // so we set 16px here directly on the element class.
            'h-10 w-full rounded-xl border bg-surface px-3 text-base text-text placeholder:text-muted',
            'transition-colors focus:outline-none focus:ring-2 focus:ring-primary/30',
            leadingIcon && 'pl-10',
            trailingIcon && 'pr-10',
            error ? 'border-danger focus:ring-danger/20' : 'border-border',
            className
          )}
          {...props}
        />
        {trailingIcon && (
          <span className="absolute right-3 flex text-muted">
            {trailingIcon}
          </span>
        )}
      </div>
      {error ? (
        <p id={errorId} className="mt-1.5 text-xs text-danger">
          {error}
        </p>
      ) : helperText ? (
        <p id={helperId} className="mt-1.5 text-xs text-secondary">
          {helperText}
        </p>
      ) : null}
    </div>
  )
})
