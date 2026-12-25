import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { Receipt, Package, Wallet, BarChart2, ArrowRight, Users, Target, CheckCircle2 } from 'lucide-react'
import { Button } from '../design-system/Button'

export function WelcomePage() {
  const { t }    = useTranslation()
  const navigate = useNavigate()

  const features = [
    { icon: Receipt,   title: t('welcome.features.sales.title'),     desc: t('welcome.features.sales.desc') },
    { icon: Package,   title: t('welcome.features.inventory.title'), desc: t('welcome.features.inventory.desc') },
    { icon: Wallet,    title: t('welcome.features.expenses.title'),  desc: t('welcome.features.expenses.desc') },
    { icon: BarChart2, title: t('welcome.features.insights.title'),  desc: t('welcome.features.insights.desc') },
    { icon: Target,    title: t('welcome.features.personal.title'),  desc: t('welcome.features.personal.desc') },
    { icon: Users,     title: t('welcome.features.staff.title'),     desc: t('welcome.features.staff.desc') },
  ]

  return (
    <div className="overflow-x-hidden">

      {/* ── HERO — Bento grid, dark surface ───────────────────────────── */}
      <section className="relative bg-primary overflow-hidden">
        {/* Subtle grid texture */}
        <div
          className="pointer-events-none absolute inset-0 opacity-[0.04]"
          aria-hidden="true"
          style={{
            backgroundImage: 'linear-gradient(rgb(255 255 255) 1px, transparent 1px), linear-gradient(90deg, rgb(255 255 255) 1px, transparent 1px)',
            backgroundSize: '48px 48px',
          }}
        />

        <div className="relative mx-auto max-w-5xl px-5 py-14 md:py-20 lg:px-8">
          {/* Eyebrow */}
          <p className="text-xs font-medium tracking-widest text-white/40 uppercase mb-6">
            {t('welcome.eyebrow')}
          </p>

          {/* Bento grid */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6 lg:grid-rows-2">

            {/* [A] Hero cell — large headline */}
            <div className="col-span-2 row-span-2 sm:col-span-2 lg:col-span-3 flex flex-col justify-between rounded-2xl bg-white/[0.06] border border-white/10 p-6 md:p-8">
              <div>
                <h1 className="text-3xl font-bold leading-tight tracking-tight text-white md:text-4xl lg:text-[2.6rem]">
                  {t('welcome.title')}
                </h1>
                <p className="mt-4 text-sm leading-relaxed text-white/60 max-w-xs">
                  {t('welcome.subheading')}
                </p>
              </div>
              <div className="mt-8">
                <Button
                  size="lg"
                  onClick={() => navigate('/login')}
                  trailingIcon={<ArrowRight className="h-4 w-4" aria-hidden="true" />}
                  className="rounded-xl bg-white font-semibold text-primary shadow-none hover:bg-primary-soft"
                >
                  {t('welcome.cta')}
                </Button>
              </div>
            </div>

            {/* [B] Sales card */}
            <div className="col-span-1 rounded-2xl bg-white/[0.06] border border-white/10 p-5 flex flex-col gap-3 lg:col-span-2">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/10">
                <Receipt className="h-4 w-4 text-white" aria-hidden="true" />
              </span>
              <div>
                <p className="text-sm font-semibold text-white">{t('welcome.features.sales.title')}</p>
                <p className="mt-1 text-xs text-white/50 leading-relaxed">{t('welcome.bentoCells.sales')}</p>
              </div>
            </div>

            {/* [C] Offline badge */}
            <div className="col-span-1 rounded-2xl bg-primary-soft/20 border border-white/10 p-5 flex flex-col justify-between lg:col-span-1">
              <span className="text-2xl font-black text-white/10 select-none" aria-hidden="true">01</span>
              <p className="text-xs font-medium text-white/60 leading-snug">{t('welcome.bentoCells.offline')}</p>
            </div>

            {/* [D] Reports card */}
            <div className="col-span-1 rounded-2xl bg-white/[0.06] border border-white/10 p-5 flex flex-col gap-3 lg:col-span-2">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/10">
                <BarChart2 className="h-4 w-4 text-white" aria-hidden="true" />
              </span>
              <div>
                <p className="text-sm font-semibold text-white">{t('welcome.features.insights.title')}</p>
                <p className="mt-1 text-xs text-white/50 leading-relaxed">{t('welcome.bentoCells.reports')}</p>
              </div>
            </div>

            {/* [E] Language badge */}
            <div className="col-span-1 rounded-2xl bg-white/[0.04] border border-white/10 p-5 flex flex-col justify-between lg:col-span-1">
              <span className="text-2xl font-black text-white/10 select-none" aria-hidden="true">02</span>
              <p className="text-xs font-medium text-white/60 leading-snug">{t('welcome.bentoCells.language')}</p>
            </div>

          </div>

          {/* Trust checks below grid */}
          <ul className="mt-8 flex flex-wrap gap-x-6 gap-y-2">
            {(t('welcome.checks', { returnObjects: true }) as string[]).map(c => (
              <li key={c} className="flex items-center gap-2 text-xs text-white/50">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-white/30" aria-hidden="true" />
                {c}
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* ── FEATURES ──────────────────────────────────────────────────── */}
      <section className="mx-auto max-w-5xl px-5 py-16 md:py-24 lg:px-8">
        <div className="mb-10">
          <p className="text-xs font-medium tracking-widest text-primary uppercase">
            {t('welcome.featuresEyebrow')}
          </p>
          <h2 className="mt-2 text-2xl font-bold tracking-tight text-text md:text-3xl">
            {t('welcome.featuresTitle')}
          </h2>
        </div>

        {/*
          Definition-list layout: feature name left, description right.
          Dividers only — no cards, no icon containers, no background fills.
          Typography and spacing carry the hierarchy.
        */}
        <dl className="divide-y divide-border">
          {features.map((f) => {
            const Icon = f.icon
            return (
              <div key={f.title} className="grid grid-cols-1 gap-1 py-5 sm:grid-cols-[14rem_1fr] sm:gap-8 sm:py-6">
                <dt className="flex items-center gap-2.5">
                  <Icon className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                  <span className="text-sm font-semibold text-text">{f.title}</span>
                </dt>
                <dd className="text-sm leading-relaxed text-secondary">{f.desc}</dd>
              </div>
            )
          })}
        </dl>
      </section>

      {/* ── CTA STRIP ─────────────────────────────────────────────────── */}
      <section className="bg-primary">
        <div className="mx-auto flex max-w-5xl flex-col items-center gap-6 px-5 py-14 text-center md:flex-row md:justify-between md:text-left lg:px-8">
          <div>
            <h2 className="text-xl font-bold text-white md:text-2xl">
              {t('welcome.ctaTitle')}
            </h2>
            <p className="mt-1 text-sm text-white/60">
              {t('welcome.ctaSubtitle')}
            </p>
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

      {/* ── FOOTER ────────────────────────────────────────────────────── */}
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
              <ul className="space-y-2 text-sm text-secondary">
                <li>
                  <a href="https://t.me/noc2021" target="_blank" rel="noopener noreferrer" className="hover:text-primary">
                    Telegram: @noc2021
                  </a>
                </li>
                <li>
                  <a href="tel:+251965621828" className="hover:text-primary">0965621828</a>
                </li>
                <li>
                  <a href="mailto:support@solution.pro.et" className="hover:text-primary">support@solution.pro.et</a>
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
