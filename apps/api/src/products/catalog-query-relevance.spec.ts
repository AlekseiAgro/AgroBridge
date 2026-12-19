import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { isGenuineCatalogSupply, LOCALES, PRODUCT_CATEGORIES } from '@agrobridge/shared';
import { listingMatchesCatalogQuery } from '../catalog/catalog-category-labels';
import { ProductsService } from './products.service';

const messagesDir = join(__dirname, '../../../../apps/web/messages');

function categoryLabel(locale: string, categoryId: string): string {
  const messages = JSON.parse(readFileSync(join(messagesDir, `${locale}.json`), 'utf8')) as {
    catalog: { categories: Record<string, string>; categoryGroups: Record<string, string> };
  };
  return messages.catalog.categories[categoryId] ?? '';
}

function groupLabel(locale: string, groupId: string): string {
  const messages = JSON.parse(readFileSync(join(messagesDir, `${locale}.json`), 'utf8')) as {
    catalog: { categoryGroups: Record<string, string> };
  };
  return messages.catalog.categoryGroups[groupId] ?? '';
}

function matches(
  query: string,
  listing: {
    category: string;
    title: string;
    description?: string;
    translations?: { locale: string; status: string; title?: string }[];
  },
  locale?: string,
): boolean {
  return listingMatchesCatalogQuery(
    query,
    {
      category: listing.category,
      text: [
        listing.title,
        listing.description,
        ...(listing.translations ?? []).flatMap((row) =>
          row.status === 'completed' ? [row.title] : [],
        ),
      ],
    },
    locale,
  );
}

const sulguni = { category: 'dairy', title: 'ახალი სულგუნი' };
const guda = { category: 'dairy', title: 'Guda sheep cheese' };
const matsoni = { category: 'dairy', title: 'ფერმერული მაწონი' };
const milk = { category: 'dairy', title: 'Cow milk' };
const georgianTomato = { category: 'vegetables', title: 'ქართული ვარდისფერი პომიდორი' };
const cucumber = { category: 'vegetables', title: 'ახალი კიტრი' };
const hazelnut = { category: 'nuts', title: 'Georgian hazelnuts (shelled)' };
const walnut = { category: 'nuts', title: 'In-shell walnuts' };
const almond = { category: 'nuts', title: 'Roasted almond kernels' };
const rawHazelnut = { category: 'nuts', title: 'сырой фундук' };

describe('catalog search terms', () => {
  it('uses every category name from the message files', () => {
    for (const locale of LOCALES) {
      for (const categoryId of PRODUCT_CATEGORIES) {
        const label = categoryLabel(locale, categoryId);
        expect(label.trim().length).toBeGreaterThan(0);
        expect(matches(label, { category: categoryId, title: 'unrelated listing' }, locale)).toBe(
          true,
        );
      }
    }
  });

  it('returns the dairy family for a category query and not other families', () => {
    expect(matches('dairy', milk)).toBe(true);
    expect(matches('dairy', matsoni)).toBe(true);
    expect(matches('dairy', sulguni)).toBe(true);
    expect(matches('dairy', georgianTomato)).toBe(false);
    expect(matches('dairy', hazelnut)).toBe(false);
    for (const locale of LOCALES) {
      const query = categoryLabel(locale, 'dairy');
      expect(matches(query, milk, locale)).toBe(true);
      expect(matches(query, matsoni, locale)).toBe(true);
      expect(matches(query, georgianTomato, locale)).toBe(false);
      expect(matches(query, hazelnut, locale)).toBe(false);
    }
  });

  it('returns cheese products for a cheese query and not every dairy product', () => {
    for (const query of [
      'cheese',
      'cheeses',
      'ყველი',
      'ყველის',
      'сыр',
      'сыра',
      'сыры',
      'Käse',
      'fromage',
      'formaggio',
      'queso',
    ]) {
      expect(matches(query, sulguni)).toBe(true);
      expect(matches(query, guda)).toBe(true);
      expect(matches(query, matsoni)).toBe(false);
      expect(matches(query, milk)).toBe(false);
    }
  });

  it('returns tomato listings for a tomato query and not every vegetable', () => {
    for (const query of [
      'tomato',
      'tomatoes',
      'პომიდორი',
      'помидор',
      'томат',
      'томаты',
      'Tomate',
      'Tomaten',
      'tomate',
      'tomates',
      'pomodoro',
      'pomodori',
    ]) {
      expect(matches(query, georgianTomato)).toBe(true);
      expect(matches(query, cucumber)).toBe(false);
      expect(matches(query, { category: 'vegetables', title: 'სათბურის პომიდორი' })).toBe(true);
    }
  });

  it('returns hazelnuts but not other nuts, and nuts queries return the nut family', () => {
    for (const query of [
      'hazelnut',
      'hazelnuts',
      'თხილი',
      'თხილის',
      'фундук',
      'лесной орех',
      'Haselnuss',
      'Haselnüsse',
      'noisette',
      'noisettes',
      'nocciola',
      'nocciole',
      'avellana',
      'avellanas',
    ]) {
      expect(matches(query, hazelnut)).toBe(true);
      expect(matches(query, walnut)).toBe(false);
      expect(matches(query, almond)).toBe(false);
      expect(matches(query, { category: 'nuts', title: 'ქართული თხილი (გაცლილი)' })).toBe(true);
    }

    for (const locale of LOCALES) {
      const query = categoryLabel(locale, 'nuts');
      expect(matches(query, hazelnut, locale)).toBe(true);
      expect(matches(query, walnut, locale)).toBe(true);
      expect(matches(query, almond, locale)).toBe(true);
      expect(matches(query, georgianTomato, locale)).toBe(false);
    }
  });

  it('does not treat сыр as a prefix of сырой', () => {
    expect(matches('сыр', rawHazelnut)).toBe(false);
    expect(matches('сыра', rawHazelnut)).toBe(false);
    expect(matches('сыры', rawHazelnut)).toBe(false);
    expect(matches('сыр', { category: 'dairy', title: 'Овечий сыр гуда' })).toBe(true);
    expect(matches('сырой', rawHazelnut)).toBe(true);
    expect(matches('фундук', rawHazelnut)).toBe(true);
  });

  it('resolves a spelling shared by two languages with the request locale', () => {
    expect(matches('légumes', { category: 'vegetables', title: 'k' }, 'fr')).toBe(true);
    expect(matches('légumes', { category: 'legumes', title: 'k' }, 'fr')).toBe(false);
    expect(matches('legumes', { category: 'legumes', title: 'k' }, 'en')).toBe(true);
    expect(matches('legumes', { category: 'vegetables', title: 'k' }, 'en')).toBe(false);
    expect(matches('légumes', { category: 'vegetables', title: 'unrelated' })).toBe(false);
    expect(matches('légumes', { category: 'legumes', title: 'unrelated' })).toBe(false);
  });

  it('keeps a legacy category name on that category', () => {
    const bayLeaf = categoryLabel('en', 'bayLeaf');
    const spices = categoryLabel('en', 'spices');
    expect(matches(bayLeaf, { category: 'bayLeaf', title: 'leaves' })).toBe(true);
    expect(matches(bayLeaf, { category: 'spices', title: 'leaves' })).toBe(false);
    expect(matches(spices, { category: 'bayLeaf', title: 'leaves' })).toBe(true);
    expect(matches(spices, { category: 'fruits', title: 'leaves' })).toBe(false);
  });

  it('matches a group only on its full translated name', () => {
    expect(
      matches(groupLabel('en', 'products'), { category: 'fruits', title: 'apples' }, 'en'),
    ).toBe(true);
    expect(
      matches(groupLabel('en', 'products'), { category: 'fertilizers', title: 'npk' }, 'en'),
    ).toBe(false);
    expect(
      matches(groupLabel('en', 'supplies'), { category: 'fertilizers', title: 'npk' }, 'en'),
    ).toBe(true);
    expect(matches('products', { category: 'fruits', title: 'apples' })).toBe(false);
  });

  it('finds an untranslated Georgian listing from a localized category or mandarin query', () => {
    const mandarin = {
      category: 'fruits',
      title: 'გურიის მანდარინი',
      description: 'ტკბილი უთესლო მანდარინი გურიის გორაკებიდან.',
    };
    for (const locale of LOCALES) {
      expect(matches(categoryLabel(locale, 'fruits'), mandarin, locale)).toBe(true);
    }
    expect(matches('mandarins', mandarin, 'en')).toBe(true);
    expect(matches('Mandarinen', mandarin, 'de')).toBe(true);
    expect(matches('мандарины', mandarin, 'ru')).toBe(true);
    expect(matches('mandarines', mandarin, 'fr')).toBe(true);
    expect(matches('mandarini', mandarin, 'it')).toBe(true);
    expect(matches('mandarinas', mandarin, 'es')).toBe(true);
    expect(matches('მანდარინი', mandarin, 'ka')).toBe(true);
    expect(matches('mandarins Georgia', mandarin, 'en')).toBe(true);
    expect(matches('Obst Georgia', mandarin, 'de')).toBe(true);
    expect(matches('mandarins', { category: 'fruits', title: 'ყურძენი' }, 'en')).toBe(false);
    expect(matches('Georgia', mandarin, 'en')).toBe(false);
  });

  it('keeps substring matching for queries that are not category names or product terms', () => {
    expect(matches('peach', { category: 'fruits', title: 'Fresh Kakheti peaches' })).toBe(true);
    expect(matches('виноград', { category: 'fruits', title: 'ყურძენი' })).toBe(false);
    expect(
      matches('виноград', {
        category: 'fruits',
        title: 'ყურძენი',
        translations: [{ locale: 'ru', status: 'completed', title: 'виноград' }],
      }),
    ).toBe(true);
    expect(
      matches('виноград', {
        category: 'fruits',
        title: 'ყურძენი',
        translations: [{ locale: 'ru', status: 'pending', title: 'виноград' }],
      }),
    ).toBe(false);
    expect(matches('мёд', { category: 'honey', title: 'Гречишный мёд' })).toBe(true);
    expect(matches('мед', { category: 'honey', title: 'Гречишный мёд' })).toBe(true);
  });
});

describe('catalog query relevance', () => {
  const prisma = {
    product: { findMany: jest.fn() },
  };
  const ratings = { summariesForUsers: jest.fn().mockResolvedValue(new Map()) };
  const service = new ProductsService(
    prisma as never,
    {} as never,
    ratings as never,
    { enabledIds: jest.fn().mockResolvedValue(null) } as never,
    {} as never,
  );

  function row(input: {
    id: string;
    title: string;
    category: string;
    region?: string;
    isDemo?: boolean;
    farmDemo?: boolean;
    description?: string;
    updatedAt: string;
    translations?: { locale: string; status: string; title: string }[];
  }) {
    const updatedAt = new Date(input.updatedAt);
    return {
      id: input.id,
      title: input.title,
      description: input.description ?? null,
      category: input.category,
      variety: null,
      country: 'GE',
      originPlace: null,
      unit: 'kg',
      minQuantity: null,
      maxQuantity: null,
      currentStock: null,
      monthlyProduction: null,
      maxAnnualProduction: null,
      seasonMonths: [],
      harvestStartAt: null,
      harvestEndAt: null,
      forecastQuantity: null,
      harvestStatus: null,
      preorderEnabled: false,
      restockExpected: false,
      expectedAvailableAt: null,
      supplyPreorderConfirmedCategory: null,
      attributes: {},
      packagingTypes: [],
      packagingWeights: [],
      palletSize: null,
      incoterms: [],
      carriers: [],
      customDelivery: null,
      nearestPort: null,
      deliveryAvailable: false,
      leadTimeDays: null,
      priceFrom: null,
      priceCurrency: null,
      priceNegotiable: false,
      priceDependsOnVolume: false,
      isPublished: true,
      moderationStatus: 'approved',
      moderationNote: null,
      isDemo: input.isDemo ?? false,
      sourceLocale: 'en',
      ownerUserId: 'seller-1',
      createdAt: updatedAt,
      updatedAt,
      owner: { id: 'seller-1', displayName: 'Nino' },
      farm: {
        id: 'farm-1',
        name: 'Test Farm',
        region: input.region ?? 'kakheti',
        verificationStatus: 'approved',
        isDemo: input.farmDemo ?? false,
        foundedYear: null,
        farmSizeHectares: null,
        ownershipType: null,
        producerType: null,
        exportMarkets: [],
        history: null,
        description: null,
      },
      images: [],
      videos: [],
      certificates: [],
      translations: input.translations ?? [],
    };
  }

  beforeEach(() => {
    prisma.product.findMany.mockReset();
    ratings.summariesForUsers.mockResolvedValue(new Map());
  });

  it('intersects a cheese query with the region filter', async () => {
    prisma.product.findMany.mockResolvedValue([
      row({
        id: 'imereti-sulguni',
        title: 'ახალი სულგუნი',
        category: 'dairy',
        region: 'imereti',
        updatedAt: '2026-05-03T00:00:00.000Z',
      }),
      row({
        id: 'imereti-milk',
        title: 'Cow milk',
        category: 'dairy',
        region: 'imereti',
        updatedAt: '2026-05-02T00:00:00.000Z',
      }),
      row({
        id: 'imereti-tomato',
        title: 'პომიდორი',
        category: 'vegetables',
        region: 'imereti',
        updatedAt: '2026-05-01T00:00:00.000Z',
      }),
    ]);

    const results = await service.catalog({ q: 'cheese', region: ['imereti'] });

    const where = prisma.product.findMany.mock.calls[0][0].where;
    expect(JSON.stringify(where)).not.toContain('cheese');
    expect(where.AND).toEqual(
      expect.arrayContaining([{ farm: { region: { equals: 'imereti', mode: 'insensitive' } } }]),
    );
    expect(results.map((product) => product.id)).toEqual(['imereti-sulguni']);
  });

  it('keeps demo examples in search results and places them after real matches', async () => {
    prisma.product.findMany.mockResolvedValue([
      row({
        id: 'demo-sulguni',
        title: 'Fresh sulguni',
        category: 'dairy',
        isDemo: true,
        updatedAt: '2026-12-19T00:00:00.000Z',
      }),
      row({
        id: 'real-sulguni',
        title: 'Fresh sulguni',
        category: 'dairy',
        updatedAt: '2026-06-03T00:00:00.000Z',
      }),
    ]);

    const results = await service.catalog({ q: 'sulguni' });

    expect(results.map((product) => product.id)).toEqual(['real-sulguni', 'demo-sulguni']);
  });

  it('does not count demo examples as genuine offers and still returns them', async () => {
    prisma.product.findMany.mockResolvedValue([
      row({
        id: 'real-sulguni',
        title: 'Fresh sulguni',
        category: 'dairy',
        updatedAt: '2026-06-03T00:00:00.000Z',
      }),
      row({
        id: 'demo-sulguni',
        title: 'Fresh sulguni',
        category: 'dairy',
        isDemo: true,
        updatedAt: '2026-06-02T00:00:00.000Z',
      }),
      row({
        id: 'demo-farm-guda',
        title: 'Guda sheep cheese',
        category: 'dairy',
        farmDemo: true,
        updatedAt: '2026-06-01T00:00:00.000Z',
      }),
    ]);

    const results = await service.catalog({ q: 'cheese' });

    expect(results.map((product) => product.id)).toEqual([
      'real-sulguni',
      'demo-sulguni',
      'demo-farm-guda',
    ]);
    expect(results.filter(isGenuineCatalogSupply)).toEqual([
      expect.objectContaining({ id: 'real-sulguni' }),
    ]);
    expect(results.filter((product) => !isGenuineCatalogSupply(product))).toHaveLength(2);
  });

  it('returns the same genuine matches and order for the homepage and catalog queries', async () => {
    prisma.product.findMany.mockResolvedValue([
      row({
        id: 'walnut',
        title: 'In-shell walnuts',
        category: 'nuts',
        updatedAt: '2026-04-03T00:00:00.000Z',
      }),
      row({
        id: 'hazelnut',
        title: 'Georgian hazelnuts (shelled)',
        category: 'nuts',
        updatedAt: '2026-04-02T00:00:00.000Z',
      }),
      row({
        id: 'demo-hazelnut',
        title: 'ქართული თხილი (გაცლილი)',
        category: 'nuts',
        isDemo: true,
        updatedAt: '2026-04-01T00:00:00.000Z',
      }),
      row({
        id: 'almond',
        title: 'Roasted almond kernels',
        category: 'nuts',
        updatedAt: '2026-03-01T00:00:00.000Z',
      }),
    ]);

    const fromHomepage = await service.catalog({ q: 'თხილეული', locale: 'en' });
    const fromCatalog = await service.catalog({ q: 'თხილეული', locale: 'ka' });

    expect(fromHomepage.map((product) => product.id)).toEqual([
      'walnut',
      'hazelnut',
      'almond',
      'demo-hazelnut',
    ]);
    expect(fromCatalog.map((product) => product.id)).toEqual(
      fromHomepage.map((product) => product.id),
    );
    expect(fromHomepage.filter(isGenuineCatalogSupply)).toHaveLength(3);
  });

  it('keeps existing title, translation, and ё/е matches', async () => {
    prisma.product.findMany.mockResolvedValue([
      row({
        id: 'grape',
        title: 'ყურძენი',
        category: 'fruits',
        updatedAt: '2026-02-03T00:00:00.000Z',
        translations: [{ locale: 'ru', status: 'completed', title: 'виноград' }],
      }),
      row({
        id: 'grape-pending',
        title: 'სხვა',
        category: 'fruits',
        updatedAt: '2026-02-02T00:00:00.000Z',
        translations: [{ locale: 'ru', status: 'pending', title: 'виноград' }],
      }),
      row({
        id: 'peach',
        title: 'Fresh Kakheti peaches',
        category: 'fruits',
        updatedAt: '2026-02-01T00:00:00.000Z',
      }),
      row({
        id: 'honey',
        title: 'Гречишный мёд',
        category: 'honey',
        updatedAt: '2026-01-01T00:00:00.000Z',
      }),
    ]);

    await expect(service.catalog({ q: 'виноград' })).resolves.toEqual([
      expect.objectContaining({ id: 'grape' }),
    ]);
    await expect(service.catalog({ q: 'peach' })).resolves.toEqual([
      expect.objectContaining({ id: 'peach' }),
    ]);
    await expect(service.catalog({ q: 'мёд' })).resolves.toEqual([
      expect.objectContaining({ id: 'honey' }),
    ]);
    expect(JSON.stringify(prisma.product.findMany.mock.calls[0][0].where)).not.toContain(
      'виноград',
    );
  });
});
