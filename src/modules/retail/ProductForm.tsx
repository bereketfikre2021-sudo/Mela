import { useRef, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Camera, X } from 'lucide-react'

import { Button } from '../../design-system/Button'
import { Input } from '../../design-system/Input'
import { MoneyInput } from '../../design-system/MoneyInput'
import { Select, type SelectOption } from '../../design-system/Select'
import { useAuth } from '../auth/AuthContext'
import { uploadProductImage } from './api'
import { getCategoriesForType } from './productCategories'
import { compressImage } from '../../lib/imageCompress'
import { serviceUnitsForType } from './serviceUnits'
import type { Product, ProductInput } from './types'
import { ProductImage } from '../../components/ProductImage'

/** Initials thumbnail — shown when no image is set */
function InitialsThumbnail({ name, className = '' }: { name: string; className?: string }) {
  const initials = name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map(w => w[0].toUpperCase())
    .join('')
  return (
    <div className={`flex items-center justify-center rounded-xl bg-primary/10 text-primary font-semibold ${className}`}>
      {initials || '?'}
    </div>
  )
}

interface ProductFormProps {
  mode: 'add' | 'edit'
  initial?: Product
  isServiceBased?: boolean
  businessType?: string
  /** Business subtype — used for context-aware unit selection for services. */
  subtype?: string | null
  onSubmit: (input: ProductInput) => Promise<void>
  onCancel: () => void
  submitting: boolean
}

function validate(field: string, value: string, t: (k: string) => string): string {
  switch (field) {
    case 'name':
      return value.trim().length === 0 ? t('validation.required') : ''
    case 'selling_price': {
      const n = parseFloat(value)
      return isNaN(n) || n < 0 ? t('products.form.errors.invalidPrice') : ''
    }
    case 'cost_price': {
      if (value.trim() === '') return ''
      const n = parseFloat(value)
      return isNaN(n) || n < 0 ? t('products.form.errors.invalidPrice') : ''
    }
    case 'stock_quantity': {
      const n = parseFloat(value)
      return isNaN(n) || n < 0 ? t('products.form.errors.invalidQty') : ''
    }
    case 'low_stock_threshold': {
      if (value.trim() === '') return ''
      const n = parseFloat(value)
      return isNaN(n) || n < 0 ? t('products.form.errors.invalidQty') : ''
    }
    case 'unit':
      return value.trim().length === 0 ? t('validation.required') : ''
    default:
      return ''
  }
}

export function ProductForm({
  mode,
  initial,
  isServiceBased = false,
  businessType = 'retail',
  subtype = null,
  onSubmit,
  onCancel,
  submitting,
}: ProductFormProps) {
  const { t }    = useTranslation()
  const { user } = useAuth()
  const imgRef   = useRef<HTMLInputElement>(null)

  // F&B / bakery menu items can opt into stock tracking.
  // We use low_stock_threshold = -1 as the "tracking OFF" sentinel.
  const isFnbMenu = !isServiceBased && (
    businessType === 'fnb' || businessType === 'bakery' || businessType === 'fastfood'
  )
  const [trackStock, setTrackStock] = useState<boolean>(() => {
    if (!isFnbMenu) return true // non-F&B always tracks stock
    if (!initial)   return false // new F&B item: default OFF
    return initial.low_stock_threshold !== -1 // existing: ON unless sentinel
  })

  const categoryOptions: SelectOption[] = [
    { value: '', label: t('products.form.categoryNone') },
    // Use the subtype first (e.g. retail_electronics) for specific categories;
    // fall back to the parent businessType if no subtype-specific list exists.
    ...getCategoriesForType(subtype ?? businessType).map(c => ({ value: c, label: t(`products.categories.${c}`) })),
  ]

  const [name,         setName]        = useState(initial?.name ?? '')
  const [sellingPrice, setSellingPrice]= useState(initial?.selling_price.toString() ?? '')
  const [costPrice,    setCostPrice]   = useState(initial?.cost_price?.toString() ?? '')
  const [stockQty,     setStockQty]    = useState(() => {
    if (isServiceBased) return '999999'
    if (initial != null) {
      return initial.low_stock_threshold === -1 ? '0' : initial.stock_quantity.toString()
    }
    return '0'
  })
  const [unit,         setUnit]        = useState(initial?.unit ?? (isServiceBased ? 'session' : 'pcs'))
  const [threshold,    setThreshold]   = useState(() => {
    if (!initial) return '5'   // sensible default for new products
    if (initial.low_stock_threshold === null || initial.low_stock_threshold === -1) return '5'
    return initial.low_stock_threshold.toString()
  })
  const [category,     setCategory]    = useState(initial?.category ?? '')
  const [imageUrl,     setImageUrl]    = useState(initial?.image_url ?? '')
  const [imagePreview, setImagePreview]= useState<string | null>(initial?.image_url ?? null)
  const [imageFile,    setImageFile]   = useState<File | null>(null)
  const [imageUploading, setImageUploading] = useState(false)
  const [expiryDate,   setExpiryDate]  = useState(initial?.expiry_date ?? '')
  const [expiryWarn,   setExpiryWarn]  = useState(initial?.expiry_warning_days?.toString() ?? '30')
  // Duration in minutes — only for service items (optional)
  const [duration,     setDuration]    = useState(initial?.duration_minutes?.toString() ?? '')
  // Advanced section open by default only when editing a product that already has non-default values
  const [showAdvanced, setShowAdvanced] = useState(
    !!(initial?.expiry_date || (initial?.low_stock_threshold != null && initial.low_stock_threshold !== 5))
  )
  const [errors,       setErrors]      = useState<Record<string, string>>({})

  function blur(field: string, value: string) {
    setErrors(prev => ({ ...prev, [field]: validate(field, value, t) }))
  }

  function handleImageChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return

    // Show the original file as preview immediately — no blank/broken state.
    // The object URL will be replaced once compression finishes, which is fast.
    const immediateUrl = URL.createObjectURL(file)
    setImagePreview(immediateUrl)
    setImageFile(file)
    setImageUrl('')
    setErrors(prev => ({ ...prev, image: '' }))

    // Compress in the background and update both the file and preview
    compressImage(file).then(compressed => {
      // Only update if the user hasn't cleared the image in the meantime
      setImageFile(prev => prev === file ? compressed : prev)
      setImagePreview(prev => {
        if (prev === immediateUrl) {
          URL.revokeObjectURL(immediateUrl)
          return URL.createObjectURL(compressed)
        }
        return prev
      })
    }).catch(() => {
      // Compression failed — keep the original preview, nothing to do
    })
  }

  function clearImage() {
    if (imagePreview && imagePreview.startsWith('blob:')) {
      URL.revokeObjectURL(imagePreview)
    }
    setImageFile(null)
    setImagePreview(null)
    setImageUrl('')
    if (imgRef.current) imgRef.current.value = ''
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    const next: Record<string, string> = {
      name:                validate('name',                name,         t),
      selling_price:       validate('selling_price',       sellingPrice, t),
      cost_price:          validate('cost_price',          costPrice,    t),
      stock_quantity:      validate('stock_quantity',      stockQty,     t),
      unit:                validate('unit',                unit,         t),
      low_stock_threshold: validate('low_stock_threshold', threshold,    t),
    }
    setErrors(next)
    if (Object.values(next).some(Boolean)) return

    // Upload image if a new file was selected
    let finalImageUrl: string | null = imageUrl.trim() || null
    if (imageFile && user) {
      setImageUploading(true)
      const uploadId = initial?.id ?? `tmp_${Date.now()}`
      const { url, error: uploadErr } = await uploadProductImage(imageFile, user.id, uploadId)
      setImageUploading(false)
      if (uploadErr) {
        setErrors(prev => ({ ...prev, image: uploadErr.message }))
        return
      }
      finalImageUrl = url
    }

    const input: ProductInput = {
      name:                name.trim(),
      sku:                 null,
      selling_price:       parseFloat(sellingPrice),
      cost_price:          costPrice.trim() ? parseFloat(costPrice) : null,
      stock_quantity:      isServiceBased ? 999999 : (isFnbMenu && !trackStock ? 0 : parseFloat(stockQty)),
      unit:                unit.trim(),
      low_stock_threshold: isServiceBased
        ? null
        : isFnbMenu && !trackStock
          ? -1
          : (threshold.trim() ? parseFloat(threshold) : null),
      image_url:           finalImageUrl,
      barcode:             null,
      expiry_date:         isServiceBased ? null : (expiryDate.trim() || null),
      expiry_warning_days: isServiceBased ? null : (expiryWarn.trim() ? parseInt(expiryWarn) : 30),
      category:            category.trim() || null,
      is_service:          isServiceBased,
      duration_minutes:    isServiceBased && duration.trim() ? parseInt(duration) : null,
    }
    await onSubmit(input)
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>

      {/* ── Image upload — always shown, optional ──────────────────────────── */}
      <div className="flex items-center gap-4">
        {/* Thumbnail: image if set, initials if not */}
        <div className="relative h-16 w-16 shrink-0">
          {imagePreview ? (
            <>
              {imagePreview.startsWith('blob:') ? (
                <img src={imagePreview} alt="" className="h-full w-full rounded-xl object-cover border border-border" />
              ) : (
                <ProductImage
                  src={imagePreview}
                  alt=""
                  className="h-full w-full rounded-xl object-cover border border-border"
                  fallback={<InitialsThumbnail name={name || (isServiceBased ? 'S' : 'P')} className="h-full w-full text-sm" />}
                />
              )}
              <button
                type="button"
                onClick={clearImage}
                className="absolute -right-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-danger text-white shadow-sm hover:bg-danger/90"
                aria-label={t('common.delete')}
              >
                <X className="h-3 w-3" />
              </button>
            </>
          ) : (
            <InitialsThumbnail name={name || (isServiceBased ? 'S' : 'P')} className="h-full w-full text-sm" />
          )}
        </div>

        <div className="flex flex-col gap-1">
          <p className="text-sm font-medium text-text">
            {isServiceBased ? t('products.form.serviceImage') : t('products.form.image')}
          </p>
          <p className="text-xs text-secondary">{t('products.form.imageHelper')}</p>
          <button
            type="button"
            onClick={() => imgRef.current?.click()}
            disabled={imageUploading}
            className="flex w-fit items-center gap-1.5 rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-medium text-text transition-colors hover:bg-surface disabled:opacity-50"
          >
            <Camera className="h-3.5 w-3.5" />
            {imagePreview ? t('products.form.changeImage') : t('products.form.uploadImage')}
          </button>
          {errors.image && <p className="text-xs text-danger">{errors.image}</p>}
        </div>

        <input
          ref={imgRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="hidden"
          onChange={handleImageChange}
        />
      </div>

      {/* ── Name ──────────────────────────────────────────────────────────── */}
      <Input
        label={isServiceBased ? t('products.form.serviceName') : t('products.form.name')}
        value={name}
        onChange={e => setName(e.target.value)}
        onBlur={e => blur('name', e.target.value)}
        error={errors.name}
        autoComplete="off"
        maxLength={150}
        autoFocus
      />

      {/* ── Price ─────────────────────────────────────────────────────────── */}
      <div className="grid grid-cols-2 gap-3">
        <MoneyInput
          label={isServiceBased ? t('products.form.servicePrice') : t('products.form.sellingPrice')}
          helperText="ETB"
          value={sellingPrice}
          onChange={v => setSellingPrice(v)}
          onBlur={e => blur('selling_price', e.target.value.replace(/,/g, ''))}
          error={errors.selling_price}
        />
        {!isServiceBased && (
          <MoneyInput
            label={t('products.form.costPrice')}
            helperText={t('products.form.costPriceHelper')}
            value={costPrice}
            onChange={v => setCostPrice(v)}
            onBlur={e => blur('cost_price', e.target.value.replace(/,/g, ''))}
            error={errors.cost_price}
          />
        )}
      </div>

      {/* ── Duration — service items only, optional ──────────────────────── */}
      {isServiceBased && (
        <Input
          label={t('products.form.duration')}
          helperText={t('products.form.durationHelper')}
          inputMode="numeric"
          value={duration}
          onChange={e => setDuration(e.target.value.replace(/\D/g, ''))}
          placeholder={t('products.form.durationPlaceholder')}
        />
      )}

      {/* ── Track stock toggle — F&B menu items only ──────────────────────── */}
      {isFnbMenu && (
        <label className="flex items-center justify-between gap-3 rounded-xl border border-border bg-background px-4 py-3 cursor-pointer">
          <div>
            <p className="text-sm font-medium text-text">{t('products.form.trackStock')}</p>
            <p className="text-xs text-secondary">{t('products.form.trackStockHelper')}</p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={trackStock}
            onClick={() => setTrackStock(v => !v)}
            className={[
              'relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-primary/30',
              trackStock ? 'bg-primary' : 'bg-border',
            ].join(' ')}
          >
            <span className={[
              'inline-block h-4 w-4 rounded-full bg-white shadow transition-transform',
              trackStock ? 'translate-x-6' : 'translate-x-1',
            ].join(' ')} />
          </button>
        </label>
      )}

      {/* ── Unit — service items use a business-aware selector ──────────── */}
      {isServiceBased && (() => {
        const rawOptions = serviceUnitsForType(businessType, subtype)
        const serviceUnitOptions: SelectOption[] = rawOptions.map(o => ({
          value: o.value,
          label: t(`products.form.units.${o.labelKey}`, o.value),
        }))
        const knownValues = rawOptions.map(o => o.value)
        const isCustom = !!unit && !knownValues.includes(unit)
        return (
          <div>
            <Select
              label={t('products.form.unit')}
              options={serviceUnitOptions}
              value={isCustom ? 'other' : (unit || rawOptions[0]?.value || 'session')}
              onChange={e => {
                if (e.target.value === 'other') setUnit('')
                else setUnit(e.target.value)
              }}
            />
            {(isCustom || unit === '') && (
              <Input
                className="mt-2"
                placeholder={t('products.form.unitCustomPlaceholder')}
                value={unit}
                onChange={e => setUnit(e.target.value)}
                maxLength={30}
              />
            )}
          </div>
        )
      })()}

      {/* ── Stock & Unit — product only ───────────────────────────────────── */}
      {!isServiceBased && (!isFnbMenu || trackStock) && (
        <div className="grid grid-cols-2 gap-3">
          <Input
            label={t('products.form.stock')}
            type="text"
            inputMode="decimal"
            value={stockQty}
            onChange={e => setStockQty(e.target.value)}
            onBlur={e => blur('stock_quantity', e.target.value)}
            error={errors.stock_quantity}
          />
          {(() => {
            const unitOptions = [
              { value: 'pcs',     label: t('products.form.units.pcs')     },
              { value: 'kg',      label: t('products.form.units.kg')      },
              { value: 'L',       label: t('products.form.units.L')       },
              { value: 'pack',    label: t('products.form.units.pack')    },
              { value: 'box',     label: t('products.form.units.box')     },
              { value: 'other',   label: t('products.form.units.other')   },
            ]
            const knownValues = unitOptions.map(o => o.value)
            const isCustom = !!unit && !knownValues.includes(unit)
            return (
              <div>
                <Select
                  label={t('products.form.unit')}
                  options={unitOptions}
                  value={isCustom ? 'other' : (unit || 'pcs')}
                  onChange={e => {
                    if (e.target.value === 'other') setUnit('')
                    else setUnit(e.target.value)
                  }}
                  error={errors.unit}
                />
                {(isCustom || unit === '') && (
                  <Input
                    className="mt-2"
                    placeholder={t('products.form.unitCustomPlaceholder')}
                    value={unit}
                    onChange={e => setUnit(e.target.value)}
                    onBlur={e => blur('unit', e.target.value)}
                    error={isCustom ? undefined : errors.unit}
                    maxLength={30}
                    autoFocus
                  />
                )}
              </div>
            )
          })()}
        </div>
      )}

      {/* ── Category ─────────────────────────────────────────────────────── */}
      <Select
        label={t('products.form.category')}
        helperText={isServiceBased ? t('products.form.categoryHelperService') : t('products.form.categoryHelper')}
        options={categoryOptions}
        value={category}
        onChange={e => setCategory(e.target.value)}
      />

      {/* ── Advanced: low-stock alert + expiry ──────────────────────────── */}
      {!isServiceBased && (
        <div>
          <button
            type="button"
            onClick={() => setShowAdvanced(v => !v)}
            className="flex items-center gap-1.5 text-xs font-medium text-secondary hover:text-primary transition-colors"
          >
            <span className={`inline-block transition-transform ${showAdvanced ? 'rotate-90' : ''}`}>▶</span>
            {t('common.advanced', 'Advanced options')}
          </button>

          {showAdvanced && (
            <div className="mt-3 space-y-4 rounded-xl border border-border bg-background p-4">
              {(!isFnbMenu || trackStock) && (
                <Input
                  label={t('products.form.lowStockThreshold')}
                  helperText={t('products.form.lowStockThresholdHelper')}
                  inputMode="decimal"
                  value={threshold}
                  onChange={e => setThreshold(e.target.value)}
                  onBlur={e => blur('low_stock_threshold', e.target.value)}
                  error={errors.low_stock_threshold}
                />
              )}
              <Input
                label={t('products.form.expiryDate')}
                helperText={t('products.form.expiryDateHelper')}
                type="date"
                value={expiryDate}
                onChange={e => setExpiryDate(e.target.value)}
              />
              {expiryDate && (
                <Input
                  label={t('products.form.expiryWarnDays')}
                  helperText={t('products.form.expiryWarnDaysHelper')}
                  inputMode="numeric"
                  value={expiryWarn}
                  onChange={e => setExpiryWarn(e.target.value)}
                  placeholder="30"
                />
              )}
            </div>
          )}
        </div>
      )}

      {/* ── Submit ───────────────────────────────────────────────────────── */}
      <div className="flex justify-end gap-2 pt-2">
        <Button type="button" variant="ghost" onClick={onCancel} disabled={submitting || imageUploading}>
          {t('common.cancel')}
        </Button>
        <Button type="submit" loading={submitting || imageUploading}>
          {mode === 'add'
            ? (isServiceBased ? t('products.form.titleAddService') : t('products.form.submitAdd'))
            : t('products.form.submitEdit')}
        </Button>
      </div>
    </form>
  )
}
