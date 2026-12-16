/**
 * Stock page — Phase 7 simplified navigation.
 *
 * A practical product list showing stock status at a glance.
 * All advanced features (CRUD, adjustments, purchase, inventory history)
 * are accessible via action buttons — nothing is removed.
 */
import { useState, useEffect } from 'react'
import { AlertTriangle, ClipboardList, Copy, FileSpreadsheet, History, PackageX, Pencil, Plus, ArrowLeftRight, Trash2, Truck } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { useDebounce } from '../lib/useDebounce'
import { useTranslation } from 'react-i18next'

import { Button } from '../design-system/Button'
import { Dialog } from '../design-system/Dialog'
import { EmptyState } from '../design-system/EmptyState'
import { Input } from '../design-system/Input'
import { MoneyInput } from '../design-system/MoneyInput'
import { Skeleton } from '../design-system/LoadingState'
import { useNotification } from '../design-system/Notification'
import { Select } from '../design-system/Select'
import { useAuth } from '../modules/auth/AuthContext'
import { adjustStock } from '../modules/retail/inventoryApi'
import { receivePurchase } from '../modules/purchases/api'
import { enqueueStockAdjust, enqueuePurchase } from '../lib/offlineQueue'
import { useSyncContext } from '../context/SyncContext'
import { createProduct, updateProduct, deleteProduct } from '../modules/retail/api'
import { friendlyError } from '../lib/errorMessage'
import { ProductForm } from '../modules/retail/ProductForm'
import { ProductImport } from '../modules/retail/ProductImport'
import { MANUAL_MOVEMENT_TYPES as _MANUAL_MOVEMENT_TYPES } from '../modules/retail/inventoryTypes'
import { ProductImage } from '../components/ProductImage'
import { useProducts } from '../modules/retail/useProducts'
import { useSuppliers } from '../modules/suppliers/useSuppliers'
import { getBusinessConfig, getEffectiveType } from '../modules/auth/businessConfig'
import { isStockTrackingDisabled, isServiceItem, SERVICE_STOCK_SENTINEL } from '../modules/retail/types'
import { getSubtypeConfig } from '../modules/auth/serviceSubtypes'
import type { Product, ProductInput } from '../modules/retail/types'
import type { MovementType } from '../modules/retail/inventoryTypes'

function fmtPrice(n: number) {
  return `ETB ${n.toLocaleString('en-ET', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

function fmtQty(n: number) {
  return n % 1 === 0 ? n.toFixed(0) : n.toFixed(2)
}

function stockStatus(p: Product): 'out' | 'low' | 'ok' | 'untracked' {
  if (isStockTrackingDisabled(p)) return 'untracked'
  if (p.stock_quantity === 0) return 'out'
  if (p.low_stock_threshold && p.low_stock_threshold > 0 && p.stock_quantity <= p.low_stock_threshold) return 'low'
  return 'ok'
}

function StockIndicator({ status, qty, unit }: { status: 'out' | 'low' | 'ok' | 'untracked'; qty: number; unit: string }) {
  const { t } = useTranslation()
  if (status === 'untracked') return (
    <span className="text-xs text-muted">{t('stock.noTracking')}</span>
  )
  if (status === 'out') return (
    <span className="flex items-center gap-1 text-xs font-semibold text-danger">
      <PackageX className="h-3.5 w-3.5" aria-hidden="true" />
      {t('inventory.alerts.outOfStock')}
    </span>
  )
  if (status === 'low') return (
    <span className="flex items-center gap-1 text-xs font-semibold text-warning">
      <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
      {fmtQty(qty)} {unit}
    </span>
  )
  return (
    <span className="text-xs text-figures font-medium text-text">
      {fmtQty(qty)} {unit}
    </span>
  )
}

export function StockPage() {
  const { t }    = useTranslation()
  const navigate = useNavigate()
  const { user, profile, activeBusiness } = useAuth()
  const effType    = getEffectiveType(profile?.type, profile?.subtype)
  const bizConfig = getBusinessConfig(effType)
  const bizType   = effType
  const { isOnline, refreshCount } = useSyncContext()
  const { products, status, errorMessage, reload } = useProducts()
  const { suppliers } = useSuppliers()
  const { notify } = useNotification()

  const [search,      setSearch]      = useState('')
  const debouncedSearch = useDebounce(search, 150)
  const [statusFilter, setStatusFilter] = useState<'all' | 'low' | 'out'>('all')

  // Add product dialog
  const [addOpen,     setAddOpen]     = useState(false)
  const [addSubmit,   setAddSubmit]   = useState(false)
  // Allow any business to add either a product or a service
  const [addAsService, setAddAsService] = useState(bizConfig.isServiceBased)

  // Import dialog
  const [importOpen,  setImportOpen]  = useState(false)

  // Drag-to-reorder
  // Drag state removed — using up/down arrow buttons instead

  // Edit product dialog
  const [editProduct,  setEditProduct]  = useState<Product | null>(null)
  const [editSubmit,   setEditSubmit]   = useState(false)

  // Delete product dialog
  const [deleteProductState, setDeleteProductState] = useState<Product | null>(null)
  const [deleteSubmit, setDeleteSubmit] = useState(false)

  // Adjust stock dialog
  const [adjProduct,  setAdjProduct]  = useState<Product | null>(null)
  const [adjType,     setAdjType]     = useState<MovementType>('purchase')
  const [adjQty,      setAdjQty]      = useState('')
  const [adjReason,   setAdjReason]   = useState('')
  const [adjSubmit,   setAdjSubmit]   = useState(false)
  const [adjError,    setAdjError]    = useState('')

  // Quick restock dialog
  const [rstProduct,  setRstProduct]  = useState<Product | null>(null)
  const [rstSupplier, setRstSupplier] = useState('')
  const [rstQty,      setRstQty]      = useState('')
  const [rstCost,     setRstCost]     = useState('')
  const [rstSubmit,   setRstSubmit]   = useState(false)
  const [rstKey]      = useState(() => crypto.randomUUID())

  // Move menu: which product's move menu is open
  const [moveMenuId, setMoveMenuId] = useState<string | null>(null)

  // Close move menu on outside click
  useEffect(() => {
    if (!moveMenuId) return
    function handler() { setMoveMenuId(null) }
    document.addEventListener('click', handler)
    return () => document.removeEventListener('click', handler)
  }, [moveMenuId])

  // Bulk selection state
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [bulkMode,    setBulkMode]    = useState(false)

  // Bulk restock state
  const [bulkRestockOpen, setBulkRestockOpen] = useState(false)
  const [bulkRestockQty,  setBulkRestockQty]  = useState('10')
  const [bulkRestockChecked, setBulkRestockChecked] = useState<Set<string>>(new Set())
  const [bulkRestockOverrides, setBulkRestockOverrides] = useState<Record<string, string>>({})
  const [bulkRestockSubmitting, setBulkRestockSubmitting] = useState(false)

  // Bulk price adjust state
  const [bulkPriceOpen,       setBulkPriceOpen]       = useState(false)
  const [bulkPriceMode,       setBulkPriceMode]       = useState<'add' | 'subtract' | 'set' | 'percent_increase' | 'percent_decrease'>('add')
  const [bulkPriceAmount,     setBulkPriceAmount]     = useState('')
  const [bulkPriceSubmitting, setBulkPriceSubmitting] = useState(false)

  // Bulk low-stock threshold state
  const [bulkAlertOpen,       setBulkAlertOpen]       = useState(false)
  const [bulkAlertAmount,     setBulkAlertAmount]     = useState('')
  const [bulkAlertSubmitting, setBulkAlertSubmitting] = useState(false)

  const filtered = products.filter(p => {
    const q = debouncedSearch.trim().toLowerCase()
    if (q && !p.name.toLowerCase().includes(q) && !(p.sku?.toLowerCase().includes(q))) return false
    if (statusFilter === 'out' && (p.stock_quantity !== 0 || isStockTrackingDisabled(p))) return false
    if (statusFilter === 'low') {
      const st = stockStatus(p)
      if (st !== 'low' && st !== 'out') return false
    }    return true
  // User-added (price > 0) on top, presets (price = 0, not yet configured) at bottom
  }).sort((a, b) => {
    const aPreset = a.selling_price <= 0 ? 1 : 0
    const bPreset = b.selling_price <= 0 ? 1 : 0
    if (aPreset !== bPreset) return aPreset - bPreset
    return a.sort_order - b.sort_order
  })

  const lowCount = products.filter(p => stockStatus(p) === 'low').length
  const outCount = products.filter(p => stockStatus(p) === 'out').length
  async function handleAdd(input: ProductInput) {
    if (!user) return
    setAddSubmit(true)
    const { error } = await createProduct(input, user.id, activeBusiness?.id)
    setAddSubmit(false)
    if (error) { notify({ tone: 'danger', title: t('notification.error.title'), description: friendlyError(error) }); return }
    notify({ tone: 'success', title: t('products.notifications.added') })
    setAddOpen(false)
    await reload()
  }

  async function handleEdit(input: ProductInput) {
    if (!user || !editProduct) return
    setEditSubmit(true)
    const { error } = await updateProduct(editProduct.id, input, user.id)
    setEditSubmit(false)
    if (error) { notify({ tone: 'danger', title: t('notification.error.title'), description: friendlyError(error) }); return }
    notify({ tone: 'success', title: t('products.notifications.updated') })
    setEditProduct(null)
    await reload()
  }

  async function handleConvert(p: Product) {
    if (!user) return
    const converting_to_service = !svcCheck(p)
    const patch: Partial<ProductInput> = {
      is_service:          converting_to_service,
      stock_quantity:      converting_to_service ? SERVICE_STOCK_SENTINEL : 0,
      low_stock_threshold: converting_to_service ? null : p.low_stock_threshold,
    }
    const { error } = await updateProduct(p.id, patch, user.id)
    if (error) {
      notify({ tone: 'danger', title: t('notification.error.title'), description: friendlyError(error) })
      return
    }
    notify({
      tone: 'success',
      title: converting_to_service
        ? t('stock.convertedToService', { name: p.name })
        : t('stock.convertedToProduct', { name: p.name }),
    })
    await reload()
  }

  // Display helper: treat item as service if its own flag says so,
  // OR if the business only does services (pure service business has
  // no physical products to track). Used ONLY for UI display decisions,
  // never for determining what to save to the database.
  function svcCheck(p: Product): boolean {
    return isServiceItem(p) || bizConfig.isServiceBased
  }

  async function handleDelete() {
    if (!user || !deleteProductState) return
    setDeleteSubmit(true)
    const { error } = await deleteProduct(deleteProductState.id, user.id)
    setDeleteSubmit(false)
    if (error) { notify({ tone: 'danger', title: t('notification.error.title'), description: friendlyError(error) }); return }
    notify({ tone: 'success', title: t('products.notifications.deleted') })
    setDeleteProductState(null)
    await reload()
  }

  async function handleAdjust() {
    if (!user || !adjProduct) return
    const n = parseFloat(adjQty)
    if (isNaN(n) || n < 0) { setAdjError(t('inventory.adjust.invalidQty')); return }

    let change: number
    if (adjReason === 'stockcount') {
      // Absolute count — compute delta from current stock
      change = n - adjProduct.stock_quantity
    } else {
      // All other reasons remove stock
      if (n <= 0) { setAdjError(t('inventory.adjust.invalidQty')); return }
      change = -Math.abs(n)
    }

    if (adjProduct.stock_quantity + change < 0) {
      setAdjError(t('inventory.adjust.negativeStock', { available: fmtQty(adjProduct.stock_quantity) }))
      return
    }
    setAdjSubmit(true)

    const payload = {
      owner_id:        user.id,
      product_id:      adjProduct.id,
      movement_type:   adjType,
      quantity_change: change,
      reason:          adjReason.trim() || null,
    }

    if (!isOnline) {
      await enqueueStockAdjust(payload)
      await refreshCount()
      setAdjSubmit(false)
      notify({ tone: 'warning', title: t('sync.savedOffline'), description: t('sync.savedOfflineDesc') })
      setAdjProduct(null)
      return
    }

    const { error } = await adjustStock(payload)
    setAdjSubmit(false)

    if (error) {
      if (!navigator.onLine || error.message.toLowerCase().includes('fetch') || error.message.toLowerCase().includes('network')) {
        await enqueueStockAdjust(payload)
        await refreshCount()
        notify({ tone: 'warning', title: t('sync.savedOffline'), description: t('sync.savedOfflineDesc') })
        setAdjProduct(null)
        return
      }
      notify({ tone: 'danger', title: t('notification.error.title'), description: friendlyError(error) })
      return
    }
    notify({ tone: 'success', title: t('inventory.adjust.success') })
    setAdjProduct(null)
    await reload()
  }

  async function handleRestock() {
    if (!user || !rstProduct) return
    const qty  = parseFloat(rstQty)
    const cost = parseFloat(rstCost)
    if (isNaN(qty) || qty <= 0)  { notify({ tone: 'danger', title: t('inventory.adjust.invalidQty') }); return }
    if (isNaN(cost) || cost < 0) { notify({ tone: 'danger', title: t('purchases.form.errors.invalidCost') }); return }
    setRstSubmit(true)

    const payload = {
      owner_id:        user.id,
      business_id:     activeBusiness?.id,
      supplier_id:     rstSupplier || null,
      purchase_date:   (d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`)(new Date()),
      notes:           t('inventory.restock.defaultNote', { name: rstProduct.name }),
      idempotency_key: rstKey,
      items:           [{ product_id: rstProduct.id, quantity: qty, unit_cost: cost }],
    }

    if (!isOnline) {
      await enqueuePurchase(payload)
      await refreshCount()
      setRstSubmit(false)
      notify({ tone: 'warning', title: t('sync.savedOffline'), description: t('sync.savedOfflineDesc') })
      setRstProduct(null)
      return
    }

    const { error } = await receivePurchase(payload)
    setRstSubmit(false)

    if (error) {
      if (!navigator.onLine || error.message.toLowerCase().includes('fetch') || error.message.toLowerCase().includes('network')) {
        await enqueuePurchase(payload)
        await refreshCount()
        notify({ tone: 'warning', title: t('sync.savedOffline'), description: t('sync.savedOfflineDesc') })
        setRstProduct(null)
        return
      }
      notify({ tone: 'danger', title: t('notification.error.title'), description: friendlyError(error) })
      return
    }
    notify({ tone: 'success', title: t('inventory.restock.success') })
    setRstProduct(null)
    await reload()
  }

  async function handleBulkDelete() {
    if (!user || selectedIds.size === 0) return
    for (const id of selectedIds) {
      await deleteProduct(id, user.id)
    }
    notify({ tone: 'success', title: t('products.notifications.deleted') })
    setSelectedIds(new Set())
    setBulkMode(false)
    await reload()
  }

  async function handleBulkDuplicate() {
    if (!user || selectedIds.size === 0) return
    const toDuplicate = products.filter(p => selectedIds.has(p.id))
    for (const p of toDuplicate) {
      const input: ProductInput = {
        name: t('stock.copyOf', { name: p.name }),
        sku:                  null,
        selling_price:        p.selling_price,
        cost_price:           p.cost_price,
        stock_quantity:       p.stock_quantity,
        unit:                 p.unit,
        low_stock_threshold:  p.low_stock_threshold,
        image_url:            p.image_url,
        barcode:              null,
        expiry_date:          p.expiry_date,
        expiry_warning_days:  p.expiry_warning_days,
      }
      await createProduct(input, user.id, activeBusiness?.id)
    }
    notify({ tone: 'success', title: t('products.notifications.added') })
    setSelectedIds(new Set())
    setBulkMode(false)
    await reload()
  }

  async function handleBulkPriceApply() {
    if (!user || selectedIds.size === 0) return
    const amount = parseFloat(bulkPriceAmount)
    if (isNaN(amount) || amount < 0) {
      notify({ tone: 'danger', title: t('products.form.errors.invalidPrice') })
      return
    }
    setBulkPriceSubmitting(true)
    let failed = 0
    for (const id of selectedIds) {
      const product = products.find(p => p.id === id)
      if (!product) continue
      let newPrice: number
      if (bulkPriceMode === 'add')               newPrice = product.selling_price + amount
      else if (bulkPriceMode === 'subtract')     newPrice = Math.max(0, product.selling_price - amount)
      else if (bulkPriceMode === 'percent_increase') newPrice = Math.round(product.selling_price * (1 + amount / 100))
      else if (bulkPriceMode === 'percent_decrease') newPrice = Math.max(0, Math.round(product.selling_price * (1 - amount / 100)))
      else                                       newPrice = amount
      const { error } = await updateProduct(id, { selling_price: newPrice }, user.id)
      if (error) failed++
    }
    setBulkPriceSubmitting(false)
    if (failed > 0) {
      notify({ tone: 'danger', title: t('notification.error.title'), description: `${failed} product(s) failed.` })
    } else {
      notify({ tone: 'success', title: t('products.notifications.updated') })
    }
    setBulkPriceOpen(false)
    setBulkPriceAmount('')
    await reload()
  }

  async function handleBulkAlertApply() {
    if (!user || selectedIds.size === 0) return
    const threshold = parseFloat(bulkAlertAmount)
    if (isNaN(threshold) || threshold < 0) {
      notify({ tone: 'danger', title: t('products.form.errors.invalidQty') })
      return
    }
    setBulkAlertSubmitting(true)
    let failed = 0
    for (const id of selectedIds) {
      const { error } = await updateProduct(id, { low_stock_threshold: threshold === 0 ? null : threshold }, user.id)
      if (error) failed++
    }
    setBulkAlertSubmitting(false)
    if (failed > 0) {
      notify({ tone: 'danger', title: t('notification.error.title'), description: `${failed} product(s) failed.` })
    } else {
      notify({ tone: 'success', title: t('products.notifications.updated') })
    }
    setBulkAlertOpen(false)
    setBulkAlertAmount('')
    await reload()
  }

  async function handleBulkRestockConfirm() {
    if (!user || bulkRestockChecked.size === 0) return
    setBulkRestockSubmitting(true)
    let failed = 0
    for (const productId of bulkRestockChecked) {
      const qtyStr = bulkRestockOverrides[productId] ?? bulkRestockQty
      const qty = parseFloat(qtyStr)
      if (isNaN(qty) || qty <= 0) { failed++; continue }
      const { error } = await adjustStock({
        owner_id:        user.id,
        product_id:      productId,
        movement_type:   'purchase',
        quantity_change: qty,
        reason:          'Bulk restock',
      })
      if (error) failed++
    }
    setBulkRestockSubmitting(false)
    if (failed > 0) {
      notify({ tone: 'danger', title: t('notification.error.title'), description: `${failed} product(s) failed to update.` })
    } else {
      notify({ tone: 'success', title: t('inventory.adjust.success') })
    }
    setBulkRestockOpen(false)
    setBulkRestockChecked(new Set())
    setBulkRestockOverrides({})
    setBulkRestockQty('10')
    await reload()
  }

  // ── Reseed preset services ─────────────────────────────────────────────────
  // Adds any preset services that don't already exist by name.
  // Safe to run on existing businesses — never deletes or overwrites.
  const [reseedSubmitting, setReseedSubmitting] = useState(false)

  async function handleReseedPresets() {
    if (!user || !activeBusiness) return
    const subtypeConf = profile?.subtype ? getSubtypeConfig(profile.subtype as Parameters<typeof getSubtypeConfig>[0]) : null
    if (!subtypeConf) return
    setReseedSubmitting(true)
    const existingNames = new Set(products.map(p => p.name.toLowerCase()))
    const toAdd = subtypeConf.starterProducts.filter(
      p => !existingNames.has(p.name.toLowerCase())
    )
    if (toAdd.length > 0) {
      await Promise.allSettled(
        toAdd.map(p =>
          createProduct({
            name:                p.name,
            sku:                 null,
            selling_price:       p.defaultPrice,
            cost_price:          p.costPrice != null ? p.costPrice : null,
            stock_quantity:      bizConfig.isServiceBased ? SERVICE_STOCK_SENTINEL : 0,
            unit:                p.unit,
            low_stock_threshold: null,
            image_url:           null,
            barcode:             null,
            is_service:          bizConfig.isServiceBased,
          }, user.id, activeBusiness.id)
        )
      )
      notify({ tone: 'success', title: t('stock.reseedDone', { count: toAdd.length }) })
      await reload()
    } else {
      notify({ tone: 'success', title: t('stock.reseedUpToDate') })
    }
    setReseedSubmitting(false)
  }

  const supplierOptions = [
    { value: '', label: t('purchases.form.noSupplier') },
    ...suppliers.map(s => ({ value: s.id, label: s.name })),
  ]

  if (status === 'loading') {
    return (
      <div className="py-6 md:py-10 space-y-3">
        <Skeleton className="h-8 w-40" />
        {[...Array(6)].map((_, i) => <Skeleton key={i} className="h-16 w-full rounded-lg" />)}
      </div>
    )
  }

  if (status === 'error') {
    return (
      <div className="py-4 md:py-8">
        <EmptyState icon={AlertTriangle} title={t('notification.error.title')} description={errorMessage}
          action={<Button variant="secondary" onClick={() => void reload()}>{t('products.retry')}</Button>} />
      </div>
    )
  }

  return (
    <>
      <div className="py-6 md:py-10 space-y-4">

        {/* Header — primary CTA only */}
        <div className="page-header">
          <div className="page-header-title">
            <h1 className="heading text-2xl md:text-3xl">{t(`businessTypes.stockPageTitle.${bizType}`)}</h1>
            <p className="mt-1 text-sm text-secondary">
              {products.length === 0
                ? t(`businessTypes.stockEmptyDesc.${bizType}`)
                : `${products.length} ${t(`businessTypes.stockLabel.${bizType}`)}`}
            </p>
          </div>
          <div className="page-header-actions">
            <Button size="sm" leadingIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
              onClick={() => { setAddAsService(bizConfig.isServiceBased); setAddOpen(true) }}>
              {bizConfig.isServiceBased ? t('stock.addService') : t('products.addProduct')}
            </Button>
          </div>
        </div>

        {/* Alert strip — only for non-service businesses */}
        {!bizConfig.isServiceBased && (lowCount > 0 || outCount > 0) && (
          <div className="flex flex-wrap gap-2">
            {outCount > 0 && (
              <button
                type="button"
                onClick={() => setStatusFilter(f => f === 'out' ? 'all' : 'out')}
                className={`flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium transition-colors ${statusFilter === 'out' ? 'bg-danger text-white' : 'bg-danger-soft text-danger hover:bg-danger/20'}`}
              >
                <PackageX className="h-3.5 w-3.5" aria-hidden="true" />
                {outCount} {t('inventory.alerts.outOfStock')}
              </button>
            )}
            {lowCount > 0 && (
              <button
                type="button"
                onClick={() => setStatusFilter(f => f === 'low' ? 'all' : 'low')}
                className={`flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium transition-colors ${statusFilter === 'low' ? 'bg-warning text-white' : 'bg-warning-soft text-warning hover:bg-warning/20'}`}
              >
                <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                {lowCount} {t('inventory.alerts.lowStock')}
              </button>
            )}
            {statusFilter !== 'all' && (
              <button type="button" onClick={() => setStatusFilter('all')}
                className="text-xs text-secondary hover:text-text underline">
                {t('stock.showAll')}
              </button>
            )}
          </div>
        )}

        {/* Search */}
        {products.length > 0 && (
          <Input placeholder={t('stock.search')} value={search} onChange={e => setSearch(e.target.value)}
            aria-label={t('stock.search')} />
        )}

        {/* Toolbar — secondary actions + selection toggle */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Import / presets */}
          {!bizConfig.isServiceBased && (
            <Button size="sm" variant="secondary"
              leadingIcon={<FileSpreadsheet className="h-4 w-4" aria-hidden="true" />}
              onClick={() => setImportOpen(true)}>
              {t('products.import.button')}
            </Button>
          )}
          {bizConfig.isServiceBased && profile?.subtype && getSubtypeConfig(profile.subtype as Parameters<typeof getSubtypeConfig>[0]) && (
            <Button size="sm" variant="secondary"
              loading={reseedSubmitting}
              onClick={() => void handleReseedPresets()}>
              {t('stock.loadPresets')}
            </Button>
          )}
          {/* Bulk Restock */}
          {!bizConfig.isServiceBased && products.filter(p => !isServiceItem(p)).length > 0 && (
            <Button size="sm" variant="secondary"
              leadingIcon={<ClipboardList className="h-4 w-4" aria-hidden="true" />}
              onClick={() => {
                setBulkRestockChecked(new Set())
                setBulkRestockOverrides({})
                setBulkRestockQty('10')
                setBulkRestockOpen(true)
              }}>
              {t('stock.bulkRestock', 'Bulk Restock')}
            </Button>
          )}
          {/* Select toggle — separated by a divider when other buttons are present */}
          {products.length > 0 && (
            <>
              {(!bizConfig.isServiceBased) && (
                <span className="hidden h-4 w-px bg-border sm:block" aria-hidden="true" />
              )}
              <Button size="sm" variant="secondary"
                onClick={() => { setBulkMode(v => !v); setSelectedIds(new Set()) }}>
                {bulkMode ? t('common.cancel') : t('stock.select')}
              </Button>
            </>
          )}
        </div>

        {/* Related pages — clearly separated navigation links */}
        {!bizConfig.isServiceBased && (
          <div className="flex flex-wrap items-center gap-x-1 gap-y-1">
            <span className="mr-1 text-xs font-medium text-muted uppercase tracking-wide">{t('stock.related', 'Related')}:</span>
            <button type="button" onClick={() => navigate('/app/purchases')}
              className="flex items-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-1.5 text-xs font-medium text-text transition-colors hover:bg-background hover:border-primary/50 hover:text-primary">
              <ClipboardList className="h-3.5 w-3.5" aria-hidden="true" />
              {t('stock.viewPurchases')}
            </button>
            <button type="button" onClick={() => navigate('/app/suppliers')}
              className="flex items-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-1.5 text-xs font-medium text-text transition-colors hover:bg-background hover:border-primary/50 hover:text-primary">
              <Truck className="h-3.5 w-3.5" aria-hidden="true" />
              {t('nav.suppliers')}
            </button>
            <button type="button" onClick={() => navigate('/app/inventory')}
              className="flex items-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-1.5 text-xs font-medium text-text transition-colors hover:bg-background hover:border-primary/50 hover:text-primary">
              <History className="h-3.5 w-3.5" aria-hidden="true" />
              {t('stock.viewHistory')}
            </button>
          </div>
        )}

        {/* Product / service list */}
        {products.length === 0 ? (
          <EmptyState icon={AlertTriangle}
            title={bizConfig.isServiceBased ? t('stock.emptyServices') : t('products.empty.title')}
            description={t(`businessTypes.stockEmptyDesc.${bizType}`)}
            action={
              <Button leadingIcon={<Plus className="h-4 w-4" aria-hidden="true" />} onClick={() => { setAddAsService(bizConfig.isServiceBased); setAddOpen(true) }}>
                {bizConfig.isServiceBased ? t('stock.addService') : t('products.addProduct')}
              </Button>
            }
          />
        ) : filtered.length === 0 ? (
          <p className="text-center text-sm text-secondary py-8">{t('contacts.noResults')}</p>
        ) : (
          <div className="divide-y divide-border rounded-xl border border-border overflow-hidden">
            {/* Select all / deselect all bar */}
            {bulkMode && (
              <div className="flex flex-wrap items-center gap-3 bg-background px-4 py-2 text-sm">
                <button type="button"
                  onClick={() => setSelectedIds(
                    selectedIds.size === filtered.length
                      ? new Set()
                      : new Set(filtered.map(p => p.id))
                  )}
                  className="font-medium text-primary hover:underline">
                  {selectedIds.size === filtered.length ? t('stock.deselectAll') : t('stock.selectAll')}
                </button>
                {selectedIds.size > 0 && (
                  <span className="text-secondary">{selectedIds.size} {t('stock.selected')}</span>
                )}
                {/* Inline actions — visible immediately when items selected */}
                {selectedIds.size > 0 && (
                  <div className="mt-2 flex flex-wrap items-center gap-2 sm:mt-0 sm:ml-auto">
                    <Button size="sm" variant="secondary"
                      leadingIcon={<ArrowLeftRight className="h-3.5 w-3.5" />}
                      onClick={() => { setBulkPriceAmount(''); setBulkPriceMode('add'); setBulkPriceOpen(true) }}>
                      {t('stock.bulkPrice', 'Adjust Price')}
                    </Button>
                    <Button size="sm" variant="secondary"
                      leadingIcon={<AlertTriangle className="h-3.5 w-3.5" />}
                      onClick={() => { setBulkAlertAmount(''); setBulkAlertOpen(true) }}>
                      {t('stock.bulkAlert', 'Set Alert')}
                    </Button>
                    <Button size="sm" variant="secondary"
                      leadingIcon={<Copy className="h-3.5 w-3.5" aria-hidden="true" />}
                      onClick={() => void handleBulkDuplicate()}>
                      {t('stock.duplicate')}
                    </Button>
                    <Button size="sm" variant="danger"
                      leadingIcon={<Trash2 className="h-3.5 w-3.5" aria-hidden="true" />}
                      onClick={() => void handleBulkDelete()}>
                      {t('common.delete')}
                    </Button>
                  </div>
                )}
              </div>
            )}
            {filtered.map(p => {
              const svc = isServiceItem(p) || bizConfig.isServiceBased
              const st = svc ? 'ok' : stockStatus(p)
              return (
                <div
                  key={p.id}
                  className={[
                    'relative flex items-center gap-3 bg-surface px-4 py-3 transition-opacity',
                  ].join(' ')}
                >
                  {/* Move button — shown in both bulk and normal mode left side */}
                  {!bulkMode && (
                    <div className="relative shrink-0">
                      <button
                        type="button"
                        onClick={e => { e.stopPropagation(); setMoveMenuId(moveMenuId === p.id ? null : p.id) }}
                        className="rounded p-1.5 text-muted hover:bg-background hover:text-text"
                        aria-label={t('stock.reorder')}
                        title={t('stock.moveUpDown')}
                      >
                        {/* Move icon: two arrows stacked */}
                        <svg className="h-4 w-4" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M8 3 L5 6 M8 3 L11 6" />
                          <path d="M8 13 L5 10 M8 13 L11 10" />
                          <line x1="8" y1="3" x2="8" y2="13" strokeWidth="1" strokeDasharray="2 2" />
                        </svg>
                      </button>
                      {moveMenuId === p.id && (
                        <div
                          className="absolute left-0 top-full z-30 mt-1 w-32 overflow-hidden rounded-xl border border-border bg-surface shadow-lg"
                          onClick={e => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            disabled={filtered.indexOf(p) === 0}
                            onClick={async () => {
                              setMoveMenuId(null)
                              if (!user) return
                              const idx = filtered.indexOf(p)
                              if (idx <= 0) return
                              const prev = filtered[idx - 1]
                              await updateProduct(p.id,    { sort_order: prev.sort_order }, user.id)
                              await updateProduct(prev.id, { sort_order: p.sort_order },    user.id)
                              await reload()
                            }}
                            className="flex w-full items-center gap-2 px-3 py-2.5 text-sm text-text hover:bg-background disabled:opacity-30 disabled:cursor-not-allowed"
                          >
                            <svg className="h-3.5 w-3.5" viewBox="0 0 12 12" fill="currentColor"><path d="M6 2 L10 8 L2 8 Z"/></svg>
                            {t('stock.moveUp')}
                          </button>
                          <button
                            type="button"
                            disabled={filtered.indexOf(p) === filtered.length - 1}
                            onClick={async () => {
                              setMoveMenuId(null)
                              if (!user) return
                              const idx = filtered.indexOf(p)
                              if (idx >= filtered.length - 1) return
                              const next = filtered[idx + 1]
                              await updateProduct(p.id,    { sort_order: next.sort_order }, user.id)
                              await updateProduct(next.id, { sort_order: p.sort_order },    user.id)
                              await reload()
                            }}
                            className="flex w-full items-center gap-2 border-t border-border px-3 py-2.5 text-sm text-text hover:bg-background disabled:opacity-30 disabled:cursor-not-allowed"
                          >
                            <svg className="h-3.5 w-3.5" viewBox="0 0 12 12" fill="currentColor"><path d="M6 10 L2 4 L10 4 Z"/></svg>
                            {t('stock.moveDown')}
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                  {/* Bulk checkbox */}
                  {bulkMode && (
                    <input type="checkbox" checked={selectedIds.has(p.id)}
                      onChange={() => setSelectedIds(prev => {
                        const next = new Set(prev)
                        next.has(p.id) ? next.delete(p.id) : next.add(p.id)
                        return next
                      })}
                      className="h-4 w-4 rounded accent-primary"
                    />
                  )}

                  {/* Product image / initials thumbnail */}
                  {p.image_url ? (
                    <ProductImage
                      src={p.image_url}
                      alt={p.name}
                      className="h-9 w-9 shrink-0 rounded-lg object-cover border border-border"
                      fallback={
                        <div className="h-9 w-9 shrink-0 rounded-lg bg-primary/10 flex items-center justify-center">
                          <span className="text-xs font-semibold text-primary leading-none">
                            {p.name.split(' ').filter(Boolean).slice(0,2).map(w => w[0].toUpperCase()).join('')}
                          </span>
                        </div>
                      }
                    />
                  ) : (
                    <div className="h-9 w-9 shrink-0 rounded-lg bg-primary/10 flex items-center justify-center">
                      <span className="text-xs font-semibold text-primary leading-none">
                        {p.name.split(' ').filter(Boolean).slice(0,2).map(w => w[0].toUpperCase()).join('')}
                      </span>
                    </div>
                  )}

                  <div className="min-w-0 flex-1">
                    <p className="font-medium text-text truncate">{p.name}</p>
                    <div className="mt-0.5 flex items-center gap-3">
                      {/* Service: show price only. Product: show stock + price + margin */}
                      {svc ? (
                        <span className="text-xs text-secondary">{fmtPrice(p.selling_price)}</span>
                      ) : (
                        <>
                          <StockIndicator status={st} qty={p.stock_quantity} unit={p.unit} />
                          <span className="text-xs text-secondary">{fmtPrice(p.selling_price)}</span>
                          {p.cost_price != null && p.cost_price > 0 && (() => {
                            const margin = Math.round(((p.selling_price - p.cost_price) / p.selling_price) * 100)
                            return (
                              <span className={`text-[10px] font-semibold rounded-md px-1.5 py-0.5 ${
                                margin >= 30 ? 'bg-success-soft text-success'
                                : margin >= 10 ? 'bg-warning-soft text-warning'
                                : 'bg-danger-soft text-danger'
                              }`}>
                                {margin}% margin
                              </span>
                            )
                          })()}
                        </>
                      )}
                    </div>
                  </div>

                  {/* Action buttons — service items */}
                  {!bulkMode && svc && (
                    <div className="flex shrink-0 items-center gap-1">
                      <button type="button"
                        onClick={() => void handleConvert(p)}
                        aria-label={t('stock.convertToProduct')}
                        title={t('stock.convertToProduct')}
                        className="rounded p-1.5 text-secondary hover:bg-background hover:text-primary">
                        <ArrowLeftRight className="h-4 w-4" aria-hidden="true" />
                      </button>
                      <button type="button"
                        onClick={() => setEditProduct(p)}
                        aria-label={t('products.actions.edit', { name: p.name })}
                        className="rounded p-1.5 text-secondary hover:bg-background hover:text-text">
                        <Pencil className="h-4 w-4" aria-hidden="true" />
                      </button>
                      <button type="button"
                        onClick={() => setDeleteProductState(p)}
                        aria-label={t('products.actions.delete', { name: p.name })}
                        className="rounded p-1.5 text-secondary hover:bg-danger-soft hover:text-danger">
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  )}

                  {/* Action buttons — physical product items */}
                  {!bulkMode && !svc && (
                    <div className="flex shrink-0 items-center gap-1">
                      {/* Quick restock — only for tracked items */}
                      {st !== 'untracked' && (
                      <button type="button"
                        onClick={() => {
                          setRstProduct(p)
                          setRstQty(String(Math.max(1, Math.ceil((p.low_stock_threshold ?? 0) * 2 - p.stock_quantity))))
                          setRstCost(p.cost_price != null ? String(p.cost_price) : '')
                          setRstSupplier('')
                        }}
                        aria-label={t('inventory.restock.button')}
                        title={t('inventory.restock.button')}
                        className="rounded p-1.5 text-secondary hover:bg-primary-soft hover:text-primary">
                        <ClipboardList className="h-4 w-4" aria-hidden="true" />
                      </button>
                      )}
                      <button type="button"
                        onClick={() => setEditProduct(p)}
                        aria-label={t('products.actions.edit', { name: p.name })}
                        className="rounded p-1.5 text-secondary hover:bg-background hover:text-text">
                        <Pencil className="h-4 w-4" aria-hidden="true" />
                      </button>
                      <button type="button"
                        onClick={() => void handleConvert(p)}
                        aria-label={t('stock.convertToService')}
                        title={t('stock.convertToService')}
                        className="rounded p-1.5 text-secondary hover:bg-background hover:text-primary">
                        <ArrowLeftRight className="h-4 w-4" aria-hidden="true" />
                      </button>
                      <button type="button"
                        onClick={() => setDeleteProductState(p)}
                        aria-label={t('products.actions.delete', { name: p.name })}
                        className="rounded p-1.5 text-secondary hover:bg-danger-soft hover:text-danger">
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        )}

        {/* [products management link removed — edit/delete now inline] */}

      </div>

      {/* ── Bulk Price Adjust dialog ───────────────────────────────────────── */}
      <Dialog open={bulkPriceOpen} onOpenChange={o => { if (!o) setBulkPriceOpen(false) }}
        title={t('stock.bulkPrice', 'Adjust Selling Price')}
        closeLabel={t('common.cancel')}>
        <p className="mb-4 text-sm text-secondary">
          {t('stock.bulkPriceDesc', {
            count: selectedIds.size,
            defaultValue: `Applies to {{count}} selected product(s).`,
          })}
        </p>

        {/* Mode selector */}
        <div className="mb-4 grid grid-cols-3 gap-1 rounded-xl border border-border overflow-hidden p-1 bg-background">
          {([
            { key: 'add',              label: t('stock.bulkPriceAdd',           '+ ETB')      },
            { key: 'subtract',         label: t('stock.bulkPriceSubtract',      '− ETB')      },
            { key: 'set',              label: t('stock.bulkPriceSet',           'Set')         },
            { key: 'percent_increase', label: t('stock.bulkPricePctUp',         '% Up')        },
            { key: 'percent_decrease', label: t('stock.bulkPricePctDown',       '% Down')      },
          ] as const).map(opt => (
            <button
              key={opt.key}
              type="button"
              onClick={() => setBulkPriceMode(opt.key)}
              className={[
                'rounded-lg py-2 text-sm font-medium transition-colors',
                bulkPriceMode === opt.key ? 'bg-primary text-white shadow-sm' : 'text-secondary hover:bg-surface hover:text-text',
              ].join(' ')}
            >
              {opt.label}
            </button>
          ))}
        </div>

        {(bulkPriceMode === 'percent_increase' || bulkPriceMode === 'percent_decrease') ? (
          <Input
            label={
              bulkPriceMode === 'percent_increase' ? t('stock.bulkPricePctUpAmt',   'Increase by (%)')
                                                   : t('stock.bulkPricePctDownAmt', 'Decrease by (%)')
            }
            type="number"
            inputMode="decimal"
            min="0"
            step="1"
            value={bulkPriceAmount}
            onChange={e => setBulkPriceAmount(e.target.value)}
            placeholder="e.g. 10"
            autoFocus
          />
        ) : (
          <MoneyInput
            label={
              bulkPriceMode === 'add'      ? t('stock.bulkPriceAmountAdd', 'Amount to add (ETB)')
              : bulkPriceMode === 'subtract' ? t('stock.bulkPriceAmountSub', 'Amount to subtract (ETB)')
                                             : t('stock.bulkPriceAmountSet', 'New fixed price (ETB)')
            }
            value={bulkPriceAmount}
            onChange={v => setBulkPriceAmount(v)}
            placeholder="e.g. 100"
            autoFocus
          />
        )}

        {/* Preview */}
        {bulkPriceAmount && !isNaN(parseFloat(bulkPriceAmount)) && (
          <div className="mt-3 rounded-xl bg-background px-4 py-3 text-sm text-secondary space-y-1">
            {products.filter(p => selectedIds.has(p.id)).slice(0, 3).map(p => {
              const amt = parseFloat(bulkPriceAmount)
              const newPrice =
                bulkPriceMode === 'add'               ? p.selling_price + amt :
                bulkPriceMode === 'subtract'          ? Math.max(0, p.selling_price - amt) :
                bulkPriceMode === 'percent_increase'  ? Math.round(p.selling_price * (1 + amt / 100)) :
                bulkPriceMode === 'percent_decrease'  ? Math.max(0, Math.round(p.selling_price * (1 - amt / 100))) :
                                                        amt
              return (
                <div key={p.id} className="flex items-center justify-between gap-2">
                  <span className="truncate text-text">{p.name}</span>
                  <span className="shrink-0 font-medium text-text">
                    ETB {p.selling_price.toFixed(2)} → <span className="text-primary">ETB {newPrice.toFixed(2)}</span>
                  </span>
                </div>
              )
            })}
            {selectedIds.size > 3 && (
              <p className="text-xs text-muted">+{selectedIds.size - 3} more products</p>
            )}
          </div>
        )}

        <div className="mt-4 flex gap-3">
          <Button
            variant="primary"
            fullWidth
            loading={bulkPriceSubmitting}
            onClick={() => void handleBulkPriceApply()}
          >
            {t('stock.bulkApply', 'Apply to {{count}} products', { count: selectedIds.size })}
          </Button>
        </div>
      </Dialog>

      {/* ── Bulk Low-Stock Alert dialog ────────────────────────────────────── */}
      <Dialog open={bulkAlertOpen} onOpenChange={o => { if (!o) setBulkAlertOpen(false) }}
        title={t('stock.bulkAlert', 'Set Low-Stock Alert')}
        closeLabel={t('common.cancel')}>
        <p className="mb-4 text-sm text-secondary">
          {t('stock.bulkAlertDesc', {
            count: selectedIds.size,
            defaultValue: `Sets the same alert threshold on {{count}} selected product(s). When stock reaches this level, an alert fires.`,
          })}
        </p>

        <Input
          label={t('products.form.lowStockThreshold')}
          helperText={t('stock.bulkAlertHelper', 'Set to 0 to remove the alert.')}
          type="number"
          inputMode="numeric"
          min="0"
          step="1"
          value={bulkAlertAmount}
          onChange={e => setBulkAlertAmount(e.target.value)}
          placeholder="e.g. 5"
          autoFocus
        />

        <div className="mt-4 flex gap-3">
          <Button
            variant="primary"
            fullWidth
            loading={bulkAlertSubmitting}
            onClick={() => void handleBulkAlertApply()}
          >
            {t('stock.bulkApply', 'Apply to {{count}} products', { count: selectedIds.size })}
          </Button>
        </div>
      </Dialog>

      {/* ── Add product/service dialog ─────────────────────────────────────── */}
      <Dialog open={addOpen} onOpenChange={o => { if (!o) setAddOpen(false) }}
        title={addAsService ? t('products.form.titleAddService') : t('products.form.titleAdd')}
        closeLabel={t('common.close')}>
        {/* Product ↔ Service toggle — available to all business types */}
        <div className="mb-4 flex rounded-xl border border-border overflow-hidden">
          <button
            type="button"
            onClick={() => setAddAsService(false)}
            className={[
              'flex-1 py-2 text-sm font-medium transition-colors',
              !addAsService ? 'bg-primary text-white' : 'bg-surface text-secondary hover:bg-background',
            ].join(' ')}
          >
            {t('products.form.titleAdd')}
          </button>
          <button
            type="button"
            onClick={() => setAddAsService(true)}
            className={[
              'flex-1 py-2 text-sm font-medium transition-colors',
              addAsService ? 'bg-primary text-white' : 'bg-surface text-secondary hover:bg-background',
            ].join(' ')}
          >
            {t('products.form.titleAddService')}
          </button>
        </div>
        <ProductForm
          mode="add"
          isServiceBased={addAsService}
          businessType={bizType}
          subtype={profile?.subtype ?? null}
          onSubmit={handleAdd}
          onCancel={() => setAddOpen(false)}
          submitting={addSubmit}
        />
      </Dialog>

      {/* ── Adjust stock dialog ────────────────────────────────────────────── */}
      <Dialog open={adjProduct !== null} onOpenChange={o => { if (!o) setAdjProduct(null) }}
        title={t('inventory.adjust.title')} closeLabel={t('common.cancel')}
        footer={
          adjProduct ? (
            <>
              <Button variant="ghost" onClick={() => setAdjProduct(null)} disabled={adjSubmit}>{t('common.cancel')}</Button>
              <Button loading={adjSubmit} onClick={() => void handleAdjust()}>{t('inventory.adjust.confirm')}</Button>
            </>
          ) : undefined
        }>
        {adjProduct && (
          <div className="flex flex-col gap-4">
            {/* Current stock summary */}
            <div className="rounded-xl border border-border bg-background p-3 text-sm">
              <p className="text-secondary">{t('inventory.adjust.currentStock')}</p>
              <p className="mt-0.5 text-xl font-semibold text-figures text-text">
                {fmtQty(adjProduct.stock_quantity)} {adjProduct.unit}
              </p>
              <p className="font-medium text-text">{adjProduct.name}</p>
            </div>

            {/* Reason tiles — simple, label-driven */}
            <div>
              <p className="mb-2 text-sm font-medium text-text">{t('inventory.adjust.whyLabel', 'Why are you adjusting?')}</p>
              <div className="grid grid-cols-2 gap-2">
                {[
                  { type: 'damaged'    as const, label: t('inventory.adjust.reason.damaged',   'Damaged goods'),       sign: -1 },
                  { type: 'damaged'    as const, label: t('inventory.adjust.reason.expired',   'Expired items'),       sign: -1, key: 'expired' },
                  { type: 'adjustment' as const, label: t('inventory.adjust.reason.missing',   'Missing / lost'),      sign: -1, key: 'missing' },
                  { type: 'adjustment' as const, label: t('inventory.adjust.reason.stockcount','Stock count fix'),     sign:  0, key: 'stockcount' },
                ].map(opt => {
                  const key = opt.key ?? opt.type
                  const isSelected = adjReason === key
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => {
                        setAdjReason(key)
                        setAdjType(opt.type)
                        // For stock count, default sign is determined by qty sign
                        if (opt.sign === -1) setAdjQty(adjQty || '')
                        setAdjError('')
                      }}
                      className={[
                        'rounded-xl border px-3 py-2.5 text-sm font-medium text-left transition-all',
                        isSelected
                          ? 'border-primary bg-primary-soft text-primary'
                          : 'border-border bg-background text-text hover:border-primary/40',
                      ].join(' ')}
                    >
                      {opt.label}
                    </button>
                  )
                })}
              </div>
            </div>

            {/* Quantity with +/- for stock count fix */}
            {adjReason && (
              <div>
                {adjReason === 'stockcount' ? (
                  <div className="space-y-1">
                    <p className="text-sm font-medium text-text">{t('inventory.adjust.newCount', 'New stock count')}</p>
                    <Input label="" helperText={t('inventory.adjust.stockCountHelper', 'Enter the actual quantity you have now')}
                      inputMode="decimal" value={adjQty}
                      onChange={e => { setAdjQty(e.target.value); setAdjError('') }} error={adjError} />
                  </div>
                ) : (
                  <Input label={t('inventory.adjust.howMany', 'How many to remove?')}
                    helperText={`${t('inventory.adjust.currentStock')}: ${fmtQty(adjProduct.stock_quantity)} ${adjProduct.unit}`}
                    inputMode="decimal" value={adjQty}
                    onChange={e => { setAdjQty(e.target.value); setAdjError('') }} error={adjError} />
                )}
              </div>
            )}
          </div>
        )}
      </Dialog>

      {/* ── Quick restock dialog ───────────────────────────────────────────── */}
      <Dialog open={rstProduct !== null} onOpenChange={o => { if (!o && !rstSubmit) setRstProduct(null) }}
        title={t('inventory.restock.title')} closeLabel={t('common.cancel')}
        footer={
          rstProduct ? (
            <>
              <Button variant="ghost" onClick={() => setRstProduct(null)} disabled={rstSubmit}>{t('common.cancel')}</Button>
              <Button loading={rstSubmit} onClick={() => void handleRestock()}>{t('inventory.restock.confirm')}</Button>
            </>
          ) : undefined
        }>
        {rstProduct && (
          <div className="flex flex-col gap-4">
            <div className="rounded-xl border border-border bg-background p-3 text-sm">
              <p className="font-semibold text-text">{rstProduct.name}</p>
              <p className="mt-0.5 text-secondary">
                {t('inventory.restock.currentStock')}{' '}
                <span className="font-semibold text-figures text-text">{fmtQty(rstProduct.stock_quantity)} {rstProduct.unit}</span>
              </p>
            </div>
            <Select label={t('purchases.form.supplier')} options={supplierOptions}
              value={rstSupplier} onChange={e => setRstSupplier(e.target.value)} />
            <div className="-mt-2">
              <button type="button" onClick={() => window.open('/app/suppliers', '_blank', 'noopener')}
                className="text-xs font-medium text-primary hover:underline">
                {t('stock.manageSuppliers')}
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Input label={t('inventory.restock.quantity')} inputMode="decimal"
                value={rstQty} onChange={e => setRstQty(e.target.value)} />
              <MoneyInput label={t('inventory.restock.unitCost')} helperText="ETB"
                value={rstCost} onChange={v => setRstCost(v)} />
            </div>
          </div>
        )}
      </Dialog>

      {/* ── Edit product/service dialog ────────────────────────────────────── */}
      <Dialog open={editProduct !== null} onOpenChange={o => { if (!o) setEditProduct(null) }}
        title={editProduct && isServiceItem(editProduct) ? t('products.form.titleEditService') : t('products.form.titleEdit')}
        closeLabel={t('common.close')}>
        {editProduct && (
          <>
            {/* Convert type toggle — shown on all business types so any
                business can have mixed physical + service items */}
            {(
              <div className="mb-4 flex items-center justify-between rounded-xl border border-border bg-background px-4 py-2.5">
                <span className="text-sm text-secondary">
                  {isServiceItem(editProduct) ? t('stock.currentlyService') : t('stock.currentlyProduct')}
                </span>
                <button
                  type="button"
                  onClick={() => void handleConvert(editProduct).then(() => setEditProduct(null))}
                  className="flex items-center gap-1.5 text-xs font-medium text-primary hover:underline"
                >
                  <ArrowLeftRight className="h-3.5 w-3.5" />
                  {isServiceItem(editProduct) ? t('stock.convertToProduct') : t('stock.convertToService')}
                </button>
              </div>
            )}
            <ProductForm
              mode="edit"
              initial={editProduct}
              isServiceBased={isServiceItem(editProduct)}
              businessType={bizType}
              subtype={profile?.subtype ?? null}
              onSubmit={handleEdit}
              onCancel={() => setEditProduct(null)}
              submitting={editSubmit}
            />
          </>
        )}
      </Dialog>

      {/* ── Delete confirmation dialog ─────────────────────────────────────── */}
      <Dialog
        open={deleteProductState !== null}
        onOpenChange={o => { if (!o) setDeleteProductState(null) }}
        title={t('products.delete.title')}
        description={t('products.delete.desc', { name: deleteProductState?.name ?? '' })}
        closeLabel={t('common.cancel')}
        footer={
          <>
            <Button variant="ghost" onClick={() => setDeleteProductState(null)} disabled={deleteSubmit}>
              {t('common.cancel')}
            </Button>
            <Button variant="danger" loading={deleteSubmit} onClick={() => void handleDelete()}>
              {t('common.delete')}
            </Button>
          </>
        }
      />

      {/* ── Import products dialog ─────────────────────────────────────────── */}
      <Dialog
        open={importOpen}
        onOpenChange={o => { if (!o) setImportOpen(false) }}
        title={t('products.import.title')}
        closeLabel={t('common.close')}
      >
        <ProductImport
          userId={user?.id ?? ''}
          isServiceBased={bizConfig.isServiceBased}
          isFnbBusiness={bizType === 'fnb' || bizType === 'bakery' || bizType === 'fastfood'}
          onDone={async () => { setImportOpen(false); await reload() }}
          onCancel={() => setImportOpen(false)}
        />
      </Dialog>

      {/* ── Bulk Restock dialog ────────────────────────────────────────────── */}
      <Dialog
        open={bulkRestockOpen}
        onOpenChange={o => { if (!o && !bulkRestockSubmitting) { setBulkRestockOpen(false) } }}
        title={t('stock.bulkRestock', 'Bulk Restock')}
        closeLabel={t('common.cancel')}
        footer={
          <>
            <Button variant="ghost" onClick={() => setBulkRestockOpen(false)} disabled={bulkRestockSubmitting}>
              {t('common.cancel')}
            </Button>
            <Button
              loading={bulkRestockSubmitting}
              disabled={bulkRestockChecked.size === 0}
              onClick={() => void handleBulkRestockConfirm()}
            >
              {t('inventory.restock.confirm')} ({bulkRestockChecked.size})
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-4">
          {/* Global quantity input */}
          <div className="rounded-xl border border-border bg-background px-4 py-3">
            <Input
              label={t('inventory.restock.quantity') + ' ' + t('stock.bulkRestockQtyHint', '(applies to all checked products unless overridden)')}
              inputMode="decimal"
              value={bulkRestockQty}
              onChange={e => setBulkRestockQty(e.target.value)}
              placeholder="10"
            />
          </div>

          {/* Select all / deselect all */}
          <div className="flex items-center gap-3 text-sm">
            <button
              type="button"
              onClick={() => {
                const physicalProducts = products.filter(p => !isServiceItem(p) && !bizConfig.isServiceBased)
                setBulkRestockChecked(prev =>
                  prev.size === physicalProducts.length
                    ? new Set()
                    : new Set(physicalProducts.map(p => p.id))
                )
              }}
              className="font-medium text-primary hover:underline"
            >
              {bulkRestockChecked.size === products.filter(p => !isServiceItem(p) && !bizConfig.isServiceBased).length
                ? t('stock.deselectAll')
                : t('stock.selectAll')}
            </button>
            {bulkRestockChecked.size > 0 && (
              <span className="text-secondary">{bulkRestockChecked.size} {t('stock.selected')}</span>
            )}
          </div>

          {/* Product list */}
          <div className="divide-y divide-border rounded-xl border border-border overflow-hidden max-h-80 overflow-y-auto">
            {products
              .filter(p => !isServiceItem(p) && !bizConfig.isServiceBased)
              .map(p => {
                const checked = bulkRestockChecked.has(p.id)
                const override = bulkRestockOverrides[p.id] ?? ''
                return (
                  <div key={p.id} className="flex items-center gap-3 bg-surface px-3 py-2.5">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => {
                        setBulkRestockChecked(prev => {
                          const next = new Set(prev)
                          next.has(p.id) ? next.delete(p.id) : next.add(p.id)
                          return next
                        })
                      }}
                      className="h-4 w-4 rounded accent-primary shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-text truncate">{p.name}</p>
                      <p className="text-xs text-secondary">
                        {t('inventory.restock.currentStock')}{' '}
                        <span className="font-medium text-text">{fmtQty(p.stock_quantity)} {p.unit}</span>
                      </p>
                    </div>
                    {/* Per-product quantity override */}
                    <div className="w-20 shrink-0">
                      <input
                        type="number"
                        min="0.01"
                        step="any"
                        placeholder={bulkRestockQty || '10'}
                        value={override}
                        onChange={e => setBulkRestockOverrides(prev => ({
                          ...prev,
                          [p.id]: e.target.value,
                        }))}
                        className="w-full rounded-lg border border-border bg-background px-2 py-1.5 text-sm text-text placeholder:text-muted focus:border-primary focus:outline-none"
                        aria-label={`Quantity for ${p.name}`}
                      />
                    </div>
                  </div>
                )
              })}
          </div>
        </div>
      </Dialog>
    </>
  )
}
