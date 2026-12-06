import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { Eye, EyeOff } from 'lucide-react'

import { Button } from '../design-system/Button'
import { Input } from '../design-system/Input'
import { useNotification } from '../design-system/Notification'
import { GoogleIcon } from '../modules/auth/GoogleIcon'
import { mapAuthError, sendMagicLink, signIn, signInWithGoogle } from '../modules/auth/api'
import { useAuth } from '../modules/auth/AuthContext'

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export function LoginPage() {
  const { t }      = useTranslation()
  const navigate   = useNavigate()
  const { notify } = useNotification()
  const { businesses } = useAuth()

  const [email,       setEmail]       = useState('')
  const [password,    setPassword]    = useState('')
  const [showPw,      setShowPw]      = useState(false)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [formError,   setFormError]   = useState('')
  const [submitting,  setSubmitting]  = useState(false)
  const [forgotSending, setForgotSending] = useState(false)
  const [forgotSent,    setForgotSent]    = useState(false)

  async function handleGoogle() {
    const { error } = await signInWithGoogle()
    if (error) notify({ tone: 'danger', title: mapAuthError(t, error.message) })
  }

  function validateField(field: string, value: string): string {
    if (field === 'email')    return EMAIL_RE.test(value.trim()) ? '' : t('validation.email')
    if (field === 'password') return value.length >= 8 ? '' : t('validation.passwordMin')
    return ''
  }

  function handleBlur(field: string, value: string) {
    setFieldErrors(prev => ({ ...prev, [field]: validateField(field, value) }))
  }

  async function handlePasswordSubmit(e: FormEvent) {
    e.preventDefault()
    const next = {
      email:    validateField('email',    email),
      password: validateField('password', password),
    }
    setFieldErrors(next)
    setFormError('')
    if (Object.values(next).some(Boolean)) return
    setSubmitting(true)
    const { error } = await signIn(email.trim(), password)
    setSubmitting(false)
    if (error) {
      const msg = mapAuthError(t, error.message)
      setFormError(msg)
      return
    }
    navigate(businesses.length > 1 ? '/select-business' : '/app')
  }

  async function handleForgotPassword() {
    if (!EMAIL_RE.test(email.trim())) {
      setFieldErrors(prev => ({ ...prev, email: t('validation.email') }))
      setFormError(t('auth.forgotPassword.enterEmailFirst'))
      return
    }
    setFormError('')
    setForgotSending(true)
    const { error } = await sendMagicLink(email.trim())
    setForgotSending(false)
    if (error) { setFormError(mapAuthError(t, error.message)); return }
    setForgotSent(true)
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
          <p className="mt-1 text-sm text-secondary">
            {t('app.tagline')}
          </p>
        </div>

        {/* Error / success feedback */}
        {formError && (
          <div role="alert" className="rounded-xl bg-danger-soft border border-danger/20 px-4 py-3 text-sm text-danger">
            {formError}
          </div>
        )}
        {forgotSent && (
          <div className="rounded-xl bg-success-soft border border-success/20 px-4 py-3 text-sm">
            <p className="font-semibold text-success">{t('auth.forgotPassword.sentTitle')}</p>
            <p className="mt-0.5 text-xs text-secondary">
              {t('auth.forgotPassword.sentDesc', { email: email.trim() })}
            </p>
          </div>
        )}

        {/* Google */}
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

        {/* Divider */}
        <div className="flex items-center gap-3">
          <span className="h-px flex-1 bg-border" />
          <span className="text-xs font-medium text-muted">{t('auth.or')}</span>
          <span className="h-px flex-1 bg-border" />
        </div>

        {/* Email + password form */}
        <form onSubmit={handlePasswordSubmit} className="space-y-4" noValidate>
          <Input
            label={t('auth.login.email')}
            type="email"
            value={email}
            onChange={e => { setEmail(e.target.value); setForgotSent(false) }}
            onBlur={e => handleBlur('email', e.target.value)}
            error={fieldErrors.email}
            autoComplete="email"
          />

          <div>
            <Input
              label={t('auth.login.password')}
              type={showPw ? 'text' : 'password'}
              value={password}
              onChange={e => setPassword(e.target.value)}
              onBlur={e => handleBlur('password', e.target.value)}
              error={fieldErrors.password}
              autoComplete="current-password"
              trailingIcon={
                <button
                  type="button"
                  onClick={() => setShowPw(v => !v)}
                  aria-label={showPw ? t('auth.login.hidePassword') : t('auth.login.showPassword')}
                  className="text-secondary hover:text-text"
                >
                  {showPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              }
            />
            <div className="mt-1.5 text-right">
              <button
                type="button"
                onClick={() => void handleForgotPassword()}
                disabled={forgotSending}
                className="text-xs font-medium text-primary hover:underline underline-offset-2 disabled:opacity-50"
              >
                {forgotSending ? t('auth.forgotPassword.sending') : t('auth.forgotPassword.link')}
              </button>
            </div>
          </div>

          <Button type="submit" size="lg" loading={submitting} fullWidth>
            {submitting ? t('auth.login.submitting') : t('auth.login.submit')}
          </Button>
        </form>

        {/* Register link */}
        <p className="text-center text-sm text-secondary">
          {t('auth.login.toRegister').split('?')[0]}?{' '}
          <Link to="/register" className="font-semibold text-primary hover:underline">
            {t('auth.register.submit')}
          </Link>
        </p>
      </div>
    </div>
  )
}
