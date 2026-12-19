/**
 * Retail module domain types — Phase 2.1–2.3 (products + sales).
 */

/** A persisted product row from public.products. */
export interface Product {
  id: string
  owner_id: string
  name: string
  sku: string | null
  selling_price: number
  cost_price: number | null
  stock_quantity: number
  unit: string
  low_stock_threshold: number | null
  image_url: string | null
  barcode: string | null
  expiry_date: string | null
  expiry_warning_days: number | null
  category: string | null
  sort_order: number
  /** True for service rows — no physical stock, no expiry, never deducts stock. */
  is_service: boolean
  /** Optional service duration in minutes (null = not applicable / not set). */
  duration_minutes: number | null
  created_at: string
  updated_at: string
}

/** Fields accepted when creating or updating a product. */
export interface ProductInput {
  name: string
  sku: string | null
  selling_price: number
  cost_price: number | null
  stock_quantity: number
  unit: string
  low_stock_threshold: number | null
  image_url: string | null
  barcode: string | null
  expiry_date?: string | null
  expiry_warning_days?: number | null
  category?: string | null
  sort_order?: number
  is_service?: boolean
  duration_minutes?: number | null
}

// ── Sales ─────────────────────────────────────────────────────────────────────
export type PaymentMethod = 'cash' | 'telebirr' | 'cbe_birr' | 'bank_transfer'
export type PaymentStatus = 'paid' | 'partial' | 'pending' | 'cancelled'

export interface Sale {
  id: string
  owner_id: string
  sale_number: string
  subtotal: number
  total: number
  amount_paid: number
  payment_method: PaymentMethod
  payment_status: PaymentStatus
  customer_name: string | null
  customer_id: string | null
  notes: string | null
  sold_at: string
  created_at: string
  updated_at: string
}

export interface SaleItem {
  id: string
  sale_id: string
  product_id: string | null
  product_name: string
  unit_price: number
  unit_cost: number | null
  quantity: number
  line_total: number
  created_at: string
}

export interface SaleWithItems extends Sale {
  sale_items: SaleItem[]
}

export interface CartItem {
  product: Product
  quantity: number
  /** Agreed price that overrides the catalogue selling_price for this line. */
  overridePrice?: number
}

export interface CheckoutPayload {
  owner_id: string
  business_id?: string | null
  sale_number: string
  payment_method: PaymentMethod
  idempotency_key: string
  items: { product_id: string; quantity: number; unit_price?: number }[]
  customer_name?: string | null
  customer_id?: string | null
  notes?: string | null
}

// ── Sale payments (F3) ────────────────────────────────────────────────────────
export interface SalePayment {
  id: string
  owner_id: string
  sale_id: string
  customer_id: string | null
  customer_name: string | null
  amount: number
  payment_method: PaymentMethod
  payment_date: string
  note: string | null
  idempotency_key: string
  created_at: string
}

export interface RecordSalePaymentPayload {
  owner_id: string
  sale_id: string
  amount: number
  payment_method: PaymentMethod
  payment_date: string
  note: string | null
  idempotency_key: string
}

export interface RecordSalePaymentResult {
  payment_id: string
  sale_id: string
  amount_paid: number | null
  balance_due: number | null
  payment_status: PaymentStatus | null
  already_exists: boolean
}

export function salePaymentStatus(total: number, amountPaid: number): PaymentStatus {
  const paid = amountPaid ?? 0
  if (paid >= total) return 'paid'
  if (paid > 0)      return 'partial'
  return 'pending'
}

/**
 * Sentinel value used as stock_quantity for service items created before
 * migration 0050 added the is_service column. New code should use
 * is_service = true instead, but this sentinel must be preserved for
 * backward compatibility with existing rows.
 */
export const SERVICE_STOCK_SENTINEL = 999999

/**
 * Sentinel value used as low_stock_threshold to mark F&B / bakery menu
 * items that have stock tracking explicitly disabled (not the same as
 * having no threshold set). Rows with this value are treated as unlimited
 * for POS and stock display purposes.
 */
export const STOCK_TRACKING_DISABLED = -1

/**
 * Returns true when a menu item has stock tracking explicitly disabled.
 * Uses low_stock_threshold = STOCK_TRACKING_DISABLED as the sentinel value.
 * Applies to F&B / bakery menu items only; retail/service items are unaffected.
 */
export function isStockTrackingDisabled(p: Pick<Product, 'low_stock_threshold'>): boolean {
  return p.low_stock_threshold === STOCK_TRACKING_DISABLED
}

/**
 * Returns true when this product row represents a service.
 * Uses the explicit is_service flag; falls back to the legacy stock_quantity
 * sentinel (SERVICE_STOCK_SENTINEL) for rows created before migration 0050.
 */
export function isServiceItem(p: Pick<Product, 'is_service' | 'stock_quantity'>): boolean {
  return p.is_service || p.stock_quantity === SERVICE_STOCK_SENTINEL
}

/**
 * Returns true when qty can be added to the cart without hitting stock limits.
 * Services and tracking-disabled items are always unlimited.
 */
export function isUnlimitedStock(p: Pick<Product, 'is_service' | 'stock_quantity' | 'low_stock_threshold'>): boolean {
  return isServiceItem(p) || isStockTrackingDisabled(p)
}
