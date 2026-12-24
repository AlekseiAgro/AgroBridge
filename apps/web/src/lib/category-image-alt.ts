/**
 * Categories whose stills already have a localized visual description in
 * `catalog.categoryAlts`. Other category photographs fall back to the
 * localized category name rather than an invented scene description.
 */
export const CATEGORIES_WITH_IMAGE_ALTS = [
  'fruits',
  'vegetables',
  'berries',
  'nuts',
  'wine',
  'dairy',
  'honey',
  'mineralWater',
  'spices',
  'tea',
  'bayLeaf',
  'essentialOils',
  'organic',
  'other',
] as const;

const CATEGORY_IMAGE_ALT_SET = new Set<string>(CATEGORIES_WITH_IMAGE_ALTS);

export function hasCategoryImageAlt(category: string): boolean {
  return CATEGORY_IMAGE_ALT_SET.has(category);
}

type CatalogTranslator = {
  (key: string): string;
};

/** Localized alt text for a curated category photograph. */
export function getCategoryImageAlt(category: string, translate: CatalogTranslator): string {
  const key = hasCategoryImageAlt(category)
    ? `categoryAlts.${category}`
    : `categories.${category}`;
  return translate(key).trim();
}

export function getCategoryStillAlt(
  category: string,
  translate: CatalogTranslator,
): string {
  return getCategoryImageAlt(category, translate);
}
