/**
 * TourOverlay
 *
 * A modal-style step-by-step tour that teaches users the app.
 * Shown automatically on first visit; never shown again once dismissed or completed.
 * Persisted in localStorage under the key `mela_tour_done`.
 *
 * Usage:
 *   <TourOverlay />   — place once anywhere inside the authenticated shell
 *
 * The tour can also be re-triggered from a "Take the tour" button anywhere in
 * the app by calling:
 *   localStorage.removeItem('mela_tour_done'); window.location.reload()
 */
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ArrowLeft, ArrowRight, X } from 'lucide-react'
import { Button } from '../design-system/Button'

const STORAGE_KEY = 'mela_tour_done'

interface TourStep {
  titleKey: string
  bodyKey:  string
  emoji:    string
}

const TOUR_STEPS: TourStep[] = [
  { emoji: '🏠', titleKey: 'tour.steps.home.title',      bodyKey: 'tour.steps.home.body'      },
  { emoji: '🛒', titleKey: 'tour.steps.pos.title',       bodyKey: 'tour.steps.pos.body'       },
  { emoji: '📋', titleKey: 'tour.steps.sales.title',     bodyKey: 'tour.steps.sales.body'     },
  { emoji: '💸', titleKey: 'tour.steps.expenses.title',  bodyKey: 'tour.steps.expenses.body'  },
  { emoji: '📦', titleKey: 'tour.steps.products.title',  bodyKey: 'tour.steps.products.body'  },
  { emoji: '👥', titleKey: 'tour.steps.customers.title', bodyKey: 'tour.steps.customers.body' },
  { emoji: '📊', titleKey: 'tour.steps.reports.title',   bodyKey: 'tour.steps.reports.body'   },
  { emoji: '✅', titleKey: 'tour.steps.done.title',      bodyKey: 'tour.steps.done.body'      },
]

export function TourOverlay() {
  const { t } = useTranslation()
  const [visible, setVisible] = useState(false)
  const [step,    setStep]    = useState(0)

  // Tour is no longer shown automatically on first visit.
  // It is triggered manually via "Take the tour" in the profile menu,
  // which calls resetTour() then reloads. We detect that reload by checking
  // if localStorage does NOT have the key set — but only if the user
  // explicitly removed it (manual trigger), not on a fresh first load.
  // The auto-start is intentionally removed to prevent iOS layout issues.
  useEffect(() => {
    // Only show if the user explicitly triggered it via resetTour()
    // We detect this by checking a separate "tour_triggered" flag.
    // Storage access is guarded — iOS private mode throws on localStorage.
    let triggered = false
    try {
      triggered = localStorage.getItem('mela_tour_triggered') === '1'
      localStorage.removeItem('mela_tour_triggered')
    } catch { /* storage unavailable — never auto-show the tour */ }
    if (triggered) {
      const id = setTimeout(() => setVisible(true), 400)
      return () => clearTimeout(id)
    }
  }, [])

  function dismiss() {
    try {
      localStorage.setItem(STORAGE_KEY, '1')
    } catch { /* private mode — tour may reappear, harmless */ }
    setVisible(false)
  }

  function next() {
    if (step < TOUR_STEPS.length - 1) setStep(s => s + 1)
    else dismiss()
  }

  function back() {
    if (step > 0) setStep(s => s - 1)
  }

  if (!visible) return null

  const current = TOUR_STEPS[step]
  const total   = TOUR_STEPS.length
  const isLast  = step === total - 1

  return (
    // Backdrop
    <div
      className="fixed inset-0 z-50 flex items-end justify-center sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-label={t('tour.ariaLabel')}
    >
      {/* Dim overlay — clicking it skips the tour */}
      <div
        className="absolute inset-0 bg-black/40 backdrop-blur-[2px]"
        onClick={dismiss}
        aria-hidden="true"
      />

      {/* Card */}
      <div className="relative z-10 mx-4 mb-6 w-full max-w-sm rounded-2xl bg-surface shadow-2xl sm:mb-0">

        {/* Top bar */}
        <div className="flex items-center justify-between px-5 pt-5">
          <div className="flex items-center gap-2">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary text-xl">
              {current.emoji}
            </div>
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-widest text-primary">
                {t('tour.label', { current: step + 1, total })}
              </p>
              <p className="text-base font-bold text-text leading-tight">
                {t(current.titleKey)}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={dismiss}
            className="rounded-full p-1.5 text-secondary hover:bg-background hover:text-text transition-colors"
            aria-label={t('tour.skip')}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <p className="mt-3 px-5 text-sm leading-relaxed text-secondary">
          {t(current.bodyKey)}
        </p>

        {/* Dot indicators */}
        <div className="mt-4 flex items-center gap-1.5 px-5">
          {TOUR_STEPS.map((_, i) => (
            <button
              key={i}
              type="button"
              onClick={() => setStep(i)}
              aria-label={`${t('tour.goTo')} ${i + 1}`}
              className={[
                'h-2 rounded-full transition-all duration-200',
                i === step
                  ? 'w-5 bg-primary'
                  : 'w-2 bg-border hover:bg-secondary',
              ].join(' ')}
            />
          ))}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between gap-3 p-5">
          {step > 0 ? (
            <Button
              variant="ghost"
              size="sm"
              leadingIcon={<ArrowLeft className="h-3.5 w-3.5" />}
              onClick={back}
            >
              {t('common.back')}
            </Button>
          ) : (
            <button
              type="button"
              onClick={dismiss}
              className="text-sm text-secondary hover:text-text transition-colors"
            >
              {t('tour.skip')}
            </button>
          )}

          <Button
            size="sm"
            trailingIcon={!isLast ? <ArrowRight className="h-3.5 w-3.5" /> : undefined}
            onClick={next}
          >
            {isLast ? t('tour.finish') : t('tour.next')}
          </Button>
        </div>
      </div>
    </div>
  )
}

/** Re-trigger the tour — call from a "Take the tour" help button */
export function resetTour() {
  try {
    localStorage.setItem('mela_tour_triggered', '1')
    localStorage.removeItem(STORAGE_KEY)
  } catch { /* private mode — tour cannot be re-triggered there */ }
}
