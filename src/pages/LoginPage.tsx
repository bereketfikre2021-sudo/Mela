import { useTranslation } from 'react-i18next'
import { Button } from '../design-system/Button'
import { useNotification } from '../design-system/Notification'
import { GoogleIcon } from '../modules/auth/GoogleIcon'
import { mapAuthError, signInWithGoogle } from '../modules/auth/api'

/**
 * LoginPage — Google sign-in only.
 *
 * Uses the full MELA wordmark logo instead of the app icon square.
 * A subtle finance-themed SVG background pattern sits behind the card.
 */
export function LoginPage() {
  const { t }      = useTranslation()
  const { notify } = useNotification()

  async function handleGoogle() {
    const { error } = await signInWithGoogle()
    if (error) notify({ tone: 'danger', title: mapAuthError(t, error.message) })
  }

  return (
    <div className="relative flex min-h-[100dvh] items-center justify-center overflow-hidden bg-background px-4">

      {/* ── Subtle finance SVG background pattern ───────────────────────── */}
      {/* Muted rising-line chart motif — purely decorative, aria-hidden */}
      <svg
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 h-full w-full opacity-[0.035]"
        xmlns="http://www.w3.org/2000/svg"
        preserveAspectRatio="xMidYMid slice"
      >
        <defs>
          <pattern id="finance-grid" x="0" y="0" width="80" height="80" patternUnits="userSpaceOnUse">
            {/* Light grid lines */}
            <path d="M 80 0 L 0 0 0 80" fill="none" stroke="rgb(18,61,53)" strokeWidth="0.5" />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill="url(#finance-grid)" />

        {/* Rising trend line — large decorative chart */}
        <polyline
          points="0,520 120,480 240,430 320,390 420,320 500,280 600,200 700,160 800,100 900,70 1024,30"
          fill="none"
          stroke="rgb(18,61,53)"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {/* Second softer line */}
        <polyline
          points="0,600 150,560 300,510 420,460 540,400 660,350 780,290 900,240 1024,190"
          fill="none"
          stroke="rgb(18,61,53)"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeDasharray="6 4"
        />
        {/* Bar chart shapes bottom-right */}
        <rect x="820" y="480" width="28" height="90"  rx="4" fill="rgb(18,61,53)" />
        <rect x="860" y="440" width="28" height="130" rx="4" fill="rgb(18,61,53)" />
        <rect x="900" y="400" width="28" height="170" rx="4" fill="rgb(18,61,53)" />
        <rect x="940" y="360" width="28" height="210" rx="4" fill="rgb(18,61,53)" />
        <rect x="980" y="320" width="28" height="250" rx="4" fill="rgb(18,61,53)" />
      </svg>

      {/* ── Card ────────────────────────────────────────────────────────── */}
      <div className="relative z-10 w-full max-w-sm rounded-3xl border border-border bg-surface/95 backdrop-blur-sm px-8 py-10 shadow-lg text-center space-y-7">

        {/* MELA logo — full wordmark from /Logo.svg */}
        <div className="flex flex-col items-center gap-5">
          <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-primary shadow-md">
            <img
              src="/Logo.svg"
              alt="MELA"
              className="h-9 w-9 brightness-0 invert"
              draggable={false}
            />
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-primary/60 mb-1">
              MELA
            </p>
            <h1 className="text-2xl font-bold tracking-tight text-text">
              {t('auth.login.title')}
            </h1>
            <p className="mt-1.5 text-sm text-secondary">
              {t('app.tagline')}
            </p>
          </div>
        </div>

        {/* Divider */}
        <div className="flex items-center gap-3">
          <span className="flex-1 h-px bg-border" />
          <span className="text-xs text-muted">{t('auth.login.continueWith', 'Continue with')}</span>
          <span className="flex-1 h-px bg-border" />
        </div>

        {/* Google sign-in */}
        <Button
          variant="ghost"
          size="lg"
          fullWidth
          leadingIcon={<GoogleIcon />}
          onClick={() => void handleGoogle()}
          className="border border-border bg-background hover:bg-surface shadow-sm"
        >
          {t('auth.google')}
        </Button>

        {/* Subtle note */}
        <p className="text-[11px] text-muted leading-relaxed">
          {t('auth.googleNote', 'New users are signed up automatically. Existing users will be signed in.')}
        </p>
      </div>
    </div>
  )
}
