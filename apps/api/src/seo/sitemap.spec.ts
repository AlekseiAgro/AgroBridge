import { existsSync, readFileSync } from 'fs';
import { join } from 'path';
import {
  DEFAULT_LOCALE,
  LEGAL_LOCALES,
  LOCALES,
  SELECTABLE_PRODUCT_CATEGORIES,
  SEO_INDEX_LOCALES,
} from '@agrobridge/shared';
import { PRODUCTION_SITEMAP_URL, PRODUCTION_WEB_ORIGIN } from '../../../web/src/lib/seo-robots';
import {
  LEGAL_PUBLIC_PATHS,
  STATIC_PUBLIC_PATHS,
  buildPublicSitemap,
  buildPublicSitemapEntries,
  isPublicRecordId,
  languageAlternates,
  loadPublicSitemapRecordIds,
  localizedPublicUrl,
  publicPathLocales,
} from '../../../web/src/lib/seo-sitemap';

const ENGLISH_FALLBACK_LOCALES = LOCALES.filter(
  (locale) => !(LEGAL_LOCALES as readonly string[]).includes(locale),
);
const LOCALIZED_STATIC_PATHS = STATIC_PUBLIC_PATHS.filter(
  (path) => !(LEGAL_PUBLIC_PATHS as readonly string[]).includes(path),
);
/** Static pages, category landings, and legal documents. */
const STATIC_ENTRY_COUNT =
  LOCALES.length * LOCALIZED_STATIC_PATHS.length +
  LEGAL_LOCALES.length * LEGAL_PUBLIC_PATHS.length +
  LOCALES.length * SELECTABLE_PRODUCT_CATEGORIES.length;

const WEB_SRC = join(__dirname, '../../../web/src');

function readWeb(path: string) {
  return readFileSync(join(WEB_SRC, path), 'utf8');
}

const PRIVATE_PATH_SNIPPETS = [
  '/account',
  '/account/settings',
  '/dashboard',
  '/admin',
  '/login',
  '/register',
  '/forgot-password',
  '/reset-password',
  '/verify-email',
  '/requests/new',
  '/dashboard/subscriptions',
  '/dashboard/notifications',
  '/dashboard/chat',
  '/dashboard/rfqs',
  '/dashboard/quotes',
  '/dashboard/inbox',
  '/dashboard/purchase-requests',
];

describe('public sitemap route', () => {
  it('exposes a Next metadata sitemap route', () => {
    expect(existsSync(join(WEB_SRC, 'app/sitemap.ts'))).toBe(true);
    const source = readWeb('app/sitemap.ts');
    expect(source).toContain('buildPublicSitemap');
    expect(source).toContain("apiRequest(path)");
    expect(source).not.toContain('prisma');
    expect(source).not.toContain('/dashboard');
    expect(source).not.toContain('/account');
  });

  it('keeps robots.txt pointed at the production sitemap URL', () => {
    expect(PRODUCTION_SITEMAP_URL).toBe('https://agrobridge.ge/sitemap.xml');
    expect(readWeb('app/robots.ts')).toContain('sitemap: PRODUCTION_SITEMAP_URL');
  });
});

describe('localized public sitemap URLs', () => {
  it('uses localePrefix=always URLs on the production origin', () => {
    expect(localizedPublicUrl('en')).toBe(`${PRODUCTION_WEB_ORIGIN}/en`);
    expect(localizedPublicUrl('ru', '/catalog')).toBe(`${PRODUCTION_WEB_ORIGIN}/ru/catalog`);
    expect(localizedPublicUrl('ka', '/products/abc12345')).toBe(
      `${PRODUCTION_WEB_ORIGIN}/ka/products/abc12345`,
    );
  });

  it('emits hreflang alternates for every UI locale plus x-default', () => {
    const languages = languageAlternates('/catalog');
    expect(languages['x-default']).toBe(localizedPublicUrl(DEFAULT_LOCALE, '/catalog'));
    for (const locale of LOCALES) {
      expect(languages[locale]).toBe(localizedPublicUrl(locale, '/catalog'));
    }
  });

  it('includes static public surfaces in every locale and omits private routes', () => {
    const entries = buildPublicSitemapEntries();
    const urls = entries.map((entry) => entry.url);

    expect(STATIC_PUBLIC_PATHS).toEqual([
      '',
      '/catalog',
      '/products',
      '/requests',
      '/buyers',
      '/sellers',
      '/how-it-works',
      '/support',
      '/legal',
      '/terms',
      '/privacy',
    ]);

    for (const locale of LOCALES) {
      expect(urls).toContain(`${PRODUCTION_WEB_ORIGIN}/${locale}`);
      expect(urls).toContain(`${PRODUCTION_WEB_ORIGIN}/${locale}/catalog`);
      expect(urls).toContain(`${PRODUCTION_WEB_ORIGIN}/${locale}/requests`);
    }
    for (const locale of LEGAL_LOCALES) {
      expect(urls).toContain(`${PRODUCTION_WEB_ORIGIN}/${locale}/legal`);
    }

    expect(STATIC_ENTRY_COUNT).toBe(328);
    expect(urls).toHaveLength(STATIC_ENTRY_COUNT);
    for (const locale of LOCALES) {
      expect(urls).toContain(`${PRODUCTION_WEB_ORIGIN}/${locale}/categories/fruits`);
      expect(urls).toContain(`${PRODUCTION_WEB_ORIGIN}/${locale}/categories/wine`);
    }
    expect(urls.join('\n')).not.toContain('/categories/bayLeaf');
    expect(urls.join('\n')).not.toContain('/categories/other');
    expect(urls.join('\n')).not.toContain('/categories/organic');

    const blob = urls.join('\n');
    for (const snippet of PRIVATE_PATH_SNIPPETS) {
      expect(blob).not.toContain(snippet);
    }
  });
});

describe('public record filtering for sitemap', () => {
  it('accepts only safe public record ids', () => {
    expect(isPublicRecordId('clxyz12345')).toBe(true);
    expect(isPublicRecordId('../secret')).toBe(false);
    expect(isPublicRecordId('abc')).toBe(false);
    expect(isPublicRecordId('')).toBe(false);
  });

  it('includes only supplied public product, farm, and open request ids', () => {
    const entries = buildPublicSitemapEntries({
      products: [
        {
          id: 'prodPublic1',
          updatedAt: '2026-02-02T00:00:00.000Z',
          indexableLocales: [...SEO_INDEX_LOCALES],
        },
      ],
      farms: [
        {
          id: 'farmPublic1',
          updatedAt: '2026-03-03T00:00:00.000Z',
          description: 'Orchard',
          productCount: 0,
          indexableLocales: [...SEO_INDEX_LOCALES],
        },
      ],
      requests: [{ id: 'reqPublic1', updatedAt: '2026-04-04T00:00:00.000Z' }],
    });
    const urls = entries.map((entry) => entry.url);

    expect(urls).toContain(`${PRODUCTION_WEB_ORIGIN}/en/products/prodPublic1`);
    expect(urls).toContain(`${PRODUCTION_WEB_ORIGIN}/ru/farms/farmPublic1`);
    expect(urls).toContain(`${PRODUCTION_WEB_ORIGIN}/ka/requests/reqPublic1`);
    expect(urls).not.toContain(`${PRODUCTION_WEB_ORIGIN}/en/products/draftHidden`);
    expect(urls.join('\n')).not.toContain('/dashboard');
  });

  it('ignores unpublished-shaped and malformed API payloads', async () => {
    const records = await loadPublicSitemapRecordIds(async (path) => {
      if (path === '/products') {
        return [
          { id: 'liveProduct1', isPublished: true },
          { id: '../nope' },
          { title: 'missing-id' },
        ];
      }
      if (path === '/farms') {
        return { farms: [{ id: 'not-an-array' }] };
      }
      if (path === '/purchase-requests') {
        return [
          { id: 'openRequest1', status: 'open' },
          { id: 'closedRequest1', status: 'closed' },
          { id: 'cancelledRequest1', status: 'cancelled' },
        ];
      }
      return [];
    });

    expect(records.products.map((item) => item.id)).toEqual(['liveProduct1']);
    expect(records.farms).toEqual([]);
    expect(records.requests.map((item) => item.id)).toEqual(['openRequest1']);
  });

  it('returns a valid static sitemap when public APIs fail', async () => {
    const entries = await buildPublicSitemap(async () => {
      throw new Error('API unavailable');
    });
    const urls = entries.map((entry) => entry.url);

    expect(urls).toContain(`${PRODUCTION_WEB_ORIGIN}/en`);
    expect(urls).toContain(`${PRODUCTION_WEB_ORIGIN}/en/catalog`);
    expect(urls.some((url) => url.includes('/products/'))).toBe(false);
    expect(urls.some((url) => url.includes('/farms/'))).toBe(false);
    expect(urls.some((url) => url.includes('/requests/'))).toBe(false);
  });
});

const PRODUCT_UPDATED_AT = '2026-02-02T03:04:05.000Z';
const FARM_UPDATED_AT = '2026-03-03T03:04:05.000Z';
const REQUEST_UPDATED_AT = '2026-04-04T03:04:05.000Z';

function urlsFor(entries: { url: string }[], snippet: string) {
  return entries.filter((entry) => entry.url.includes(snippet));
}

describe('sitemap lastmod and farm eligibility', () => {
  it('uses the product updatedAt for every locale and keeps sold-out products', () => {
    const before = Date.now();
    const products = [
      {
        id: 'soldOutProd1',
        updatedAt: PRODUCT_UPDATED_AT,
        harvestStatus: 'soldOut',
        indexableLocales: [...SEO_INDEX_LOCALES],
      },
    ];
    const entries = buildPublicSitemapEntries({
      products,
      farms: [],
      requests: [],
    });
    const productEntries = urlsFor(entries, '/products/soldOutProd1');
    expect(productEntries).toHaveLength(SEO_INDEX_LOCALES.length);
    expect(new Set(productEntries.map((entry) => entry.lastModified?.toISOString()))).toEqual(
      new Set([PRODUCT_UPDATED_AT]),
    );
    expect(productEntries[0]?.lastModified?.toISOString()).not.toBe(new Date(before).toISOString());
    for (const locale of LOCALES) {
      expect(productEntries.map((entry) => entry.url)).toContain(
        `${PRODUCTION_WEB_ORIGIN}/${locale}/products/soldOutProd1`,
      );
    }
  });

  it('includes a farm with a description or a public product, and excludes an empty one', () => {
    const entries = buildPublicSitemapEntries({
      products: [],
      farms: [
        {
          id: 'farmDescribed',
          updatedAt: FARM_UPDATED_AT,
          description: 'Family orchard',
          productCount: 0,
          indexableLocales: [...SEO_INDEX_LOCALES],
        },
        {
          id: 'farmWithGoods',
          updatedAt: FARM_UPDATED_AT,
          description: '   ',
          productCount: 1,
          indexableLocales: [...SEO_INDEX_LOCALES],
        },
        {
          id: 'farmEmpty001',
          updatedAt: FARM_UPDATED_AT,
          description: '',
          productCount: 0,
          history: 'Since 1990',
        },
      ],
      requests: [],
    });

    for (const id of ['farmDescribed', 'farmWithGoods']) {
      const farmEntries = urlsFor(entries, `/farms/${id}`);
      expect(farmEntries).toHaveLength(SEO_INDEX_LOCALES.length);
      expect(new Set(farmEntries.map((entry) => entry.lastModified?.toISOString()))).toEqual(
        new Set([FARM_UPDATED_AT]),
      );
    }
    expect(entries.some((entry) => entry.url.includes('/farms/farmEmpty001'))).toBe(false);
  });

  it('drops farms that only have a name, region, photo, history, or other non-qualifying fields', async () => {
    const records = await loadPublicSitemapRecordIds(async (path) => {
      if (path !== '/farms') return [];
      return [
        {
          id: 'farmDescribed',
          description: 'Tea garden',
          productCount: 0,
          updatedAt: FARM_UPDATED_AT,
          indexableLocales: [...SEO_INDEX_LOCALES],
        },
        {
          id: 'farmWithGoods',
          description: '',
          productCount: 2,
          updatedAt: FARM_UPDATED_AT,
          indexableLocales: [...SEO_INDEX_LOCALES],
        },
        {
          id: 'farmWhitespace',
          description: '   ',
          productCount: 0,
          history: 'Since 1990',
          region: 'kakheti',
          photos: [{ id: 'ph1' }],
          verified: true,
          updatedAt: FARM_UPDATED_AT,
        },
        {
          id: 'farmFactsOnly',
          description: null,
          productCount: 0,
          name: 'Name only',
          foundedYear: 2001,
          farmSizeHectares: 4,
          ownershipType: 'Family',
          exportMarkets: ['Germany'],
          updatedAt: FARM_UPDATED_AT,
        },
      ];
    });

    expect(records.farms.map((farm) => farm.id)).toEqual(['farmDescribed', 'farmWithGoods']);
    const entries = buildPublicSitemapEntries(records);
    expect(urlsFor(entries, '/farms/farmWhitespace')).toHaveLength(0);
    expect(urlsFor(entries, '/farms/farmFactsOnly')).toHaveLength(0);
    expect(urlsFor(entries, '/farms/farmDescribed')).toHaveLength(SEO_INDEX_LOCALES.length);
  });

  it('uses purchase-request updatedAt and still excludes closed requests', async () => {
    const records = await loadPublicSitemapRecordIds(async (path) => {
      if (path !== '/purchase-requests') return [];
      return [
        { id: 'openRequest1', status: 'open', updatedAt: REQUEST_UPDATED_AT },
        { id: 'closedRequest1', status: 'closed', updatedAt: REQUEST_UPDATED_AT },
        { id: 'cancelledRequest1', status: 'cancelled', updatedAt: REQUEST_UPDATED_AT },
      ];
    });
    expect(records.requests).toEqual([{ id: 'openRequest1', updatedAt: REQUEST_UPDATED_AT }]);
    const entries = buildPublicSitemapEntries(records);
    const requestEntries = urlsFor(entries, '/requests/openRequest1');
    expect(requestEntries).toHaveLength(LOCALES.length);
    expect(new Set(requestEntries.map((entry) => entry.lastModified?.toISOString()))).toEqual(
      new Set([REQUEST_UPDATED_AT]),
    );
    expect(entries.some((entry) => entry.url.includes('closedRequest1'))).toBe(false);
    expect(entries.some((entry) => entry.url.includes('cancelledRequest1'))).toBe(false);
  });

  it('does not stamp static pages or invalid entity timestamps', () => {
    const entries = buildPublicSitemapEntries({
      products: [
        { id: 'badDateProd1', updatedAt: 'not-a-date', indexableLocales: [...SEO_INDEX_LOCALES] },
      ],
      farms: [
        {
          id: 'badDateFarm1',
          updatedAt: '',
          description: 'Orchard',
          productCount: 0,
          indexableLocales: [...SEO_INDEX_LOCALES],
        },
      ],
      requests: [{ id: 'badDateReq01', updatedAt: '   ' }],
    });

    const staticEntries = entries.filter((entry) =>
      LOCALES.some(
        (locale) =>
          STATIC_PUBLIC_PATHS.some((path) => entry.url === localizedPublicUrl(locale, path)) ||
          SELECTABLE_PRODUCT_CATEGORIES.some(
            (category) => entry.url === localizedPublicUrl(locale, `/categories/${category}`),
          ),
      ),
    );
    expect(staticEntries.length).toBe(STATIC_ENTRY_COUNT);
    for (const entry of staticEntries) {
      expect(entry.lastModified).toBeUndefined();
      expect(entry).not.toHaveProperty('changeFrequency');
      expect(entry).not.toHaveProperty('priority');
    }

    for (const snippet of ['/products/badDateProd1', '/farms/badDateFarm1']) {
      const matched = urlsFor(entries, snippet);
      expect(matched).toHaveLength(SEO_INDEX_LOCALES.length);
      for (const entry of matched) {
        expect(entry.lastModified).toBeUndefined();
      }
    }
    {
      const matched = urlsFor(entries, '/requests/badDateReq01');
      expect(matched).toHaveLength(LOCALES.length);
      for (const entry of matched) {
        expect(entry.lastModified).toBeUndefined();
      }
    }

    expect(readWeb('lib/seo-sitemap.ts')).not.toContain('new Date()');
    expect(readWeb('lib/seo-sitemap.ts')).not.toContain('changeFrequency');
    expect(readWeb('lib/seo-sitemap.ts')).not.toContain('priority');
    expect(readWeb('app/robots.ts')).toContain('sitemap: PRODUCTION_SITEMAP_URL');
    expect(languageAlternates('/catalog')['x-default']).toBe(
      localizedPublicUrl(DEFAULT_LOCALE, '/catalog'),
    );
  });
});

describe('legal documents in the sitemap', () => {
  it('lists only the Georgian and English legal documents', () => {
    expect(LEGAL_PUBLIC_PATHS).toEqual(['/legal', '/terms', '/privacy']);
    expect(ENGLISH_FALLBACK_LOCALES).toEqual(['ru', 'de', 'fr', 'it', 'es']);
    const urls = buildPublicSitemapEntries().map((entry) => entry.url);

    for (const path of LEGAL_PUBLIC_PATHS) {
      expect(publicPathLocales(path)).toEqual(['ka', 'en']);
      expect(urls).toContain(`${PRODUCTION_WEB_ORIGIN}/ka${path}`);
      expect(urls).toContain(`${PRODUCTION_WEB_ORIGIN}/en${path}`);
      for (const locale of ENGLISH_FALLBACK_LOCALES) {
        expect(urls).not.toContain(`${PRODUCTION_WEB_ORIGIN}/${locale}${path}`);
      }
    }
  });

  it('gives each legal entry only the real Georgian and English alternates', () => {
    for (const path of LEGAL_PUBLIC_PATHS) {
      const expected = {
        ka: `${PRODUCTION_WEB_ORIGIN}/ka${path}`,
        en: `${PRODUCTION_WEB_ORIGIN}/en${path}`,
        'x-default': `${PRODUCTION_WEB_ORIGIN}/en${path}`,
      };
      expect(languageAlternates(path)).toEqual(expected);
      const entries = buildPublicSitemapEntries().filter((entry) => entry.url.endsWith(path));
      expect(entries).toHaveLength(2);
      for (const entry of entries) {
        expect(entry.alternates.languages).toEqual(expected);
      }
    }
  });

  it('drops exactly 15 fallback legal URLs and indexes products and farms only in SEO locales', () => {
    const records = {
      products: Array.from({ length: 38 }, (_, i) => ({
        id: `product${String(i).padStart(4, '0')}`,
        indexableLocales: [...SEO_INDEX_LOCALES],
      })),
      farms: Array.from({ length: 34 }, (_, i) => ({
        id: `farmrec${String(i).padStart(4, '0')}`,
        description: 'Orchard',
        productCount: 1,
        indexableLocales: [...SEO_INDEX_LOCALES],
      })),
      requests: Array.from({ length: 13 }, (_, i) => ({ id: `request${String(i).padStart(4, '0')}` })),
    };
    const entries = buildPublicSitemapEntries(records);
    const productAndFarmCount = records.products.length + records.farms.length;

    expect(ENGLISH_FALLBACK_LOCALES.length * LEGAL_PUBLIC_PATHS.length).toBe(15);
    const recordCount = productAndFarmCount + records.requests.length;
    expect(
      LOCALES.length *
        (STATIC_PUBLIC_PATHS.length + SELECTABLE_PRODUCT_CATEGORIES.length + recordCount),
    ).toBe(938);
    expect(entries.filter((entry) => /\/(products|farms)\//.test(entry.url))).toHaveLength(
      SEO_INDEX_LOCALES.length * productAndFarmCount,
    );
    expect(entries.filter((entry) => /\/requests\//.test(entry.url))).toHaveLength(
      LOCALES.length * records.requests.length,
    );
    expect(entries).toHaveLength(
      STATIC_ENTRY_COUNT +
        SEO_INDEX_LOCALES.length * productAndFarmCount +
        LOCALES.length * records.requests.length,
    );
  });

  it('omits untranslated product and farm locales from the sitemap and hreflang', () => {
    const entries = buildPublicSitemapEntries({
      products: [{ id: 'kaOnlyProd1', indexableLocales: ['ka'] }],
      farms: [
        {
          id: 'kaEnFarm01',
          description: 'Orchard',
          productCount: 1,
          indexableLocales: ['ka', 'en'],
        },
      ],
      requests: [],
    });
    expect(urlsFor(entries, '/products/kaOnlyProd1').map((entry) => entry.url)).toEqual([
      `${PRODUCTION_WEB_ORIGIN}/ka/products/kaOnlyProd1`,
    ]);
    const farmEntries = urlsFor(entries, '/farms/kaEnFarm01');
    expect(farmEntries.map((entry) => entry.url).sort()).toEqual([
      `${PRODUCTION_WEB_ORIGIN}/en/farms/kaEnFarm01`,
      `${PRODUCTION_WEB_ORIGIN}/ka/farms/kaEnFarm01`,
    ]);
    expect(farmEntries[0]?.alternates.languages).toEqual({
      ka: `${PRODUCTION_WEB_ORIGIN}/ka/farms/kaEnFarm01`,
      en: `${PRODUCTION_WEB_ORIGIN}/en/farms/kaEnFarm01`,
      'x-default': `${PRODUCTION_WEB_ORIGIN}/en/farms/kaEnFarm01`,
    });
    expect(entries.some((entry) => entry.url.includes('/de/products/kaOnlyProd1'))).toBe(false);
    expect(entries.some((entry) => entry.url.includes('/ru/farms/kaEnFarm01'))).toBe(false);
  });

  it('indexes a product and a farm in all seven locales when every locale is complete', () => {
    const entries = buildPublicSitemapEntries({
      products: [{ id: 'allLocaleProd', indexableLocales: [...LOCALES] }],
      farms: [
        {
          id: 'allLocaleFarm',
          description: 'Orchard',
          productCount: 1,
          indexableLocales: [...LOCALES],
        },
      ],
      requests: [],
    });
    const expectedLanguages = (path: string) => ({
      ...Object.fromEntries(
        LOCALES.map((locale) => [locale, `${PRODUCTION_WEB_ORIGIN}/${locale}${path}`]),
      ),
      'x-default': `${PRODUCTION_WEB_ORIGIN}/en${path}`,
    });

    for (const path of ['/products/allLocaleProd', '/farms/allLocaleFarm']) {
      const recordEntries = urlsFor(entries, path);
      expect(recordEntries).toHaveLength(LOCALES.length);
      for (const locale of LOCALES) {
        expect(recordEntries.map((entry) => entry.url)).toContain(
          `${PRODUCTION_WEB_ORIGIN}/${locale}${path}`,
        );
      }
      expect(recordEntries[0]?.alternates.languages).toEqual(expectedLanguages(path));
    }
  });

  it('keeps incomplete locales out of the sitemap when only some of the seven are indexable', () => {
    const entries = buildPublicSitemapEntries({
      products: [{ id: 'deFrProd001', indexableLocales: ['de', 'fr'] }],
      farms: [],
      requests: [],
    });
    expect(urlsFor(entries, '/products/deFrProd001').map((entry) => entry.url).sort()).toEqual([
      `${PRODUCTION_WEB_ORIGIN}/de/products/deFrProd001`,
      `${PRODUCTION_WEB_ORIGIN}/fr/products/deFrProd001`,
    ]);
    expect(urlsFor(entries, '/products/deFrProd001')[0]?.alternates.languages).toEqual({
      de: `${PRODUCTION_WEB_ORIGIN}/de/products/deFrProd001`,
      fr: `${PRODUCTION_WEB_ORIGIN}/fr/products/deFrProd001`,
      'x-default': `${PRODUCTION_WEB_ORIGIN}/de/products/deFrProd001`,
    });
  });

  it('omits a product or farm from the sitemap when no locale is indexable', () => {
    const entries = buildPublicSitemapEntries({
      products: [{ id: 'noIndexProd1', indexableLocales: [] }],
      farms: [
        {
          id: 'noIndexFarm1',
          description: 'Orchard',
          productCount: 1,
          indexableLocales: [],
        },
      ],
      requests: [],
    });
    expect(urlsFor(entries, '/products/noIndexProd1')).toHaveLength(0);
    expect(urlsFor(entries, '/farms/noIndexFarm1')).toHaveLength(0);
  });

  it('keeps the farm sitemap rule on description or a public product', () => {
    const entries = buildPublicSitemapEntries({
      products: [],
      farms: [
        {
          id: 'farmWithDesc',
          description: 'Family orchard',
          productCount: 0,
          indexableLocales: ['ka', 'en'],
        },
        {
          id: 'farmProducts',
          description: '',
          productCount: 2,
          indexableLocales: ['de'],
        },
        {
          id: 'farmHistory1',
          description: '',
          productCount: 0,
          history: 'Since 1990',
          indexableLocales: ['ka', 'ru'],
        },
        {
          id: 'farmMarkets1',
          description: null,
          productCount: 0,
          exportMarkets: ['Germany'],
          indexableLocales: ['en', 'de'],
        },
        {
          id: 'farmNoPublic',
          description: '   ',
          productCount: 0,
          indexableLocales: ['ka'],
        },
      ],
      requests: [],
    });

    expect(urlsFor(entries, '/farms/farmWithDesc').map((entry) => entry.url).sort()).toEqual([
      `${PRODUCTION_WEB_ORIGIN}/en/farms/farmWithDesc`,
      `${PRODUCTION_WEB_ORIGIN}/ka/farms/farmWithDesc`,
    ]);
    expect(urlsFor(entries, '/farms/farmProducts').map((entry) => entry.url)).toEqual([
      `${PRODUCTION_WEB_ORIGIN}/de/farms/farmProducts`,
    ]);
    expect(urlsFor(entries, '/farms/farmHistory1')).toHaveLength(0);
    expect(urlsFor(entries, '/farms/farmMarkets1')).toHaveLength(0);
    expect(urlsFor(entries, '/farms/farmNoPublic')).toHaveLength(0);
  });

  it('keeps a product out of the sitemap when the API declares no indexable locale', () => {
    const entries = buildPublicSitemapEntries({
      products: [{ id: 'undeclared1' }],
      farms: [],
      requests: [],
    });
    expect(urlsFor(entries, '/products/undeclared1')).toHaveLength(0);
  });

  it('excludes demo products and farms and keeps real supply', () => {
    const entries = buildPublicSitemapEntries({
      products: [
        { id: 'realproduct1', isDemo: false, indexableLocales: [...SEO_INDEX_LOCALES] },
        { id: 'demoproduct1', isDemo: true, indexableLocales: [...SEO_INDEX_LOCALES] },
      ],
      farms: [
        {
          id: 'realfarm001',
          description: 'Orchard',
          productCount: 1,
          isDemo: false,
          indexableLocales: [...SEO_INDEX_LOCALES],
        },
        {
          id: 'demofarm0001',
          description: 'Example orchard',
          productCount: 2,
          isDemo: true,
          indexableLocales: [...SEO_INDEX_LOCALES],
        },
      ],
      requests: [],
    });
    const urls = entries.map((entry) => entry.url);
    expect(urls.some((url) => url.includes('/products/realproduct1'))).toBe(true);
    expect(urls.some((url) => url.includes('/products/demoproduct1'))).toBe(false);
    expect(urls.some((url) => url.includes('/farms/realfarm001'))).toBe(true);
    expect(urls.some((url) => url.includes('/farms/demofarm0001'))).toBe(false);
  });

  it('reads isDemo from the product and farm queries the sitemap fetches', async () => {
    const products = readFileSync(join(__dirname, '../products/products.service.ts'), 'utf8');
    const farms = readFileSync(join(__dirname, '../farms/farms.service.ts'), 'utf8');
    const mapper = readFileSync(join(__dirname, '../products/product-mapper.ts'), 'utf8');
    const farmSelect = products.slice(
      products.indexOf('const productFarmSelect'),
      products.indexOf('const productListInclude'),
    );
    const catalog = products.slice(products.indexOf('async catalog('), products.indexOf('async getById('));

    expect(farmSelect).toContain('isDemo: true');
    expect(catalog).toContain('include: productListInclude');
    expect(catalog).not.toContain('select: productListInclude');
    expect(mapper).toContain('product.isDemo === true || product.farm?.isDemo === true');

    const list = farms.slice(farms.indexOf('async list()'), farms.indexOf('async getById('));
    expect(list).toContain('this.prisma.farm.findMany({');
    expect(list).toContain('include:');
    expect(list).toContain('translations: true');
    expect(farms).toContain('const isDemo = farm.isDemo === true');
    expect(farms).toContain('indexableLocales: farmIndexableLocales');
    expect(products).toContain('indexableLocales: productIndexableLocales');

    const records = await loadPublicSitemapRecordIds(async (path) => {
      if (path === '/products') {
        return [
          { id: 'realproduct1', isDemo: false },
          { id: 'demoproduct1', isDemo: true },
        ];
      }
      if (path === '/farms') {
        return [
          { id: 'realfarm001', description: 'Orchard', productCount: 1, isDemo: false },
          { id: 'demofarm0001', description: 'Example orchard', productCount: 2, isDemo: true },
        ];
      }
      return [];
    });
    expect(records.products.map((item) => item.id)).toEqual(['realproduct1']);
    expect(records.farms.map((item) => item.id)).toEqual(['realfarm001']);
  });

  it('keeps hreflang for every UI locale on non-legal pages', () => {
    for (const path of LOCALIZED_STATIC_PATHS) {
      expect(publicPathLocales(path)).toEqual(LOCALES);
      expect(Object.keys(languageAlternates(path)).sort()).toEqual([...LOCALES, 'x-default'].sort());
    }
  });
});
