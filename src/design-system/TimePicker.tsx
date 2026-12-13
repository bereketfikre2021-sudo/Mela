/**
 * TimePicker — circular clock-face picker.
 *
 * Mode 1: Hour selection (1-12 around the clock face)
 * Mode 2: Minute selection (0,5,10…55 around the clock face)
 * AM/PM toggle below the clock.
 * Tapping a number selects it and auto-advances to the next mode.
 * Value format: "HH:MM" (24-hour), same as before.
 */
import { useEffect, useRef, useState } from 'react'
import { Clock } from 'lucide-react'
import { cn } from './cn'

interface TimePickerProps {
  label?: string
  helperText?: string
  value: string
  onChange: (value: string) => void
  error?: string
}

function parse(value: string): { h: number; m: number; ampm: 'AM' | 'PM' } {
  const [hStr, mStr] = value.split(':')
  const h24  = parseInt(hStr ?? '0', 10)
  const m    = parseInt(mStr ?? '0', 10)
  const ampm: 'AM' | 'PM' = h24 < 12 ? 'AM' : 'PM'
  const h12  = h24 % 12 === 0 ? 12 : h24 % 12
  return { h: h12, m, ampm }
}

function format(h12: number, m: number, ampm: 'AM' | 'PM'): string {
  let h24 = h12 % 12
  if (ampm === 'PM') h24 += 12
  return `${String(h24).padStart(2, '0')}:${String(m).padStart(2, '0')}`
}

// 12 positions around a clock face (index 0 = top = 12 o'clock)
const HOUR_NUMS  = [12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]
const MINUTE_NUMS = [0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55]

function ClockFace({
  numbers,
  selected,
  onSelect,
  display,
}: {
  numbers: number[]
  selected: number
  onSelect: (v: number) => void
  display: (v: number) => string
}) {
  const SIZE   = 220   // svg / container px
  const CX     = SIZE / 2
  const CY     = SIZE / 2
  const R      = 82    // radius of number positions
  const DOT_R  = 18    // radius of each number circle

  return (
    <div className="relative mx-auto select-none" style={{ width: SIZE, height: SIZE }}>
      {/* Clock face background */}
      <div
        className="absolute inset-0 rounded-full border-2 border-border bg-background"
      />

      {/* Centre dot */}
      <div
        className="absolute rounded-full bg-primary"
        style={{
          width:  8, height: 8,
          left:   CX - 4, top: CY - 4,
        }}
      />

      {/* Hand line to selected number */}
      {(() => {
        const idx   = numbers.indexOf(selected)
        const angle = (idx / numbers.length) * 2 * Math.PI - Math.PI / 2
        const x2    = CX + R * Math.cos(angle)
        const y2    = CY + R * Math.sin(angle)
        return (
          <svg
            className="absolute inset-0 pointer-events-none"
            width={SIZE} height={SIZE}
          >
            <line
              x1={CX} y1={CY} x2={x2} y2={y2}
              stroke="var(--color-primary)"
              strokeWidth={2}
              strokeLinecap="round"
            />
          </svg>
        )
      })()}

      {/* Numbers */}
      {numbers.map((num, idx) => {
        const angle   = (idx / numbers.length) * 2 * Math.PI - Math.PI / 2
        const x       = CX + R * Math.cos(angle)
        const y       = CY + R * Math.sin(angle)
        const active  = num === selected
        return (
          <button
            key={num}
            type="button"
            onClick={() => onSelect(num)}
            className={cn(
              'absolute flex items-center justify-center rounded-full text-sm font-semibold transition-all',
              active
                ? 'bg-primary text-white shadow-sm'
                : 'bg-transparent text-text hover:bg-primary/10',
            )}
            style={{
              width:  DOT_R * 2,
              height: DOT_R * 2,
              left:   x - DOT_R,
              top:    y - DOT_R,
            }}
          >
            {display(num)}
          </button>
        )
      })}
    </div>
  )
}

export function TimePicker({ label, helperText, value, onChange, error }: TimePickerProps) {
  const [open, setOpen] = useState(false)
  // mode: 'hour' | 'minute'
  const [mode, setMode] = useState<'hour' | 'minute'>('hour')
  const ref             = useRef<HTMLDivElement>(null)

  const hasValue = Boolean(value)
  const { h, m, ampm } = hasValue ? parse(value) : { h: 6, m: 0, ampm: 'PM' as const }

  // Reset to hour mode on open
  useEffect(() => { if (open) setMode('hour') }, [open])

  // Close on outside click
  useEffect(() => {
    if (!open) return
    function handler(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [open])

  function handleHourSelect(newH: number) {
    onChange(format(newH, m, ampm))
    // Auto-advance to minute selection
    setTimeout(() => setMode('minute'), 120)
  }

  function handleMinuteSelect(newM: number) {
    onChange(format(h, newM, ampm))
  }

  function handleAmpm(ap: 'AM' | 'PM') {
    onChange(format(h, m, ap))
  }

  const displayValue = hasValue
    ? `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')} ${ampm}`
    : ''

  // Find the nearest minute bucket for display on the clock
  const nearestMinute = MINUTE_NUMS.includes(m)
    ? m
    : MINUTE_NUMS.reduce((a, b) => Math.abs(b - m) < Math.abs(a - m) ? b : a)

  return (
    <div ref={ref} className="relative w-full">
      {label && (
        <label className="mb-1.5 block text-sm font-medium text-text">{label}</label>
      )}

      {/* Trigger */}
      <div className="relative flex w-full items-center">
        <button
          type="button"
          onClick={() => setOpen(v => !v)}
          aria-haspopup="dialog"
          aria-expanded={open}
          className={cn(
            'flex h-10 w-full items-center gap-2 rounded-md border bg-surface px-3 text-sm transition-colors',
            'text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40',
            open  ? 'border-primary ring-2 ring-primary/20' : 'border-border hover:border-primary/50',
            error ? 'border-danger' : '',
            hasValue ? 'pr-8' : ''
          )}
        >
          <Clock className="h-4 w-4 shrink-0 text-muted" />
          <span className={cn('flex-1 truncate', hasValue ? 'text-text' : 'text-muted')}>
            {hasValue ? displayValue : 'Select time…'}
          </span>
        </button>
        {hasValue && (
          <button
            type="button"
            onClick={() => onChange('')}
            className="absolute right-2 flex h-5 w-5 items-center justify-center rounded text-secondary hover:text-danger transition-colors"
            aria-label="Clear time"
          >
            ✕
          </button>
        )}
      </div>

      {/* Clock popover */}
      {open && (
        <>
          {/* Full-screen backdrop — both mobile and desktop */}
          <div
            className="fixed inset-0 z-40 bg-black/40"
            onClick={() => setOpen(false)}
          />

          {/* Clock — always fixed centred, never relative to the input */}
          <div
            role="dialog"
            aria-label="Time picker"
            className={cn(
              'fixed left-1/2 top-1/2 z-50 w-72 -translate-x-1/2 -translate-y-1/2',
              'rounded-2xl border border-border bg-surface shadow-xl',
              'animate-in fade-in-0 zoom-in-95 duration-100'
            )}
          >
            {/* Time display + mode tabs */}
            <div className="flex items-center justify-center gap-1 px-5 pt-4 pb-2">
              <button
                type="button"
                onClick={() => setMode('hour')}
                className={cn(
                  'rounded-lg px-3 py-1.5 text-2xl font-bold tabular-nums transition-colors',
                  mode === 'hour' ? 'bg-primary text-white' : 'text-text hover:bg-background'
                )}
              >
                {String(h).padStart(2, '0')}
              </button>
              <span className="text-2xl font-bold text-muted">:</span>
              <button
                type="button"
                onClick={() => setMode('minute')}
                className={cn(
                  'rounded-lg px-3 py-1.5 text-2xl font-bold tabular-nums transition-colors',
                  mode === 'minute' ? 'bg-primary text-white' : 'text-text hover:bg-background'
                )}
              >
                {String(m).padStart(2, '0')}
              </button>
              {/* AM / PM */}
              <div className="ml-2 flex flex-col gap-1">
                {(['AM', 'PM'] as const).map(ap => (
                  <button
                    key={ap}
                    type="button"
                    onClick={() => handleAmpm(ap)}
                    className={cn(
                      'rounded-md px-2 py-0.5 text-xs font-bold transition-colors',
                      ampm === ap ? 'bg-primary text-white' : 'text-text hover:bg-background'
                    )}
                  >
                    {ap}
                  </button>
                ))}
              </div>
            </div>

            {/* Mode hint */}
            <p className="mb-1 text-center text-[11px] font-medium text-muted">
              {mode === 'hour' ? 'Select hour' : 'Select minute'}
            </p>

            {/* Clock face */}
            <div className="px-4 pb-2">
              {mode === 'hour' ? (
                <ClockFace
                  numbers={HOUR_NUMS}
                  selected={h}
                  onSelect={handleHourSelect}
                  display={v => String(v)}
                />
              ) : (
                <ClockFace
                  numbers={MINUTE_NUMS}
                  selected={nearestMinute}
                  onSelect={handleMinuteSelect}
                  display={v => String(v).padStart(2, '0')}
                />
              )}
            </div>

            {/* Done */}
            <div className="border-t border-border p-3">
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="w-full rounded-xl bg-primary py-2.5 text-sm font-semibold text-white hover:bg-primary/90 transition-colors"
              >
                Done
              </button>
            </div>
          </div>
        </>
      )}

      {error ? (
        <p className="mt-1.5 text-xs text-danger">{error}</p>
      ) : helperText ? (
        <p className="mt-1.5 text-xs text-secondary">{helperText}</p>
      ) : null}
    </div>
  )
}
