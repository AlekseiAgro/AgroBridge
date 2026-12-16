import { isProductCategory, type ProductCategory } from '@agrobridge/shared';

/**
 * Marketplace category stills, keyed by stable ProductCategory ids.
 * Paths are locale-independent. Do not resolve images from labels or filenames
 * via partial string matching. Categories without a dedicated still resolve
 * to `other`.
 */
export const CATEGORY_MEDIA: Partial<Record<ProductCategory, string>> & {
  other: string;
} = {
  fruits: '/images/categories/fruits.jpg',
  vegetables: '/images/categories/vegetables.jpg',
  berries: '/images/categories/berries.jpg',
  nuts: '/images/categories/nuts.jpg',
  wine: '/images/categories/wine.jpg',
  dairy: '/images/categories/dairy.jpg',
  honey: '/images/categories/honey.jpg',
  mineralWater: '/images/categories/mineralWater.jpg',
  spices: '/images/categories/spices.jpg',
  tea: '/images/categories/tea.jpg',
  bayLeaf: '/images/categories/bayLeaf.jpg',
  essentialOils: '/images/categories/essentialOils.jpg',
  organic: '/images/categories/organic.jpg',
  other: '/images/categories/other.jpg',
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
  return CATEGORY_MEDIA[resolveProductCategory(category)] ?? CATEGORY_MEDIA.other;
}
