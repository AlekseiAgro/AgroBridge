import { isProductCategory, type ProductCategory } from '@agrobridge/shared';

/**
 * Marketplace category stills, keyed by stable ProductCategory ids.
 * Paths are locale-independent. Do not resolve images from labels or filenames
 * via partial string matching. Every selectable category has its own still.
 * Unknown ids resolve to `other`. Sources are recorded in
 * `category-image-credits.md`.
 */
export const CATEGORY_MEDIA: Record<ProductCategory, string> = {
  fruits: '/images/categories/fruits.jpg',
  vegetables: '/images/categories/vegetables.jpg',
  berries: '/images/categories/berries.jpg',
  nuts: '/images/categories/nuts.jpg',
  grains: '/images/categories/grains.jpg',
  legumes: '/images/categories/legumes.jpg',
  oilseeds: '/images/categories/oilseeds.jpg',
  mushrooms: '/images/categories/mushrooms.jpg',
  flowers: '/images/categories/flowers.jpg',
  spices: '/images/categories/spices.jpg',
  medicinalPlants: '/images/categories/medicinalPlants.jpg',
  essentialOils: '/images/categories/essentialOils.jpg',
  honey: '/images/categories/honey.jpg',
  dairy: '/images/categories/dairy.jpg',
  eggs: '/images/categories/eggs.jpg',
  milledProducts: '/images/categories/milledProducts.jpg',
  driedFruit: '/images/categories/driedFruit.jpg',
  preserves: '/images/categories/preserves.jpg',
  traditionalSweets: '/images/categories/traditionalSweets.jpg',
  vegetableOils: '/images/categories/vegetableOils.jpg',
  juices: '/images/categories/juices.jpg',
  tea: '/images/categories/tea.jpg',
  wine: '/images/categories/wine.jpg',
  spirits: '/images/categories/spirits.jpg',
  mineralWater: '/images/categories/mineralWater.jpg',
  fertilizers: '/images/categories/fertilizers.jpg',
  seeds: '/images/categories/seeds.jpg',
  growingSubstrates: '/images/categories/growingSubstrates.jpg',
  animalFeed: '/images/categories/animalFeed.jpg',
  packaging: '/images/categories/packaging.jpg',
  agriculturalSupplies: '/images/categories/agriculturalSupplies.jpg',
  irrigation: '/images/categories/irrigation.jpg',
  greenhouses: '/images/categories/greenhouses.jpg',
  agriculturalMachinery: '/images/categories/agriculturalMachinery.jpg',
  gardenTools: '/images/categories/gardenTools.jpg',
  processingEquipment: '/images/categories/processingEquipment.jpg',
  storageEquipment: '/images/categories/storageEquipment.jpg',
  beekeepingEquipment: '/images/categories/beekeepingEquipment.jpg',
  other: '/images/categories/other.jpg',
  organic: '/images/categories/organic.jpg',
  bayLeaf: '/images/categories/bayLeaf.jpg',
};

/** Home page tiles: selectable categories that have their own still, in taxonomy order. */
export const SHOWCASE_CATEGORIES = [
  'fruits',
  'vegetables',
  'berries',
  'nuts',
  'spices',
  'essentialOils',
  'honey',
  'dairy',
  'tea',
  'wine',
  'mineralWater',
] as const satisfies readonly ProductCategory[];

export function resolveProductCategory(
  category: string | null | undefined,
): ProductCategory {
  return category && isProductCategory(category) ? category : 'other';
}

export function getCategoryMediaUrl(category: string | null | undefined): string {
  return CATEGORY_MEDIA[resolveProductCategory(category)];
}
