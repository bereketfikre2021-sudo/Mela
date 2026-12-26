/**
 * PwaInstallBanner
 *
 * Shows a bottom-of-screen "Add to Home Screen" prompt the first time
 * the browser fires the `beforeinstallprompt` event (Chrome/Edge Android,
 * desktop Chrome/Edge). Safari on iOS never fires this event — the banner
 * is simply not shown there; iOS users can still install via Safari's
 * "Add to Home Screen" share menu.
 *
 * The banner is dismissed permanently once the user either:
 *   a) installs the app (appinstalled event), or
 *   b) dismisses the banner manually (stored in localStorage).
 *
 * It never appears inside the installed PWA (display === 'standalone').
 */
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Download, X } from 'lucide-react'

const DISMISSED_KEY = 'mela_pwa_banner_dismissed'

// The deferred prompt event Chrome gives us. It is not in lib.dom.d.ts.
interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

export function PwaInstallBanner() {
  const { t } = useTranslation()
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null)
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    // Don't show inside the installed PWA
    if (window.matchMedia('(display-mode: standalone)').matches) return
    // Don't show if already dismissed
    try {
      if (localStorage.getItem(DISMISSED_KEY)) return
    } catch { /* private mode */ }

    function handler(e: Event) {
      e.preventDefault()
      setDeferredPrompt(e as BeforeInstallPromptEvent)
      // Small delay so the app shell is fully painted before we slide up
      setTimeout(() => setVisible(true), 2000)
    }

    window.addEventListener('beforeinstallprompt', handler)

    // Hide permanently after successful install
    function onInstalled() {
      setVisible(false)
      try { localStorage.setItem(DISMISSED_KEY, '1') } catch { /* ok */ }
    }
    window.addEventListener('appinstalled', onInstalled)

    return () => {
      window.removeEventListener('beforeinstallprompt', handler)
      window.removeEventListener('appinstalled', onInstalled)
    }
  }, [])

  function dismiss() {
    setVisible(false)
    try { localStorage.setItem(DISMISSED_KEY, '1') } catch { /* ok */ }
  }

  async function install() {
    if (!deferredPrompt) return
    await deferredPrompt.prompt()
    const { outcome } = await deferredPrompt.userChoice
    if (outcome === 'accepted') {
      try { localStorage.setItem(DISMISSED_KEY, '1') } catch { /* ok */ }
    }
    setDeferredPrompt(null)
    setVisible(false)
  }

  if (!visible || !deferredPrompt) return null

  return (
    <div
      className="fixed bottom-0 inset-x-0 z-40 pb-[env(safe-area-inset-bottom)]"
      role="banner"
      aria-label={t('pwa.install.ariaLabel', 'Install MELA')}
    >
      <div className="mx-auto max-w-md">
        <div className="m-3 flex items-center gap-3 rounded-xl border border-border bg-surface px-4 py-3 shadow-layer">
          <img src="/Logo.svg" alt="MELA" className="h-9 w-9 shrink-0 rounded-lg" />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-text">{t('pwa.install.title', 'Install MELA')}</p>
            <p className="text-xs text-secondary">{t('pwa.install.desc', 'Add to your home screen for quick access')}</p>
          </div>
          <button
            type="button"
            onClick={() => void install()}
            className="shrink-0 rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-primary-interactive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="sr-only">{t('pwa.install.button', 'Install')}</span>
          </button>
          <button
            type="button"
            onClick={dismiss}
            aria-label={t('common.close')}
            className="shrink-0 rounded-lg p-1.5 text-secondary transition-colors hover:bg-background hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  )
}
