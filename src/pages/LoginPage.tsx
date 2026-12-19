import { useTranslation } from 'react-i18next'
import { Button } from '../design-system/Button'
import { useNotification } from '../design-system/Notification'
import { GoogleIcon } from '../modules/auth/GoogleIcon'
import { mapAuthError, signInWithGoogle } from '../modules/auth/api'

/**
 * LoginPage — Google sign-in only.
 *
 * New users are signed up automatically by Supabase on first Google auth.
 * Existing users are signed in. No separate register page is needed.
 */
export function LoginPage() {
  const { t }      = useTranslation()
  const { notify } = useNotification()

  async function handleGoogle() {
    const { error } = await signInWithGoogle()
    if (error) notify({ tone: 'danger', title: mapAuthError(t, error.message) })
  }

  return (
    <div className="flex min-h-[100dvh] items-center justify-center px-4">
      <div className="w-full max-w-xs space-y-8 text-center">

        {/* Logo */}
        <div className="flex flex-col items-center gap-4">
          <div className="flex h-20 w-20 items-center justify-center rounded-3xl bg-primary shadow-md">
            <img src="/Logo.svg" alt="MELA" className="h-11 w-11 brightness-0 invert" />
          </div>
          <div>
            <h1 className="text-3xl font-bold tracking-tight text-text">{t('auth.login.title')}</h1>
            <p className="mt-1.5 text-sm text-secondary">{t('app.tagline')}</p>
          </div>
        </div>

        {/* Google sign-in */}
        <Button
          variant="ghost"
          size="lg"
          fullWidth
          leadingIcon={<GoogleIcon />}
          onClick={() => void handleGoogle()}
          className="border border-border bg-surface hover:bg-background shadow-sm"
        >
          {t('auth.google')}
        </Button>

        {/* Subtle note — no box */}
        <p className="text-xs text-muted">
          {t('auth.googleNote', 'New users are signed up automatically. Existing users will be signed in.')}
        </p>
      </div>
    </div>
  )
}
