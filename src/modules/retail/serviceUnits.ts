/**
 * Business-aware unit options for service items.
 *
 * Returns the most relevant unit choices for a given business type/subtype
 * so that construction firms see m/m²/m³ while salons see session/hour.
 * Every list ends with 'other' so users can always enter a custom unit.
 */

export interface UnitOption {
  value: string
  /** i18n key under products.form.units.* */
  labelKey: string
}

function u(value: string): UnitOption {
  return { value, labelKey: value }
}

// ── Unit sets ──────────────────────────────────────────────────────────────

const CONSTRUCTION_UNITS: UnitOption[] = [
  u('m'), u('m2'), u('m3'), u('kg'), u('ton'), u('piece'), u('set'), u('job'), u('other'),
]

const ELECTRICAL_SANITARY_UNITS: UnitOption[] = [
  u('point'), u('piece'), u('m'), u('set'), u('job'), u('other'),
]

const SALON_SPA_UNITS: UnitOption[] = [
  u('session'), u('hour'), u('job'), u('other'),
]

const LAUNDRY_TAILORING_UNITS: UnitOption[] = [
  u('piece'), u('set'), u('job'), u('hour'), u('other'),
]

const CARWASH_UNITS: UnitOption[] = [
  u('job'), u('hour'), u('other'),
]

const CREATIVE_UNITS: UnitOption[] = [
  u('job'), u('hour'), u('session'), u('piece'), u('other'),
]

const FURNITURE_UNITS: UnitOption[] = [
  u('piece'), u('set'), u('m'), u('job'), u('other'),
]

const GENERAL_SERVICE_UNITS: UnitOption[] = [
  u('session'), u('hour'), u('day'), u('job'), u('piece'), u('unit'), u('other'),
]

// ── Map ────────────────────────────────────────────────────────────────────

const SUBTYPE_UNITS: Record<string, UnitOption[]> = {
  // Architecture now includes furnishing/finishing — same measurement units
  service_architecture: CONSTRUCTION_UNITS,
  service_repairs:      ELECTRICAL_SANITARY_UNITS,
  service_creative:     CREATIVE_UNITS,
  // service_furniture kept for backward compat (existing businesses)
  service_furniture:    FURNITURE_UNITS,
  service_carwash:      CARWASH_UNITS,
  service_laundry:      LAUNDRY_TAILORING_UNITS,
  service_tailoring:    LAUNDRY_TAILORING_UNITS,
  service_general:      GENERAL_SERVICE_UNITS,
  // retail_furniture uses same units as service_furniture
  retail_furniture:     FURNITURE_UNITS,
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
 * type and optional subtype. Falls back to general service units.
 */
export function serviceUnitsForType(
  businessType: string,
  subtype?: string | null
): UnitOption[] {
  if (subtype && SUBTYPE_UNITS[subtype]) return SUBTYPE_UNITS[subtype]
  if (TYPE_UNITS[businessType]) return TYPE_UNITS[businessType]
  return GENERAL_SERVICE_UNITS
}
