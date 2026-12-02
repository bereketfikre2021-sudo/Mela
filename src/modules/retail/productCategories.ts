/**
 * Product categories per business type.
 * Values are i18n keys under products.categories.*
 */

export const PRODUCT_CATEGORIES: Record<string, string[]> = {
  retail:   ['beverages','food_snacks','household','clothing','electronics','stationery','medicine','cosmetics_beauty','baby_kids','other'],
  cosmetics:['skincare','makeup','hair_care','body_care','fragrance','nail_care','supplements','accessories','other'],
  fnb:      ['hot_drinks','cold_drinks','juices','food','snacks','combos','seasonal','other'],
  fastfood: ['main_dishes','sides','drinks','sandwiches_wraps','salads','desserts','combos','other'],
  bakery:   ['bread','pastry','cake','cookie_biscuit','savory','seasonal','drinks','other'],
  service:  ['repair','consultation','installation','maintenance','subscription','package','other'],
  salon:    ['hair','nails','skin','massage','waxing','makeup','packages','products','other'],
  salon_mens:   ['hair','packages','products','other'],
  salon_womens: ['hair','nails','skin','makeup','waxing','packages','products','other'],
  spa:          ['massage','skin','body_care','packages','other'],
  baltina:  ['berbere_spices','mitmita','shiro','legumes_grains','oil_butter','herbs','ready_mixes','other'],
  personal: ['income','savings','investment','other'],
}

export function getCategoriesForType(type: string): string[] {
  return PRODUCT_CATEGORIES[type] ?? PRODUCT_CATEGORIES.retail
}
