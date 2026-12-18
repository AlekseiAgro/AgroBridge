import { isLocale, type Locale } from './locales';

/**
 * Initial search-index languages. Other UI locales stay available to visitors
 * and become eligible only after a later, explicit expansion.
 */
export const SEO_INDEX_LOCALES = ['ka', 'en', 'ru'] as const;

export type SeoIndexLocale = (typeof SEO_INDEX_LOCALES)[number];

export function isSeoIndexLocale(value: string): value is SeoIndexLocale {
  return (SEO_INDEX_LOCALES as readonly string[]).includes(value);
}

function filled(value: string | null | undefined): boolean {
  return typeof value === 'string' && value.trim() !== '';
}

function marketsFilled(value: readonly string[] | null | undefined): boolean {
  return Boolean(value?.some((item) => item.trim() !== ''));
}

function hashMatches(
  currentSourceHash: string | null | undefined,
  rowHash: string | null | undefined,
): boolean {
  if (!currentSourceHash || !rowHash) return true;
  return currentSourceHash === rowHash;
}

export type ProductIndexSource = {
  sourceLocale?: string | null;
  title: string;
  description?: string | null;
  currentSourceHash?: string | null;
  translations?: readonly {
    locale: string;
    status?: string | null;
    title?: string | null;
    description?: string | null;
    sourceHash?: string | null;
  }[] | null;
};

export type FarmIndexSource = {
  sourceLocale?: string | null;
  description?: string | null;
  history?: string | null;
  exportMarkets?: readonly string[] | null;
  currentSourceHash?: string | null;
  translations?: readonly {
    locale: string;
    status?: string | null;
    description?: string | null;
    history?: string | null;
    exportMarkets?: readonly string[] | null;
    sourceHash?: string | null;
  }[] | null;
};

/** A completed product translation is indexable only when the public text is usable. */
export function productTranslationIsIndexable(
  source: Pick<ProductIndexSource, 'description' | 'currentSourceHash'>,
  row: NonNullable<ProductIndexSource['translations']>[number] | undefined,
): boolean {
  if (!row || row.status !== 'completed' || !filled(row.title)) return false;
  if (filled(source.description) && !filled(row.description)) return false;
  return hashMatches(source.currentSourceHash, row.sourceHash);
}

/** A completed farm translation is indexable only when it carries public farm copy. */
export function farmTranslationIsIndexable(
  source: Pick<FarmIndexSource, 'description' | 'currentSourceHash'>,
  row: NonNullable<FarmIndexSource['translations']>[number] | undefined,
): boolean {
  if (!row || row.status !== 'completed') return false;
  const hasCopy =
    filled(row.description) || filled(row.history) || marketsFilled(row.exportMarkets);
  if (!hasCopy) return false;
  if (filled(source.description) && !filled(row.description)) return false;
  return hashMatches(source.currentSourceHash, row.sourceHash);
}

function sourceIndexLocale(sourceLocale: string | null | undefined): SeoIndexLocale | null {
  if (!sourceLocale || !isLocale(sourceLocale) || !isSeoIndexLocale(sourceLocale)) return null;
  return sourceLocale;
}

export function productIndexableLocales(product: ProductIndexSource): SeoIndexLocale[] {
  const locales: SeoIndexLocale[] = [];
  const sourceLocale = sourceIndexLocale(product.sourceLocale);
  for (const locale of SEO_INDEX_LOCALES) {
    if (sourceLocale === locale) {
      locales.push(locale);
      continue;
    }
    const row = product.translations?.find((item) => item.locale === locale);
    if (productTranslationIsIndexable(product, row)) locales.push(locale);
  }
  return locales;
}

export function farmIndexableLocales(farm: FarmIndexSource): SeoIndexLocale[] {
  const locales: SeoIndexLocale[] = [];
  const sourceLocale = sourceIndexLocale(farm.sourceLocale);
  for (const locale of SEO_INDEX_LOCALES) {
    if (sourceLocale === locale) {
      locales.push(locale);
      continue;
    }
    const row = farm.translations?.find((item) => item.locale === locale);
    if (farmTranslationIsIndexable(farm, row)) locales.push(locale);
  }
  return locales;
}

/** Keep only declared SEO locales, in priority order. */
export function readSeoIndexLocales(value: unknown): SeoIndexLocale[] | null {
  if (!Array.isArray(value)) return null;
  return SEO_INDEX_LOCALES.filter((locale) => value.includes(locale));
}

export function seoRecordIsIndexable(
  locale: string,
  indexableLocales: readonly string[],
): boolean {
  return isSeoIndexLocale(locale) && indexableLocales.includes(locale);
}

/**
 * Canonical locale for a product or farm URL.
 * An indexable page stays on itself. Any other locale points at the source
 * language when that language is indexable, otherwise English, Georgian, then Russian.
 */
export function seoRecordCanonicalLocale(
  requested: Locale,
  indexableLocales: readonly string[],
  sourceLocale?: string | null,
): Locale {
  if (seoRecordIsIndexable(requested, indexableLocales)) return requested;
  const source = sourceIndexLocale(sourceLocale);
  if (source && indexableLocales.includes(source)) return source;
  if (indexableLocales.includes('en')) return 'en';
  if (indexableLocales.includes('ka')) return 'ka';
  if (indexableLocales.includes('ru')) return 'ru';
  return requested;
}

export function seoRecordXDefaultLocale(
  indexableLocales: readonly string[],
): SeoIndexLocale | null {
  if (indexableLocales.includes('en')) return 'en';
  if (indexableLocales.includes('ka')) return 'ka';
  if (indexableLocales.includes('ru')) return 'ru';
  return null;
}
