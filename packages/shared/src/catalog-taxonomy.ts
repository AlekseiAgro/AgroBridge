/**
 * Product taxonomy: two display groups and the leaf categories stored on
 * products, purchase requests and alert subscriptions.
 *
 * Only leaf ids are stored. Groups exist for navigation and presentation.
 * Names, descriptions and examples live in the web message files under
 * `catalog.categories`, `catalog.categoryGroups` and `catalog.categoryGuide`.
 */

/**
 * Selling units. Existing ids keep their order so stored values and
 * translations stay stable; units added later follow.
 */
export const PRODUCT_UNITS = [
  'kg',
  'ton',
  'box',
  'liter',
  'bottle',
  'piece',
  'gram',
  'milliliter',
  'bag',
  'pack',
  'dozen',
  'tray',
  'jar',
  'meter',
  'squareMeter',
  'cubicMeter',
  'roll',
  'set',
  'pallet',
] as const;

export type ProductUnit = (typeof PRODUCT_UNITS)[number];

export function isProductUnit(value: string): value is ProductUnit {
  return (PRODUCT_UNITS as readonly string[]).includes(value);
}

export const CATEGORY_GROUPS = ['products', 'supplies'] as const;

export type CategoryGroup = (typeof CATEGORY_GROUPS)[number];

/**
 * How availability, Growing, harvest or production planning and pre-order
 * wording work for a category:
 * - `crop`: cultivated produce; Growing, harvest window, forecast and season months apply.
 * - `produced`: made in batches; no Growing and no harvest fields.
 * - `planting`: seeds and planting material; planting-season months only.
 * - `supplies`: inputs and equipment; no Growing, no season.
 * - `legacy`: retired ids (`other`, `organic`); generic wording, no Growing.
 */
export const AVAILABILITY_PROFILES = ['crop', 'produced', 'planting', 'supplies', 'legacy'] as const;

export type AvailabilityProfile = (typeof AVAILABILITY_PROFILES)[number];

export type CatalogCategoryDefinition = {
  id: string;
  group: CategoryGroup;
  availabilityProfile: Exclude<AvailabilityProfile, 'legacy'>;
  /**
   * Buyer-demand and export-market signals. Independent of availability,
   * Growing and harvest or production planning.
   */
  marketOpportunity: boolean;
  /** Unit preselected when a seller or buyer picks this category. */
  defaultUnit: ProductUnit;
  /**
   * Units listed first, in this order. Every other unit stays selectable;
   * this list never restricts what may be stored.
   */
  units: readonly ProductUnit[];
};

/** Selectable categories in display order. */
export const CATALOG_CATEGORIES = [
  {
    id: 'fruits',
    group: 'products',
    availabilityProfile: 'crop',
    marketOpportunity: true,
    defaultUnit: 'kg',
    units: ['kg', 'ton', 'box'],
  },
  {
    id: 'vegetables',
    group: 'products',
    availabilityProfile: 'crop',
    marketOpportunity: true,
    defaultUnit: 'kg',
    units: ['kg', 'ton', 'box'],
  },
  {
    id: 'berries',
    group: 'products',
    availabilityProfile: 'crop',
    marketOpportunity: true,
    defaultUnit: 'kg',
    units: ['kg', 'box'],
  },
  {
    id: 'nuts',
    group: 'products',
    availabilityProfile: 'crop',
    marketOpportunity: true,
    defaultUnit: 'kg',
    units: ['kg', 'ton', 'box'],
  },
  {
    id: 'grains',
    group: 'products',
    availabilityProfile: 'crop',
    marketOpportunity: true,
    defaultUnit: 'ton',
    units: ['ton', 'kg', 'bag'],
  },
  {
    id: 'legumes',
    group: 'products',
    availabilityProfile: 'crop',
    marketOpportunity: true,
    defaultUnit: 'kg',
    units: ['kg', 'ton', 'bag'],
  },
  {
    id: 'oilseeds',
    group: 'products',
    availabilityProfile: 'crop',
    marketOpportunity: true,
    defaultUnit: 'ton',
    units: ['ton', 'kg', 'bag'],
  },
  {
    id: 'mushrooms',
    group: 'products',
    availabilityProfile: 'crop',
    marketOpportunity: true,
    defaultUnit: 'kg',
    units: ['kg', 'box'],
  },
  {
    id: 'flowers',
    group: 'products',
    availabilityProfile: 'crop',
    marketOpportunity: true,
    defaultUnit: 'piece',
    units: ['piece', 'box', 'pack'],
  },
  {
    id: 'spices',
    group: 'products',
    availabilityProfile: 'crop',
    marketOpportunity: true,
    defaultUnit: 'kg',
    units: ['kg', 'gram', 'bag', 'pack'],
  },
  {
    id: 'medicinalPlants',
    group: 'products',
    availabilityProfile: 'crop',
    marketOpportunity: true,
    defaultUnit: 'kg',
    units: ['kg', 'gram', 'ton', 'pack'],
  },
  {
    id: 'essentialOils',
    group: 'products',
    availabilityProfile: 'produced',
    marketOpportunity: true,
    defaultUnit: 'liter',
    units: ['liter', 'kg', 'milliliter', 'bottle'],
  },
  {
    id: 'honey',
    group: 'products',
    availabilityProfile: 'produced',
    marketOpportunity: true,
    defaultUnit: 'kg',
    units: ['kg', 'gram', 'liter', 'jar'],
  },
  {
    id: 'dairy',
    group: 'products',
    availabilityProfile: 'produced',
    marketOpportunity: true,
    defaultUnit: 'kg',
    units: ['kg', 'liter', 'piece', 'bottle'],
  },
  {
    id: 'eggs',
    group: 'products',
    availabilityProfile: 'produced',
    marketOpportunity: true,
    defaultUnit: 'piece',
    units: ['piece', 'dozen', 'tray'],
  },
  {
    id: 'milledProducts',
    group: 'products',
    availabilityProfile: 'produced',
    marketOpportunity: true,
    defaultUnit: 'kg',
    units: ['kg', 'ton', 'bag'],
  },
  {
    id: 'driedFruit',
    group: 'products',
    availabilityProfile: 'produced',
    marketOpportunity: true,
    defaultUnit: 'kg',
    units: ['kg', 'ton', 'box', 'pack'],
  },
  {
    id: 'preserves',
    group: 'products',
    availabilityProfile: 'produced',
    marketOpportunity: true,
    defaultUnit: 'jar',
    units: ['jar', 'kg', 'piece', 'box'],
  },
  {
    id: 'traditionalSweets',
    group: 'products',
    availabilityProfile: 'produced',
    marketOpportunity: true,
    defaultUnit: 'kg',
    units: ['kg', 'piece', 'box', 'pack'],
  },
  {
    id: 'vegetableOils',
    group: 'products',
    availabilityProfile: 'produced',
    marketOpportunity: true,
    defaultUnit: 'liter',
    units: ['liter', 'milliliter', 'bottle'],
  },
  {
    id: 'juices',
    group: 'products',
    availabilityProfile: 'produced',
    marketOpportunity: true,
    defaultUnit: 'liter',
    units: ['liter', 'milliliter', 'bottle', 'box'],
  },
  {
    id: 'tea',
    group: 'products',
    availabilityProfile: 'crop',
    marketOpportunity: true,
    defaultUnit: 'kg',
    units: ['kg', 'gram', 'pack'],
  },
  {
    id: 'wine',
    group: 'products',
    availabilityProfile: 'produced',
    marketOpportunity: true,
    defaultUnit: 'bottle',
    units: ['bottle', 'liter'],
  },
  {
    id: 'spirits',
    group: 'products',
    availabilityProfile: 'produced',
    marketOpportunity: true,
    defaultUnit: 'bottle',
    units: ['bottle', 'liter'],
  },
  {
    id: 'mineralWater',
    group: 'products',
    availabilityProfile: 'produced',
    marketOpportunity: true,
    defaultUnit: 'liter',
    units: ['liter', 'bottle', 'box'],
  },
  {
    id: 'fertilizers',
    group: 'supplies',
    availabilityProfile: 'supplies',
    marketOpportunity: false,
    defaultUnit: 'kg',
    units: ['kg', 'ton', 'liter', 'bag', 'pack'],
  },
  {
    id: 'seeds',
    group: 'supplies',
    availabilityProfile: 'planting',
    marketOpportunity: false,
    defaultUnit: 'kg',
    units: ['kg', 'piece', 'gram', 'pack'],
  },
  {
    id: 'growingSubstrates',
    group: 'supplies',
    availabilityProfile: 'supplies',
    marketOpportunity: false,
    defaultUnit: 'liter',
    units: ['liter', 'cubicMeter', 'bag', 'kg'],
  },
  {
    id: 'animalFeed',
    group: 'supplies',
    availabilityProfile: 'supplies',
    marketOpportunity: false,
    defaultUnit: 'kg',
    units: ['kg', 'ton', 'bag'],
  },
  {
    id: 'packaging',
    group: 'supplies',
    availabilityProfile: 'supplies',
    marketOpportunity: false,
    defaultUnit: 'piece',
    units: ['piece', 'box', 'pack', 'pallet'],
  },
  {
    id: 'agriculturalSupplies',
    group: 'supplies',
    availabilityProfile: 'supplies',
    marketOpportunity: false,
    defaultUnit: 'piece',
    units: ['piece', 'meter', 'squareMeter', 'roll', 'kg'],
  },
  {
    id: 'irrigation',
    group: 'supplies',
    availabilityProfile: 'supplies',
    marketOpportunity: false,
    defaultUnit: 'piece',
    units: ['piece', 'meter', 'set'],
  },
  {
    id: 'greenhouses',
    group: 'supplies',
    availabilityProfile: 'supplies',
    marketOpportunity: false,
    defaultUnit: 'piece',
    units: ['piece', 'squareMeter', 'set'],
  },
  {
    id: 'agriculturalMachinery',
    group: 'supplies',
    availabilityProfile: 'supplies',
    marketOpportunity: false,
    defaultUnit: 'piece',
    units: ['piece', 'set'],
  },
  {
    id: 'gardenTools',
    group: 'supplies',
    availabilityProfile: 'supplies',
    marketOpportunity: false,
    defaultUnit: 'piece',
    units: ['piece', 'set'],
  },
  {
    id: 'processingEquipment',
    group: 'supplies',
    availabilityProfile: 'supplies',
    marketOpportunity: false,
    defaultUnit: 'piece',
    units: ['piece', 'set'],
  },
  {
    id: 'storageEquipment',
    group: 'supplies',
    availabilityProfile: 'supplies',
    marketOpportunity: false,
    defaultUnit: 'piece',
    units: ['piece', 'set', 'cubicMeter'],
  },
  {
    id: 'beekeepingEquipment',
    group: 'supplies',
    availabilityProfile: 'supplies',
    marketOpportunity: false,
    defaultUnit: 'piece',
    units: ['piece', 'set', 'kg'],
  },
] as const satisfies readonly CatalogCategoryDefinition[];

export type SelectableProductCategory = (typeof CATALOG_CATEGORIES)[number]['id'];

export const SELECTABLE_PRODUCT_CATEGORIES: readonly SelectableProductCategory[] =
  CATALOG_CATEGORIES.map((category) => category.id);

/**
 * Ids that existing records may still hold. They stay valid when stored but
 * are never offered for new listings, requests or alerts.
 */
export const LEGACY_PRODUCT_CATEGORIES = ['other', 'organic', 'bayLeaf'] as const;

export type LegacyProductCategory = (typeof LEGACY_PRODUCT_CATEGORIES)[number];

/** Every category id that may be stored. */
export const PRODUCT_CATEGORIES = [
  ...SELECTABLE_PRODUCT_CATEGORIES,
  ...LEGACY_PRODUCT_CATEGORIES,
] as readonly (SelectableProductCategory | LegacyProductCategory)[];

export type ProductCategory = SelectableProductCategory | LegacyProductCategory;

/** Legacy ids that now mean a selectable category. */
export const LEGACY_CATEGORY_ALIASES: Readonly<
  Partial<Record<LegacyProductCategory, SelectableProductCategory>>
> = {
  bayLeaf: 'spices',
};

const DEFINITIONS = new Map<string, CatalogCategoryDefinition>(
  CATALOG_CATEGORIES.map((category) => [category.id, category]),
);

export function isProductCategory(value: string): value is ProductCategory {
  return (PRODUCT_CATEGORIES as readonly string[]).includes(value);
}

export function isSelectableProductCategory(value: string): value is SelectableProductCategory {
  return DEFINITIONS.has(value);
}

export function isLegacyProductCategory(value: string): value is LegacyProductCategory {
  return (LEGACY_PRODUCT_CATEGORIES as readonly string[]).includes(value);
}

/** Resolves a legacy alias (bayLeaf → spices). Other ids are returned unchanged. */
export function canonicalProductCategory(value: string): string {
  return (LEGACY_CATEGORY_ALIASES as Record<string, string | undefined>)[value] ?? value;
}

/**
 * Stored category values that a filter or alert for `value` must match.
 * `spices` and `bayLeaf` match each other; every other id matches itself.
 */
export function categoryMatchIds(value: string): string[] {
  const canonical = canonicalProductCategory(value);
  const ids = new Set<string>([value, canonical]);
  for (const [legacy, target] of Object.entries(LEGACY_CATEGORY_ALIASES)) {
    if (target === canonical) ids.add(legacy);
  }
  return [...ids];
}

export function categoryDefinition(
  value: string | null | undefined,
): CatalogCategoryDefinition | null {
  if (!value) return null;
  return DEFINITIONS.get(canonicalProductCategory(value)) ?? null;
}

export function categoryGroupOf(value: string | null | undefined): CategoryGroup | null {
  return categoryDefinition(value)?.group ?? null;
}

export function isSupplyCategory(value: string | null | undefined): boolean {
  return categoryGroupOf(value) === 'supplies';
}

/** Traits of stored ids that have no selectable category of their own. */
const LEGACY_CATEGORY_TRAITS: Readonly<
  Record<string, { availabilityProfile: AvailabilityProfile; marketOpportunity: boolean }>
> = {
  other: { availabilityProfile: 'legacy', marketOpportunity: true },
  organic: { availabilityProfile: 'legacy', marketOpportunity: true },
};

/** Availability profile of a stored category id. Unknown ids use the legacy profile. */
export function availabilityProfileOf(value: string | null | undefined): AvailabilityProfile {
  const definition = categoryDefinition(value);
  if (definition) return definition.availabilityProfile;
  return (value && LEGACY_CATEGORY_TRAITS[value]?.availabilityProfile) || 'legacy';
}

/**
 * Whether market opportunity signals apply. Listings without a category and
 * unknown ids keep the coverage they had before categories carried this flag.
 */
export function categoryHasMarketOpportunity(value: string | null | undefined): boolean {
  const definition = categoryDefinition(value);
  if (definition) return definition.marketOpportunity;
  if (value && LEGACY_CATEGORY_TRAITS[value]) return LEGACY_CATEGORY_TRAITS[value].marketOpportunity;
  return true;
}

export function selectableCategoriesInGroup(group: CategoryGroup): SelectableProductCategory[] {
  return CATALOG_CATEGORIES.filter((category) => category.group === group).map(
    (category) => category.id,
  );
}

/** Suggested sell unit for each category id (the seller can still choose another unit). */
export const CATEGORY_DEFAULT_UNITS: Record<ProductCategory, ProductUnit> = {
  ...(Object.fromEntries(
    CATALOG_CATEGORIES.map((category) => [category.id, category.defaultUnit]),
  ) as Record<SelectableProductCategory, ProductUnit>),
  other: 'kg',
  organic: 'kg',
  bayLeaf: 'kg',
};

export function defaultUnitForCategory(category: string | null | undefined): ProductUnit | null {
  if (!category || !isProductCategory(category)) {
    return null;
  }
  return CATEGORY_DEFAULT_UNITS[category];
}

/**
 * Unit options for a category: the category's units first, then every other
 * unit in `PRODUCT_UNITS` order. Unknown or legacy categories list all units
 * under `other`.
 */
export function unitOptionsForCategory(category: string | null | undefined): {
  recommended: ProductUnit[];
  other: ProductUnit[];
} {
  const recommended = [...(categoryDefinition(category)?.units ?? [])];
  const listed = new Set<string>(recommended);
  return {
    recommended,
    other: PRODUCT_UNITS.filter((unit) => !listed.has(unit)),
  };
}
