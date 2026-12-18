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
    <div className="flex min-h-[calc(100dvh-4rem)] items-center justify-center px-4 py-10">
      <div className="w-full max-w-sm space-y-8">

        {/* Brand mark */}
        <div className="text-center">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-primary shadow-sm">
            <img src="/Logo.svg" alt="MELA" className="h-8 w-8 brightness-0 invert" />
          </div>
          <h1 className="text-2xl font-bold text-text">{t('auth.login.title')}</h1>
          <p className="mt-1 text-sm text-secondary">{t('app.tagline')}</p>
        </div>

        {/* Info banner */}
        <div className="rounded-xl border border-primary/20 bg-primary-soft px-4 py-3 text-sm text-secondary text-center">
          {t('auth.googleNote', 'New users are signed up automatically. Existing users will be signed in.')}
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

      </div>
    </div>
  )
}
