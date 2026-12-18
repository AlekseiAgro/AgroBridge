import { isLocale, LOCALES, type Locale } from './locales';

/**
 * Search-index languages. This is the application locale list, so indexing
 * cannot drift from the locales the product UI already serves.
 */
export const SEO_INDEX_LOCALES = LOCALES;

export type SeoIndexLocale = Locale;

export function isSeoIndexLocale(value: string): value is SeoIndexLocale {
  return isLocale(value);
}

function filled(value: string | null | undefined): boolean {
  return typeof value === 'string' && value.trim() !== '';
}

function marketsFilled(value: readonly string[] | null | undefined): boolean {
  return Boolean(value?.some((item) => item.trim() !== ''));
}

/**
 * A completed translation is current only when both hashes are present and equal.
 *
 * Legacy rows may have a null sourceHash. The translation workflow treats a null
 * hash as different from the current source and rewrites the row when it runs.
 * Indexing follows the same rule: a missing hash cannot prove the translation
 * still matches the source, so that locale stays out of the index until a
 * matching hash is stored. A known mismatch is never treated as current.
 */
function translationHashIsCurrent(
  currentSourceHash: string | null | undefined,
  rowHash: string | null | undefined,
): boolean {
  if (!filled(currentSourceHash) || !filled(rowHash)) return false;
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

/**
 * A product translation is indexable on the same terms as presentCatalogText():
 * status completed and a non-empty title. Description and origin may fall back
 * to the source. The stored hash must still match the current source.
 */
export function productTranslationIsIndexable(
  source: Pick<ProductIndexSource, 'currentSourceHash'>,
  row: NonNullable<ProductIndexSource['translations']>[number] | undefined,
): boolean {
  if (!row || row.status !== 'completed' || !filled(row.title)) return false;
  return translationHashIsCurrent(source.currentSourceHash, row.sourceHash);
}

/**
 * A farm translation is indexable on the same terms as presentFarmText():
 * status completed and usable text in description, history, or export markets.
 * A missing translated description may fall back to the source.
 */
export function farmTranslationIsIndexable(
  source: Pick<FarmIndexSource, 'currentSourceHash'>,
  row: NonNullable<FarmIndexSource['translations']>[number] | undefined,
): boolean {
  if (!row || row.status !== 'completed') return false;
  const hasCopy =
    filled(row.description) || filled(row.history) || marketsFilled(row.exportMarkets);
  if (!hasCopy) return false;
  return translationHashIsCurrent(source.currentSourceHash, row.sourceHash);
}

function sourceIndexLocale(sourceLocale: string | null | undefined): SeoIndexLocale | null {
  if (!sourceLocale || !isSeoIndexLocale(sourceLocale)) return null;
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

/** Keep only application locales, in the shared locale order. */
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

function firstIndexableLocale(indexableLocales: readonly string[]): SeoIndexLocale | null {
  return SEO_INDEX_LOCALES.find((locale) => indexableLocales.includes(locale)) ?? null;
}

/**
 * Canonical locale for a product or farm URL.
 * An indexable page stays on itself. Any other locale points at the source
 * language when that language is indexable, otherwise English, otherwise the
 * first indexable locale in the shared locale order.
 * Returns null when the record has no indexable locale, so a noindex page is
 * not given a self-referencing canonical.
 */
export function seoRecordCanonicalLocale(
  requested: Locale,
  indexableLocales: readonly string[],
  sourceLocale?: string | null,
): Locale | null {
  if (seoRecordIsIndexable(requested, indexableLocales)) return requested;
  const source = sourceIndexLocale(sourceLocale);
  if (source && indexableLocales.includes(source)) return source;
  if (indexableLocales.includes('en')) return 'en';
  return firstIndexableLocale(indexableLocales);
}

/** Prefer English when it is indexable; otherwise the first indexable locale. */
export function seoRecordXDefaultLocale(
  indexableLocales: readonly string[],
): SeoIndexLocale | null {
  if (indexableLocales.includes('en')) return 'en';
  return firstIndexableLocale(indexableLocales);
}
