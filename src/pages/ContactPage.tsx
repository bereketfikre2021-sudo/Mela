import { useTranslation } from 'react-i18next'

export function ContactPage() {
  const { t } = useTranslation()

  const contacts = [
    {
      label: t('legal.contact.telegram'),
      href: 'https://t.me/noc2021',
      external: true,
    },
    {
      label: t('legal.contact.phone'),
      href: 'tel:+251965621828',
      external: false,
    },
    {
      label: t('legal.contact.email'),
      href: 'mailto:support@solution.pro.et',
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
