import { readFileSync } from 'fs';
import { join } from 'path';
import { LOCALES, type FarmDetail, type ProductDetail, type PurchaseRequestDetail } from '@agrobridge/shared';
import {
  composeSeoDescription,
  composeSeoTitle,
  distinctPublicOrigin,
  farmMetadataCopy,
  productMetadataCopy,
  requestMetadataCopy,
} from '../../../web/src/lib/seo-page-metadata';
import {
  farmPageMetadata,
  productPageMetadata,
  purchaseRequestPageMetadata,
  staticPublicMetadata,
} from '../../../web/src/lib/seo-public-metadata';

jest.mock('next-intl/server', () => {
  const { readFileSync: readMessages } = require('fs');
  const { join: joinPath } = require('path');
  const cache = new Map<string, unknown>();

  function messages(locale: string) {
    const cached = cache.get(locale);
    if (cached) return cached;
    const parsed = JSON.parse(
      readMessages(joinPath(__dirname, `../../../web/messages/${locale}.json`), 'utf8'),
    );
    cache.set(locale, parsed);
    return parsed;
  }

  function lookup(root: unknown, key: string): unknown {
    return key.split('.').reduce<unknown>((acc, part) => {
      if (!acc || typeof acc !== 'object') return undefined;
      return (acc as Record<string, unknown>)[part];
    }, root);
  }

  return {
    getTranslations: async ({ locale, namespace }: { locale: string; namespace?: string }) => {
      const root = namespace ? lookup(messages(locale), namespace) : messages(locale);
      return (key: string, values?: Record<string, string | number>) => {
        const found = lookup(root, key);
        if (typeof found !== 'string') return key;
        if (!values) return found;
        return found.replace(/\{(\w+)\}/g, (_match, name: string) => String(values[name] ?? ''));
      };
    },
  };
});

const WEB_ROOT = join(__dirname, '../../../web');
const WEB_SRC = join(WEB_ROOT, 'src');

function readWeb(path: string) {
  return readFileSync(join(WEB_SRC, path), 'utf8');
}

function metadataFunction(source: string) {
  const start = source.indexOf('export async function generateMetadata');
  expect(start).toBeGreaterThanOrEqual(0);
  const nextExport = source.indexOf('\nexport ', start + 10);
  return source.slice(start, nextExport === -1 ? undefined : nextExport);
}

function flattenStrings(value: unknown, prefix = ''): Record<string, string> {
  if (typeof value === 'string') return { [prefix]: value };
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(`Unexpected SEO message at ${prefix}`);
  }
  return Object.entries(value).reduce<Record<string, string>>((acc, [key, child]) => {
    const path = prefix ? `${prefix}.${key}` : key;
    return { ...acc, ...flattenStrings(child, path) };
  }, {});
}

const PUBLIC_PAGES = [
  'app/[locale]/page.tsx',
  'app/[locale]/catalog/page.tsx',
  'app/[locale]/products/page.tsx',
  'app/[locale]/products/[id]/page.tsx',
  'app/[locale]/farms/[id]/page.tsx',
  'app/[locale]/requests/page.tsx',
  'app/[locale]/requests/[id]/page.tsx',
  'app/[locale]/buyers/page.tsx',
  'app/[locale]/sellers/page.tsx',
  'app/[locale]/how-it-works/page.tsx',
  'app/[locale]/support/page.tsx',
  'app/[locale]/legal/page.tsx',
  'app/[locale]/terms/page.tsx',
  'app/[locale]/privacy/page.tsx',
];

const PRIVATE_PAGES = [
  'app/[locale]/dashboard/layout.tsx',
  'app/[locale]/account/layout.tsx',
  'app/[locale]/login/page.tsx',
  'app/[locale]/register/page.tsx',
  'app/[locale]/forgot-password/page.tsx',
  'app/[locale]/reset-password/page.tsx',
  'app/[locale]/verify-email/page.tsx',
  'app/[locale]/requests/new/page.tsx',
  'app/[locale]/users/[id]/page.tsx',
  'app/[locale]/users/[id]/reviews/page.tsx',
  'app/[locale]/dashboard/chat/page.tsx',
  'app/[locale]/dashboard/admin/page.tsx',
];

const UNTOUCHED_SEO_FILES = [
  'app/sitemap.ts',
  'app/robots.ts',
  'lib/seo-html-metadata.ts',
  'lib/seo-sitemap.ts',
  'lib/seo-robots.ts',
];

describe('dynamic public SEO copy', () => {
  it('builds a product title from the parts that exist', () => {
    const full = productMetadataCopy({
      title: 'Green Tea',
      category: 'Tea',
      place: 'Georgian Tea Farm',
      description: 'Loose leaf green tea from the farm catalog.',
      price: 'Listed price: € 12.00 / kg.',
      availability: 'Availability: Available.',
      quantity: 'Quantity: 100–500 kg.',
      origin: 'Origin: Kakheti.',
      variety: 'Variety: Sencha.',
      season: 'Season: May.',
    });

    expect(full.title).toBe('Green Tea — Tea — Georgian Tea Farm | AgroBridge');
    expect(full.description).toContain('Loose leaf green tea');
    expect(full.description).toContain('Listed price: € 12.00 / kg.');
    expect(full.description).not.toContain('Quantity:');
    expect(full.description).not.toContain('undefined');
    expect(full.description).not.toContain('null');
  });

  it('omits empty product parts and duplicate labels', () => {
    const sparse = productMetadataCopy({
      title: 'Green Tea',
      category: null,
      place: '  ',
      description: null,
      price: null,
      availability: null,
      quantity: '',
      origin: null,
      variety: '   ',
      season: null,
    });

    expect(sparse.title).toBe('Green Tea | AgroBridge');
    expect(sparse.description).toBe('Green Tea');
    expect(sparse.title).not.toContain('— —');
    expect(sparse.title).not.toMatch(/\bundefined\b|\bnull\b/);
    expect(sparse.description).not.toMatch(/\bundefined\b|\bnull\b/);

    const categoryOnly = productMetadataCopy({
      title: 'Green Tea',
      category: 'Tea',
      place: null,
      description: null,
      price: null,
      availability: null,
      quantity: null,
      origin: null,
      variety: null,
      season: null,
    });
    expect(categoryOnly.title).toBe('Green Tea — Tea | AgroBridge');

    const duplicate = productMetadataCopy({
      title: 'Tea',
      category: 'tea',
      place: 'Tea',
      description: null,
      price: null,
      availability: null,
      quantity: null,
      origin: null,
      variety: null,
      season: null,
    });
    expect(duplicate.title).toBe('Tea | AgroBridge');
  });

  it('keeps a long product description and limits extra facts', () => {
    const primary = 'A'.repeat(120);
    const long = productMetadataCopy({
      title: 'Green Tea',
      category: 'Tea',
      place: null,
      description: primary,
      price: 'Listed price: € 4.50 / kg.',
      availability: null,
      quantity: 'Quantity: 10 kg.',
      origin: 'Origin: Georgia.',
      variety: null,
      season: null,
    });
    expect(long.description).toBe(primary);
    expect(long.description).not.toContain('Listed price');

    const noPrimary = productMetadataCopy({
      title: 'Green Tea',
      category: null,
      place: null,
      description: null,
      price: 'Listed price: € 4.50 / kg.',
      availability: 'Availability: Available.',
      quantity: 'Quantity: 10 kg.',
      origin: 'Origin: Kakheti.',
      variety: 'Variety: Sencha.',
      season: 'Season: May.',
    });
    expect(noPrimary.description).toContain('Listed price');
    expect(noPrimary.description).toContain('Availability: Available.');
    expect(noPrimary.description).toContain('Quantity: 10 kg.');
    expect(noPrimary.description).not.toContain('Origin:');
    expect(noPrimary.description).not.toContain('Season:');
  });

  it('does not repeat an origin that is already the place', () => {
    expect(distinctPublicOrigin('kakheti', 'Kakheti')).toBeNull();
    expect(distinctPublicOrigin('  ', 'Kakheti')).toBeNull();
    expect(distinctPublicOrigin('Georgia', 'Kakheti')).toBe('Georgia');

    const copy = productMetadataCopy({
      title: 'Green Tea',
      category: null,
      place: 'Kakheti',
      description: null,
      price: null,
      availability: null,
      quantity: null,
      origin: null,
      variety: null,
      season: 'Season: May, Jun.',
    });
    expect(copy.title).toBe('Green Tea — Kakheti | AgroBridge');
    expect(copy.description).toContain('Season: May, Jun.');
    expect(copy.description).not.toContain('Origin:');
  });

  it('builds farm metadata from public facts only', () => {
    const copy = farmMetadataCopy({
      name: 'Georgian Tea Farm',
      region: 'Kakheti',
      description: null,
      fallback: 'Georgian Tea Farm is a producer profile on AgroBridge.',
      categories: 'Public products: Tea, Honey.',
      exports: 'Export markets: Germany, UAE.',
      verified: null,
    });

    expect(copy.title).toBe('Georgian Tea Farm — Kakheti | AgroBridge');
    expect(copy.description).toContain('producer profile on AgroBridge');
    expect(copy.description).toContain('Public products: Tea, Honey.');
    expect(copy.description).toContain('Export markets: Germany, UAE.');
    expect(copy.description).not.toContain('Verified');
    expect(copy.description).not.toMatch(/certificate|moderation|email/i);

    const verified = farmMetadataCopy({
      name: 'Georgian Tea Farm',
      region: null,
      description: null,
      fallback: 'Georgian Tea Farm is a producer profile on AgroBridge.',
      categories: null,
      exports: null,
      verified: 'This profile shows the Verified badge.',
    });
    expect(verified.title).toBe('Georgian Tea Farm | AgroBridge');
    expect(verified.description).toContain('Verified badge');
  });

  it('builds open purchase-request metadata without buyer or quote fields', () => {
    const copy = requestMetadataCopy({
      title: 'Fresh blueberries',
      category: 'Berries',
      destination: 'Germany',
      message: null,
      fallback: 'Open purchase request.',
      quantity: 'Quantity: 500 kg.',
      variety: 'Variety: Duke.',
      packaging: 'Packaging: 5 kg cartons.',
    });

    expect(copy.title).toBe('Fresh blueberries — Berries — Germany | AgroBridge');
    expect(copy.description).toContain('Open purchase request.');
    expect(copy.description).toContain('Quantity: 500 kg.');
    expect(copy.description).toContain('Variety: Duke.');
    expect(copy.description).not.toContain('Packaging:');
    expect(JSON.stringify(copy)).not.toMatch(/buyer|quote|email/i);
  });

  it('keeps a stored product title instead of inventing a translation', () => {
    const copy = productMetadataCopy({
      title: 'Чай зеленый',
      category: 'Tea',
      place: null,
      description: 'Чай с плантации.',
      price: null,
      availability: null,
      quantity: null,
      origin: null,
      variety: null,
      season: null,
    });
    expect(copy.title).toBe('Чай зеленый — Tea | AgroBridge');
    expect(copy.description).toContain('Чай с плантации.');
  });

  it('clips long descriptions on a word boundary', () => {
    const clipped = composeSeoDescription(`${'word '.repeat(80)}tail`, [], 180);
    expect(clipped.endsWith('…')).toBe(true);
    expect(clipped.length).toBeLessThanOrEqual(180);
    expect(composeSeoTitle([])).toBe('AgroBridge');
    expect(composeSeoTitle(['', '  '])).toBe('AgroBridge');
  });
});

describe('localized SEO message templates', () => {
  const english = flattenStrings(
    JSON.parse(readFileSync(join(WEB_ROOT, 'messages/en.json'), 'utf8')).seo,
  );
  const staticPages = [
    'home',
    'catalog',
    'products',
    'requests',
    'buyers',
    'sellers',
    'howItWorks',
    'support',
    'legal',
    'terms',
    'privacy',
  ];

  it('uses the same keys in every supported locale', () => {
    expect(LOCALES).toEqual(['ka', 'en', 'ru', 'de', 'fr', 'it', 'es']);
    for (const locale of LOCALES) {
      const seo = JSON.parse(readFileSync(join(WEB_ROOT, `messages/${locale}.json`), 'utf8')).seo;
      const strings = flattenStrings(seo);
      expect(Object.keys(strings).sort()).toEqual(Object.keys(english).sort());
      for (const page of staticPages) {
        expect(strings[`${page}.title`]).toContain('AgroBridge');
        expect(strings[`${page}.description`].trim().length).toBeGreaterThan(20);
      }
      const joined = Object.values(strings).join('\n');
      expect(joined).not.toMatch(/\b(largest|best|cheapest)\b/i);
      expect(joined.toLowerCase()).not.toContain('global marketplace');
    }
  });

  it('keeps catalog and purchase-request copy factual', () => {
    expect(english['catalog.title']).toBe('Agricultural products from Georgian farms | AgroBridge');
    expect(english['catalog.description']).toBe(
      'Explore agricultural products from Georgian producers and suppliers on AgroBridge. Browse listings, request price quotes, and contact sellers.',
    );
    expect(english['requests.description']).toContain('Buyers publish what they need');
    expect(english['requests.description']).not.toMatch(/buyer name|email/i);
  });

  it('states the approved global B2B platform identity on every homepage', () => {
    const homes: Record<string, { title: string; description: string }> = {
      en: {
        title: 'AgroBridge — Global B2B Agricultural Trade Platform from Georgia',
        description:
          'AgroBridge is a global B2B platform for agricultural trade, connecting Georgian producers with buyers in Georgia and international markets.',
      },
      ka: {
        title: 'AgroBridge — გლობალური B2B აგრარული ვაჭრობა საქართველოდან',
        description:
          'AgroBridge არის გლობალური B2B პლატფორმა აგრარული ვაჭრობისთვის, რომელიც აკავშირებს ქართველ მწარმოებლებს მყიდველებთან საქართველოსა და საერთაშორისო ბაზრებზე.',
      },
      ru: {
        title: 'AgroBridge — глобальная B2B-платформа сельхозторговли из Грузии',
        description:
          'AgroBridge — глобальная B2B-платформа сельхозторговли, которая соединяет грузинских производителей с покупателями в Грузии и на международных рынках.',
      },
      de: {
        title: 'AgroBridge — globale B2B-Agrarhandelsplattform aus Georgien',
        description:
          'AgroBridge ist eine globale B2B-Plattform für den Agrarhandel, die georgische Erzeuger mit Käufern in Georgien und auf internationalen Märkten verbindet.',
      },
      fr: {
        title: 'AgroBridge — commerce agricole B2B mondial depuis la Géorgie',
        description:
          'AgroBridge est une plateforme B2B mondiale pour le commerce agricole, reliant les producteurs géorgiens aux acheteurs en Géorgie et sur les marchés internationaux.',
      },
      it: {
        title: 'AgroBridge — commercio agricolo B2B globale dalla Georgia',
        description:
          'AgroBridge è una piattaforma B2B globale per il commercio agricolo che collega i produttori georgiani con acquirenti in Georgia e sui mercati internazionali.',
      },
      es: {
        title: 'AgroBridge — comercio agrícola B2B global desde Georgia',
        description:
          'AgroBridge es una plataforma B2B global para el comercio agrícola que conecta a productores georgianos con compradores en Georgia y en mercados internacionales.',
      },
    };

    for (const locale of LOCALES) {
      const home = JSON.parse(readFileSync(join(WEB_ROOT, `messages/${locale}.json`), 'utf8')).seo
        .home;
      expect(home).toEqual(homes[locale]);
      expect(`${home.title} ${home.description}`.toLowerCase()).not.toMatch(
        /\b(largest|leading|number one|the only|biggest|company)\b/,
      );
      expect(`${home.title} ${home.description}`.toLowerCase()).not.toMatch(
        /marketplace|marktplatz|place de marché|маркетплейс|მარკეტპლეის|payment|escrow|delivery|logistic|guarantee/,
      );
      expect(home.title).toMatch(/B2B/);
      expect(home.description.startsWith('AgroBridge ')).toBe(true);
    }
  });
});

describe('server metadata wiring', () => {
  it('adds generateMetadata on public pages and leaves private pages alone', () => {
    for (const path of PUBLIC_PAGES) {
      const source = readWeb(path);
      expect(source).not.toContain("'use client'");
      expect(source).toContain("from '@/lib/seo-public-metadata'");
      const metadata = metadataFunction(source);
      expect(metadata).toContain('generateMetadata');
      expect(metadata).not.toContain('openGraph');
      expect(metadata).not.toContain('alternates');
      expect(metadata).not.toContain('application/ld+json');
      expect(metadata).not.toContain('notFound(');
    }

    for (const path of PRIVATE_PAGES) {
      const source = readWeb(path);
      expect(source).not.toContain('seo-public-metadata');
      expect(source).not.toContain('seo-page-metadata');
    }

    for (const path of [
      'app/[locale]/dashboard/layout.tsx',
      'app/[locale]/account/layout.tsx',
      'app/[locale]/login/page.tsx',
      'app/[locale]/requests/new/page.tsx',
    ]) {
      expect(readWeb(path)).toContain('noindexRobots');
    }
  });

  it('loads entity pages on the server and skips non-public records', () => {
    const helper = readWeb('lib/seo-public-metadata.ts');
    expect(helper).toContain('if (!isPubliclyListedProduct(product)) return {};');
    expect(helper).toContain("if (request.status !== 'open') return {};");
    expect(helper).toContain('distinctPublicOrigin');
    expect(helper).toContain('seoListingTitle(product.title, product.display)');
    expect(helper).toContain('seoListingDescription(product.description, product.display)');
    expect(helper).toContain('openGraph');
    expect(helper).not.toContain('twitter');
    expect(helper).toContain('alternates: { canonical:');
    expect(helper).toContain('recordLanguageAlternates');
    expect(helper).toContain('withRecordIndexing');
    expect(helper).not.toContain('application/ld+json');
    expect(helper).not.toContain('prisma');
    expect(helper).not.toContain('moderationNote');
    expect(helper).not.toContain('verificationNote');
    expect(helper).not.toContain('certificates');
    expect(helper).not.toContain('.quotes');
    expect(helper).not.toContain('buyer.');

    const product = readWeb('app/[locale]/products/[id]/page.tsx');
    expect(product).toContain('const loadProduct = cache(');
    expect(metadataFunction(product)).toContain('productPageMetadata');
    expect(metadataFunction(product)).toContain('loadProduct');

    const farm = readWeb('app/[locale]/farms/[id]/page.tsx');
    expect(farm).toContain('const loadFarm = cache(');
    expect(metadataFunction(farm)).toContain('farmPageMetadata');

    const request = readWeb('app/[locale]/requests/[id]/page.tsx');
    expect(request).toContain('const loadPurchaseRequest = cache(');
    expect(metadataFunction(request)).toContain('purchaseRequestPageMetadata');

    const catalog = metadataFunction(readWeb('app/[locale]/catalog/page.tsx'));
    expect(catalog).toContain("staticPublicMetadata(locale, 'catalog')");
    expect(catalog).not.toContain('searchParams');

    const board = metadataFunction(readWeb('app/[locale]/requests/page.tsx'));
    expect(board).toContain("staticPublicMetadata(locale, 'requests')");
    expect(board).not.toContain('searchParams');
  });

  it('does not retarget sitemap, robots, canonical, or hreflang helpers', () => {
    for (const path of UNTOUCHED_SEO_FILES) {
      const source = readWeb(path);
      expect(source).not.toContain('seo-public-metadata');
      expect(source).not.toContain('seo-page-metadata');
    }
    const layout = readWeb('app/[locale]/layout.tsx');
    expect(layout).toContain('publicPageHtmlMetadata');
    expect(layout).toContain("namespace: 'meta'");
    expect(readWeb('lib/seo-page-metadata.ts')).not.toMatch(
      /openGraph|twitter|alternates|ld\+json|canonical|hreflang/,
    );
    expect(readWeb('app/[locale]/layout.tsx')).not.toContain('openGraph');
    expect(readWeb('lib/seo-jsonld.ts')).not.toContain('openGraph');
    expect(readWeb('lib/seo-html-metadata.ts')).not.toContain('openGraph');
  });
});

const LOGO = {
  url: 'https://agrobridge.ge/brand/agrobridge-logo.png',
  width: 1773,
  height: 887,
};

function ogImages(metadata: { openGraph?: { images?: unknown } }) {
  const images = metadata.openGraph?.images;
  if (!Array.isArray(images)) throw new Error('expected an Open Graph image list');
  return images as Array<Record<string, unknown>>;
}

function expectLocalizedUrl(url: unknown, locale: 'en' | 'ru', path: string) {
  expect(url).toBe(`https://agrobridge.ge/${locale}${path}`);
  expect(String(url)).not.toContain('?');
  expect(String(url)).not.toContain('x-default');
  expect(String(url)).not.toMatch(/^https:\/\/agrobridge\.ge\/(catalog|products|farms|requests|buyers)/);
}

function product(overrides: Record<string, unknown> = {}): ProductDetail {
  return {
    id: 'prod12345',
    title: 'Fresh Kakheti peaches',
    description: 'Seasonal peaches.',
    category: null,
    variety: null,
    country: null,
    originPlace: null,
    unit: null,
    minQuantity: null,
    maxQuantity: null,
    priceFrom: null,
    priceCurrency: null,
    harvestStatus: null,
    seasonMonths: [],
    isPublished: true,
    moderationStatus: 'approved',
    images: [],
    farm: null,
    source: { locale: 'en', title: 'Fresh Kakheti peaches', description: 'Seasonal peaches.', variety: null, originPlace: null },
    indexableLocales: ['ka', 'en', 'ru'],
    ...overrides,
  } as ProductDetail;
}

function image(url: string, id = 'img1') {
  return { id, url, sortOrder: 0, isPrimary: id === 'img1', kind: 'overview' as const };
}

function farm(overrides: Record<string, unknown> = {}): FarmDetail {
  return {
    id: 'farm12345',
    name: 'Tanya Farm',
    region: null,
    description: 'A farm in Kakheti.',
    products: [],
    exportMarkets: [],
    verified: false,
    photos: [],
    source: {
      locale: 'en',
      description: 'A farm in Kakheti.',
      history: null,
      ownershipType: null,
      exportMarkets: [],
    },
    indexableLocales: ['ka', 'en', 'ru'],
    ...overrides,
  } as FarmDetail;
}

function request(overrides: Record<string, unknown> = {}): PurchaseRequestDetail {
  return {
    id: 'req123456',
    title: 'Peaches for August',
    category: 'fruits',
    quantity: '100',
    unit: null,
    variety: null,
    packaging: null,
    destinationCountry: null,
    message: null,
    status: 'open',
    ...overrides,
  } as PurchaseRequestDetail;
}

describe('public Open Graph metadata', () => {
  it('uses the first real product photo and the current locale', async () => {
    const listed = product({
      images: [
        image('/images/categories/fruits.jpg', 'category'),
        image('/api/uploads/products/prod12345/certificates/cert.pdf', 'certificate'),
        image('/api/uploads/products/prod12345/peach.jpg', 'peach'),
        image('https://cdn.example.com/products/closeup.jpg', 'cdn'),
      ],
    });

    const en = await productPageMetadata(listed, 'en');
    const ru = await productPageMetadata(
      product({
        ...listed,
        display: {
          locale: 'ru',
          title: 'Свежие персики из Кахетии',
          description: 'Seasonal peaches.',
          variety: null,
          originPlace: null,
          translationStatus: 'completed',
        },
      }),
      'ru',
    );

    expect(en.openGraph).toMatchObject({
      title: en.title,
      description: en.description,
      type: 'website',
    });
    expectLocalizedUrl(en.openGraph?.url, 'en', '/products/prod12345');
    expectLocalizedUrl(ru.openGraph?.url, 'ru', '/products/prod12345');
    expect(ru.title).toContain('Свежие персики из Кахетии');
    expect(ogImages(en)).toEqual([
      {
        url: 'https://agrobridge.ge/api/uploads/products/prod12345/peach.jpg',
        alt: 'Fresh Kakheti peaches',
      },
    ]);
    expect(ogImages(ru)[0]).toMatchObject({
      url: 'https://agrobridge.ge/api/uploads/products/prod12345/peach.jpg',
      alt: 'Свежие персики из Кахетии',
    });
    expect(ogImages(en)[0]).not.toHaveProperty('width');
    expect(ogImages(en)[0]).not.toHaveProperty('height');
    expect(en).not.toHaveProperty('twitter');
    expect(en.alternates?.canonical).toBe('https://agrobridge.ge/en/products/prod12345');
  });

  it('falls back to the brand logo when a product has no public photo', async () => {
    const metadata = await productPageMetadata(
      product({
        images: [
          image('/images/categories/fruits.jpg', 'category'),
          image('//cdn.example.com/hidden.jpg', 'protocol-relative'),
          image('/api/uploads/products/prod12345/certificates/cert.pdf', 'certificate'),
        ],
      }),
      'en',
    );
    expect(ogImages(metadata)).toEqual([
      { ...LOGO, alt: 'Fresh Kakheti peaches' },
    ]);
    expect(await productPageMetadata(product({ isPublished: false }), 'en')).toEqual({});
    expect(await productPageMetadata(product({ moderationStatus: 'pending' }), 'en')).toEqual({});
    expect(await productPageMetadata(product({ moderationStatus: 'rejected' }), 'en')).toEqual({});
  });

  it('uses the first public farm photo and ignores documents', async () => {
    const listed = farm({
      photos: [
        { id: 'doc', url: '/api/uploads/farms/farm12345/documents/passport.jpg', sortOrder: 0, isPrimary: false },
        { id: 'cover', url: '/api/uploads/farms/farm12345/photos/cover.jpg', sortOrder: 1, isPrimary: true },
        { id: 'extra', url: 'https://cdn.example.com/farms/extra.jpg', sortOrder: 2, isPrimary: false },
      ],
    });
    const en = await farmPageMetadata(listed, 'en');
    const ru = await farmPageMetadata(listed, 'ru');
    expect(en.openGraph).toMatchObject({ title: en.title, description: en.description, type: 'website' });
    expectLocalizedUrl(en.openGraph?.url, 'en', '/farms/farm12345');
    expectLocalizedUrl(ru.openGraph?.url, 'ru', '/farms/farm12345');
    expect(ogImages(en)).toEqual([
      { url: 'https://agrobridge.ge/api/uploads/farms/farm12345/photos/cover.jpg', alt: 'Tanya Farm' },
    ]);
    expect(ogImages(en)[0]).not.toHaveProperty('width');
    expect(readWeb('lib/seo-public-metadata.ts')).not.toContain('avatar');
    expect(readWeb('lib/seo-public-metadata.ts')).not.toContain('/users/');

    const empty = await farmPageMetadata(farm(), 'ka');
    expect(ogImages(empty)).toEqual([{ ...LOGO, alt: 'Tanya Farm' }]);
    expect(empty.openGraph?.url).toBe('https://agrobridge.ge/ka/farms/farm12345');
    expect(await farmPageMetadata(farm({ name: '   ' }), 'en')).toEqual({});

    const translated = await farmPageMetadata(
      farm({
        description: 'Traditional qvevri wines.',
        display: {
          locale: 'ru',
          description: 'Традиционные вина квеври.',
          history: null,
          ownershipType: null,
          exportMarkets: [],
          translationStatus: 'completed',
        },
      }),
      'ru',
    );
    expect(translated.description).toContain('Традиционные вина квеври.');
    expect(translated.description).not.toContain('Traditional qvevri wines.');

    const stored = await farmPageMetadata(
      farm({
        description: 'A farm in Kakheti.',
        display: {
          locale: 'ru',
          description: '   ',
          history: null,
          ownershipType: null,
          exportMarkets: [],
          translationStatus: 'pending',
        },
      }),
      'ru',
    );
    expect(stored.description).toContain('A farm in Kakheti.');
  });

  it('builds metadata from a new listing and keeps a copied source description out of a translation', async () => {
    const created = await productPageMetadata(
      product({
        title: 'New hazelnut lot',
        description: 'In-shell hazelnuts from Guria.',
        category: 'nuts',
        images: [image('/api/uploads/products/prod12345/hazelnut.jpg', 'hazelnut')],
      }),
      'en',
    );
    expect(created.title).toContain('New hazelnut lot');
    expect(created.description).toContain('In-shell hazelnuts from Guria.');

    const mixed = await productPageMetadata(
      product({
        title: 'Fresh Kakheti peaches',
        description: 'Seasonal peaches.',
        images: [image('/api/uploads/products/prod12345/peach.jpg', 'peach')],
        display: {
          locale: 'ru',
          title: 'Свежие персики',
          description: 'Seasonal peaches.',
          variety: null,
          originPlace: null,
          translationStatus: 'completed',
        },
      }),
      'ru',
    );
    expect(mixed.title).toContain('Свежие персики');
    expect(mixed.description).not.toContain('Seasonal peaches.');
    expect(mixed.description).not.toContain('Fresh Kakheti peaches');

    const translated = await productPageMetadata(
      product({
        description: 'Seasonal peaches.',
        images: [image('/api/uploads/products/prod12345/peach.jpg', 'peach')],
        display: {
          locale: 'ru',
          title: 'Свежие персики',
          description: 'Сезонные персики.',
          variety: null,
          originPlace: null,
          translationStatus: 'completed',
        },
      }),
      'ru',
    );
    expect(translated.description).toContain('Сезонные персики.');
    expect(translated.description).not.toContain('Seasonal peaches.');
  });

  it('uses the logo for an open request and omits closed requests', async () => {
    const en = await purchaseRequestPageMetadata(request(), 'en');
    const ru = await purchaseRequestPageMetadata(request(), 'ru');
    expect(en.openGraph).toMatchObject({ title: en.title, description: en.description, type: 'website' });
    expectLocalizedUrl(en.openGraph?.url, 'en', '/requests/req123456');
    expectLocalizedUrl(ru.openGraph?.url, 'ru', '/requests/req123456');
    expect(ogImages(en)).toEqual([{ ...LOGO, alt: 'Peaches for August' }]);
    expect(en).not.toHaveProperty('twitter');
    expect(en).not.toHaveProperty('alternates');

    for (const status of ['closed', 'cancelled', 'fulfilled'] as const) {
      expect(await purchaseRequestPageMetadata(request({ status }), 'en')).toEqual({});
    }
    expect(await purchaseRequestPageMetadata(request({ title: '   ' }), 'en')).toEqual({});
  });

  it('uses the brand logo and a query-free localized url on generic pages', async () => {
    const pages = ['home', 'catalog', 'products', 'requests', 'buyers', 'sellers', 'howItWorks', 'support', 'legal', 'terms', 'privacy'] as const;
    const paths: Record<(typeof pages)[number], string> = {
      home: '',
      catalog: '/catalog',
      products: '/products',
      requests: '/requests',
      buyers: '/buyers',
      sellers: '/sellers',
      howItWorks: '/how-it-works',
      support: '/support',
      legal: '/legal',
      terms: '/terms',
      privacy: '/privacy',
    };

    for (const page of pages) {
      for (const locale of ['en', 'ru'] as const) {
        const metadata = await staticPublicMetadata(locale, page);
        expect(metadata.openGraph).toMatchObject({
          title: metadata.title,
          description: metadata.description,
          type: 'website',
        });
        const isLegal = page === 'legal' || page === 'terms' || page === 'privacy';
        expectLocalizedUrl(metadata.openGraph?.url, isLegal ? 'en' : locale, paths[page]);
        expect(ogImages(metadata)).toEqual([{ ...LOGO, alt: 'AgroBridge' }]);
        expect(metadata).not.toHaveProperty('twitter');
        expect(metadata).not.toHaveProperty('alternates');
      }
    }
  });
});

describe('legal page titles and Open Graph urls', () => {
  const legalPages = { legal: '/legal', terms: '/terms', privacy: '/privacy' } as const;
  const englishMarkers: Record<string, string> = {
    ru: '(на английском)',
    de: '(Englisch)',
    fr: '(en anglais)',
    it: '(in inglese)',
    es: '(en inglés)',
  };

  it('points og:url at the canonical document for all three legal pages in all seven locales', async () => {
    for (const [page, path] of Object.entries(legalPages) as Array<[keyof typeof legalPages, string]>) {
      for (const locale of LOCALES) {
        const metadata = await staticPublicMetadata(locale, page);
        const documentLocale = locale === 'ka' ? 'ka' : 'en';
        expect(metadata.openGraph?.url).toBe(`https://agrobridge.ge/${documentLocale}${path}`);
      }
    }
  });

  it('marks English legal titles in the five fallback locales and leaves ka/en titles alone', async () => {
    for (const page of Object.keys(legalPages) as Array<keyof typeof legalPages>) {
      for (const locale of LOCALES) {
        const metadata = await staticPublicMetadata(locale, page);
        const title = String(metadata.title);
        expect(title.endsWith(' | AgroBridge')).toBe(true);
        expect(metadata.openGraph?.title).toBe(title);
        if (locale === 'ka' || locale === 'en') {
          expect(title).not.toMatch(/\(/);
        } else {
          expect(title).toContain(englishMarkers[locale]);
        }
      }
    }
  });
});

describe('Open Graph site name and locale', () => {
  const ogLocales = {
    ka: 'ka_GE',
    en: 'en_US',
    ru: 'ru_RU',
    de: 'de_DE',
    fr: 'fr_FR',
    it: 'it_IT',
    es: 'es_ES',
  } as const;

  it('adds og:site_name and the page locale to all seven homepages', async () => {
    for (const locale of LOCALES) {
      const metadata = await staticPublicMetadata(locale, 'home');
      const og = metadata.openGraph as Record<string, unknown>;
      expect(og.siteName).toBe('AgroBridge');
      expect(og.locale).toBe(ogLocales[locale]);
      expect(og.url).toBe(`https://agrobridge.ge/${locale}`);
      expect([...(og.alternateLocale as string[])].sort()).toEqual(
        LOCALES.filter((other) => other !== locale)
          .map((other) => ogLocales[other])
          .sort(),
      );
    }
  });

  it('uses the document locale on legal pages and offers only the other real document', async () => {
    for (const page of ['legal', 'terms', 'privacy'] as const) {
      for (const locale of LOCALES) {
        const og = (await staticPublicMetadata(locale, page)).openGraph as Record<string, unknown>;
        const documentLocale = locale === 'ka' ? 'ka' : 'en';
        expect(og.siteName).toBe('AgroBridge');
        expect(og.locale).toBe(ogLocales[documentLocale]);
        expect(og.alternateLocale).toEqual([documentLocale === 'ka' ? 'en_US' : 'ka_GE']);
      }
    }
  });

  it('keeps the page locale on product pages', async () => {
    const listed = product({ images: [image('/api/uploads/products/prod12345/peach.jpg', 'peach')] });
    const ru = (await productPageMetadata(listed, 'ru')).openGraph as Record<string, unknown>;
    expect(ru.siteName).toBe('AgroBridge');
    expect(ru.locale).toBe('ru_RU');
    expect(ru.alternateLocale as string[]).toHaveLength(2);
  });

  it('marks a demo product noindex, follow with a canonical and no hreflang', async () => {
    const metadata = await productPageMetadata(
      product({
        isDemo: true,
        images: [image('/api/uploads/products/prod12345/peach.jpg', 'peach')],
      }),
      'ka',
    );
    expect(metadata.robots).toEqual({ index: false, follow: true });
    expect(metadata.alternates?.canonical).toBe('https://agrobridge.ge/ka/products/prod12345');
    expect(metadata.alternates?.languages).toBeUndefined();
    expect((metadata.openGraph as { alternateLocale?: unknown }).alternateLocale).toBeUndefined();

    const farmMetadata = await farmPageMetadata(farm({ isDemo: true, verified: true }), 'de');
    expect(farmMetadata.robots).toEqual({ index: false, follow: true });
    expect(farmMetadata.alternates?.canonical).toBe('https://agrobridge.ge/de/farms/farm12345');
    expect(farmMetadata.alternates?.languages).toBeUndefined();
  });

  it('indexes a Georgian source product from its own title when no translation exists', async () => {
    const listed = product({
      title: 'გურიის მანდარინი',
      description: 'ტკბილი მანდარინი.',
      images: [image('/api/uploads/products/prod12345/mandarin.jpg', 'mandarin')],
      source: {
        locale: 'ka',
        title: 'გურიის მანდარინი',
        description: 'ტკბილი მანდარინი.',
        variety: null,
        originPlace: null,
      },
      display: {
        locale: 'ka',
        title: 'გურიის მანდარინი',
        description: 'ტკბილი მანდარინი.',
        variety: null,
        originPlace: null,
        translationStatus: 'source',
      },
      indexableLocales: ['ka'],
    });
    const georgian = await productPageMetadata(listed, 'ka');
    expect(georgian.robots).toBeUndefined();
    expect(georgian.title).toContain('გურიის მანდარინი');
    expect(georgian.description).toContain('ტკბილი მანდარინი.');
    expect(georgian.alternates?.canonical).toBe('https://agrobridge.ge/ka/products/prod12345');
    expect(georgian.alternates?.languages).toEqual({
      ka: 'https://agrobridge.ge/ka/products/prod12345',
      'x-default': 'https://agrobridge.ge/ka/products/prod12345',
    });

    const english = await productPageMetadata(listed, 'en');
    expect(english.robots).toEqual({ index: false, follow: true });
    expect(english.alternates?.canonical).toBe('https://agrobridge.ge/ka/products/prod12345');
    expect(english.alternates?.languages).toBeUndefined();
  });

  it('indexes a complete product translation and points an incomplete locale at the source', async () => {
    const listed = product({
      images: [image('/api/uploads/products/prod12345/peach.jpg', 'peach')],
      source: {
        locale: 'ka',
        title: 'ატამი',
        description: 'სეზონური ატამი.',
        variety: null,
        originPlace: null,
      },
      indexableLocales: ['ka', 'en'],
    });
    const english = await productPageMetadata(listed, 'en');
    expect(english.robots).toBeUndefined();
    expect(english.alternates?.canonical).toBe('https://agrobridge.ge/en/products/prod12345');
    expect(english.alternates?.languages).toEqual({
      ka: 'https://agrobridge.ge/ka/products/prod12345',
      en: 'https://agrobridge.ge/en/products/prod12345',
      'x-default': 'https://agrobridge.ge/en/products/prod12345',
    });

    const russian = await productPageMetadata(listed, 'ru');
    expect(russian.robots).toEqual({ index: false, follow: true });
    expect(russian.alternates?.canonical).toBe('https://agrobridge.ge/ka/products/prod12345');
    expect(russian.alternates?.languages).toBeUndefined();

    const german = await productPageMetadata(listed, 'de');
    expect(german.robots).toEqual({ index: false, follow: true });
    expect(german.alternates?.canonical).toBe('https://agrobridge.ge/ka/products/prod12345');
    expect(german.alternates?.languages).toBeUndefined();
  });

  it('indexes a product in all seven locales and keeps a non-indexable locale on noindex', async () => {
    const listed = product({
      images: [image('/api/uploads/products/prod12345/peach.jpg', 'peach')],
      source: {
        locale: 'ka',
        title: 'ატამი',
        description: 'სეზონური ატამი.',
        variety: null,
        originPlace: null,
      },
      indexableLocales: [...LOCALES],
    });
    const languages = {
      ...Object.fromEntries(
        LOCALES.map((locale) => [locale, `https://agrobridge.ge/${locale}/products/prod12345`]),
      ),
      'x-default': 'https://agrobridge.ge/en/products/prod12345',
    };

    for (const locale of LOCALES) {
      const metadata = await productPageMetadata(listed, locale);
      expect(metadata.robots).toBeUndefined();
      expect(metadata.alternates?.canonical).toBe(
        `https://agrobridge.ge/${locale}/products/prod12345`,
      );
      expect(metadata.alternates?.languages).toEqual(languages);
    }

    const partial = product({
      images: [image('/api/uploads/products/prod12345/peach.jpg', 'peach')],
      source: {
        locale: 'de',
        title: 'Pfirsich',
        description: 'Saisonpfirsich.',
        variety: null,
        originPlace: null,
      },
      indexableLocales: ['en', 'de', 'fr'],
    });
    const italian = await productPageMetadata(partial, 'it');
    expect(italian.robots).toEqual({ index: false, follow: true });
    expect(italian.alternates?.canonical).toBe('https://agrobridge.ge/de/products/prod12345');
    expect(italian.alternates?.languages).toBeUndefined();

    const french = await productPageMetadata(partial, 'fr');
    expect(french.robots).toBeUndefined();
    expect(french.alternates?.canonical).toBe('https://agrobridge.ge/fr/products/prod12345');
    expect(french.alternates?.languages).toEqual({
      en: 'https://agrobridge.ge/en/products/prod12345',
      de: 'https://agrobridge.ge/de/products/prod12345',
      fr: 'https://agrobridge.ge/fr/products/prod12345',
      'x-default': 'https://agrobridge.ge/en/products/prod12345',
    });
  });

  it('does not index a farm locale whose translation is missing', async () => {
    const metadata = await farmPageMetadata(
      farm({
        source: {
          locale: 'ka',
          description: 'კახეთის ფერმა.',
          history: null,
          ownershipType: null,
          exportMarkets: [],
        },
        indexableLocales: ['ka'],
      }),
      'en',
    );
    expect(metadata.robots).toEqual({ index: false, follow: true });
    expect(metadata.alternates?.canonical).toBe('https://agrobridge.ge/ka/farms/farm12345');
    expect(metadata.alternates?.languages).toBeUndefined();
  });

  it('indexes a farm in all seven locales when each locale is complete', async () => {
    const listed = farm({
      source: {
        locale: 'en',
        description: 'A farm in Kakheti.',
        history: null,
        ownershipType: null,
        exportMarkets: [],
      },
      indexableLocales: [...LOCALES],
    });
    const spanish = await farmPageMetadata(listed, 'es');
    expect(spanish.robots).toBeUndefined();
    expect(spanish.alternates?.canonical).toBe('https://agrobridge.ge/es/farms/farm12345');
    expect(spanish.alternates?.languages).toEqual({
      ...Object.fromEntries(
        LOCALES.map((locale) => [locale, `https://agrobridge.ge/${locale}/farms/farm12345`]),
      ),
      'x-default': 'https://agrobridge.ge/en/farms/farm12345',
    });

    const italian = await farmPageMetadata(
      farm({
        source: {
          locale: 'it',
          description: 'Un’azienda in Cachezia.',
          history: null,
          ownershipType: null,
          exportMarkets: [],
        },
        indexableLocales: ['it', 'es'],
      }),
      'de',
    );
    expect(italian.robots).toEqual({ index: false, follow: true });
    expect(italian.alternates?.canonical).toBe('https://agrobridge.ge/it/farms/farm12345');
  });

  it('omits canonical and hreflang when a product or farm has no indexable locale', async () => {
    const unindexedProduct = product({
      images: [image('/api/uploads/products/prod12345/peach.jpg', 'peach')],
      source: {
        locale: 'ka',
        title: 'ატამი',
        description: 'სეზონური ატამი.',
        variety: null,
        originPlace: null,
      },
      indexableLocales: [],
    });
    const productMetadata = await productPageMetadata(unindexedProduct, 'de');
    expect(productMetadata.robots).toEqual({ index: false, follow: true });
    expect(productMetadata.alternates?.canonical).toBeUndefined();
    expect(productMetadata.alternates?.languages).toBeUndefined();
    expect((productMetadata.openGraph as { url?: string } | undefined)?.url).toBe(
      'https://agrobridge.ge/de/products/prod12345',
    );

    const missingSource = await productPageMetadata(
      product({
        images: [image('/api/uploads/products/prod12345/peach.jpg', 'peach')],
        source: undefined,
        indexableLocales: [],
      }),
      'en',
    );
    expect(missingSource.robots).toEqual({ index: false, follow: true });
    expect(missingSource.alternates?.canonical).toBeUndefined();
    expect(missingSource.alternates?.languages).toBeUndefined();

    const farmMetadata = await farmPageMetadata(
      farm({
        source: {
          locale: 'ka',
          description: 'კახეთის ფერმა.',
          history: null,
          ownershipType: null,
          exportMarkets: [],
        },
        indexableLocales: [],
      }),
      'fr',
    );
    expect(farmMetadata.robots).toEqual({ index: false, follow: true });
    expect(farmMetadata.alternates?.canonical).toBeUndefined();
    expect(farmMetadata.alternates?.languages).toBeUndefined();
  });
});
