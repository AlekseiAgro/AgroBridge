import {
  DEFAULT_LEGAL_LOCALE,
  DEFAULT_LOCALE,
  isGenuineCatalogSupply,
  LEGAL_LOCALES,
  LOCALES,
  SELECTABLE_PRODUCT_CATEGORIES,
  legalLocaleFor,
  readSeoIndexLocales,
  seoRecordXDefaultLocale,
  type Locale,
  type SeoIndexLocale,
} from '@agrobridge/shared';
import { PRODUCTION_WEB_ORIGIN } from './seo-robots';

/** Public indexable path suffixes after `/{locale}`. Home is the empty suffix. */
export const STATIC_PUBLIC_PATHS = [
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
] as const;

export type SitemapUrlEntry = {
  url: string;
  lastModified?: Date;
  alternates: {
    languages: Record<string, string>;
  };
};

export type SitemapEntity = {
  id: string;
  updatedAt?: string | null;
  /** Example seed listing. Kept in the catalog and omitted from the sitemap. */
  isDemo?: boolean;
  /**
   * Locales that may be indexed for this product or farm.
   * Missing means the API did not declare any, so the record stays out of the sitemap.
   */
  indexableLocales?: SeoIndexLocale[];
};

export type SitemapFarm = SitemapEntity & {
  description?: string | null;
  productCount?: number | null;
};

export type PublicSitemapRecords = {
  products: SitemapEntity[];
  farms: SitemapFarm[];
  requests: SitemapEntity[];
};

const PUBLIC_RECORD_ID = /^[a-zA-Z0-9_-]{8,128}$/;

export function isPublicRecordId(value: string): boolean {
  return PUBLIC_RECORD_ID.test(value);
}

export function localizedPublicUrl(locale: Locale, path = ''): string {
  const suffix = path === '' || path.startsWith('/') ? path : `/${path}`;
  return `${PRODUCTION_WEB_ORIGIN}/${locale}${suffix}`;
}

/**
 * Legal documents exist only in Georgian and English. The other UI locales serve
 * the English text under their own prefix, so those URLs are not translations.
 */
export const LEGAL_PUBLIC_PATHS = ['/legal', '/terms', '/privacy'] as const;

export function isLegalPublicPath(path: string): boolean {
  return (LEGAL_PUBLIC_PATHS as readonly string[]).includes(path);
}

/** Locales that have their own document at `path`. */
export function publicPathLocales(path = ''): readonly Locale[] {
  return isLegalPublicPath(path) ? LEGAL_LOCALES : LOCALES;
}

/** Locale of the canonical URL for `path` viewed in `locale`. */
export function publicCanonicalLocale(locale: Locale, path = ''): Locale {
  return isLegalPublicPath(path) ? legalLocaleFor(locale) : locale;
}

export function languageAlternates(path = ''): Record<string, string> {
  const languages: Record<string, string> = {};
  for (const locale of publicPathLocales(path)) {
    languages[locale] = localizedPublicUrl(locale, path);
  }
  const fallback = isLegalPublicPath(path) ? DEFAULT_LEGAL_LOCALE : DEFAULT_LOCALE;
  languages['x-default'] = localizedPublicUrl(fallback, path);
  return languages;
}

/** hreflang set for one product or farm, limited to locales that passed the index rule. */
export function recordLanguageAlternates(
  path: string,
  indexableLocales: readonly string[],
): Record<string, string> {
  const languages: Record<string, string> = {};
  const locales = readSeoIndexLocales([...indexableLocales]) ?? [];
  for (const locale of locales) {
    languages[locale] = localizedPublicUrl(locale, path);
  }
  const fallback = seoRecordXDefaultLocale(locales);
  if (fallback) languages['x-default'] = localizedPublicUrl(fallback, path);
  return languages;
}

const EMPTY_RECORDS: PublicSitemapRecords = { products: [], farms: [], requests: [] };

/**
 * A farm is a sitemap landing page only when it has public prose or a public product.
 * History, export markets, or a completed translation can make a locale indexable,
 * but they do not by themselves put a thin farm page in the sitemap.
 */
export function isSitemapFarm(farm: {
  description?: string | null;
  productCount?: number | null;
}): boolean {
  const description = typeof farm.description === 'string' ? farm.description.trim() : '';
  const productCount =
    typeof farm.productCount === 'number' && Number.isFinite(farm.productCount)
      ? farm.productCount
      : 0;
  return description !== '' || productCount > 0;
}

/** Parse an entity timestamp. Invalid values are omitted instead of replaced with now. */
export function sitemapLastModified(updatedAt: string | null | undefined): Date | undefined {
  if (typeof updatedAt !== 'string' || updatedAt.trim() === '') return undefined;
  const date = new Date(updatedAt);
  if (Number.isNaN(date.getTime())) return undefined;
  return date;
}

function readId(item: object): string {
  if (!('id' in item) || typeof item.id !== 'string') return '';
  return item.id.trim();
}

function readUpdatedAt(item: object): string | undefined {
  if (!('updatedAt' in item) || typeof item.updatedAt !== 'string') return undefined;
  return item.updatedAt;
}

function entitiesFromUnknown(value: unknown): SitemapEntity[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const records: SitemapEntity[] = [];
  for (const item of value) {
    if (!item || typeof item !== 'object') continue;
    const id = readId(item);
    if (!isPublicRecordId(id) || seen.has(id)) continue;
    if (!isGenuineCatalogSupply({ isDemo: 'isDemo' in item && item.isDemo === true })) continue;
    if ('status' in item && item.status !== undefined && item.status !== 'open') continue;
    seen.add(id);
    const indexableLocales = readSeoIndexLocales(
      'indexableLocales' in item ? item.indexableLocales : undefined,
    );
    records.push({
      id,
      updatedAt: readUpdatedAt(item),
      ...(indexableLocales ? { indexableLocales } : {}),
    });
  }
  return records;
}

function farmsFromUnknown(value: unknown): SitemapFarm[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const records: SitemapFarm[] = [];
  for (const item of value) {
    if (!item || typeof item !== 'object') continue;
    const id = readId(item);
    if (!isPublicRecordId(id) || seen.has(id)) continue;
    if (!isGenuineCatalogSupply({ isDemo: 'isDemo' in item && item.isDemo === true })) continue;
    const description = 'description' in item && typeof item.description === 'string' ? item.description : '';
    const productCount =
      'productCount' in item && typeof item.productCount === 'number' ? item.productCount : 0;
    if (!isSitemapFarm({ description, productCount })) continue;
    seen.add(id);
    const indexableLocales = readSeoIndexLocales(
      'indexableLocales' in item ? item.indexableLocales : undefined,
    );
    records.push({
      id,
      updatedAt: readUpdatedAt(item),
      description,
      productCount,
      ...(indexableLocales ? { indexableLocales } : {}),
    });
  }
  return records;
}

export async function loadPublicSitemapRecordIds(
  fetchJson: (path: string) => Promise<unknown>,
): Promise<PublicSitemapRecords> {
  const [products, farms, requests] = await Promise.all([
    fetchJson('/products').catch(() => []),
    fetchJson('/farms').catch(() => []),
    fetchJson('/purchase-requests').catch(() => []),
  ]);

  try {
    return {
      products: entitiesFromUnknown(products),
      farms: farmsFromUnknown(farms),
      requests: entitiesFromUnknown(requests),
    };
  } catch {
    return EMPTY_RECORDS;
  }
}

function entriesForPath(path: string, lastModified?: Date): SitemapUrlEntry[] {
  const languages = languageAlternates(path);
  return publicPathLocales(path).map((locale) => {
    const entry: SitemapUrlEntry = {
      url: localizedPublicUrl(locale, path),
      alternates: { languages },
    };
    if (lastModified) entry.lastModified = lastModified;
    return entry;
  });
}

function entriesForRecord(
  path: string,
  indexableLocales: readonly string[] | undefined,
  lastModified?: Date,
): SitemapUrlEntry[] {
  const locales = readSeoIndexLocales(indexableLocales ? [...indexableLocales] : undefined) ?? [];
  if (locales.length === 0) return [];
  const languages = recordLanguageAlternates(path, locales);
  return locales.map((locale) => {
    const entry: SitemapUrlEntry = {
      url: localizedPublicUrl(locale, path),
      alternates: { languages },
    };
    if (lastModified) entry.lastModified = lastModified;
    return entry;
  });
}

export function buildPublicSitemapEntries(
  records: PublicSitemapRecords = EMPTY_RECORDS,
): SitemapUrlEntry[] {
  const entries: SitemapUrlEntry[] = [];

  for (const path of STATIC_PUBLIC_PATHS) {
    entries.push(...entriesForPath(path));
  }

  for (const category of SELECTABLE_PRODUCT_CATEGORIES) {
    entries.push(...entriesForPath(`/categories/${category}`));
  }

  for (const product of records.products) {
    if (!isGenuineCatalogSupply(product)) continue;
    entries.push(
      ...entriesForRecord(
        `/products/${product.id}`,
        product.indexableLocales,
        sitemapLastModified(product.updatedAt),
      ),
    );
  }
  for (const farm of records.farms) {
    if (!isGenuineCatalogSupply(farm) || !isSitemapFarm(farm)) continue;
    entries.push(
      ...entriesForRecord(
        `/farms/${farm.id}`,
        farm.indexableLocales,
        sitemapLastModified(farm.updatedAt),
      ),
    );
  }
  for (const request of records.requests) {
    entries.push(...entriesForPath(`/requests/${request.id}`, sitemapLastModified(request.updatedAt)));
  }

  return entries;
}

export async function buildPublicSitemap(
  fetchJson: (path: string) => Promise<unknown>,
): Promise<SitemapUrlEntry[]> {
  const records = await loadPublicSitemapRecordIds(fetchJson);
  return buildPublicSitemapEntries(records);
}
