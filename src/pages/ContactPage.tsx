import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { getSiteSettingsPublic } from '../modules/subscriptions/api'

// Fallback values used while settings load or if not configured in admin
const FALLBACK = {
  support_telegram: 'https://t.me/noc2021',
  support_phone:    'tel:+251965621828',
  support_email:    'mailto:support@solution.et',
}

export function ContactPage() {
  const { t } = useTranslation()
  const [settings, setSettings] = useState<Record<string, string>>(FALLBACK)

  useEffect(() => {
    getSiteSettingsPublic().then(s => {
      setSettings(prev => ({
        ...prev,
        ...(s.support_telegram ? { support_telegram: s.support_telegram } : {}),
        ...(s.support_phone    ? { support_phone:    s.support_phone    } : {}),
        ...(s.support_email    ? { support_email:    s.support_email    } : {}),
      }))
    }).catch(() => { /* use fallbacks */ })
  }, [])

  // Normalise: if admin saved a bare handle like "@noc2021" or "0965621828",
  // convert to a proper href.
  function telegramHref(val: string) {
    if (val.startsWith('http')) return val
    const handle = val.replace(/^@/, '')
    return `https://t.me/${handle}`
  }
  function phoneHref(val: string) {
    if (val.startsWith('tel:')) return val
    const digits = val.replace(/\s/g, '')
    return `tel:${digits.startsWith('+') ? digits : '+251' + digits.replace(/^0/, '')}`
  }
  function emailHref(val: string) {
    if (val.startsWith('mailto:')) return val
    return `mailto:${val}`
  }

  const contacts = [
    {
      label: t('legal.contact.telegram'),
      href:  telegramHref(settings.support_telegram),
      external: true,
    },
    {
      label: t('legal.contact.phone'),
      href:  phoneHref(settings.support_phone),
      external: false,
    },
    {
      label: t('legal.contact.email'),
      href:  emailHref(settings.support_email),
      external: false,
    },
  ]

  return (
    <div className="mx-auto max-w-xl px-6 py-14 md:py-20">
      <h1 className="heading text-2xl">{t('legal.contact.title')}</h1>
      <p className="mt-2 text-sm text-secondary">{t('legal.contact.subtitle')}</p>

      <div className="mt-10 divide-y divide-border">
        {contacts.map(item => (
          <div key={item.label} className="flex items-center justify-between gap-4 py-4">
            <span className="text-sm text-secondary">{item.label}</span>
            <a
              href={item.href}
              target={item.external ? '_blank' : undefined}
              rel={item.external ? 'noopener noreferrer' : undefined}
              className="text-sm font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 rounded"
            >
              {t('legal.contact.reach')} →
            </a>
          </div>
        ))}
      </div>

      <div className="mt-10 border-t border-border pt-6">
        <p className="text-xs text-secondary">{t('legal.contact.hoursValue')}</p>
      </div>
    </div>
  )
}
