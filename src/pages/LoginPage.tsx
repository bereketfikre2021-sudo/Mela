import { useTranslation } from 'react-i18next'
import { useNotification } from '../design-system/Notification'
import { GoogleIcon } from '../modules/auth/GoogleIcon'
import { mapAuthError, signInWithGoogle } from '../modules/auth/api'

export function LoginPage() {
  const { t }      = useTranslation()
  const { notify } = useNotification()

  async function handleGoogle() {
    const { error } = await signInWithGoogle()
    if (error) notify({ tone: 'danger', title: mapAuthError(t, error.message) })
  }

  return (
    <div className="relative flex min-h-[100dvh] items-center justify-center overflow-hidden px-4">

      {/* ── Full-page gradient background ─────────────────────────────── */}
      <div className="absolute inset-0 bg-gradient-to-br from-[#0a2419] via-[#123D35] to-[#0d2f26]" />

      {/* ── Soft radial glow spots ─────────────────────────────────────── */}
      <div className="absolute left-[-10%] top-[-10%] h-[55vh] w-[55vh] rounded-full bg-[#1c6b53]/30 blur-[80px]" />
      <div className="absolute right-[-5%] bottom-[-5%] h-[45vh] w-[45vh] rounded-full bg-[#28b589]/20 blur-[80px]" />
      <div className="absolute left-[40%] top-[55%] h-[30vh] w-[30vh] rounded-full bg-[#1a5c45]/25 blur-[60px]" />

      {/* ── Decorative SVG finance motif ──────────────────────────────── */}
      <svg
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 h-full w-full opacity-[0.07]"
        xmlns="http://www.w3.org/2000/svg"
        preserveAspectRatio="xMidYMid slice"
      >
        {/* Grid */}
        <defs>
          <pattern id="lg" x="0" y="0" width="80" height="80" patternUnits="userSpaceOnUse">
            <path d="M 80 0 L 0 0 0 80" fill="none" stroke="white" strokeWidth="0.4" />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill="url(#lg)" />
        {/* Rising trend line */}
        <polyline
          points="0,580 160,520 300,460 440,380 560,300 680,220 800,140 960,70 1200,20"
          fill="none" stroke="white" strokeWidth="1.5"
          strokeLinecap="round" strokeLinejoin="round"
        />
        {/* Area fill under line */}
        <polygon
          points="0,580 160,520 300,460 440,380 560,300 680,220 800,140 960,70 1200,20 1200,768 0,768"
          fill="white" opacity="0.03"
        />
        {/* Dashed secondary line */}
        <polyline
          points="0,650 180,600 360,550 500,490 640,420 780,360 920,290 1100,220 1200,180"
          fill="none" stroke="white" strokeWidth="1"
          strokeDasharray="6 5" strokeLinecap="round"
        />
        {/* Bar chart — bottom right */}
        <rect x="750" y="560" width="22" height="80"  rx="4" fill="white" opacity="0.15" />
        <rect x="782" y="520" width="22" height="120" rx="4" fill="white" opacity="0.15" />
        <rect x="814" y="470" width="22" height="170" rx="4" fill="white" opacity="0.20" />
        <rect x="846" y="420" width="22" height="220" rx="4" fill="white" opacity="0.20" />
        <rect x="878" y="370" width="22" height="270" rx="4" fill="white" opacity="0.25" />
        {/* Candlestick shapes top-left */}
        <line x1="60"  y1="120" x2="60"  y2="200" stroke="white" strokeWidth="1.5" opacity="0.3"/>
        <rect x="52"  y="140" width="16" height="40" rx="2" fill="white" opacity="0.2" />
        <line x1="100" y1="90" x2="100" y2="180" stroke="white" strokeWidth="1.5" opacity="0.3"/>
        <rect x="92"  y="100" width="16" height="50" rx="2" fill="white" opacity="0.2" />
        <line x1="140" y1="70" x2="140" y2="160" stroke="white" strokeWidth="1.5" opacity="0.3"/>
        <rect x="132" y="80" width="16" height="45" rx="2" fill="white" opacity="0.2" />
        {/* Percentage labels (purely decorative) */}
        <text x="920" y="68" fill="white" opacity="0.15" fontSize="11" fontFamily="system-ui">+18.4%</text>
        <text x="40"  y="260" fill="white" opacity="0.10" fontSize="10" fontFamily="system-ui">ETB ▲</text>
      </svg>

      {/* ── Glassmorphism card ────────────────────────────────────────── */}
      <div className="relative z-10 w-full max-w-sm space-y-6 text-center">

        {/* Logo — real MELA SVG, not the icon square */}
        <div className="flex flex-col items-center gap-4">
          {/* Outer glow ring */}
          <div className="relative">
            <div className="absolute inset-0 rounded-3xl bg-white/10 blur-xl scale-125" />
            <div className="relative flex h-20 w-20 items-center justify-center rounded-3xl bg-white/15 ring-1 ring-white/25 shadow-2xl backdrop-blur-sm">
              <img
                src="/Logo.svg"
                alt="MELA"
                className="h-11 w-11 brightness-0 invert"
                draggable={false}
              />
            </div>
          </div>
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.3em] text-white/50 mb-1">MELA</p>
            <h1 className="text-2xl font-bold tracking-tight text-white">
              {t('auth.login.title')}
            </h1>
            <p className="mt-1.5 text-sm text-white/60">{t('app.tagline')}</p>
          </div>
        </div>

        {/* Glass card */}
        <div className="rounded-3xl border border-white/15 bg-white/10 px-7 py-7 shadow-2xl backdrop-blur-xl space-y-5">

          {/* Divider */}
          <div className="flex items-center gap-3">
            <span className="flex-1 h-px bg-white/15" />
            <span className="text-[11px] font-medium text-white/40 uppercase tracking-widest">
              {t('auth.login.continueWith', 'Sign in')}
            </span>
            <span className="flex-1 h-px bg-white/15" />
          </div>

          {/* Google button */}
          <button
            type="button"
            onClick={() => void handleGoogle()}
            className="group flex w-full items-center justify-center gap-3 rounded-2xl border border-white/20 bg-white px-5 py-3.5 text-sm font-semibold text-gray-700 shadow-lg transition-all hover:bg-white/90 hover:shadow-xl active:scale-[0.98]"
          >
            <GoogleIcon />
            {t('auth.google')}
          </button>

          {/* Note */}
          <p className="text-[11px] text-white/35 leading-relaxed">
            {t('auth.googleNote', 'New users are signed up automatically. Existing users will be signed in.')}
          </p>
        </div>

        {/* Footer tagline */}
        <p className="text-[11px] text-white/25">
          Built for Ethiopian businesses
        </p>
      </div>
    </div>
  )
}
