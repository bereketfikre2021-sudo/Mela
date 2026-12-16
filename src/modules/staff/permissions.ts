/**
 * Role permission presets and helpers — Phase 12.
 *
 * Role presets are the defaults when creating a new staff member.
 * Owners can override any individual permission toggle.
 * Business-type awareness: some roles/permissions are hidden for
 * business types that don't need them (e.g. inventory for service businesses).
 */
import type { PermissionKey, StaffPermissions, StaffRole } from './types'
import type { BusinessType } from '../auth/businessConfig'

/** All permission keys in display order. */
export const ALL_PERMISSIONS: PermissionKey[] = [
  'pos',
  'cancel_sale',
  'manage_products',
  'stock_adjustments',
  'receive_purchases',
  'manage_customers',
  'manage_suppliers',
  'manage_expenses',
  'view_reports',
  'manage_staff',
  'manage_subscription',
  'manage_business_settings',
]

/** Permissions that only make sense for product/stock businesses */
const STOCK_ONLY_PERMISSIONS: PermissionKey[] = [
  'stock_adjustments',
  'receive_purchases',
  'manage_suppliers',
]

/** Permissions that only make sense for service businesses — none excluded currently */

/** Returns the permissions relevant for a given business type */
export function getPermissionsForType(type: BusinessType | string): PermissionKey[] {
  // A business is service-based when its effective type is any of these.
  // Using an explicit set here avoids importing businessConfig (circular dep risk)
  // and mirrors the isServiceBased = true entries in CONFIGS.
  const SERVICE_TYPES = new Set([
    'service', 'salon', 'salon_mens', 'salon_womens', 'spa',
  ])
  const isServiceBased = SERVICE_TYPES.has(type)
  const isPersonal = type === 'personal'
  if (isPersonal) return ['manage_expenses', 'view_reports']
  if (isServiceBased) return ALL_PERMISSIONS.filter(p => !STOCK_ONLY_PERMISSIONS.includes(p))
  return ALL_PERMISSIONS
}

/** Returns the roles relevant for a given business type */
export function getRolesForType(type: BusinessType | string): StaffRole[] {
  const SERVICE_TYPES = new Set([
    'service', 'salon', 'salon_mens', 'salon_womens', 'spa',
  ])
  const isServiceBased = SERVICE_TYPES.has(type)
  const isPersonal = type === 'personal'
  if (isPersonal) return ['accountant']
  if (isServiceBased) {
    // No inventory role for service businesses — they don't track stock
    return ['manager', 'cashier', 'accountant']
  }
  return ['manager', 'cashier', 'inventory', 'accountant']
}

/** Deny-all template — used as the base for unknown roles. */
const DENY_ALL: StaffPermissions = {
  pos:                      false,
  cancel_sale:              false,
  manage_products:          false,
  stock_adjustments:        false,
  receive_purchases:        false,
  manage_customers:         false,
  manage_suppliers:         false,
  manage_expenses:          false,
  view_reports:             false,
  manage_staff:             false,
  manage_subscription:      false,
  manage_business_settings: false,
}

/** Role permission presets. Keys map to DB get_default_permissions() result. */
export const ROLE_DEFAULTS: Record<StaffRole, StaffPermissions> = {
  manager: {
    ...DENY_ALL,
    pos:               true,
    cancel_sale:       true,
    manage_products:   true,
    stock_adjustments: true,
    receive_purchases: true,
    manage_customers:  true,
    manage_suppliers:  true,
    manage_expenses:   true,
    view_reports:      true,
  },
  cashier: {
    ...DENY_ALL,
    pos:              true,
    manage_customers: true,
  },
  inventory: {
    ...DENY_ALL,
    manage_products:   true,
    stock_adjustments: true,
    receive_purchases: true,
    manage_suppliers:  true,
  },
  accountant: {
    ...DENY_ALL,
    manage_expenses: true,
    view_reports:    true,
  },
}

export function getDefaultPermissions(role: StaffRole): StaffPermissions {
  return { ...ROLE_DEFAULTS[role] }
}

/** Owner always has all permissions. */
export const OWNER_PERMISSIONS: StaffPermissions = {
  pos:                      true,
  cancel_sale:              true,
  manage_products:          true,
  stock_adjustments:        true,
  receive_purchases:        true,
  manage_customers:         true,
  manage_suppliers:         true,
  manage_expenses:          true,
  view_reports:             true,
  manage_staff:             true,
  manage_subscription:      true,
  manage_business_settings: true,
}

/**
 * Compute SHA-256 hex of a string using the Web Crypto API.
 * Used to hash the 4-digit PIN before sending to the server.
 * NOTE: SHA-256 is used because bcrypt is unavailable in browsers.
 * The Edge Function receives only the hash — the plain PIN never leaves the device.
 */
export async function hashPin(pin: string): Promise<string> {
  const encoder = new TextEncoder()
  const data    = encoder.encode(pin)
  const buffer  = await crypto.subtle.digest('SHA-256', data)
  return Array.from(new Uint8Array(buffer))
    .map(b => b.toString(16).padStart(2, '0'))
    .join('')
}

/**
 * Verify a PIN by hashing and comparing to the stored hash.
 * Returns true if they match.
 */
export async function verifyPin(pin: string, storedHash: string): Promise<boolean> {
  const hash = await hashPin(pin)
  return hash === storedHash
}
