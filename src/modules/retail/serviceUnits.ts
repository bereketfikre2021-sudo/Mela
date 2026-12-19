/**
 * Business-aware unit options for service items.
 *
 * Returns the most relevant unit choices for a given business type/subtype
 * so that engineering / construction / woodworking firms see measurement
 * units (m, cm, mm, m², m³, ft, kg, ton, plank …) while salons see
 * session/hour.
 *
 * Every list includes:
 *   - 'fixed'  : priced-per-agreement services sold without a unit
 *   - 'other'  : users can always enter a custom unit
 */

export interface UnitOption {
  value: string
  /** i18n key under products.form.units.* */
  labelKey: string
}

function u(value: string): UnitOption {
  return { value, labelKey: value }
}

/** Sentinel for fixed-price services sold without a measurement unit. */
export const FIXED_UNIT = 'fixed'

// ── Unit sets ──────────────────────────────────────────────────────────────

/**
 * Engineering / construction / architecture measurement units.
 * Covers length, area, volume, mass and common site quantities.
 */
const ENGINEERING_UNITS: UnitOption[] = [
  u(FIXED_UNIT),
  u('job'), u('m'), u('cm'), u('mm'), u('km'),
  u('m2'), u('m3'), u('ft'), u('ft2'), u('ft3'),
  u('kg'), u('g'), u('ton'), u('quintal'),
  u('bag'), u('sack'), u('piece'), u('set'), u('point'),
  u('roll'), u('bundle'), u('trip'),
  u('hour'), u('day'), u('month'),
  u('other'),
]

/** Woodworking / furniture-making units (timber + finished work). */
const WOODWORK_UNITS: UnitOption[] = [
  u(FIXED_UNIT),
  u('job'), u('piece'), u('set'),
  u('plank'), u('sheet'), u('bundle'),
  u('m'), u('cm'), u('mm'), u('m2'), u('m3'),
  u('ft'), u('ft2'), u('ft3'),
  u('kg'), u('bag'),
  u('hour'), u('day'),
  u('other'),
]

const ELECTRICAL_SANITARY_UNITS: UnitOption[] = [
  u(FIXED_UNIT),
  u('point'), u('piece'), u('m'), u('cm'), u('roll'), u('bundle'),
  u('set'), u('job'), u('trip'), u('hour'), u('day'),
  u('other'),
]

const SALON_SPA_UNITS: UnitOption[] = [
  u(FIXED_UNIT), u('session'), u('hour'), u('day'), u('month'), u('job'), u('piece'), u('other'),
]

const LAUNDRY_TAILORING_UNITS: UnitOption[] = [
  u(FIXED_UNIT), u('piece'), u('set'), u('kg'), u('m'), u('job'), u('hour'), u('other'),
]

const CARWASH_UNITS: UnitOption[] = [
  u(FIXED_UNIT), u('job'), u('hour'), u('other'),
]

const CREATIVE_UNITS: UnitOption[] = [
  u(FIXED_UNIT), u('job'), u('hour'), u('session'), u('day'), u('month'), u('piece'), u('other'),
]

const GENERAL_SERVICE_UNITS: UnitOption[] = [
  u(FIXED_UNIT),
  u('session'), u('hour'), u('day'), u('month'), u('job'),
  u('piece'), u('set'), u('unit'),
  u('m'), u('m2'), u('m3'), u('kg'), u('ton'),
  u('other'),
]

// ── Map ────────────────────────────────────────────────────────────────────

const SUBTYPE_UNITS: Record<string, UnitOption[]> = {
  // Architecture / civil engineering share the full measurement set
  service_architecture: ENGINEERING_UNITS,
  service_repairs:      ELECTRICAL_SANITARY_UNITS,
  service_creative:     CREATIVE_UNITS,
  // service_furniture kept for backward compat (existing businesses)
  service_furniture:    WOODWORK_UNITS,
  service_carwash:      CARWASH_UNITS,
  service_laundry:      LAUNDRY_TAILORING_UNITS,
  service_tailoring:    LAUNDRY_TAILORING_UNITS,
  service_general:      GENERAL_SERVICE_UNITS,
  // retail_furniture uses same units as service_furniture
  retail_furniture:     WOODWORK_UNITS,
  salon_general:        SALON_SPA_UNITS,
  salon_mens:           SALON_SPA_UNITS,
  salon_womens:         SALON_SPA_UNITS,
  spa:                  SALON_SPA_UNITS,
}

// Also map by parent business type for businesses that don't use subtypes
const TYPE_UNITS: Record<string, UnitOption[]> = {
  service:  GENERAL_SERVICE_UNITS,
  salon:    SALON_SPA_UNITS,
}

/**
 * Returns the relevant unit options for a service item given the business
 * type and optional subtype. Falls back to general service units. The
 * returned list always contains 'fixed' and 'other' as safety, even if a
 * future unit set forgets them.
 */
export function serviceUnitsForType(
  businessType: string,
  subtype?: string | null
): UnitOption[] {
  const base =
    (subtype && SUBTYPE_UNITS[subtype]) ||
    TYPE_UNITS[businessType] ||
    GENERAL_SERVICE_UNITS
  const values = new Set(base.map(o => o.value))
  if (values.has(FIXED_UNIT)) return base
  return [u(FIXED_UNIT), ...base]
}

/**
 * Unit suffix for display next to a quantity. Fixed-price services have no
 * unit, so nothing is appended for them.
 */
export function displayUnit(unit: string | null | undefined): string {
  return unit && unit !== FIXED_UNIT ? unit : ''
}
