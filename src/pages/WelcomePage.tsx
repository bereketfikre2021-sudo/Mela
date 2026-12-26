import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import {
  Package, Wallet, BarChart2,
  Users, Target, ArrowRight, ShoppingCart,
  Truck, FileText, Wifi,
} from 'lucide-react'
import { Button } from '../design-system/Button'

export function WelcomePage() {
  const { t }    = useTranslation()
  const navigate = useNavigate()

  const features = [
    { icon: ShoppingCart, title: t('welcome.features.sales.title'),     line: t('welcome.features.sales.line') },
    { icon: Package,      title: t('welcome.features.inventory.title'), line: t('welcome.features.inventory.line') },
    { icon: Truck,        title: t('welcome.features.purchases.title'), line: t('welcome.features.purchases.line') },
    { icon: Wallet,       title: t('welcome.features.expenses.title'),  line: t('welcome.features.expenses.line') },
    { icon: BarChart2,    title: t('welcome.features.reports.title'),   line: t('welcome.features.reports.line') },
    { icon: Users,        title: t('welcome.features.staff.title'),     line: t('welcome.features.staff.line') },
    { icon: Target,       title: t('welcome.features.personal.title'),  line: t('welcome.features.personal.line') },
    { icon: FileText,     title: t('welcome.features.customers.title'), line: t('welcome.features.customers.line') },
  ]

  const problems = t('welcome.problems', { returnObjects: true }) as string[]
  const checks   = t('welcome.checks',   { returnObjects: true }) as string[]
  const trust    = t('welcome.trust',    { returnObjects: true }) as string[]

  return (
    <div className="overflow-x-hidden">

      {/* ── HERO ─────────────────────────────────────────────────────────── */}
      <section className="relative bg-primary overflow-hidden">
        {/* Grid texture */}
        <div
          className="pointer-events-none absolute inset-0 opacity-[0.035]"
          aria-hidden="true"
          style={{
            backgroundImage:
              'linear-gradient(rgb(255 255 255) 1px, transparent 1px), linear-gradient(90deg, rgb(255 255 255) 1px, transparent 1px)',
            backgroundSize: '52px 52px',
          }}
        />

        <div className="relative mx-auto max-w-5xl px-5 py-14 md:py-20 lg:px-8">

          {/* Eyebrow */}
          <p className="mb-5 text-[11px] font-medium uppercase tracking-widest text-white/35">
            {t('welcome.eyebrow')}
          </p>

          {/* Bento grid */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6 lg:grid-rows-2">

            {/* [A] Hero cell */}
            <div className="col-span-2 row-span-2 flex flex-col justify-between rounded-2xl border border-white/10 bg-white/[0.06] p-6 md:p-8 sm:col-span-2 lg:col-span-3">
              <div>
                <h1 className="text-[1.75rem] font-bold leading-[1.15] tracking-tight text-white md:text-[2.2rem] lg:text-[2.5rem]">
                  {t('welcome.title')}
                </h1>
                <p className="mt-1.5 text-sm font-normal text-white/35">
                  {t('welcome.titleSub')}
                </p>
                <p className="mt-5 max-w-[26rem] text-sm leading-relaxed text-white/55">
                  {t('welcome.subheading')}
                </p>
              </div>
              <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
                <Button
                  size="lg"
                  onClick={() => navigate('/login')}
                  className="rounded-xl bg-white font-semibold text-primary shadow-none hover:bg-primary-soft w-full sm:w-auto"
                >
                  {t('welcome.cta')}
                </Button>
                <p className="text-xs text-white/35">{t('welcome.ctaNote')}</p>
              </div>
            </div>

            {/* [B] POS / Sales */}
            <div className="col-span-1 flex flex-col gap-3 rounded-2xl border border-white/10 bg-white/[0.06] p-5 lg:col-span-2">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/10">
                <ShoppingCart className="h-4 w-4 text-white" aria-hidden="true" />
              </span>
              <div>
                <p className="text-sm font-semibold text-white">{t('welcome.features.sales.title')}</p>
                <p className="mt-0.5 text-xs leading-relaxed text-white/45">{t('welcome.bentoCells.sales')}</p>
              </div>
            </div>

            {/* [C] Offline */}
            <div className="col-span-1 flex flex-col justify-between rounded-2xl border border-white/10 bg-white/[0.04] p-5 lg:col-span-1">
              <Wifi className="h-5 w-5 text-white/20" aria-hidden="true" />
              <p className="text-xs font-medium leading-snug text-white/50">{t('welcome.bentoCells.offline')}</p>
            </div>

            {/* [D] Reports */}
            <div className="col-span-1 flex flex-col gap-3 rounded-2xl border border-white/10 bg-white/[0.06] p-5 lg:col-span-2">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/10">
                <BarChart2 className="h-4 w-4 text-white" aria-hidden="true" />
              </span>
              <div>
                <p className="text-sm font-semibold text-white">{t('welcome.features.reports.title')}</p>
                <p className="mt-0.5 text-xs leading-relaxed text-white/45">{t('welcome.bentoCells.reports')}</p>
              </div>
            </div>

            {/* [E] Language */}
            <div className="col-span-1 flex flex-col justify-between rounded-2xl border border-white/10 bg-white/[0.04] p-5 lg:col-span-1">
              <span className="text-lg font-black leading-none text-white/10 select-none" aria-hidden="true">አማ</span>
              <p className="text-xs font-medium leading-snug text-white/50">{t('welcome.bentoCells.language')}</p>
            </div>

          </div>

          {/* Trust checks */}
          <ul className="mt-7 flex flex-wrap gap-x-5 gap-y-2">
            {checks.map(c => (
              <li key={c} className="flex items-center gap-1.5 text-xs text-white/40">
                <span className="h-1 w-1 rounded-full bg-white/25 shrink-0" aria-hidden="true" />
                {c}
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* ── PROBLEMS ─────────────────────────────────────────────────────── */}
      <section className="border-b border-border bg-background">
        <div className="mx-auto max-w-5xl px-5 py-12 lg:px-8">
          <p className="mb-6 text-xs font-medium uppercase tracking-widest text-secondary">
            {t('welcome.problemsEyebrow')}
          </p>
          <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {problems.map((p, i) => (
              <li key={i} className="flex items-start gap-3">
                <span className="mt-0.5 shrink-0 text-xs font-semibold tabular-nums text-muted">
                  {String(i + 1).padStart(2, '0')}
                </span>
                <span className="text-sm leading-relaxed text-secondary">{p}</span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* ── FEATURES ─────────────────────────────────────────────────────── */}
      <section className="mx-auto max-w-5xl px-5 py-16 md:py-20 lg:px-8">
        <div className="mb-10">
          <p className="text-xs font-medium uppercase tracking-widest text-primary">
            {t('welcome.featuresEyebrow')}
          </p>
          <h2 className="mt-2 text-2xl font-bold tracking-tight text-text md:text-3xl">
            {t('welcome.featuresTitle')}
          </h2>
        </div>

        <ul className="divide-y divide-border">
          {features.map((f, i) => {
            const Icon = f.icon
            return (
              <li key={f.title} className="flex items-center justify-between gap-4 py-4 sm:py-5">
                <div className="flex items-center gap-3">
                  <Icon className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                  <div>
                    <span className="text-sm font-medium text-text">{f.title}</span>
                    <span className="ml-2 text-sm text-secondary hidden sm:inline">{f.line}</span>
                  </div>
                </div>
                <span className="shrink-0 text-xs tabular-nums text-muted">
                  {String(i + 1).padStart(2, '0')}
                </span>
              </li>
            )
          })}
        </ul>
      </section>

      {/* ── TRUST ────────────────────────────────────────────────────────── */}
      <section className="border-y border-border bg-surface">
        <div className="mx-auto max-w-5xl px-5 py-12 lg:px-8">
          <div className="grid grid-cols-1 gap-6 sm:grid-cols-3">
            {trust.map((item, i) => (
              <div key={i} className="flex items-start gap-3">
                <span className="mt-0.5 text-xs font-semibold tabular-nums text-primary">{String(i + 1).padStart(2, '0')}</span>
                <p className="text-sm leading-relaxed text-secondary">{item}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── CTA ──────────────────────────────────────────────────────────── */}
      <section className="bg-primary">
        <div className="mx-auto flex max-w-5xl flex-col items-center gap-5 px-5 py-14 text-center md:flex-row md:justify-between md:text-left lg:px-8">
          <div>
            <h2 className="text-xl font-bold text-white md:text-2xl">
              {t('welcome.ctaTitle')}
            </h2>
            <p className="mt-1 text-sm text-white/50">{t('welcome.ctaDesc')}</p>
          </div>
          <Button
            size="lg"
            onClick={() => navigate('/login')}
            trailingIcon={<ArrowRight className="h-4 w-4" aria-hidden="true" />}
            className="shrink-0 rounded-xl bg-white font-semibold text-primary shadow-none hover:bg-primary-soft"
          >
            {t('welcome.cta')}
          </Button>
        </div>
      </section>

      {/* ── FOOTER ───────────────────────────────────────────────────────── */}
      <footer className="border-t border-border bg-surface">
        <div className="mx-auto max-w-5xl px-5 py-10 lg:px-8">

          {/* Desktop 4-col */}
          <div className="hidden gap-8 md:grid md:grid-cols-4">
            <div>
              <div className="flex items-center gap-2">
                <img src="/Logo.svg" alt="MELA" className="h-7 w-7" />
                <span className="text-sm font-semibold tracking-tight text-text">MELA</span>
              </div>
              <p className="mt-3 text-sm leading-relaxed text-secondary">{t('footer.tagline')}</p>
            </div>
            <div>
              <p className="mb-3 text-xs font-medium text-secondary">{t('footer.product')}</p>
              <ul className="space-y-2 text-sm text-secondary">
                <li><a href="/login" className="hover:text-primary">{t('footer.getStarted')}</a></li>
                <li><a href="/login" className="hover:text-primary">{t('footer.signIn')}</a></li>
              </ul>
            </div>
            <div>
              <p className="mb-3 text-xs font-medium text-secondary">{t('footer.legal')}</p>
              <ul className="space-y-2 text-sm text-secondary">
                <li><a href="/privacy" className="hover:text-primary">{t('footer.privacy')}</a></li>
                <li><a href="/terms"   className="hover:text-primary">{t('footer.terms')}</a></li>
                <li><a href="/contact" className="hover:text-primary">{t('footer.contact')}</a></li>
              </ul>
            </div>
            <div>
              <p className="mb-3 text-xs font-medium text-secondary">{t('footer.support')}</p>
              <ul className="space-y-2.5">
                <li>
                  <a href="https://t.me/noc2021" target="_blank" rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 text-sm text-secondary hover:text-primary transition-colors">
                    <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                      <path d="M12 2C6.477 2 2 6.477 2 12s4.477 10 10 10 10-4.477 10-10S17.523 2 12 2zm4.93 6.77-1.9 8.96c-.14.63-.51.78-.99.49l-2.74-2.02-1.32 1.27c-.15.14-.27.26-.54.26l.19-2.74 4.98-4.5c.22-.19-.05-.3-.33-.11L8.1 14.56l-2.68-.84c-.58-.18-.59-.58.12-.86l10.47-4.04c.49-.18.91.12.72.95z"/>
                    </svg>
                    Telegram
                  </a>
                </li>
                <li>
                  <a href="tel:+251965621828"
                    className="inline-flex items-center gap-2 text-sm text-secondary hover:text-primary transition-colors">
                    <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07A19.5 19.5 0 0 1 4.69 12a19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 3.6 1.27h3a2 2 0 0 1 2 1.72c.127.96.361 1.903.7 2.81a2 2 0 0 1-.45 2.11L7.91 8.91a16 16 0 0 0 6.06 6.06l.95-.95a2 2 0 0 1 2.11-.45c.907.339 1.85.573 2.81.7a2 2 0 0 1 1.72 2z"/>
                    </svg>
                    {t('legal.contact.phone')}
                  </a>
                </li>
                <li>
                  <a href="mailto:support@solution.pro.et"
                    className="inline-flex items-center gap-2 text-sm text-secondary hover:text-primary transition-colors">
                    <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <rect width="20" height="16" x="2" y="4" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/>
                    </svg>
                    {t('legal.contact.email')}
                  </a>
                </li>
              </ul>
            </div>
          </div>

          {/* Mobile */}
          <div className="flex flex-col items-center gap-4 md:hidden">
            <div className="flex items-center gap-2">
              <img src="/Logo.svg" alt="MELA" className="h-7 w-7" />
              <span className="text-sm font-semibold text-text">MELA</span>
            </div>
            <div className="flex flex-wrap justify-center gap-x-5 gap-y-2 text-sm text-secondary">
              <a href="/privacy" className="hover:text-primary">{t('footer.privacy')}</a>
              <a href="/terms"   className="hover:text-primary">{t('footer.terms')}</a>
              <a href="/contact" className="hover:text-primary">{t('footer.contact')}</a>
            </div>
          </div>

          <div className="mt-8 border-t border-border pt-6 text-center text-xs text-muted md:flex md:items-center md:justify-between md:text-left">
            <p>{t('footer.copyright', { year: new Date().getFullYear() })}</p>
            <div className="mt-3 hidden gap-4 md:flex">
              <a href="/privacy" className="hover:text-secondary">{t('footer.privacy')}</a>
              <a href="/terms"   className="hover:text-secondary">{t('footer.terms')}</a>
              <a href="/contact" className="hover:text-secondary">{t('footer.contact')}</a>
            </div>
          </div>
        </div>
      </footer>
    </div>
  )
}
