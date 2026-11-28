/**
 * Product categories per business type.
 * Predefined for fast selection — "Other" always available as escape hatch.
 */

export const PRODUCT_CATEGORIES: Record<string, string[]> = {
  // Retail — general merchandise
  retail: [
    'Beverages', 'Food & Snacks', 'Household', 'Clothing',
    'Electronics', 'Stationery', 'Medicine', 'Cosmetics & Beauty',
    'Baby & Kids', 'Other',
  ],
  // Cosmetics shop
  cosmetics: [
    'Skincare', 'Makeup', 'Hair Care', 'Body Care',
    'Fragrance', 'Nail Care', 'Supplements', 'Accessories', 'Other',
  ],
  // Café / coffee house
  fnb: [
    'Hot Drinks', 'Cold Drinks', 'Juices', 'Food',
    'Snacks', 'Combos', 'Seasonal', 'Other',
  ],
  // Fast food / restaurant
  fastfood: [
    'Main Dishes', 'Sides', 'Drinks', 'Sandwiches & Wraps',
    'Salads', 'Desserts', 'Combos', 'Other',
  ],
  // Bakery
  bakery: [
    'Bread', 'Pastry', 'Cake', 'Cookie & Biscuit',
    'Savory', 'Seasonal', 'Drinks', 'Other',
  ],
  // Service / repair
  service: [
    'Repair', 'Consultation', 'Installation', 'Maintenance',
    'Subscription', 'Package', 'Other',
  ],
  // Salon & spa
  salon: [
    'Hair', 'Nails', 'Skin', 'Massage',
    'Waxing', 'Makeup', 'Packages', 'Products', 'Other',
  ],
  // Baltina / spice shop
  baltina: [
    'Berbere & Spices', 'Mitmita', 'Shiro', 'Legumes & Grains',
    'Oil & Butter', 'Herbs', 'Ready Mixes', 'Other',
  ],
  // Personal finance
  personal: [
    'Income', 'Savings', 'Investment', 'Other',
  ],
}

/** Returns the category list for a given business type, falls back to retail. */
export function getCategoriesForType(type: string): string[] {
  return PRODUCT_CATEGORIES[type] ?? PRODUCT_CATEGORIES.retail
}
