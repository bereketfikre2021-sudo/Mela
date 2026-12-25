import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'

import './index.css'
import './locales/i18n'

// ── crypto.randomUUID polyfill ────────────────────────────────────────────────
// Available in Chrome 92+, Safari 15.4+. Older Android WebView builds lack it.
// This polyfill runs before any module that calls crypto.randomUUID().
if (typeof crypto !== 'undefined' && typeof crypto.randomUUID !== 'function') {
  // @ts-expect-error — intentional polyfill on a read-only property
  crypto.randomUUID = function (): string {
    const bytes = new Uint8Array(16)
    crypto.getRandomValues(bytes)
    // Set version 4 and variant bits per RFC 4122
    bytes[6] = (bytes[6] & 0x0f) | 0x40
    bytes[8] = (bytes[8] & 0x3f) | 0x80
    const hex = Array.from(bytes, b => b.toString(16).padStart(2, '0'))
    return `${hex.slice(0, 4).join('')}-${hex.slice(4, 6).join('')}-${hex.slice(6, 8).join('')}-${hex.slice(8, 10).join('')}-${hex.slice(10).join('')}`
  }
}

// ── Intl / locale guards ─────────────────────────────────────────────────────
// Older iOS Safari builds can throw RangeError inside Intl for less-common
// locale tags ('am', 'am-ET', 'en-ET') when formatting ETB amounts or dates.
// Every toLocale* call site in the app routes through these guards, which retry
// with plain 'en' and finally fall back to a non-Intl string.
;(function installIntlGuards(): void {
  /* eslint-disable @typescript-eslint/no-explicit-any */
  try {
    const dateProto = Date.prototype as any
    for (const name of ['toLocaleDateString', 'toLocaleTimeString'] as const) {
      const orig = dateProto[name] as (this: Date, ...a: any[]) => string
      dateProto[name] = function (this: Date, ...args: any[]): string {
        try { return orig.apply(this, args) } catch {
          try { return orig.call(this, 'en', ...args.slice(1)) } catch {
            return name === 'toLocaleDateString' ? this.toDateString() : this.toTimeString()
          }
        }
      }
    }
    const numProto = Number.prototype as any
    const origNum = numProto.toLocaleString as (this: number, ...a: any[]) => string
    numProto.toLocaleString = function (this: number, ...args: any[]): string {
      try { return origNum.apply(this, args) } catch {
        try { return origNum.call(this, 'en', ...args.slice(1)) } catch { return String(this) }
      }
    }
    // Direct Intl.DateTimeFormat / Intl.NumberFormat construction (deps, future code)
    for (const key of ['DateTimeFormat', 'NumberFormat'] as const) {
      const Orig = (Intl as any)[key]
      if (typeof Orig !== 'function') continue
      const Patched = function (this: any, locale?: any, opts?: any): any {
        try { return new Orig(locale, opts) } catch { return new Orig('en', opts) }
      } as any
      Patched.prototype = Orig.prototype
      if (typeof Orig.supportedLocalesOf === 'function') {
        Patched.supportedLocalesOf = Orig.supportedLocalesOf.bind(Orig)
      }
      ;(Intl as any)[key] = Patched
    }
  } catch { /* Intl unavailable — app formats raw strings instead */ }
  /* eslint-enable @typescript-eslint/no-explicit-any */
})()

// ── Supabase env sanity check (build-time vars are baked by Vite) ─────────────
if (!import.meta.env.VITE_SUPABASE_URL || !import.meta.env.VITE_SUPABASE_ANON_KEY) {
  console.error('[mela] VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY missing from the build.')
}

const rootElement = document.getElementById('root')
if (!rootElement) throw new Error('Root element #root not found')

/** Render a plain-HTML error screen without depending on React or the app bundle. */
function renderCrashScreen(message: string) {
  rootElement!.innerHTML = `
    <div style="
      display:flex;flex-direction:column;align-items:center;justify-content:center;
      min-height:100dvh;padding:2rem;font-family:system-ui,sans-serif;
      background:#F7F7F2;color:#252A27;text-align:center;
    ">
      <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="#9A3A24" stroke-width="2" aria-hidden="true">
        <circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>
      </svg>
      <h1 style="margin:1rem 0 0.5rem;font-size:1.25rem;font-weight:700;">Failed to load MELA</h1>
      <p style="font-size:0.875rem;color:#58685F;max-width:320px;">${message}</p>
      <button
        onclick="window.location.reload()"
        style="margin-top:1.5rem;padding:0.625rem 1.5rem;background:#123D35;color:#fff;border:none;border-radius:0.75rem;font-size:0.875rem;font-weight:600;cursor:pointer;"
      >Reload</button>
    </div>
  `
}

// Startup watchdog — if a stale service worker serves mismatched chunks, the
// app bundle can fail silently and leave #root empty (white screen on iOS).
// If React has not mounted within 8s, show a plain-HTML reload prompt instead.
let appMounted = false
function startMountWatchdog() {
  window.setTimeout(() => {
    if (!appMounted && rootElement!.childElementCount === 0) {
      console.error('[mela] App did not mount within 8s — likely a stale cached bundle.')
      renderCrashScreen('MELA did not finish loading. This is usually fixed by reloading once to pick up the latest version.')
    }
  }, 8000)
}

/** Append a startup failure to the on-screen #ios-err overlay (same element the
 *  head script uses), then replace #root with the plain-HTML crash screen. */
function showStartupError(err: unknown, context: string): void {
  const detail = err instanceof Error ? `${err.name}: ${err.message}\n${err.stack ?? ''}` : String(err)
  const el = document.getElementById('ios-err')
  if (el) el.textContent += `${el.textContent ? '\n---\n' : ''}STARTUP ${context}: ${detail}`
  console.error(`[mela] ${context} failed:`, err)
  renderCrashScreen(`${context} failed: ${err instanceof Error ? err.message : String(err)}`)
}

// Route admin panel separately — zero shared state with the customer app.
// The admin app needs BrowserRouter here; the customer App provides its own.
if (window.location.pathname.startsWith('/admin')) {
  startMountWatchdog()
  import('./admin/AdminApp')
    .then(({ AdminApp }) => {
      try {
        createRoot(rootElement).render(
          <StrictMode>
            <BrowserRouter>
              <AdminApp />
            </BrowserRouter>
          </StrictMode>
        )
        appMounted = true
      } catch (err: unknown) {
        showStartupError(err, 'Admin panel render')
      }
    })
    .catch((err: unknown) => {
      showStartupError(err, 'Admin panel chunk load')
    })
} else {
  startMountWatchdog()
  import('./App')
    .then(({ App }) => {
      try {
        createRoot(rootElement).render(
          <StrictMode>
            <App />
          </StrictMode>
        )
        appMounted = true
        // Remove the iOS diagnostic "waiting for React" banner
        const diag = document.getElementById('ios-diag')
        if (diag) diag.remove()
      } catch (err: unknown) {
        showStartupError(err, 'App render')
      }
    })
    .catch((err: unknown) => {
      showStartupError(err, 'App chunk load')
    })
}
