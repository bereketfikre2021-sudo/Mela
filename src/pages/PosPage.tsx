import { useEffect, useMemo, useRef, useState } from 'react'
import { Minus, Plus, Pencil, ShoppingCart, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useSearchParams } from 'react-router-dom'

import { Button } from '../design-system/Button'
import { Dialog } from '../design-system/Dialog'
import { Input } from '../design-system/Input'
import { EmptyState } from '../design-system/EmptyState'
import { Skeleton } from '../design-system/LoadingState'
import { useNotification } from '../design-system/Notification'
import { useAuth } from '../modules/auth/AuthContext'
import { completeSale } from '../modules/retail/salesApi'
import { enqueueSale } from '../lib/offlineQueue'
import { useSyncContext } from '../context/SyncContext'
import { getBusinessConfig, getEffectiveType } from '../modules/auth/businessConfig'
import { friendlyError } from '../lib/errorMessage'
import { useProducts } from '../modules/retail/useProducts'
import { useCustomers } from '../modules/customers/useCustomers'
import { isStockTrackingDisabled, isServiceItem, isUnlimitedStock } from '../modules/retail/types'
import { displayUnit } from '../modules/retail/serviceUnits'
import type { CartItem, PaymentMethod } from '../modules/retail/types'
import { useSubscription } from '../modules/subscriptions/SubscriptionContext'
import { ReceiptSheet, type ReceiptData } from '../components/ReceiptSheet'
import { useStaff } from '../modules/staff/StaffContext'
import { CustomerPicker } from '../components/CustomerPicker'

/** Generate a simple sale reference: S-YYYYMMDD-XXXX */
function genSaleNumber(): string {
  const d = new Date()
  const date = `${d.getFullYear()}${String(d.getMonth()+1).padStart(2,'0')}${String(d.getDate()).padStart(2,'0')}`
  const rand = Math.floor(Math.random() * 9000 + 1000)
  return `S-${date}-${rand}`
}

function fmtPrice(n: number) {
  return `ETB ${n.toLocaleString('en-ET', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

/** Point-of-sale screen — Phase 2.3. */
export function PosPage() {
  const { t } = useTranslation()
  const { user, profile, activeBusiness } = useAuth()
  const { currentStaffMember } = useStaff()

  // Auto-open checkout pre-filled with a customer when arriving from customer ledger
  const [searchParams, setSearchParams] = useSearchParams()
  useEffect(() => {
    const cid  = searchParams.get('customer_id')
    const cname = searchParams.get('customer_name')
    if (cid && cname) {
      openCheckoutForCustomer(cid, decodeURIComponent(cname))
      // Clean the URL so a back-nav doesn't re-open the dialog
      setSearchParams(new URLSearchParams(), { replace: true })
    }
    // openCheckoutForCustomer is stable (defined once) — no dep needed
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const effType    = getEffectiveType(profile?.type, profile?.subtype)
  const bizConfig = getBusinessConfig(effType)
  const isService = bizConfig.isServiceBased
  const { products, status, reload: reloadProducts } = useProducts()
  const { customers } = useCustomers()
  const { notify } = useNotification()
  const { usageCounts, limits, isActive } = useSubscription()

  const { isOnline, refreshCount } = useSyncContext()

  const [search, setSearch] = useState('')
  // Tab: 'primary' shows the main item type for this business; 'secondary' shows the other.
  // Service businesses: primary=services, secondary=products.
  // Product businesses: primary=products, secondary=services.
  const [activeTab, setActiveTab] = useState<'primary' | 'secondary'>('primary')
  const [cart, setCart] = useState<CartItem[]>([])
  const [checkoutOpen, setCheckoutOpen] = useState(false)
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash')
  const [submitting, setSubmitting] = useState(false)
  const [salesBannerDismissed, setSalesBannerDismissed] = useState(false)
  const [receipt, setReceipt] = useState<ReceiptData | null>(null)

  // Customer fields
  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(null)
  const [customCustomerName, setCustomCustomerName] = useState('')
  const [notes,              setNotes]              = useState('')
  // Show advanced checkout options (payment method + customer for product businesses)
  const [showMoreOptions,    setShowMoreOptions]    = useState(false)
  // ── Price-override popover (service items) ────────────────────────────────
  // When a service item is tapped, show a small inline popover asking whether
  // to use the catalogue price or enter an agreed amount.
  const [overrideProduct,   setOverrideProduct]   = useState<typeof products[number] | null>(null)
  const [overrideInput,     setOverrideInput]      = useState('')
  const overrideRef = useRef<HTMLInputElement>(null)
  // One UUID per checkout attempt. Regenerated after each successful sale or
  // when the dialog is opened, so retries on the same open dialog are safe.
  const [idempotencyKey, setIdempotencyKey] = useState(() => crypto.randomUUID())

  const showSalesBanner =
    !salesBannerDismissed &&
    !isActive &&
    limits !== null &&
    limits.max_sales_per_month > 0 &&
    usageCounts.salesThisMonth / limits.max_sales_per_month >= 0.8

  function openCheckout() {
    setIdempotencyKey(crypto.randomUUID())
    // Do NOT reset selectedCustomerId/customCustomerName here —
    // the user may have already picked a client from the pre-select
    // CustomerPicker above the cart. We only reset notes and the receipt.
    setNotes('')
    setShowMoreOptions(selectedCustomerId !== null || customCustomerName !== '')
    setReceipt(null)
    setCheckoutOpen(true)
  }

  /** Open checkout pre-filled with a specific customer (called from customer list) */
  function openCheckoutForCustomer(customerId: string, customerName: string) {
    setIdempotencyKey(crypto.randomUUID())
    setSelectedCustomerId(customerId)
    setCustomCustomerName(customerName)
    setNotes('')
    setShowMoreOptions(true)
    setReceipt(null)
    setCheckoutOpen(true)
  }

  // ── Filtered product list ──────────────────────────────────────────────────
  // Split by the ITEM's own flag, not the business type.
  // This is the only correct split: a service business can have physical products
  // and a retail business can have services. The business type only controls
  // which tab is shown first (primary).
  const allServices = useMemo(
    () => products.filter(p => isServiceItem(p)),
    [products]
  )
  const allPhysical = useMemo(
    () => products.filter(p => !isServiceItem(p) && p.selling_price > 0),
    [products]
  )

  // Items shown in the currently active tab, with search + stock filtering.
  const filtered = useMemo(() => {
    // For service businesses primary=services, secondary=physical.
    // For product businesses primary=physical, secondary=services.
    const pool = isService
      ? (activeTab === 'primary' ? allServices : allPhysical)
      : (activeTab === 'primary' ? allPhysical : allServices)

    return pool.filter(p => {
      // For physical products (not services), hide out-of-stock unless in cart.
      if (!isServiceItem(p) && !isStockTrackingDisabled(p) && p.stock_quantity < 1) {
        if (!cart.some(c => c.product.id === p.id)) return false
      }
      const q = search.trim().toLowerCase()
      if (q) {
        return (
          p.name.toLowerCase().includes(q) ||
          (p.sku?.toLowerCase().includes(q) ?? false)
        )
      }
      return true
    })
  }, [products, search, isService, activeTab, allServices, allPhysical, cart])

  // ── Cart helpers ───────────────────────────────────────────────────────────
  function cartQty(productId: string): number {
    return cart.find(c => c.product.id === productId)?.quantity ?? 0
  }

  function addToCart(productId: string, agreedPrice?: number) {
    const product = products.find(p => p.id === productId)
    if (!product) return
    setCart(prev => {
      const existing = prev.find(c => c.product.id === productId)
      const unlimited = isServiceItem(product) || isUnlimitedStock(product)
      if (existing) {
        if (!unlimited && existing.quantity >= product.stock_quantity) return prev
        return prev.map(c => c.product.id === productId
          ? { ...c, quantity: c.quantity + 1, overridePrice: agreedPrice ?? c.overridePrice }
          : c)
      }
      if (!unlimited && product.stock_quantity < 1) return prev
      return [...prev, { product, quantity: 1, overridePrice: agreedPrice }]
    })
  }

  /** For service items: add at catalogue price if set, else open price popover. */
  function handleGridTap(product: typeof products[number]) {
    if (isServiceItem(product)) {
      if (product.selling_price > 0) {
        // Has a catalogue price — add directly. User can still edit via pencil icon in cart.
        addToCart(product.id)
      } else {
        // No price set — must agree a price before adding
        setOverrideProduct(product)
        setOverrideInput('')
        setTimeout(() => overrideRef.current?.focus(), 50)
      }
    } else {
      addToCart(product.id)
    }
  }

  function confirmOverride(useCatalogue: boolean) {
    if (!overrideProduct) return
    // useCatalogue = true  → keep the catalogue price (clear any override)
    // useCatalogue = false → use the entered agreed price if valid, else catalogue
    const agreedPrice = parseFloat(overrideInput)
    const price = useCatalogue
      ? undefined                                              // no override — use catalogue
      : (agreedPrice > 0 ? agreedPrice : undefined)           // override only if entered
    addToCart(overrideProduct.id, price)
    setOverrideProduct(null)
    setOverrideInput('')
  }

  function decreaseQty(productId: string) {
    setCart(prev => {
      const existing = prev.find(c => c.product.id === productId)
      if (!existing) return prev
      if (existing.quantity <= 1) return prev.filter(c => c.product.id !== productId)
      return prev.map(c => c.product.id === productId
        ? { ...c, quantity: c.quantity - 1 }
        : c)
    })
  }

  function setQty(productId: string, value: string) {
    const n = parseInt(value, 10)
    if (isNaN(n) || n < 1) return
    const product = products.find(p => p.id === productId)
    if (!product) return
    const unlimited = isServiceItem(product) || isUnlimitedStock(product)
    const max = unlimited ? 9999 : product.stock_quantity
    const capped = Math.min(n, max)
    setCart(prev => prev.map(c => c.product.id === productId ? { ...c, quantity: capped } : c))
  }

  function removeFromCart(productId: string) {
    setCart(prev => prev.filter(c => c.product.id !== productId))
  }

  function clearCart() { setCart([]) }

  const subtotal = cart.reduce((s, c) => s + (c.overridePrice ?? c.product.selling_price) * c.quantity, 0)

  // ── Checkout ───────────────────────────────────────────────────────────────
  async function handleCheckout() {
    if (!user || cart.length === 0) return
    setSubmitting(true)

    const resolvedCustomerName = selectedCustomerId
      ? (customers.find(c => c.id === selectedCustomerId)?.name ?? null)
      : (customCustomerName.trim() || null)

    const payload = {
      owner_id:        user.id,
      business_id:     activeBusiness?.id,
      sale_number:     genSaleNumber(),
      payment_method:  paymentMethod,
      idempotency_key: idempotencyKey,
      items:           cart.map(c => ({
        product_id: c.product.id,
        quantity: c.quantity,
        ...(c.overridePrice != null ? { unit_price: c.overridePrice } : {}),
      })),
      customer_name:   resolvedCustomerName,
      customer_id:     selectedCustomerId,
      notes:           notes.trim() || null,
      // Track which staff member (or null = owner) performed this sale
      performed_by:    currentStaffMember?.id ?? null,
    }

    // If offline, queue for later sync — stock NOT deducted until synced
    if (!isOnline) {
      await enqueueSale(payload)
      await refreshCount()
      setSubmitting(false)
      notify({ tone: 'warning', title: t('sync.savedOffline'), description: t('sync.savedOfflineDesc') })
      clearCart()
      setCheckoutOpen(false)
      return
    }

    const { error } = await completeSale(payload)
    setSubmitting(false)

    if (error) {
      // Network failure while nominally online — queue it
      if (!navigator.onLine || error.message.toLowerCase().includes('fetch') || error.message.toLowerCase().includes('network')) {
        await enqueueSale(payload)
        await refreshCount()
        notify({ tone: 'warning', title: t('sync.savedOffline'), description: t('sync.savedOfflineDesc') })
        clearCart()
        setCheckoutOpen(false)
        return
      }
      console.error('[POS] checkout error:', error.message)
      notify({ tone: 'danger', title: t('pos.checkoutResult.error'), description: friendlyError(error) })
      return
    }

    // ── Success: build receipt and show it in the dialog ──────────────────
    const resolvedName = selectedCustomerId
      ? (customers.find(c => c.id === selectedCustomerId)?.name ?? null)
      : (customCustomerName.trim() || null)

    setReceipt({
      saleNumber:    payload.sale_number,
      soldAt:        new Date(),
      items:         cart.map(c => ({ ...c, product: { ...c.product, selling_price: c.overridePrice ?? c.product.selling_price } })),
      total:         subtotal,
      paymentMethod,
      customerName:  resolvedName,
      notes:         notes.trim() || null,
      businessName:  profile?.name ?? '',
      businessPhone: activeBusiness?.phone ?? null,
    })
    clearCart()
    // Reset client selection after successful sale so next sale starts fresh
    setSelectedCustomerId(null)
    setCustomCustomerName('')
    setShowMoreOptions(false)
    void reloadProducts()
  }

  // Show payment selector for all business types — service businesses also use Telebirr/CBE Birr
  // Payment method is now shown as chips in the checkout dialog directly.

  // ── Loading / no products ──────────────────────────────────────────────────
  if (status === 'loading') {
    return (
      <div className="py-6 md:py-10 space-y-3">
        <Skeleton className="h-10 w-full rounded-md" />
        {[...Array(6)].map((_, i) => <Skeleton key={i} className="h-14 w-full rounded-md" />)}
      </div>
    )
  }

  if (status === 'error') {
    return (
      <div className="py-6 md:py-10">
        <EmptyState
          icon={ShoppingCart}
          title={t('notification.error.title')}
          description={t('notification.error.desc')}
          action={<Button variant="secondary" onClick={() => void reloadProducts()}>{t('products.retry')}</Button>}
        />
      </div>
    )
  }

  return (
    <>
      {/* ── Two-column layout on md+; single column on mobile ─────────────── */}
      <div className="py-6 md:py-10">
        {showSalesBanner && (
          <div className="mb-4 flex items-start justify-between gap-3 rounded-lg border border-warning-soft bg-warning-soft px-4 py-3 text-sm text-warning">
            <span>
              {t('subscription.salesLimitWarning', {
                used: usageCounts.salesThisMonth,
                max: limits!.max_sales_per_month,
              })}
            </span>
            <button
              type="button"
              onClick={() => setSalesBannerDismissed(true)}
              aria-label={t('common.close')}
              className="shrink-0 rounded p-0.5 hover:opacity-70"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        )}
        <h1 className="heading mb-4 text-2xl md:text-3xl">
          {isService ? t('pos.titleService') : t('pos.title')}
        </h1>

        <div className="flex flex-col gap-6 md:flex-row md:items-start">

          {/* ── Product / Service tabs + grid ─────────────────────────── */}
          <div className="flex-1 min-w-0">
            {/* Tab bar — only shown when both types exist */}
            {(allServices.length > 0 && allPhysical.length > 0) && (
              <div className="mb-3 flex gap-1 rounded-xl border border-border bg-background p-1">
                <button
                  type="button"
                  onClick={() => setActiveTab('primary')}
                  className={[
                    'flex-1 rounded-lg py-1.5 text-sm font-medium transition-colors',
                    activeTab === 'primary' ? 'bg-surface text-text shadow-sm border border-border' : 'text-secondary hover:text-text',
                  ].join(' ')}
                >
                  {isService ? t('pos.tab.services') : t('pos.tab.products')}
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('secondary')}
                  className={[
                    'flex-1 rounded-lg py-1.5 text-sm font-medium transition-colors',
                    activeTab === 'secondary' ? 'bg-surface text-text shadow-sm border border-border' : 'text-secondary hover:text-text',
                  ].join(' ')}
                >
                  {isService ? t('pos.tab.products') : t('pos.tab.services')}
                </button>
              </div>
            )}

            <div className="flex gap-2">
              <div className="flex-1">
                <Input
                  placeholder={t(`businessTypes.posSearchPlaceholder.${effType}`)}
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                  aria-label={t(`businessTypes.posSearchPlaceholder.${effType}`)}
                />
              </div>
            </div>
            {filtered.length === 0 ? (
              <p className="mt-6 text-center text-sm text-secondary">
                {search ? t('pos.noResults') : t('products.empty.title')}
              </p>
            ) : (
              <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
                {filtered.map(p => {
                  const inCart = cartQty(p.id)
                  const svc = isService || isServiceItem(p)
                  const outOfStock = svc || isStockTrackingDisabled(p)
                    ? false
                    : p.stock_quantity === 0
                  return (
                    <button
                      key={p.id}
                      type="button"
                      disabled={outOfStock}
                      onClick={() => handleGridTap(p)}
                      className={[
                        'flex flex-col rounded-xl border p-3 text-left transition-colors',
                        outOfStock
                          ? 'cursor-not-allowed border-border bg-background opacity-50'
                          : inCart > 0
                            ? 'border-primary bg-primary-soft'
                            : 'border-border bg-surface hover:border-primary-interactive hover:bg-primary-soft/40',
                      ].join(' ')}
                    >
                      <span className="truncate text-sm font-medium text-text">{p.name}</span>
                      <span className="mt-2 text-sm font-semibold text-figures text-text">
                        {p.selling_price > 0 ? fmtPrice(p.selling_price) : (
                          <span className="text-secondary text-xs">{t('pos.priceAtAgreement', 'Price on agreement')}</span>
                        )}
                        {svc && displayUnit(p.unit) && (
                          <span className="ml-1 text-xs font-normal text-muted">/{displayUnit(p.unit)}</span>
                        )}
                      </span>
                      {/* Physical product only: show stock count */}
                      {!svc && !isStockTrackingDisabled(p) && (
                        <span className={[
                          'mt-0.5 text-xs',
                          p.stock_quantity <= 3 ? 'text-warning' : 'text-secondary'
                        ].join(' ')}>
                          {t('pos.stock', { qty: p.stock_quantity, unit: displayUnit(p.unit) })}
                          {inCart > 0 && ` · ${t('pos.inCart', { qty: inCart })}`}
                        </span>
                      )}
                      {/* Service: show unit and in-cart count */}
                      {svc && inCart > 0 && (
                        <span className="mt-0.5 text-xs text-secondary">
                          {t('pos.inCart', { qty: inCart })}
                          {displayUnit(p.unit) && ` ${displayUnit(p.unit)}`}
                        </span>
                      )}
                    </button>
                  )
                })}
              </div>
            )}
          </div>

          {/* ── Cart ──────────────────────────────────────────────────────── */}
          <div className="w-full md:w-80 shrink-0">
            <div className="rounded-lg border border-border bg-surface">
              {/* Cart header */}
              <div className="flex items-center justify-between border-b border-border px-4 py-3">
                <span className="text-sm font-semibold text-text">
                  {t(`businessTypes.posCartLabel.${effType}`)}
                  {cart.length > 0 && (
                    <span className="ml-2 rounded-full bg-primary px-2 py-0.5 text-xs font-medium text-white">
                      {cart.length}
                    </span>
                  )}
                </span>
                {cart.length > 0 && (
                  <button
                    type="button"
                    onClick={clearCart}
                    className="text-xs text-secondary hover:text-danger"
                  >
                    {t('pos.clearCart')}
                  </button>
                )}
              </div>

              {/* Optional customer pre-select (above cart items) */}
              <div className="border-b border-border px-4 py-3">
                <CustomerPicker
                  customers={customers}
                  selectedId={selectedCustomerId}
                  onSelect={(id, name) => { setSelectedCustomerId(id); setCustomCustomerName(name ?? '') }}
                  onCustomerCreated={c => { setSelectedCustomerId(c.id); setCustomCustomerName(c.name) }}
                  label={t('pos.customer')}
                  optional
                />
              </div>

              {/* Cart items */}
              {cart.length === 0 ? (
                <div className="px-4 py-8 text-center">
                  <ShoppingCart className="mx-auto mb-2 h-8 w-8 text-muted" aria-hidden="true" />
                  <p className="text-sm text-secondary">
                    {isService ? t('pos.cartEmptyService') : t('pos.cartEmpty')}
                  </p>
                </div>
              ) : (
                <ul className="divide-y divide-border">
                  {cart.map(item => (
                    <li key={item.product.id} className="flex items-center gap-2 px-4 py-3">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-text">{item.product.name}</p>
                        <div className="flex items-center gap-1.5">
                          <p className="text-xs text-secondary">{fmtPrice(item.overridePrice ?? item.product.selling_price)}</p>
                          {item.overridePrice != null && item.overridePrice !== item.product.selling_price && (
                            <span className="rounded-full bg-warning-soft px-1.5 py-0.5 text-[10px] font-semibold text-warning">
                              {t('pos.agreedBadge', 'agreed')}
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-1">
                        {/* Re-open price popover for service items */}
                        {isServiceItem(item.product) && (
                          <button
                            type="button"
                            onClick={() => { setOverrideProduct(item.product); setOverrideInput(String(item.overridePrice ?? item.product.selling_price)) }}
                            aria-label={t('pos.editPrice', 'Edit agreed price')}
                            className="rounded p-1 text-secondary hover:bg-background hover:text-primary"
                          >
                            <Pencil className="h-3 w-3" aria-hidden="true" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => decreaseQty(item.product.id)}
                          aria-label={t('pos.decrease')}
                          className="rounded p-1 text-secondary hover:bg-background hover:text-text"
                        >
                          <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <input
                          type="text"
                          inputMode="numeric"
                          value={item.quantity}
                          onChange={e => setQty(item.product.id, e.target.value)}
                          className="w-10 rounded border border-border bg-background text-center text-base font-medium text-text focus:border-primary focus:outline-none"
                          aria-label={t('pos.quantity')}
                        />
                        <button
                          type="button"
                          onClick={() => addToCart(item.product.id)}
                          disabled={!isServiceItem(item.product) && !isUnlimitedStock(item.product) && item.quantity >= item.product.stock_quantity}
                          aria-label={t('pos.increase')}
                          className="rounded p-1 text-secondary hover:bg-background hover:text-text disabled:opacity-40"
                        >
                          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                      <p className="w-20 text-right text-sm text-figures font-medium">
                        {fmtPrice((item.overridePrice ?? item.product.selling_price) * item.quantity)}
                      </p>
                      <button
                        type="button"
                        onClick={() => removeFromCart(item.product.id)}
                        aria-label={t('pos.remove', { name: item.product.name })}
                        className="ml-1 rounded p-1 text-secondary hover:bg-danger-soft hover:text-danger"
                      >
                        <X className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}

              {/* Totals + checkout */}
              <div className="border-t border-border px-4 py-3">
                <div className="flex items-center justify-between text-sm">
                  <span className="text-secondary">{t('pos.subtotal')}</span>
                  <span className="text-figures font-semibold">{fmtPrice(subtotal)}</span>
                </div>
                <Button
                  fullWidth
                  size="lg"
                  className="mt-3"
                  disabled={cart.length === 0}
                  onClick={openCheckout}
                >
                  {t('pos.checkout')}
                </Button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* ── Price-override popover ─────────────────────────────────────────── */}
      {overrideProduct && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center sm:items-center"
          onClick={() => { setOverrideProduct(null) }}
        >
          <div
            className="w-full max-w-sm rounded-t-2xl sm:rounded-2xl border border-border bg-surface shadow-layer overflow-hidden"
            onClick={e => e.stopPropagation()}
          >
            {/* Header strip */}
            <div className="px-5 pt-5 pb-4 border-b border-border">
              <p className="text-sm font-semibold text-text truncate">{overrideProduct.name}</p>
              {overrideProduct.selling_price > 0 ? (
                <p className="mt-0.5 text-xs text-secondary">
                  {t('pos.cataloguePrice')}: <span className="font-medium text-text">
                    {fmtPrice(overrideProduct.selling_price)}
                    {displayUnit(overrideProduct.unit) && <span className="text-muted"> /{displayUnit(overrideProduct.unit)}</span>}
                  </span>
                </p>
              ) : (
                <p className="mt-0.5 text-xs text-secondary">{t('pos.priceAtAgreement')}</p>
              )}
            </div>

            {/* Body */}
            <div className="px-5 py-4 space-y-4">
              <div>
                <p className="mb-2 text-xs font-medium text-secondary">
                  {overrideProduct.selling_price > 0
                    ? t('pos.agreedPriceOptional', 'Override price (optional)')
                    : t('pos.agreedPrice')}
                </p>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm font-medium text-secondary pointer-events-none">
                    ETB
                  </span>
                  <input
                    ref={overrideRef}
                    type="text"
                    inputMode="decimal"
                    value={overrideInput}
                    onChange={e => setOverrideInput(e.target.value.replace(/[^0-9.]/g, ''))}
                    onKeyDown={e => { if (e.key === 'Enter') confirmOverride(false) }}
                    placeholder={overrideProduct.selling_price > 0 ? String(overrideProduct.selling_price) : '0.00'}
                    className="w-full rounded-xl border border-border bg-background pl-12 pr-4 py-3 text-xl font-semibold text-text focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
                  />
                </div>
              </div>

              <div className="flex gap-2">
                {overrideProduct.selling_price > 0 && (
                  <Button variant="secondary" fullWidth onClick={() => confirmOverride(true)}>
                    {t('pos.useCataloguePrice')}
                  </Button>
                )}
                <Button fullWidth onClick={() => confirmOverride(false)}>
                  {parseFloat(overrideInput) > 0 ? t('pos.addAgreed') : t('pos.addAtPrice')}
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── Checkout dialog ────────────────────────────────────────────────── */}
      <Dialog
        open={checkoutOpen}
        onOpenChange={open => { if (!open && !submitting) { setCheckoutOpen(false); setReceipt(null) } }}
        title={receipt ? t('pos.checkoutResult.success') : t('pos.checkout')}
        closeLabel={receipt ? t('common.close') : t('common.cancel')}
        footer={
          receipt ? (
            <Button fullWidth onClick={() => { setCheckoutOpen(false); setReceipt(null) }}>
              {t('pos.newSale')}
            </Button>
          ) : (
            <>
              <Button variant="ghost" onClick={() => setCheckoutOpen(false)} disabled={submitting}>
                {t('common.cancel')}
              </Button>
              <Button loading={submitting} onClick={() => void handleCheckout()}>
                {t('pos.confirmSale')}
              </Button>
            </>
          )
        }
      >
        {receipt ? (
          <ReceiptSheet receipt={receipt} />
        ) : (
          <div className="flex flex-col gap-4">
            {/* Order summary */}
            <div className="rounded-lg border border-border bg-background p-3">
            <p className="mb-2 text-xs font-medium uppercase tracking-wide text-secondary">
              {t('pos.orderSummary')}
            </p>
            {cart.map(item => (
              <div key={item.product.id} className="flex justify-between py-1 text-sm">
                <span className="text-text">{item.product.name} × {item.quantity}</span>
                <span className="text-figures">{fmtPrice(item.product.selling_price * item.quantity)}</span>
              </div>
            ))}
            <div className="mt-2 flex justify-between border-t border-border pt-2 text-sm font-semibold">
              <span>{t('pos.total')}</span>
              <span className="text-figures">{fmtPrice(subtotal)}</span>
            </div>
          </div>

          {/* Payment method chips — every business type, including service
              providers. Cash marks the sale paid via complete_sale(); non-cash
              methods create a pending (unpaid) sale settled later from Sales. */}
          <div>
            <p className="mb-1.5 text-sm font-medium text-text">{t('pos.paymentMethod')}</p>
            <div className="flex flex-wrap gap-2">
              {([
                { value: 'cash',          label: t('pos.payment.cash') },
                { value: 'telebirr',      label: t('pos.payment.telebirr') },
                { value: 'bank_transfer', label: t('pos.payment.bank_transfer') },
              ] as { value: PaymentMethod; label: string }[]).map(opt => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setPaymentMethod(opt.value)}
                  className={[
                    'rounded-xl border px-3 py-1.5 text-sm font-medium transition-all',
                    paymentMethod === opt.value
                      ? 'border-primary bg-primary text-white'
                      : 'border-border bg-background text-secondary hover:border-primary/40 hover:text-text',
                  ].join(' ')}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            {paymentMethod !== 'cash' && (
              <p className="mt-1.5 text-xs text-secondary">{t('pos.nonCashHint')}</p>
            )}
          </div>

          {/* Customer / client — always visible for service businesses;
               optional extras stay collapsed for product businesses */}
          {isService ? (
            <div className="space-y-2">
              <CustomerPicker
                customers={customers}
                selectedId={selectedCustomerId}
                onSelect={(id, name) => { setSelectedCustomerId(id); setCustomCustomerName(name ?? '') }}
                onCustomerCreated={c => { /* customers list will update on next render via useCustomers */ void c }}
                label={t(`businessTypes.customersLabel.${profile?.type ?? 'retail'}`)}
                optional
              />
              <Input
                label={t('pos.notes')}
                value={notes}
                onChange={e => setNotes(e.target.value)}
                placeholder={t('pos.notesPlaceholder')}
              />
            </div>
          ) : (
            <div className="space-y-3">
              {/* More options: customer + notes — collapsed by default */}
              {!showMoreOptions ? (
                <button
                  type="button"
                  onClick={() => setShowMoreOptions(true)}
                  className="flex items-center gap-1.5 text-sm text-secondary hover:text-primary transition-colors"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  {t('pos.moreOptions', 'Add customer / note')}
                </button>
              ) : (
                <div className="space-y-2 rounded-xl border border-border bg-background p-3">
                  <CustomerPicker
                    customers={customers}
                    selectedId={selectedCustomerId}
                    onSelect={(id, name) => { setSelectedCustomerId(id); setCustomCustomerName(name ?? '') }}
                    onCustomerCreated={c => { void c }}
                    label={t('pos.customer')}
                    optional
                  />
                  <Input
                    label={t('pos.notes')}
                    value={notes}
                    onChange={e => setNotes(e.target.value)}
                    placeholder={t('pos.notesPlaceholder')}
                  />
                </div>
              )}
            </div>
          )}
          </div>
        )}
      </Dialog>
    </>
  )
}
