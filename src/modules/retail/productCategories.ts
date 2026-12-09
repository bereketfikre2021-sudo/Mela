/**
 * Product/service categories per business type and sub-type.
 * Keys are i18n keys under products.categories.*
 *
 * Sub-types (e.g. retail_grocery) take priority over their parent type (retail).
 * getCategoriesForType() handles the fallback chain automatically.
 */

export const PRODUCT_CATEGORIES: Record<string, string[]> = {

  // ── Retail parent (generic fallback) ──────────────────────────────────────
  retail: [
    'beverages','food_snacks','household','clothing','electronics',
    'stationery','medicine','cosmetics_beauty','baby_kids','other',
  ],

  // ── Retail sub-types ──────────────────────────────────────────────────────
  retail_grocery: [
    'beverages','food_snacks','grains_legumes','cooking_essentials',
    'dairy_eggs','household','personal_care','baby_kids','other',
  ],
  retail_stationery: [
    'writing_supplies','notebooks_paper','desk_supplies','filing_storage',
    'printing','art_craft','office_equipment','other',
  ],
  retail_electronics: [
    'phone_accessories','charging_cables','audio','batteries_storage',
    'computer_accessories','networking','other',
  ],
  retail_clothing: [
    'mens_wear','womens_wear','traditional_wear','childrens_wear',
    'footwear','accessories','sportswear','other',
  ],
  retail_hardware: [
    'cement_masonry','steel_metal','wood_boards','paint_coatings',
    'plumbing','electrical','tools_fasteners','safety','other',
  ],
  retail_general: [
    'beverages','food_snacks','household','clothing','electronics',
    'stationery','medicine','other',
  ],

  // ── Liquor store ──────────────────────────────────────────────────────────
  retail_liquor: [
    'whisky','vodka','rum','gin','brandy_cognac',
    'wine','beer','tequila_spirits','mixers_accessories','other',
  ],

  // ── Furniture & Furnishing ────────────────────────────────────────────────
  retail_furniture: [
    'bedroom_furniture','living_room','kitchen_furniture','office_furniture',
    'outdoor_furniture','mattresses','curtains_blinds','decor','other',
  ],

  // ── Cosmetics ─────────────────────────────────────────────────────────────
  cosmetics: [
    'skincare','makeup','hair_care','body_care','fragrance',
    'nail_care','supplements','accessories','other',
  ],

  // ── Café / Coffee ─────────────────────────────────────────────────────────
  fnb: ['hot_drinks','cold_drinks','juices','food','snacks','combos','seasonal','other'],
  fnb_coffeehouse: [
    'espresso_drinks','tea_hot','cold_drinks','juices','smoothies',
    'pastry','snacks','combos','other',
  ],
  fnb_cafe: [
    'hot_drinks','cold_drinks','juices','food','pastry','snacks','combos','other',
  ],

  // ── Fast Food / Restaurant ────────────────────────────────────────────────
  fastfood: ['main_dishes','sides','drinks','sandwiches_wraps','salads','desserts','combos','other'],
  fastfood_ethiopian: [
    'injera_dishes','wot_stews','fasting_dishes','grills',
    'breakfast','drinks','sides','other',
  ],
  fastfood_shawarma: [
    'shawarma','ertib','eggs_toasts','sandwiches_wraps',
    'sides','drinks','other',
  ],
  fastfood_burgerandpizza: [
    'burgers','pizza','sandwiches_wraps','pasta',
    'sides','drinks','desserts','other',
  ],
  fastfood_juice: [
    'fresh_juices','smoothies','cold_drinks','hot_drinks','snacks','other',
  ],
  fastfood_breakfast: [
    'breakfast','eggs_toasts','pastry','hot_drinks','cold_drinks','juices','other',
  ],
  fastfood_general: [
    'main_dishes','sides','drinks','sandwiches_wraps','desserts','combos','other',
  ],

  // ── Bakery ────────────────────────────────────────────────────────────────
  bakery: ['bread','pastry','cake','cookie_biscuit','savory','seasonal','drinks','other'],

  // ── Services ──────────────────────────────────────────────────────────────
  service: ['repair','consultation','installation','maintenance','subscription','package','other'],
  service_repairs: [
    'electronics_repair','appliance_repair','vehicle_repair',
    'plumbing_repair','electrical_repair','other',
  ],
  service_creative: [
    'design','photography','videography','content_creation',
    'printing','other',
  ],
  service_architecture: [
    'design','consultation','drafting','project_management',
    'inspection','other',
  ],
  service_furniture: [
    'furniture_making','repair','installation','consultation','other',
  ],
  service_carwash: [
    'exterior_wash','interior_clean','full_detail',
    'waxing','other',
  ],
  service_laundry: [
    'washing','dry_cleaning','ironing','alterations','other',
  ],
  service_tailoring: [
    'stitching','alteration','embroidery','design_consultation','other',
  ],
  service_general: [
    'repair','consultation','installation','maintenance',
    'subscription','package','other',
  ],

  // ── Salon & Spa ───────────────────────────────────────────────────────────
  salon:        ['hair','nails','skin','massage','waxing','makeup','packages','products','other'],
  salon_mens:   ['hair','beard_shave','packages','products','other'],
  salon_womens: ['hair','nails','skin','makeup','waxing','packages','products','other'],
  spa:          ['massage','skin','body_care','steam_sauna','packages','products','other'],

  // ── Baltina / Spice shop ──────────────────────────────────────────────────
  baltina: [
    'berbere_spices','mitmita','shiro','legumes_grains',
    'oil_butter','herbs','ready_mixes','other',
  ],

  // ── Personal ──────────────────────────────────────────────────────────────
  personal: ['income','savings','investment','other'],
}

/**
 * Returns the category list for a given business type or sub-type.
 * Sub-types (e.g. retail_grocery) take priority; unknown types fall back to retail.
 */
export function getCategoriesForType(type: string): string[] {
  return PRODUCT_CATEGORIES[type] ?? PRODUCT_CATEGORIES.retail
}
