import 'reflect-metadata';
import { readFileSync } from 'fs';
import { join } from 'path';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import {
  CATALOG_CATEGORIES,
  CATEGORY_ATTRIBUTE_FIELDS,
  CATEGORY_GROUPS,
  LEGACY_CATEGORY_ALIASES,
  LEGACY_PRODUCT_CATEGORIES,
  PRODUCT_CATEGORIES,
  PRODUCT_UNITS,
  SELECTABLE_PRODUCT_CATEGORIES,
  canonicalProductCategory,
  categoryGroupOf,
  categoryMatchIds,
  defaultUnitForCategory,
  harvestStatusesForCategory,
  isProductCategory,
  isSelectableProductCategory,
  isSupplyCategory,
  mergeCategoryConfigs,
  unitOptionsForCategory,
} from '@agrobridge/shared';
import { AdminService } from '../admin/admin.service';
import { CategoriesService } from './categories.service';
import { CreateProductDto } from '../products/dto/create-product.dto';
import { UpdateProductDto } from '../products/dto/update-product.dto';
import { CreatePurchaseRequestDto } from '../purchase-requests/dto/create-purchase-request.dto';
import { SubscriptionsService } from '../subscriptions/subscriptions.service';

const LEGACY_UNITS = ['kg', 'ton', 'box', 'piece', 'liter', 'bottle'];

describe('catalog taxonomy', () => {
  it('has 38 selectable categories in two groups, in the approved order', () => {
    expect(CATEGORY_GROUPS).toEqual(['products', 'supplies']);
    expect(SELECTABLE_PRODUCT_CATEGORIES).toHaveLength(38);
    expect(
      SELECTABLE_PRODUCT_CATEGORIES.filter((id) => categoryGroupOf(id) === 'products'),
    ).toEqual([
      'fruits',
      'vegetables',
      'berries',
      'nuts',
      'grains',
      'legumes',
      'oilseeds',
      'mushrooms',
      'flowers',
      'spices',
      'medicinalPlants',
      'essentialOils',
      'honey',
      'dairy',
      'eggs',
      'milledProducts',
      'driedFruit',
      'preserves',
      'traditionalSweets',
      'vegetableOils',
      'juices',
      'tea',
      'wine',
      'spirits',
      'mineralWater',
    ]);
    expect(SELECTABLE_PRODUCT_CATEGORIES.filter(isSupplyCategory)).toEqual([
      'fertilizers',
      'seeds',
      'growingSubstrates',
      'animalFeed',
      'packaging',
      'agriculturalSupplies',
      'irrigation',
      'greenhouses',
      'agriculturalMachinery',
      'gardenTools',
      'processingEquipment',
      'storageEquipment',
      'beekeepingEquipment',
    ]);
  });

  it('keeps legacy ids known but not selectable, with bayLeaf as an alias of spices', () => {
    expect(LEGACY_PRODUCT_CATEGORIES).toEqual(['other', 'organic', 'bayLeaf']);
    expect(PRODUCT_CATEGORIES).toEqual([
      ...SELECTABLE_PRODUCT_CATEGORIES,
      ...LEGACY_PRODUCT_CATEGORIES,
    ]);
    for (const id of LEGACY_PRODUCT_CATEGORIES) {
      expect(isProductCategory(id)).toBe(true);
      expect(isSelectableProductCategory(id)).toBe(false);
    }
    expect(LEGACY_CATEGORY_ALIASES).toEqual({ bayLeaf: 'spices' });
    expect(canonicalProductCategory('bayLeaf')).toBe('spices');
    expect(canonicalProductCategory('other')).toBe('other');
    expect(categoryMatchIds('spices').sort()).toEqual(['bayLeaf', 'spices']);
    expect(categoryMatchIds('bayLeaf').sort()).toEqual(['bayLeaf', 'spices']);
    expect(categoryMatchIds('organic')).toEqual(['organic']);
    expect(categoryMatchIds('unknown')).toEqual(['unknown']);
    expect(categoryGroupOf('bayLeaf')).toBe('products');
  });

  it('every pre-taxonomy category id still exists', () => {
    for (const id of [
      'fruits',
      'vegetables',
      'berries',
      'nuts',
      'wine',
      'honey',
      'dairy',
      'spices',
      'bayLeaf',
      'tea',
      'mineralWater',
      'essentialOils',
      'organic',
      'other',
    ]) {
      expect(isProductCategory(id)).toBe(true);
    }
  });

  it('keeps every existing unit and gives each category a default inside its unit list', () => {
    for (const unit of LEGACY_UNITS) expect(PRODUCT_UNITS).toContain(unit);
    for (const definition of CATALOG_CATEGORIES) {
      expect(definition.units).toContain(definition.defaultUnit);
      for (const unit of definition.units) expect(PRODUCT_UNITS).toContain(unit);
      expect(new Set(definition.units).size).toBe(definition.units.length);
    }
    for (const id of LEGACY_PRODUCT_CATEGORIES) {
      expect(PRODUCT_UNITS).toContain(defaultUnitForCategory(id));
    }
  });

  it('applies the approved unit principles for wine, dairy and seeds', () => {
    expect(defaultUnitForCategory('wine')).toBe('bottle');
    expect(unitOptionsForCategory('wine').recommended).toEqual(
      expect.arrayContaining(['bottle', 'liter']),
    );
    expect(defaultUnitForCategory('dairy')).toBe('kg');
    expect(unitOptionsForCategory('dairy').recommended).toEqual(
      expect.arrayContaining(['kg', 'liter', 'piece']),
    );
    expect(defaultUnitForCategory('seeds')).toBe('kg');
    expect(unitOptionsForCategory('seeds').recommended).toEqual(
      expect.arrayContaining(['kg', 'piece']),
    );
  });

  it('recommends kg for essential oils and keeps liter as their default', () => {
    expect(defaultUnitForCategory('essentialOils')).toBe('liter');
    expect(unitOptionsForCategory('essentialOils').recommended).toEqual([
      'liter',
      'kg',
      'milliliter',
      'bottle',
    ]);
  });

  it('sells spirits like wine and flowers by the piece', () => {
    expect(categoryGroupOf('spirits')).toBe('products');
    expect(defaultUnitForCategory('spirits')).toBe('bottle');
    expect(unitOptionsForCategory('spirits').recommended).toEqual(['bottle', 'liter']);
    expect(categoryGroupOf('flowers')).toBe('products');
    expect(defaultUnitForCategory('flowers')).toBe('piece');
    expect(unitOptionsForCategory('flowers').recommended).toEqual(['piece', 'box', 'pack']);
  });

  it('offers no bunch or bale unit', () => {
    expect(PRODUCT_UNITS).not.toContain('bunch');
    expect(PRODUCT_UNITS).not.toContain('bale');
  });

  it('never restricts unit choice: recommended plus other is always every unit', () => {
    for (const id of [...PRODUCT_CATEGORIES, null, 'unknown']) {
      const { recommended, other } = unitOptionsForCategory(id);
      expect([...recommended, ...other].sort()).toEqual([...PRODUCT_UNITS].sort());
      expect(recommended.filter((unit) => other.includes(unit))).toEqual([]);
    }
  });

  it('offers "growing" only for crop categories and listings without a category', () => {
    expect(harvestStatusesForCategory('fruits')).toContain('growing');
    expect(harvestStatusesForCategory(null)).toContain('growing');
    expect(harvestStatusesForCategory('other')).toEqual(['available', 'limited', 'soldOut']);
    expect(harvestStatusesForCategory('honey')).toEqual(['available', 'limited', 'soldOut']);
    for (const id of SELECTABLE_PRODUCT_CATEGORIES.filter(isSupplyCategory)) {
      expect(harvestStatusesForCategory(id)).toEqual(['available', 'limited', 'soldOut']);
    }
  });

  it('defines quality attribute fields for every category', () => {
    for (const id of PRODUCT_CATEGORIES) {
      expect(CATEGORY_ATTRIBUTE_FIELDS[id]).toBeDefined();
    }
  });
});

describe('category visibility', () => {
  function service(rows: Array<{ id: string; enabled: boolean; sortOrder: number }>) {
    return new CategoriesService({
      categoryConfig: { findMany: jest.fn().mockResolvedValue(rows) },
    } as never);
  }

  it('treats categories without a config row as enabled, so no listing disappears', async () => {
    await expect(service([]).enabledIds()).resolves.toBeNull();

    const ids = await service([
      { id: 'fruits', enabled: true, sortOrder: 0 },
      { id: 'wine', enabled: false, sortOrder: 4 },
    ]).enabledIds();
    expect(ids).not.toContain('wine');
    for (const id of ['fruits', 'packaging', 'seeds', 'other', 'organic', 'bayLeaf']) {
      expect(ids).toContain(id);
    }
  });

  it('lists new categories publicly before an admin has configured them', () => {
    const merged = mergeCategoryConfigs([{ id: 'wine', enabled: false, sortOrder: 4 }]);
    expect(merged.map((row) => row.id)).toEqual(expect.arrayContaining([...PRODUCT_CATEGORIES]));
    expect(merged.find((row) => row.id === 'wine')?.enabled).toBe(false);
    expect(merged.find((row) => row.id === 'beekeepingEquipment')?.enabled).toBe(true);
  });

  const LEGACY_LIST = [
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
  ];
  /** Rows as production holds them (old positions) plus rows the migration creates. */
  const mixedRows = [
    ...LEGACY_LIST.map((id, index) => ({ id, enabled: true, sortOrder: index })),
    ...PRODUCT_CATEGORIES.filter((id) => !LEGACY_LIST.includes(id)).map((id) => ({
      id,
      enabled: true,
      sortOrder: PRODUCT_CATEGORIES.indexOf(id),
    })),
  ];

  it('orders by the approved taxonomy even when stored positions collide', () => {
    const merged = mergeCategoryConfigs(mixedRows);
    expect(merged.map((row) => row.id)).toEqual([...PRODUCT_CATEGORIES]);
    expect(merged.map((row) => row.sortOrder)).toEqual(PRODUCT_CATEGORIES.map((_, index) => index));
    expect(merged.slice(0, SELECTABLE_PRODUCT_CATEGORIES.length).map((row) => row.id)).toEqual([
      ...SELECTABLE_PRODUCT_CATEGORIES,
    ]);
  });

  it('serves /categories in an order clients that sort by sortOrder keep', async () => {
    const rows = mixedRows.map((row) => (row.id === 'tea' ? { ...row, enabled: false } : row));
    const listed = await service(rows).listPublic();
    const expected = PRODUCT_CATEGORIES.filter((id) => id !== 'tea');
    expect(listed.map((row) => row.id)).toEqual(expected);
    const clientSorted = [...listed].sort(
      (a, b) => a.sortOrder - b.sortOrder || a.id.localeCompare(b.id),
    );
    expect(clientSorted.map((row) => row.id)).toEqual(expected);
  });

  it('lets an admin hide and re-show a category that has no config row yet', async () => {
    const table = new Map<string, { id: string; enabled: boolean; sortOrder: number }>(
      [{ id: 'fruits', enabled: true, sortOrder: 0 }].map((row) => [row.id, row]),
    );
    const categoryConfig = {
      findMany: jest.fn(async () => [...table.values()]),
      findUnique: jest.fn(
        async ({ where }: { where: { id: string } }) => table.get(where.id) ?? null,
      ),
      upsert: jest.fn(
        async (args: {
          where: { id: string };
          create: { id: string; enabled: boolean; sortOrder: number };
          update: { enabled?: boolean; sortOrder?: number };
        }) => {
          const current = table.get(args.where.id);
          table.set(args.where.id, current ? { ...current, ...args.update } : args.create);
        },
      ),
    };
    const admin = new AdminService(
      { categoryConfig } as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
    );
    const categories = new CategoriesService({ categoryConfig } as never);

    expect(await categories.enabledIds()).toContain('beekeepingEquipment');
    await admin.updateCategory('beekeepingEquipment', { enabled: false });
    expect(await categories.enabledIds()).not.toContain('beekeepingEquipment');
    expect((await categories.listPublic()).map((row) => row.id)).not.toContain(
      'beekeepingEquipment',
    );

    await admin.updateCategory('beekeepingEquipment', { enabled: true });
    expect(await categories.enabledIds()).toContain('beekeepingEquipment');

    await admin.updateCategory('organic', { enabled: false });
    expect(await categories.enabledIds()).not.toContain('organic');
  });
});

describe('category validation at the API boundary', () => {
  it('rejects legacy categories on new listings and new purchase requests', async () => {
    for (const category of LEGACY_PRODUCT_CATEGORIES) {
      const productErrors = await validate(
        plainToInstance(CreateProductDto, { title: 'Hazelnuts', category }),
      );
      expect(productErrors.map((error) => error.property)).toContain('category');

      const requestErrors = await validate(
        plainToInstance(CreatePurchaseRequestDto, { title: 'Need goods', category, quantity: '1' }),
      );
      expect(requestErrors.map((error) => error.property)).toContain('category');
    }
  });

  it('accepts every selectable category on create', async () => {
    for (const category of SELECTABLE_PRODUCT_CATEGORIES) {
      const errors = await validate(
        plainToInstance(CreateProductDto, { title: 'Hazelnuts', category }),
      );
      expect(errors).toEqual([]);
    }
  });

  it('still accepts a legacy id on update so existing rows stay editable', async () => {
    for (const category of LEGACY_PRODUCT_CATEGORIES) {
      const errors = await validate(plainToInstance(UpdateProductDto, { category }));
      expect(errors).toEqual([]);
    }
  });
});

describe('alert subscriptions with aliases and legacy ids', () => {
  const prisma = {
    alertSubscription: {
      findMany: jest.fn(),
      upsert: jest.fn().mockImplementation(({ create }) => ({ ...create, updatedAt: new Date() })),
    },
  };
  const notifications = {
    notifyNewPurchaseRequest: jest.fn().mockResolvedValue(undefined),
    notifyNewProductListing: jest.fn().mockResolvedValue(undefined),
  };
  const service = new SubscriptionsService(prisma as never, notifications as never);

  beforeEach(() => jest.clearAllMocks());

  function sub(email: string, categories: string[]) {
    return {
      notifyPurchaseRequests: true,
      notifyNewProducts: true,
      allCategories: false,
      categories,
      allRegions: true,
      regions: [],
      user: { id: email, email, locale: 'en', displayName: email },
    };
  }

  it('matches saved bayLeaf alerts to spices and keeps legacy alerts working', async () => {
    prisma.alertSubscription.findMany.mockResolvedValue([
      sub('bay@example.com', ['bayLeaf']),
      sub('spices@example.com', ['spices']),
      sub('other@example.com', ['other']),
    ]);

    await service.notifyNewPurchaseRequest({
      requestId: 'r1',
      title: 'Dried thyme',
      category: 'spices',
      quantity: '10',
      unit: 'kg',
      buyerUserId: 'buyer',
      buyerName: 'Buyer',
    });
    expect(
      notifications.notifyNewPurchaseRequest.mock.calls.map((call) => call[0].user.email),
    ).toEqual(['bay@example.com', 'spices@example.com']);

    notifications.notifyNewPurchaseRequest.mockClear();
    await service.notifyNewPurchaseRequest({
      requestId: 'r2',
      title: 'Misc',
      category: 'other',
      quantity: '1',
      unit: 'kg',
      buyerUserId: 'buyer',
      buyerName: 'Buyer',
    });
    expect(
      notifications.notifyNewPurchaseRequest.mock.calls.map((call) => call[0].user.email),
    ).toEqual(['other@example.com']);
  });

  it('canonicalises saved categories without dropping known legacy ids', async () => {
    const dto = (categories: string[]) =>
      ({
        notifyProducts: true,
        notifyPurchaseRequests: true,
        allCategories: false,
        categories,
        allRegions: true,
        regions: [],
      }) as never;

    await service.upsertMine(
      { id: 'u1' } as never,
      dto(['bayLeaf', 'spices', 'organic', 'packaging']),
    );
    const saved = prisma.alertSubscription.upsert.mock.calls[0][0].create.categories;
    expect(saved).toEqual(['spices', 'organic', 'packaging']);

    await expect(service.upsertMine({ id: 'u1' } as never, dto(['nonsense']))).rejects.toThrow(
      'Unknown category: nonsense',
    );
  });
});

describe('category labels and guide texts in all 7 locales', () => {
  const WEB = join(__dirname, '../../../web');
  const LOCALES = ['en', 'ka', 'ru', 'de', 'fr', 'it', 'es'] as const;
  type Nested = Record<string, unknown>;
  const messages = (locale: string) =>
    JSON.parse(readFileSync(join(WEB, 'messages', `${locale}.json`), 'utf8')) as Nested;
  const read = (obj: Nested, path: string) =>
    path.split('.').reduce<unknown>((acc, key) => (acc as Nested | undefined)?.[key], obj);

  const keys = [
    ...PRODUCT_CATEGORIES.map((id) => `catalog.categories.${id}`),
    ...CATEGORY_GROUPS.map((group) => `catalog.categoryGroups.${group}`),
    'catalog.legacyCategoryGroup',
    ...SELECTABLE_PRODUCT_CATEGORIES.flatMap((id) => [
      `catalog.categoryGuide.${id}.description`,
      `catalog.categoryGuide.${id}.examples`,
    ]),
    ...PRODUCT_UNITS.map((unit) => `product.units.${unit}`),
    'product.categoryPlaceholder',
    'product.categoryGuideSummary',
    'product.categoryGuideExamples',
    'product.categoryGuideEmpty',
    'product.categoryLegacyNotice',
    'product.unitsRecommended',
    'product.unitsOther',
  ];

  it.each(LOCALES)('%s has every taxonomy key', (locale) => {
    const data = messages(locale);
    const missing = keys.filter((key) => {
      const value = read(data, key);
      return typeof value !== 'string' || value.trim().length === 0;
    });
    expect(missing).toEqual([]);
  });

  it.each(['ka', 'ru', 'de', 'fr', 'it', 'es'] as const)(
    '%s translates the category guide instead of copying English',
    (locale) => {
      const data = messages(locale);
      const en = messages('en');
      const copied = SELECTABLE_PRODUCT_CATEGORIES.flatMap((id) =>
        ['description', 'examples'].map((field) => `catalog.categoryGuide.${id}.${field}`),
      ).filter((key) => read(data, key) === read(en, key));
      expect(copied).toEqual([]);
    },
  );

  it.each(['ka', 'ru', 'de', 'fr', 'it', 'es'] as const)(
    '%s guide texts quote only real category names',
    (locale) => {
      const data = messages(locale);
      const labels = new Set(Object.values(read(data, 'catalog.categories') as Nested));
      const guides = read(data, 'catalog.categoryGuide') as Record<string, Record<string, string>>;
      const unknown = Object.entries(guides).flatMap(([id, guide]) =>
        Object.values(guide).flatMap((text) =>
          [...text.matchAll(/[«„]\s?([^»“]+?)\s?[»“]/g)]
            .map((match) => match[1])
            .filter((quoted) => !labels.has(quoted))
            .map((quoted) => `${id}: ${quoted}`),
        ),
      );
      expect(unknown).toEqual([]);
    },
  );

  it.each(LOCALES)('%s sends culinary herbs to Herbs & Spices from both neighbours', (locale) => {
    const data = messages(locale);
    const spices = read(data, 'catalog.categories.spices') as string;
    for (const id of ['vegetables', 'medicinalPlants']) {
      expect(read(data, `catalog.categoryGuide.${id}.description`)).toContain(spices);
    }
  });

  it('uses the corrected category names', () => {
    expect(read(messages('fr'), 'catalog.categories.nuts')).toBe('Fruits à coque');
    expect(read(messages('en'), 'catalog.categories.preserves')).toBe(
      'Preserves, Pickles & Canned Goods',
    );
    expect(read(messages('en'), 'catalog.categories.spirits')).toBe('Spirits & Distillates');
    expect(read(messages('en'), 'catalog.categories.flowers')).toBe(
      'Flowers & Ornamental Plants',
    );
    expect(read(messages('ka'), 'catalog.categories.spices')).toBe('მწვანილი და სანელებლები');
  });
});

describe('web forms use the grouped taxonomy', () => {
  const WEB = join(__dirname, '../../../web/src/components');
  const source = (file: string) => readFileSync(join(WEB, file), 'utf8');

  it('product form puts harvest status in the first section and shows the category guide', () => {
    const form = source('ProductForm.tsx');
    const basicsStart = form.indexOf('product-form__section--basics');
    const basicsEnd = form.indexOf('</fieldset>', basicsStart);
    const basics = form.slice(basicsStart, basicsEnd);
    expect(basics).toContain('<CategoryOptions');
    expect(basics).toContain('<CategoryGuide');
    expect(basics).toContain('id={HARVEST_STATUS_ID}');
    expect(basics).toContain('<UnitOptions');
    expect(form.split('id={HARVEST_STATUS_ID}')).toHaveLength(2);
    expect(form).not.toMatch(/name="harvestStatus"[\s\S]{0,240}\n\s+required\b/);
  });

  it('product form does not block Publish on a live listing that never had a harvest status', () => {
    const form = source('ProductForm.tsx');
    expect(form).toContain("!(issue === 'harvestStatus' && publishedWithoutHarvestStatus)");
    expect(form).toContain("th('availabilityMissingPrompt')");
    expect(form).toContain("th('statusMissingPrompt')");
  });

  it('product form never sends attributes on edit, so stored attributes survive', () => {
    const form = source('ProductForm.tsx');
    expect(form).toContain("...(mode === 'create' ? { attributes: {} } : {})");
    expect(form).not.toMatch(/^\s+attributes: \{\},$/m);
  });

  it.each([
    'ProductForm.tsx',
    'CatalogFilters.tsx',
    'PurchaseRequestForm.tsx',
    'PurchaseRequestFilters.tsx',
  ])('%s renders categories through the grouped selector', (file) => {
    const text = source(file);
    expect(text).toContain('<CategoryOptions');
    expect(text).not.toContain('PRODUCT_CATEGORIES.map(');
  });

  it('purchase request form recommends units without overwriting a chosen one', () => {
    const text = source('PurchaseRequestForm.tsx');
    expect(text).toContain('<UnitOptions');
    expect(text).toContain('unitTouched');
  });
});
