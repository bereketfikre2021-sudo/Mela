/**
 * Business creation smoke-tests.
 *
 * Simulates the full OnboardingPage creation logic for every parent type and
 * every subtype without touching the network. Catches:
 *   - Missing / mis-keyed subtype configs
 *   - getEffectiveType() returning a type with no CONFIGS entry
 *   - getBusinessConfig() falling back to 'retail' silently
 *   - Starter products missing required fields (name, unit)
 *   - Parent types missing from TYPES_WITH_SUBTYPES producing no subtype step
 *   - DB constraint violations (checks the allowed type + subtype values)
 */

import { describe, it, expect } from 'vitest'
import {
  ALL_BUSINESS_TYPES,
  getBusinessConfig,
  getEffectiveType,
  type ParentBusinessType,
} from '../modules/auth/businessConfig'
import {
  TYPES_WITH_SUBTYPES,
  getSubtypesForType,
  getSubtypeConfig,
  type Subtype,
} from '../modules/auth/serviceSubtypes'

// ── Mirrors the DB check constraint added in migration 0049 ─────────────────
const ALLOWED_PARENT_TYPES = new Set(['retail', 'fnb', 'service', 'personal'])
const ALLOWED_SUBTYPES = new Set([
  // retail
  'retail_grocery', 'retail_stationery', 'retail_electronics',
  'retail_clothing', 'retail_hardware', 'retail_general',
  'retail_cosmetics', 'retail_baltina',
  // food & beverage
  'fnb_coffeehouse', 'fnb_cafe', 'fnb_bakery',
  'fastfood_ethiopian', 'fastfood_shawarma', 'fastfood_burgerandpizza',
  'fastfood_juice', 'fastfood_breakfast', 'fastfood_general',
  // services
  'service_repairs', 'service_creative', 'service_architecture',
  'service_furniture', 'service_carwash', 'service_laundry',
  'service_tailoring', 'service_general',
  'salon_mens', 'salon_womens', 'spa', 'salon_general',
])

// ── Helper: mirrors OnboardingPage handleSubmit logic ───────────────────────
function simulateCreate(parentType: ParentBusinessType, subtype: string | null) {
  // 1. Build the BusinessInput the way OnboardingPage does
  const effectiveType = getEffectiveType(parentType, subtype)
  const input = {
    name:       'Test Business',
    type:       parentType,
    subtype,
    owner_name: parentType === 'personal' ? 'Test Business' : 'Test Owner',
    phone:      '+251911000000',
    language:   'en' as const,
    closing_time: parentType === 'personal' ? null : '22:00',
  }

  // 2. Resolve config and products (mirrors OnboardingPage)
  const subtypeConf  = subtype ? getSubtypeConfig(subtype as Subtype) : undefined
  const parentConfig = getBusinessConfig(effectiveType)
  const products     = subtypeConf?.starterProducts ?? parentConfig.starterProducts
  const isService    = parentConfig.isServiceBased

  return { input, effectiveType, parentConfig, subtypeConf, products, isService }
}

import {
  isBusinessLimitError,
  isPersonalWorkspaceDuplicate,
} from '../lib/errorMessage'
// ── Creation-error classification mirrors OnboardingPage branches ───────────
// The old client code swallowed ANY insert error containing
// "duplicate|unique|constraint" as a benign duplicate. These tests pin the
// exact benign/blocked message shapes so a regression fails loudly here.
describe('business-creation error classification', () => {
  it('treats only the personal-workspace unique-index error as a duplicate', () => {
    expect(isPersonalWorkspaceDuplicate(
      'duplicate key value violates unique constraint "businesses_owner_personal_unique"'
    )).toBe(true)
    expect(isPersonalWorkspaceDuplicate(
      'duplicate key value violates unique constraint "businesses_owner_id_key"'
    )).toBe(false)
    expect(isPersonalWorkspaceDuplicate(
      'null value in column "subtype" violates not-null constraint'
    )).toBe(false)
    expect(isPersonalWorkspaceDuplicate(null)).toBe(false)
  })
  it('classifies plan-limit messages from check_business_limit()', () => {
    expect(isBusinessLimitError(
      'Business limit reached for your plan (standard). Maximum 1 business(es). Upgrade to add more.'
    )).toBe(true)
    expect(isBusinessLimitError('You can register a maximum of 3 businesses')).toBe(true)
    expect(isBusinessLimitError(
      'new row violates row-level security policy for table "businesses"'
    )).toBe(false)
    expect(isBusinessLimitError('duplicate key value violates unique constraint')).toBe(false)
  })
  })

describe('ALL_BUSINESS_TYPES — 3 user-selectable categories (personal is auto-provisioned)', () => {
  it('exports exactly 3 types', () => {
    expect(ALL_BUSINESS_TYPES).toHaveLength(3)
  })

  it('contains retail, fnb, service (personal is auto-provisioned)', () => {
    const types = ALL_BUSINESS_TYPES.map(c => c.type)
    expect(types).toEqual(['retail', 'fnb', 'service'])
  })

  it('every parent type passes the DB check constraint', () => {
    for (const cfg of ALL_BUSINESS_TYPES) {
      expect(ALLOWED_PARENT_TYPES.has(cfg.type), `type '${cfg.type}' not in DB constraint`).toBe(true)
    }
  })
})

describe('TYPES_WITH_SUBTYPES — 3 parents have a sub-type picker', () => {
  it('is exactly retail, fnb, service', () => {
    expect(TYPES_WITH_SUBTYPES).toEqual(expect.arrayContaining(['retail', 'fnb', 'service']))
    expect(TYPES_WITH_SUBTYPES).not.toContain('personal')
  })
})

describe('Every parent type — creation flow', () => {
  for (const cfg of ALL_BUSINESS_TYPES) {
    const { type } = cfg
    const hasSubtypes = TYPES_WITH_SUBTYPES.includes(type)

    describe(`Parent: ${type}`, () => {
      if (!hasSubtypes) {
        it('creates with null subtype — no crash, correct config', () => {
          const { input, parentConfig, products } = simulateCreate(type, null)
          expect(input.type).toBe(type)
          expect(input.subtype).toBeNull()
          expect(parentConfig).toBeDefined()
          expect(parentConfig.type).toBe(type)
          // products is an array (may be empty for personal)
          expect(Array.isArray(products)).toBe(true)
        })
      } else {
        const subtypes = getSubtypesForType(type)

        it(`has at least 1 subtype option`, () => {
          expect(subtypes.length).toBeGreaterThan(0)
        })

        for (const subtypeCfg of subtypes) {
          const sub = subtypeCfg.subtype

          it(`${type} / ${sub} — passes DB constraints`, () => {
            expect(ALLOWED_PARENT_TYPES.has(type), `parent '${type}' not allowed`).toBe(true)
            expect(ALLOWED_SUBTYPES.has(sub),      `subtype '${sub}' not in constraint`).toBe(true)
          })

          it(`${type} / ${sub} — parentType field matches`, () => {
            expect(subtypeCfg.parentType).toBe(type)
          })

          it(`${type} / ${sub} — creation flow resolves config without fallback`, () => {
            const { input, effectiveType, parentConfig, subtypeConf, products } =
              simulateCreate(type, sub)

            // Input stored in DB
            expect(input.type).toBe(type)
            expect(input.subtype).toBe(sub)

            // getEffectiveType must return a known type (not fall back silently to retail)
            const knownTypes = [
              'retail','fnb','fastfood','bakery','service',
              'cosmetics','salon','salon_mens','salon_womens','spa','baltina','personal',
            ]
            expect(knownTypes).toContain(effectiveType)

            // getBusinessConfig must not silently fall back to retail for a different type
            if (effectiveType !== 'retail') {
              expect(parentConfig.type).not.toBe('retail')
            }

            // subtypeConf must be found (not undefined)
            expect(subtypeConf).toBeDefined()

            // Products must be an array
            expect(Array.isArray(products)).toBe(true)
          })

          it(`${type} / ${sub} — every starter product has name + unit`, () => {
            const { subtypeConf, parentConfig } = simulateCreate(type, sub)
            const products = subtypeConf?.starterProducts ?? parentConfig.starterProducts
            for (const p of products) {
              expect(p.name, `missing name in ${sub}`).toBeTruthy()
              expect(p.unit, `missing unit in ${sub} product "${p.name}"`).toBeTruthy()
            }
          })

          it(`${type} / ${sub} — isServiceBased is boolean`, () => {
            const { parentConfig } = simulateCreate(type, sub)
            expect(typeof parentConfig.isServiceBased).toBe('boolean')
          })
        }
      }
    })
  }
})

describe('getEffectiveType — legacy types resolve correctly', () => {
  const cases: [string, string | null, string][] = [
    // [parentType, subtype, expectedEffectiveType]
    ['retail',  'retail_cosmetics',       'cosmetics'],
    ['retail',  'retail_baltina',         'baltina'],
    ['fnb',     'fnb_bakery',             'bakery'],
    ['fnb',     'fastfood_ethiopian',     'fastfood'],
    ['fnb',     'fastfood_general',       'fastfood'],
    ['fnb',     'fnb_coffeehouse',        'fnb'],
    ['fnb',     'fnb_cafe',               'fnb'],
    ['service', 'salon_general',          'salon'],
    ['service', 'salon_mens',             'salon_mens'],
    ['service', 'salon_womens',           'salon_womens'],
    ['service', 'spa',                    'spa'],
    ['service', 'service_repairs',        'service'],
    ['retail',  'retail_grocery',         'retail'],
    ['retail',  null,                     'retail'],
    ['personal',null,                     'personal'],
  ]

  for (const [parent, subtype, expected] of cases) {
    it(`(${parent}, ${subtype ?? 'null'}) → ${expected}`, () => {
      expect(getEffectiveType(parent, subtype)).toBe(expected)
    })
  }
})

describe('getBusinessConfig — no silent retail fallback for known types', () => {
  const knownTypes = [
    'retail','fnb','fastfood','bakery','service',
    'cosmetics','salon','salon_mens','salon_womens','spa','baltina','personal',
  ]
  for (const t of knownTypes) {
    it(`getBusinessConfig('${t}') returns config with type='${t}'`, () => {
      const cfg = getBusinessConfig(t)
      expect(cfg.type).toBe(t)
    })
  }

  it('unknown type falls back to retail', () => {
    const cfg = getBusinessConfig('nonexistent_type')
    expect(cfg.type).toBe('retail')
  })
})

describe('DB migration 0049 — type remapping coverage', () => {
  // Verifies the migration covers every old type that existed pre-simplification
  const legacyToNew: [string, string, string][] = [
    ['retail',    'retail',   'retail_general'],
    ['fnb',       'fnb',      'fnb_cafe'],
    ['fastfood',  'fnb',      'fastfood_general'],
    ['bakery',    'fnb',      'fnb_bakery'],
    ['service',   'service',  'service_general'],
    ['cosmetics', 'retail',   'retail_cosmetics'],
    ['salon',     'service',  'salon_general'],
    ['baltina',   'retail',   'retail_baltina'],
    ['personal',  'personal', null as unknown as string],
  ]

  for (const [oldType, newParent, expectedSubtype] of legacyToNew) {
    it(`legacy '${oldType}' → parent '${newParent}', subtype '${expectedSubtype ?? 'null'}'`, () => {
      // The new parent must be in the DB constraint
      expect(ALLOWED_PARENT_TYPES.has(newParent)).toBe(true)
      // If a subtype is assigned, it must pass the subtype constraint
      if (expectedSubtype) {
        expect(ALLOWED_SUBTYPES.has(expectedSubtype)).toBe(true)
      }
      // Reconstruct the effective type from the new parent + subtype
      const eff = getEffectiveType(newParent, expectedSubtype)
      const cfg = getBusinessConfig(eff)
      // Must not silently fall back to 'retail' for non-retail legacy types
      if (oldType !== 'retail') {
        expect(cfg.type).not.toBe('retail')
      }
    })
  }
})
