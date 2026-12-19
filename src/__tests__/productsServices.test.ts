/**
 * Products / Services implementation tests.
 *
 * Covers:
 * 1. isServiceItem / isUnlimitedStock helpers
 * 2. Tab priority per business type
 * 3. Cart stock enforcement (physical vs service)
 * 4. ProductInput.is_service written correctly from ProductForm logic
 * 5. Stock deduction logic mirrors the SQL RPC (services skipped)
 * 6. Notification filter — services never trigger low-stock
 * 7. Migration 0050 backfill logic
 */

import { describe, it, expect } from 'vitest'
import { isStockTrackingDisabled, isServiceItem, isUnlimitedStock } from '../modules/retail/types'
import { getBusinessConfig, getEffectiveType } from '../modules/auth/businessConfig'
import type { Product } from '../modules/retail/types'
import { FIXED_UNIT, displayUnit, serviceUnitsForType } from '../modules/retail/serviceUnits'

// ── Minimal product factory ──────────────────────────────────────────────────
function makeProduct(overrides: Partial<Product> = {}): Product {
  return {
    id: 'p1', owner_id: 'u1', name: 'Test', sku: null,
    selling_price: 100, cost_price: 50,
    stock_quantity: 10, unit: 'pcs',
    low_stock_threshold: 2,
    image_url: null, barcode: null,
    expiry_date: null, expiry_warning_days: null,
    category: null, sort_order: 0,
    is_service: false, duration_minutes: null,
    created_at: '', updated_at: '',
    ...overrides,
  }
}

// ── 1. isServiceItem ─────────────────────────────────────────────────────────
describe('isServiceItem()', () => {
  it('returns true when is_service = true', () => {
    expect(isServiceItem(makeProduct({ is_service: true, stock_quantity: 1 }))).toBe(true)
  })

  it('returns true for legacy sentinel (stock_quantity = 999999)', () => {
    expect(isServiceItem(makeProduct({ is_service: false, stock_quantity: 999999 }))).toBe(true)
  })

  it('returns false for a normal physical product', () => {
    expect(isServiceItem(makeProduct({ is_service: false, stock_quantity: 5 }))).toBe(false)
  })

  it('returns false for an out-of-stock physical product', () => {
    expect(isServiceItem(makeProduct({ is_service: false, stock_quantity: 0 }))).toBe(false)
  })
})

// ── 2. isUnlimitedStock ──────────────────────────────────────────────────────
describe('isUnlimitedStock()', () => {
  it('service → unlimited', () => {
    expect(isUnlimitedStock(makeProduct({ is_service: true }))).toBe(true)
  })

  it('legacy sentinel → unlimited', () => {
    expect(isUnlimitedStock(makeProduct({ stock_quantity: 999999 }))).toBe(true)
  })

  it('FnB tracking-disabled sentinel (low_stock_threshold = -1) → unlimited', () => {
    expect(isUnlimitedStock(makeProduct({ low_stock_threshold: -1 }))).toBe(true)
  })

  it('physical product with stock → not unlimited', () => {
    expect(isUnlimitedStock(makeProduct({ stock_quantity: 5, low_stock_threshold: 1 }))).toBe(false)
  })
})

// ── 3. isStockTrackingDisabled ───────────────────────────────────────────────
describe('isStockTrackingDisabled()', () => {
  it('sentinel -1 → disabled', () => {
    expect(isStockTrackingDisabled({ low_stock_threshold: -1 })).toBe(true)
  })

  it('normal threshold → not disabled', () => {
    expect(isStockTrackingDisabled({ low_stock_threshold: 5 })).toBe(false)
  })

  it('null threshold → not disabled', () => {
    expect(isStockTrackingDisabled({ low_stock_threshold: null })).toBe(false)
  })
})

// ── 4. Tab priority per business type ────────────────────────────────────────
describe('Tab priority', () => {
  const serviceTypes = ['service', 'salon', 'salon_mens', 'salon_womens', 'spa']
  const productTypes = ['retail', 'fnb', 'fastfood', 'bakery', 'cosmetics', 'baltina']

  for (const t of serviceTypes) {
    it(`${t} → primary tab is services (isServiceBased = true)`, () => {
      const cfg = getBusinessConfig(t)
      expect(cfg.isServiceBased).toBe(true)
    })
  }

  for (const t of productTypes) {
    it(`${t} → primary tab is products (isServiceBased = false)`, () => {
      const cfg = getBusinessConfig(t)
      expect(cfg.isServiceBased).toBe(false)
    })
  }
})

// ── 5. Cart stock enforcement ─────────────────────────────────────────────────
describe('Cart stock enforcement (mirrors addToCart logic)', () => {
  function canAdd(product: Product, currentQtyInCart: number): boolean {
    const unlimited = isUnlimitedStock(product)
    if (currentQtyInCart > 0) {
      if (!unlimited && currentQtyInCart >= product.stock_quantity) return false
      return true
    }
    if (!unlimited && product.stock_quantity < 1) return false
    return true
  }

  it('service: can always add regardless of stock_quantity', () => {
    const p = makeProduct({ is_service: true, stock_quantity: 999999 })
    expect(canAdd(p, 0)).toBe(true)
    expect(canAdd(p, 100)).toBe(true)
  })

  it('physical in-stock: can add', () => {
    const p = makeProduct({ is_service: false, stock_quantity: 5 })
    expect(canAdd(p, 0)).toBe(true)
    expect(canAdd(p, 4)).toBe(true)
  })

  it('physical: cannot exceed stock', () => {
    const p = makeProduct({ is_service: false, stock_quantity: 3 })
    expect(canAdd(p, 3)).toBe(false)
  })

  it('physical out-of-stock: cannot add first unit', () => {
    const p = makeProduct({ is_service: false, stock_quantity: 0 })
    expect(canAdd(p, 0)).toBe(false)
  })

  it('FnB tracking-disabled: unlimited (like a service)', () => {
    const p = makeProduct({ is_service: false, stock_quantity: 0, low_stock_threshold: -1 })
    expect(canAdd(p, 0)).toBe(true)
    expect(canAdd(p, 50)).toBe(true)
  })
})

// ── 6. Stock deduction logic (mirrors complete_sale RPC) ─────────────────────
describe('Stock deduction (mirrors complete_sale RPC)', () => {
  function simulateSale(products: Product[], items: { product_id: string; quantity: number }[]) {
    const errors: string[] = []
    const deductions: { id: string; qty: number }[] = []

    for (const item of items) {
      const p = products.find(x => x.id === item.product_id)
      if (!p) { errors.push(`Product not found: ${item.product_id}`); continue }

      // Skip stock check for services (matches RPC `if not v_product.is_service`)
      if (!p.is_service && p.stock_quantity !== 999999) {
        if (p.stock_quantity < item.quantity) {
          errors.push(`Insufficient stock for "${p.name}"`)
          continue
        }
      }

      // Only deduct for physical products
      if (!p.is_service && p.stock_quantity !== 999999) {
        deductions.push({ id: p.id, qty: item.quantity })
      }
    }

    return { errors, deductions }
  }

  it('physical product: stock is deducted', () => {
    const p = makeProduct({ id: 'p1', is_service: false, stock_quantity: 10 })
    const { errors, deductions } = simulateSale([p], [{ product_id: 'p1', quantity: 3 }])
    expect(errors).toHaveLength(0)
    expect(deductions).toEqual([{ id: 'p1', qty: 3 }])
  })

  it('service: stock is NOT deducted', () => {
    const s = makeProduct({ id: 's1', is_service: true, stock_quantity: 999999 })
    const { errors, deductions } = simulateSale([s], [{ product_id: 's1', quantity: 5 }])
    expect(errors).toHaveLength(0)
    expect(deductions).toHaveLength(0)
  })

  it('physical product: insufficient stock returns error', () => {
    const p = makeProduct({ id: 'p1', is_service: false, stock_quantity: 2 })
    const { errors } = simulateSale([p], [{ product_id: 'p1', quantity: 5 }])
    expect(errors[0]).toMatch(/Insufficient stock/)
  })

  it('mixed cart: physical deducted, service not', () => {
    const p = makeProduct({ id: 'p1', is_service: false, stock_quantity: 10 })
    const s = makeProduct({ id: 's1', is_service: true, stock_quantity: 999999 })
    const { errors, deductions } = simulateSale([p, s], [
      { product_id: 'p1', quantity: 2 },
      { product_id: 's1', quantity: 1 },
    ])
    expect(errors).toHaveLength(0)
    expect(deductions).toHaveLength(1)
    expect(deductions[0]).toEqual({ id: 'p1', qty: 2 })
  })
})

// ── 7. Notification filter — services never trigger low-stock ─────────────────
describe('Notification filter — services excluded', () => {
  function getLowStockAlerts(products: Product[]) {
    return products.filter(p =>
      !p.is_service && p.stock_quantity !== 999999 &&
      p.low_stock_threshold && p.low_stock_threshold > 0 &&
      p.stock_quantity <= p.low_stock_threshold && p.stock_quantity > 0
    )
  }
  function getOutOfStockAlerts(products: Product[]) {
    return products.filter(p =>
      !p.is_service && p.stock_quantity !== 999999 &&
      p.stock_quantity === 0 && p.low_stock_threshold && p.low_stock_threshold > 0
    )
  }

  it('service with low stock_quantity does not trigger low-stock alert', () => {
    const s = makeProduct({ is_service: true, stock_quantity: 1, low_stock_threshold: 5 })
    expect(getLowStockAlerts([s])).toHaveLength(0)
  })

  it('legacy sentinel does not trigger low-stock alert', () => {
    const s = makeProduct({ is_service: false, stock_quantity: 999999, low_stock_threshold: 5 })
    expect(getLowStockAlerts([s])).toHaveLength(0)
  })

  it('physical low-stock product does trigger alert', () => {
    const p = makeProduct({ is_service: false, stock_quantity: 2, low_stock_threshold: 5 })
    expect(getLowStockAlerts([p])).toHaveLength(1)
  })

  it('service with zero stock does not trigger out-of-stock alert', () => {
    const s = makeProduct({ is_service: true, stock_quantity: 0, low_stock_threshold: 5 })
    expect(getOutOfStockAlerts([s])).toHaveLength(0)
  })
})

// ── 8. ProductInput.is_service (mirrors ProductForm build logic) ──────────────
describe('ProductInput.is_service from ProductForm', () => {
  function buildInput(isServiceBased: boolean) {
    return {
      stock_quantity:      isServiceBased ? 999999 : 5,
      low_stock_threshold: isServiceBased ? null : 2,
      barcode:             isServiceBased ? null : '1234',
      expiry_date:         isServiceBased ? null : '2025-12-31',
      expiry_warning_days: isServiceBased ? null : 30,
      is_service:          isServiceBased,
    }
  }

  it('service: is_service = true, no stock/expiry fields', () => {
    const input = buildInput(true)
    expect(input.is_service).toBe(true)
    expect(input.stock_quantity).toBe(999999)
    expect(input.barcode).toBeNull()
    expect(input.expiry_date).toBeNull()
    expect(input.expiry_warning_days).toBeNull()
  })

  it('product: is_service = false, stock and expiry set', () => {
    const input = buildInput(false)
    expect(input.is_service).toBe(false)
    expect(input.stock_quantity).toBe(5)
    expect(input.expiry_date).toBe('2025-12-31')
  })
})

// ── 9. Migration 0050 backfill logic ─────────────────────────────────────────
describe('Migration 0050 backfill', () => {
  const rows: Product[] = [
    makeProduct({ id: '1', stock_quantity: 999999, is_service: false }), // legacy service
    makeProduct({ id: '2', stock_quantity: 10,     is_service: false }), // physical
    makeProduct({ id: '3', stock_quantity: 0,      is_service: false }), // out of stock
    makeProduct({ id: '4', stock_quantity: 999999, is_service: true  }), // already flagged
  ]

  // Simulate: UPDATE products SET is_service = true WHERE stock_quantity = 999999
  const after = rows.map(r => ({ ...r, is_service: r.is_service || r.stock_quantity === 999999 }))

  it('legacy sentinel rows get is_service = true', () => {
    expect(after.find(r => r.id === '1')?.is_service).toBe(true)
  })

  it('physical product rows stay is_service = false', () => {
    expect(after.find(r => r.id === '2')?.is_service).toBe(false)
    expect(after.find(r => r.id === '3')?.is_service).toBe(false)
  })

  it('already-flagged rows stay true', () => {
    expect(after.find(r => r.id === '4')?.is_service).toBe(true)
  })
})

// ── 10. getEffectiveType used by both POS and Stock ───────────────────────────
describe('getEffectiveType + isServiceBased for all subtypes', () => {
  const serviceSubtypes: [string, string][] = [
    ['service', 'service_repairs'],
    ['service', 'salon_general'],
    ['service', 'salon_mens'],
    ['service', 'spa'],
  ]
  const productSubtypes: [string, string][] = [
    ['retail', 'retail_cosmetics'],
    ['retail', 'retail_baltina'],
    ['retail', 'retail_grocery'],
    ['fnb',    'fnb_cafe'],
    ['fnb',    'fnb_bakery'],
    ['fnb',    'fastfood_ethiopian'],
  ]

  for (const [parent, sub] of serviceSubtypes) {
    it(`(${parent}/${sub}) → isServiceBased = true`, () => {
      const eff = getEffectiveType(parent, sub)
      expect(getBusinessConfig(eff).isServiceBased).toBe(true)
    })
  }
  for (const [parent, sub] of productSubtypes) {
    it(`(${parent}/${sub}) → isServiceBased = false`, () => {
      const eff = getEffectiveType(parent, sub)
      expect(getBusinessConfig(eff).isServiceBased).toBe(false)
    })
  }
})
describe('serviceUnitsForType - measurement units per provider type', () => {
  const values = (t: string, s?: string | null) => serviceUnitsForType(t, s).map(o => o.value)
  it('engineering / architecture list covers measurement units', () => {
    const v = values('service', 'service_architecture')
    for (const x of ['m','cm','mm','km','m2','m3','ft','ft2','ft3','kg','ton','quintal','bag','sack','piece','set','point','roll','bundle','trip','hour','day','month']) {
      expect(v).toContain(x)
    }
  })
  it('woodwork list covers timber units for both service and retail furniture', () => {
    const v = values('service', 'service_furniture')
    for (const x of ['plank','sheet','bundle','m','cm','mm','m2','m3','ft','ft2','ft3']) {
      expect(v).toContain(x)
    }
    expect(values('retail', 'retail_furniture')).toEqual(expect.arrayContaining(['plank', 'sheet']))
  })
  it('every service list offers fixed (no-unit) and custom options', () => {
    const cases: Array<[string, string | null]> = [
      ['service', 'service_repairs'], ['service', 'salon_general'], ['service', 'salon_mens'],
      ['service', 'salon_womens'], ['service', 'spa'], ['service', 'service_general'],
      ['service', 'service_carwash'], ['service', 'service_creative'],
      ['service', 'service_laundry'], ['service', 'service_tailoring'],
      ['salon', null], ['service', null], ['retail', 'retail_cosmetics'],
    ]
    for (const [t, s] of cases) {
      const v = values(t, s)
      expect(v).toContain(FIXED_UNIT)
      expect(v).toContain('other')
    }
  })
  it('salon providers keep session/hour units', () => {
    expect(values('service', 'salon_mens')).toEqual(expect.arrayContaining(['session', 'hour']))
  })
  it('displayUnit hides only the fixed sentinel', () => {
    expect(displayUnit(FIXED_UNIT)).toBe('')
    expect(displayUnit('m2')).toBe('m2')
    expect(displayUnit(null)).toBe('')
  })
})
