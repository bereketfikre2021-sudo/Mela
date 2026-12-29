import { useEffect, Component, type ReactNode, type ErrorInfo } from 'react'
import { BrowserRouter, Navigate, Route, Routes, useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { BarChart2, CheckSquare, Home, Package, PackageSearch, Receipt, Target, TrendingUp, User, Wallet } from 'lucide-react'

import { NotificationProvider } from './design-system/Notification'
import type { NavItem } from './design-system/BottomNav'
import { AppShell } from './layouts/AppShell'
import { AuthProvider } from './modules/auth/AuthContext'
import { useAuth } from './modules/auth/AuthContext'
import { PublicOnly, RequireBusiness, RequireCanAddBusiness, RequireProfile } from './modules/auth/RouteGuards'
import { ProfileMenu } from './components/ProfileMenu'
import { LanguageSwitcher } from './components/LanguageSwitcher'
import { SyncBadge } from './components/SyncBadge'
import { NotificationBell } from './components/NotificationBell'
import { PaywallGate } from './components/PaywallGate'
import { TrialBanner } from './components/TrialBanner'
import { SyncProvider } from './context/SyncContext'
import { SubscriptionProvider } from './modules/subscriptions/SubscriptionContext'
import { StaffProvider } from './modules/staff/StaffContext'
import { AppNotificationProvider } from './modules/notifications/NotificationContext'
import { getBusinessConfig, getEffectiveType } from './modules/auth/businessConfig'
import { TourOverlay } from './components/TourOverlay'
import { StaffBar } from './components/StaffBar'
import { PwaInstallBanner } from './components/PwaInstallBanner'
import { StaffGuard } from './components/StaffGuard'

import { lazy, Suspense } from 'react'
import { Spinner } from './design-system/LoadingState'

// ── Root Error Boundary ───────────────────────────────────────────────────────
// Catches unhandled render errors that would otherwise produce a blank screen.
interface EBState { error: Error | null }
class RootErrorBoundary extends Component<{ children: ReactNode }, EBState> {
  state: EBState = { error: null }

  static getDerivedStateFromError(error: Error): EBState {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[mela] Uncaught render error:', error, info.componentStack)
  }

  render() {
    if (this.state.error) {
      return (
        <div
          style={{
            display: 'flex', flexDirection: 'column', alignItems: 'center',
            justifyContent: 'center', minHeight: '100dvh', padding: '2rem',
            fontFamily: 'system-ui,sans-serif', background: '#F7F7F2',
            color: '#252A27', textAlign: 'center',
          }}
        >
          <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="#9A3A24" strokeWidth="2" aria-hidden="true">
            <circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>
          </svg>
          <h1 style={{ margin: '1rem 0 0.5rem', fontSize: '1.25rem', fontWeight: 700 }}>
            Something went wrong
          </h1>
          <p style={{ fontSize: '0.875rem', color: '#58685F', maxWidth: 320 }}>
            {this.state.error.message || 'An unexpected error occurred.'}
          </p>
          <button
            onClick={() => window.location.reload()}
            style={{
              marginTop: '1.5rem', padding: '0.625rem 1.5rem',
              background: '#123D35', color: '#fff', border: 'none',
              borderRadius: '0.75rem', fontSize: '0.875rem',
              fontWeight: 600, cursor: 'pointer',
            }}
          >
            Reload
          </button>
        </div>
      )
    }
    return this.props.children
  }
}

// Lazy-load all pages for code splitting — each becomes its own chunk
const AuthCallbackPage       = lazy(() => import('./pages/AuthCallbackPage').then(m => ({ default: m.AuthCallbackPage })))
const ContactPage             = lazy(() => import('./pages/ContactPage').then(m => ({ default: m.ContactPage })))
const CustomersPage           = lazy(() => import('./pages/CustomersPage').then(m => ({ default: m.CustomersPage })))
const EditBusinessProfilePage = lazy(() => import('./pages/EditBusinessProfilePage').then(m => ({ default: m.EditBusinessProfilePage })))
const ExpensesPage            = lazy(() => import('./pages/ExpensesPage').then(m => ({ default: m.ExpensesPage })))
const InventoryPage           = lazy(() => import('./pages/InventoryPage').then(m => ({ default: m.InventoryPage })))
const LoginPage               = lazy(() => import('./pages/LoginPage').then(m => ({ default: m.LoginPage })))
const OnboardingPage          = lazy(() => import('./pages/OnboardingPage').then(m => ({ default: m.OnboardingPage })))
const OverviewPage            = lazy(() => import('./pages/OverviewPage').then(m => ({ default: m.OverviewPage })))
const PosPage                 = lazy(() => import('./pages/PosPage').then(m => ({ default: m.PosPage })))
const PrivacyPage             = lazy(() => import('./pages/PrivacyPage').then(m => ({ default: m.PrivacyPage })))
const PurchasesPage           = lazy(() => import('./pages/PurchasesPage').then(m => ({ default: m.PurchasesPage })))
const RegisterPage            = lazy(() => import('./pages/RegisterPage').then(m => ({ default: m.RegisterPage })))
const ReportsPage             = lazy(() => import('./pages/ReportsPage').then(m => ({ default: m.ReportsPage })))
const SalesPage               = lazy(() => import('./pages/SalesPage').then(m => ({ default: m.SalesPage })))
const StockPage               = lazy(() => import('./pages/StockPage').then(m => ({ default: m.StockPage })))
const SuppliersPage           = lazy(() => import('./pages/SuppliersPage').then(m => ({ default: m.SuppliersPage })))
const TermsPage               = lazy(() => import('./pages/TermsPage').then(m => ({ default: m.TermsPage })))
const WelcomePage             = lazy(() => import('./pages/WelcomePage').then(m => ({ default: m.WelcomePage })))
const SubscriptionPage        = lazy(() => import('./pages/SubscriptionPage').then(m => ({ default: m.SubscriptionPage })))
const StaffPage               = lazy(() => import('./pages/StaffPage').then(m => ({ default: m.StaffPage })))
const SelectBusinessPage      = lazy(() => import('./pages/SelectBusinessPage').then(m => ({ default: m.SelectBusinessPage })))
const IncomePage              = lazy(() => import('./pages/IncomePage').then(m => ({ default: m.IncomePage })))
const NotificationsPage       = lazy(() => import('./pages/NotificationsPage').then(m => ({ default: m.NotificationsPage })))
const TasksPage               = lazy(() => import('./pages/personal/TasksPage').then(m => ({ default: m.TasksPage })))
const GoalsPage               = lazy(() => import('./pages/personal/GoalsPage').then(m => ({ default: m.GoalsPage })))
const DailyReportPage         = lazy(() => import('./pages/DailyReportPage').then(m => ({ default: m.DailyReportPage })))
const FundTransferPage        = lazy(() => import('./pages/FundTransferPage').then(m => ({ default: m.FundTransferPage })))
const ContactsPage            = lazy(() => import('./pages/ContactsPage').then(m => ({ default: m.ContactsPage })))

function PageLoader() {
  return (
    <div className="flex min-h-[60dvh] items-center justify-center">
      <Spinner size="lg" label="Loading" />
    </div>
  )
}

const brand = (
  <a href="/app" className="flex items-center" aria-label="MELA Home">
    <img src="/Logo.svg" alt="MELA" className="h-9 w-9" />
  </a>
)

export function App() {
  const { i18n } = useTranslation()

  useEffect(() => {
    document.documentElement.lang = i18n.resolvedLanguage ?? i18n.language ?? 'en'
  }, [i18n.resolvedLanguage, i18n.language])

  return (
    <RootErrorBoundary>
      <NotificationProvider>
        <AuthProvider>
          <SyncProvider>
            <BrowserRouter>
              <SubscriptionProvider>
                <StaffProvider>
                  <AppNotificationProvider>
                    <StaffBar />
                    <TrialBanner />
                    <PaywallGate>
                      <Suspense fallback={<PageLoader />}>
                        <AppRoutes />
                      </Suspense>
                    </PaywallGate>
                    <TourOverlay />
                    <PwaInstallBanner />
                  </AppNotificationProvider>
                </StaffProvider>
              </SubscriptionProvider>
            </BrowserRouter>
          </SyncProvider>
        </AuthProvider>
      </NotificationProvider>
    </RootErrorBoundary>
  )
}

function AppRoutes() {
  const { t }           = useTranslation()
  const navigate        = useNavigate()
  const { status, profile } = useAuth()
  // Guard: derive business config only after profile is loaded.
  // While profile is null, default to 'retail' — routes are gated by
  // RequireBusiness anyway so users never see content in this state.
  const effType    = getEffectiveType(profile?.type, profile?.subtype)
  const bizConfig  = getBusinessConfig(effType)
  const isService  = bizConfig.isServiceBased
  const isPersonal = effType === 'personal'

  /**
   * Nav items — two variants:
   *   Personal: Home | Tasks | Income | Goals | Reports
   *   All business types (retail, fnb, service, salon…):
   *     Home | Sales | Stock/Services | Expenses | Reports
   *     The stock/services item uses bizConfig.stockLabelKey for the label
   *     and routes to /app/products for service businesses, /app/stock otherwise.
   */
  const stockNavItem: NavItem = isService
    ? { id: '/app/products', label: t('nav.services'), icon: PackageSearch }
    : { id: '/app/stock',    label: t(bizConfig.stockLabelKey), icon: Package }

  const appNav: NavItem[] = isPersonal ? [
    { id: '/app',          label: t('nav.home'),     icon: User        },
    { id: '/app/tasks',    label: t('nav.tasks'),    icon: CheckSquare },
    { id: '/app/income',   label: t('nav.cashbook'), icon: TrendingUp  },
    { id: '/app/goals',    label: t('nav.goals'),    icon: Target      },
    { id: '/app/reports',  label: t('nav.reports'),  icon: BarChart2   },
  ] : [
    { id: '/app',          label: t('nav.home'),     icon: Home    },
    { id: '/app/sales',    label: t('nav.sales'),    icon: Receipt },
    stockNavItem,
    { id: '/app/expenses', label: t('nav.expenses'), icon: Wallet  },
    { id: '/app/reports',  label: t('nav.reports'),  icon: BarChart2 },
  ]

  const publicShell = (children: React.ReactNode) => (
    <AppShell brand={brand} fullWidth>{children}</AppShell>
  )

  // Login gets its own bare wrapper — no TopBar consuming vertical space,
  // so the centered card sits at true viewport center on mobile.
  const loginShell = (children: React.ReactNode) => (
    <div className="fixed inset-0 overflow-auto">
      {/* Floating language switcher top-right */}
      <div className="absolute right-4 top-4 z-50">
        <LanguageSwitcher />
      </div>
      {children}
    </div>
  )

  const profileMenu = status === 'authenticated'
    ? <div className="flex items-center gap-1"><SyncBadge /><NotificationBell /><ProfileMenu /></div>
    : null

  const appShell = (children: React.ReactNode, activeId: string) => (
    <AppShell
      brand={brand}
      navItems={appNav}
      activeId={activeId}
      onNavigate={navigate}
      trailingExtra={profileMenu}
    >
      {children}
    </AppShell>
  )

  return (
    <Routes>
      {/* ── Public ──────────────────────────────────────────────────────── */}
      <Route path="/"              element={publicShell(<WelcomePage />)} />
      <Route path="/privacy"       element={publicShell(<PrivacyPage />)} />
      <Route path="/terms"         element={publicShell(<TermsPage />)} />
      <Route path="/contact"       element={publicShell(<ContactPage />)} />
      <Route path="/auth/callback" element={publicShell(<AuthCallbackPage />)} />
      <Route path="/login"         element={loginShell(<PublicOnly><LoginPage /></PublicOnly>)} />
      <Route path="/register"      element={publicShell(<PublicOnly><RegisterPage /></PublicOnly>)} />
      <Route path="/onboarding"    element={publicShell(<RequireProfile><OnboardingPage /></RequireProfile>)} />
      {/* ── Add second / third business ────────────────────────────────── */}
      <Route path="/onboarding/new" element={publicShell(<RequireCanAddBusiness><OnboardingPage addingNew /></RequireCanAddBusiness>)} />
      {/* ── Business picker (multi-business) ──────────────────────────── */}
      <Route path="/select-business" element={publicShell(<SelectBusinessPage />)} />

      {/* ── Primary nav destinations ─────────────────────────────────────── */}
      <Route path="/app"
        element={appShell(<RequireBusiness><OverviewPage /></RequireBusiness>, '/app')} />

      <Route path="/app/pos"
        element={isPersonal
          ? <Navigate to="/app/income" replace />
          : appShell(<RequireBusiness><StaffGuard permission="pos"><PosPage /></StaffGuard></RequireBusiness>, '/app/sales')} />

      <Route path="/app/sales"
        element={isPersonal
          ? appShell(<RequireBusiness><IncomePage /></RequireBusiness>, '/app/income')
          : appShell(<RequireBusiness><StaffGuard permission="pos"><SalesPage /></StaffGuard></RequireBusiness>, '/app/sales')} />

      <Route path="/app/expenses"
        element={appShell(<RequireBusiness><StaffGuard permission="manage_expenses"><ExpensesPage /></StaffGuard></RequireBusiness>, '/app/expenses')} />

      <Route path="/app/reports"
        element={appShell(<RequireBusiness><StaffGuard permission="view_reports"><ReportsPage /></StaffGuard></RequireBusiness>, isService ? '/app/reports' : '/app')} />

      {/* ── /app/more — redirect to profile/settings ───────────────────── */}
      <Route path="/app/more"
        element={<Navigate to="/app/profile" replace />} />
      <Route path="/app/products"
        element={isService
          ? appShell(<RequireBusiness><StaffGuard permission="manage_products"><StockPage /></StaffGuard></RequireBusiness>, '/app/products')
          : <Navigate to="/app/stock" replace />} />
      <Route path="/app/stock"
        element={appShell(<RequireBusiness><StaffGuard permission="manage_products"><StockPage /></StaffGuard></RequireBusiness>, '/app/stock')} />
      <Route path="/app/inventory"
        element={(isService || isPersonal)
          ? <Navigate to="/app" replace />
          : appShell(<RequireBusiness><StaffGuard permission="stock_adjustments"><InventoryPage /></StaffGuard></RequireBusiness>, '/app')} />
      <Route path="/app/purchases"
        element={appShell(<RequireBusiness><StaffGuard permission="receive_purchases"><PurchasesPage /></StaffGuard></RequireBusiness>, '/app')} />
      <Route path="/app/customers"
        element={appShell(<RequireBusiness><StaffGuard permission="manage_customers"><CustomersPage /></StaffGuard></RequireBusiness>, '/app/customers')} />
      <Route path="/app/suppliers"
        element={appShell(<RequireBusiness><StaffGuard permission="manage_suppliers"><SuppliersPage /></StaffGuard></RequireBusiness>, '/app')} />
      <Route path="/app/staff"
        element={appShell(<RequireBusiness><StaffGuard permission="manage_staff"><StaffPage /></StaffGuard></RequireBusiness>, '/app')} />
      <Route path="/app/profile"
        element={appShell(<RequireBusiness><StaffGuard permission="manage_business_settings"><EditBusinessProfilePage /></StaffGuard></RequireBusiness>, '/app')} />
      <Route path="/app/subscription"
        element={appShell(<RequireBusiness><StaffGuard permission="manage_subscription"><SubscriptionPage /></StaffGuard></RequireBusiness>, '/app')} />
      {/* ── Personal income route ─────────────────────────────────────────── */}
      <Route path="/app/income"
        element={appShell(<RequireBusiness><IncomePage /></RequireBusiness>, '/app/income')} />

      {/* ── Personal tasks + goals ───────────────────────────────────────── */}
      <Route path="/app/tasks"
        element={isPersonal
          ? appShell(<RequireBusiness><TasksPage /></RequireBusiness>, '/app/tasks')
          : <Navigate to="/app" replace />} />
      <Route path="/app/goals"
        element={isPersonal
          ? appShell(<RequireBusiness><GoalsPage /></RequireBusiness>, '/app/goals')
          : <Navigate to="/app" replace />} />

      {/* ── Notifications ────────────────────────────────────────────────── */}
      <Route path="/app/notifications"
        element={appShell(<RequireBusiness><NotificationsPage /></RequireBusiness>, '/app')} />

      {/* ── Daily Report ─────────────────────────────────────────────────── */}
      <Route path="/app/daily-report"
        element={appShell(<RequireBusiness><StaffGuard permission="view_reports"><DailyReportPage /></StaffGuard></RequireBusiness>, '/app')} />

      {/* ── Fund Transfers ───────────────────────────────────────────────── */}
      <Route path="/app/transfers"
        element={appShell(<RequireBusiness><StaffGuard permission="manage_business_settings"><FundTransferPage /></StaffGuard></RequireBusiness>, '/app')} />

      <Route path="/app/contacts"
        element={appShell(<RequireBusiness><StaffGuard permission="manage_customers"><ContactsPage /></StaffGuard></RequireBusiness>, '/app/customers')} />

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
