import {
  formatListedPrice,
  isGenuineCatalogSupply,
  isLocale,
  isProductCategory,
  isProductUnit,
  isPubliclyListedProduct,
  readSeoIndexLocales,
  seoRecordCanonicalLocale,
  seoRecordIsIndexable,
  type FarmDetail,
  type Locale,
  type ProductDetail,
  type PurchaseRequestDetail,
} from '@agrobridge/shared';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { getRenderableProductImages, toPublicMediaUrl } from './product-image';
import { formatProductQuantityRange } from './product-quantity';
import { formatRegionLabel } from './region';
import {
  SEO_BRAND,
  redactPhoneLikeNumbers,
  farmMetadataCopy,
  distinctPublicOrigin,
  productMetadataCopy,
  requestMetadataCopy,
  seoListingDescription,
  seoListingTitle,
} from './seo-page-metadata';
import { noindexFollowRobots, PRODUCTION_WEB_ORIGIN } from './seo-robots';
import {
  localizedPublicUrl,
  publicCanonicalLocale,
  publicPathLocales,
  recordLanguageAlternates,
} from './seo-sitemap';

function withDemoIndexing(
  metadata: Metadata,
  locale: string,
  path: string,
  isDemo: boolean | undefined,
): Metadata {
  if (isGenuineCatalogSupply({ isDemo }) || !isLocale(locale)) return metadata;
  const openGraph = metadata.openGraph ? { ...metadata.openGraph } : undefined;
  if (openGraph) delete openGraph.alternateLocale;
  return {
    ...metadata,
    robots: noindexFollowRobots,
    alternates: { canonical: localizedPublicUrl(locale, path) },
    ...(openGraph ? { openGraph } : {}),
  };
}

function recordIndexLocales(value: unknown): Locale[] {
  return readSeoIndexLocales(value) ?? [];
}

/**
 * Product and farm pages: index a locale only when that version is complete and current.
 * Other locale URLs stay reachable, noindex, and point at an indexable URL.
 */
function withRecordIndexing(
  metadata: Metadata,
  locale: string,
  path: string,
  record: {
    isDemo?: boolean;
    indexableLocales?: readonly string[] | null;
    sourceLocale?: string | null;
  },
): Metadata {
  if (!isGenuineCatalogSupply({ isDemo: record.isDemo })) {
    return withDemoIndexing(metadata, locale, path, record.isDemo);
  }
  if (!isLocale(locale)) return metadata;

  const indexableLocales = recordIndexLocales(record.indexableLocales);
  const canonicalLocale = seoRecordCanonicalLocale(
    locale,
    indexableLocales,
    record.sourceLocale,
  );
  const indexable = seoRecordIsIndexable(locale, indexableLocales);
  const openGraph = metadata.openGraph ? { ...metadata.openGraph } : undefined;
  if (openGraph) {
    const openGraphLocale = canonicalLocale ?? locale;
    openGraph.url = localizedPublicUrl(openGraphLocale, path);
    openGraph.locale = OPEN_GRAPH_LOCALE[openGraphLocale];
    if (indexable && canonicalLocale) {
      openGraph.alternateLocale = indexableLocales
        .filter((alternate) => alternate !== canonicalLocale)
        .map((alternate) => OPEN_GRAPH_LOCALE[alternate]);
    } else {
      delete openGraph.alternateLocale;
    }
  }

  return {
    ...metadata,
    ...(indexable ? {} : { robots: noindexFollowRobots }),
    ...(canonicalLocale
      ? {
          alternates: indexable
            ? {
                canonical: localizedPublicUrl(locale, path),
                languages: recordLanguageAlternates(path, indexableLocales),
              }
            : { canonical: localizedPublicUrl(canonicalLocale, path) },
        }
      : {}),
    ...(openGraph ? { openGraph } : {}),
  };
}

export const STATIC_SEO_PAGES = [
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
] as const;

export type StaticSeoPage = (typeof STATIC_SEO_PAGES)[number];

const STATIC_PAGE_PATH: Record<StaticSeoPage, string> = {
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

/** Existing public lockup. Not a generated social card. */
const BRAND_LOGO_URL = `${PRODUCTION_WEB_ORIGIN}/brand/agrobridge-logo.png`;
const BRAND_LOGO_WIDTH = 1773;
const BRAND_LOGO_HEIGHT = 887;
const BRAND_ALT = 'AgroBridge';

/** Open Graph locale of each UI locale. */
export const OPEN_GRAPH_LOCALE: Record<Locale, string> = {
  ka: 'ka_GE',
  en: 'en_US',
  ru: 'ru_RU',
  de: 'de_DE',
  fr: 'fr_FR',
  it: 'it_IT',
  es: 'es_ES',
};

type PublicOgImage = {
  url: string;
  alt: string;
  width?: number;
  height?: number;
};

function copyMetadata(title: string, description: string): Metadata {
  const metadata: Metadata = {};
  const cleanTitle = title.trim();
  const cleanDescription = description.trim();
  if (cleanTitle) metadata.title = cleanTitle;
  if (cleanDescription) metadata.description = cleanDescription;
  return metadata;
}

function absolutePublicMediaUrl(url: string): string | null {
  if (/^https?:\/\//i.test(url)) return url;
  if (url.startsWith('/') && !url.startsWith('//')) return `${PRODUCTION_WEB_ORIGIN}${url}`;
  return null;
}

function brandOpenGraphImage(alt: string): PublicOgImage {
  return {
    url: BRAND_LOGO_URL,
    alt,
    width: BRAND_LOGO_WIDTH,
    height: BRAND_LOGO_HEIGHT,
  };
}

function firstAbsoluteUrl(urls: string[]): string | null {
  for (const url of urls) {
    const absolute = absolutePublicMediaUrl(url);
    if (absolute) return absolute;
  }
  return null;
}

function productOpenGraphImages(product: ProductDetail, alt: string): PublicOgImage[] {
  const photo = firstAbsoluteUrl(getRenderableProductImages(product.images).map((image) => image.url));
  if (!photo) return [brandOpenGraphImage(alt)];
  return [{ url: photo, alt }];
}

function farmOpenGraphImages(farm: FarmDetail, alt: string): PublicOgImage[] {
  const urls: string[] = [];
  for (const photo of farm.photos) {
    if (typeof photo?.url !== 'string') continue;
    const resolved = toPublicMediaUrl(photo.url.trim());
    if (resolved) urls.push(resolved);
  }
  const photo = firstAbsoluteUrl(urls);
  if (!photo) return [brandOpenGraphImage(alt)];
  return [{ url: photo, alt }];
}

function publicMetadata(
  title: string,
  description: string,
  locale: string,
  path: string,
  images: PublicOgImage[],
): Metadata {
  const metadata = copyMetadata(title, description);
  if (!metadata.title || !isLocale(locale)) return metadata;
  const canonicalLocale = publicCanonicalLocale(locale as Locale, path);
  return {
    ...metadata,
    openGraph: {
      title: metadata.title,
      ...(metadata.description ? { description: metadata.description } : {}),
      url: localizedPublicUrl(canonicalLocale, path),
      siteName: SEO_BRAND,
      locale: OPEN_GRAPH_LOCALE[canonicalLocale],
      alternateLocale: publicPathLocales(path)
        .filter((alternate) => alternate !== canonicalLocale)
        .map((alternate) => OPEN_GRAPH_LOCALE[alternate]),
      type: 'website',
      images,
    },
  };
}

export async function staticPublicMetadata(locale: string, page: StaticSeoPage): Promise<Metadata> {
  const t = await getTranslations({ locale, namespace: 'seo' });
  return publicMetadata(
    t(`${page}.title`),
    t(`${page}.description`),
    locale,
    STATIC_PAGE_PATH[page],
    [brandOpenGraphImage(BRAND_ALT)],
  );
}

export async function productPageMetadata(
  product: ProductDetail,
  locale: string,
): Promise<Metadata> {
  if (!isPubliclyListedProduct(product)) return {};

  const t = await getTranslations({ locale, namespace: 'seo' });
  const tc = await getTranslations({ locale, namespace: 'catalog' });
  const tp = await getTranslations({ locale, namespace: 'product' });
  const th = await getTranslations({ locale, namespace: 'harvest' });
  const tRoot = await getTranslations({ locale });

  const title = seoListingTitle(product.title, product.display);
  const category =
    product.category && isProductCategory(product.category)
      ? tc(`categories.${product.category}`)
      : null;
  const region = formatRegionLabel(product.farm?.region, tRoot);
  const place = product.farm?.name?.trim() || region;
  const originValue = distinctPublicOrigin(product.originPlace?.trim() || product.country, place);
  const price = formatListedPrice(product);
  const unitLabel =
    product.unit && isProductUnit(product.unit) ? tp(`units.${product.unit}`) : null;
  const quantity = formatProductQuantityRange(product, unitLabel);
  const availability = product.harvestStatus ? th(`status.${product.harvestStatus}`) : null;
  const season = product.seasonMonths.length
    ? product.seasonMonths.map((month) => th(`months.${month}`)).join(', ')
    : null;
  const copy = productMetadataCopy({
    title,
    category,
    place,
    description: seoListingDescription(product.description, product.display),
    price: price ? t('product.price', { price }) : null,
    availability: availability ? t('product.availability', { status: availability }) : null,
    quantity: quantity ? t('product.quantity', { quantity }) : null,
    origin: originValue ? t('product.origin', { origin: originValue }) : null,
    variety: (product.display?.variety || product.variety)?.trim()
      ? t('product.variety', {
          variety: (product.display?.variety || product.variety)?.trim() ?? '',
        })
      : null,
    season: season ? t('product.season', { months: season }) : null,
  });
  return withRecordIndexing(
    publicMetadata(
      copy.title,
      copy.description,
      locale,
      `/products/${product.id}`,
      productOpenGraphImages(product, redactPhoneLikeNumbers(title)),
    ),
    locale,
    `/products/${product.id}`,
    {
      isDemo: product.isDemo,
      indexableLocales: product.indexableLocales,
      sourceLocale: product.source?.locale,
    },
  );
}

export async function farmPageMetadata(farm: FarmDetail, locale: string): Promise<Metadata> {
  const name = farm.name?.trim() ?? '';
  if (!name) return {};

  const t = await getTranslations({ locale, namespace: 'seo' });
  const tc = await getTranslations({ locale, namespace: 'catalog' });
  const tRoot = await getTranslations({ locale });
  const region = formatRegionLabel(farm.region, tRoot);
  const categories = [
    ...new Set(
      farm.products
        .filter(isPubliclyListedProduct)
        .map((product) =>
          product.category && isProductCategory(product.category)
            ? tc(`categories.${product.category}`)
            : '',
        )
        .filter(Boolean),
    ),
  ].slice(0, 3);
  const markets = farm.exportMarkets
    .map((market) => market.trim())
    .filter(Boolean)
    .slice(0, 3);
  const copy = farmMetadataCopy({
    name,
    region,
    description: seoListingDescription(farm.description, farm.display),
    fallback: t('farm.fallback', { name }),
    categories: categories.length
      ? t('farm.categories', { categories: categories.join(', ') })
      : null,
    exports: markets.length ? t('farm.exports', { markets: markets.join(', ') }) : null,
    verified: farm.verified && !farm.isDemo ? t('farm.verified') : null,
  });
  return withRecordIndexing(
    publicMetadata(
      copy.title,
      copy.description,
      locale,
      `/farms/${farm.id}`,
      farmOpenGraphImages(farm, name),
    ),
    locale,
    `/farms/${farm.id}`,
    {
      isDemo: farm.isDemo,
      indexableLocales: farm.indexableLocales,
      sourceLocale: farm.source?.locale,
    },
  );
}

export async function purchaseRequestPageMetadata(
  request: PurchaseRequestDetail,
  locale: string,
): Promise<Metadata> {
  if (request.status !== 'open') return {};
  const title = request.display?.title?.trim() || request.title?.trim() || '';
  if (!title) return {};

  const t = await getTranslations({ locale, namespace: 'seo' });
  const tc = await getTranslations({ locale, namespace: 'catalog' });
  const tp = await getTranslations({ locale, namespace: 'product' });
  const category = isProductCategory(request.category)
    ? tc(`categories.${request.category}`)
    : null;
  const unitLabel =
    request.unit && isProductUnit(request.unit) ? tp(`units.${request.unit}`) : null;
  const quantity = [request.quantity?.trim(), unitLabel].filter(Boolean).join(' ');
  const copy = requestMetadataCopy({
    title,
    category,
    destination: request.destinationCountry?.trim() || null,
    message: request.message?.trim() || null,
    fallback: t('request.fallback'),
    quantity: quantity ? t('request.quantity', { quantity }) : null,
    variety: request.variety?.trim()
      ? t('request.variety', { variety: request.variety.trim() })
      : null,
    packaging: request.packaging?.trim()
      ? t('request.packaging', { packaging: request.packaging.trim() })
      : null,
  });
  return publicMetadata(
    copy.title,
    copy.description,
    locale,
    `/requests/${request.id}`,
    [brandOpenGraphImage(title)],
  );
}
