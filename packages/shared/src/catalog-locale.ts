import { DEFAULT_LOCALE, isLocale, LOCALES, type Locale } from './locales';

/** Locales stored on catalog translations. Same set as the product UI. */
export const CATALOG_LOCALES = LOCALES;

const LATIN_CATALOG_LOCALES = new Set<Locale>(['en', 'de', 'fr', 'it', 'es']);

export type CatalogTranslationStatus = 'source' | 'pending' | 'completed' | 'failed';

export type CatalogSourceText = {
  locale: Locale;
  title: string;
  description: string | null;
  variety: string | null;
  originPlace: string | null;
};

export type CatalogDisplayText = CatalogSourceText & {
  translationStatus: CatalogTranslationStatus;
};

export type PurchaseRequestSourceText = {
  locale: Locale;
  title: string;
  variety: string | null;
  packaging: string | null;
  destinationCountry: string | null;
  message: string | null;
};

export type PurchaseRequestDisplayText = PurchaseRequestSourceText & {
  translationStatus: CatalogTranslationStatus;
};

export type CatalogTranslationRow = {
  locale: string;
  status: string;
  title?: string | null;
  description?: string | null;
  variety?: string | null;
  originPlace?: string | null;
  packaging?: string | null;
  destinationCountry?: string | null;
  message?: string | null;
  history?: string | null;
  ownershipType?: string | null;
  exportMarkets?: readonly string[] | null;
  sourceHash?: string | null;
  provider?: string | null;
};

const GEORGIAN_SCRIPT = /[\u10A0-\u10FF]/;
const CYRILLIC_SCRIPT = /[\u0400-\u04FF]/;

/** Georgian or Cyrillic primary text is reliable. Latin script is not a language by itself. */
export function catalogScriptLocale(text: string): 'ka' | 'ru' | null {
  const sample = text.normalize('NFC');
  if (GEORGIAN_SCRIPT.test(sample)) {
    return 'ka';
  }
  if (CYRILLIC_SCRIPT.test(sample)) {
    return 'ru';
  }
  return null;
}

/** Title and description decide a product's language. Variety and origin do not. */
export function productLanguageSample(fields: {
  title?: string | null;
  description?: string | null;
}): string {
  return [fields.title, fields.description]
    .filter((part): part is string => Boolean(part && part.trim()))
    .join('\n');
}

/**
 * Farm description and history decide the language when either is present.
 * Ownership and export markets are used only when the primary copy is empty.
 */
export function farmLanguageSample(fields: {
  description?: string | null;
  history?: string | null;
  ownershipType?: string | null;
  exportMarkets?: readonly string[] | null;
}): string {
  const primary = [fields.description, fields.history]
    .filter((part): part is string => Boolean(part && part.trim()))
    .join('\n');
  if (primary.trim()) {
    return primary;
  }
  return [fields.ownershipType, ...(fields.exportMarkets ?? [])]
    .filter((part): part is string => Boolean(part && part.trim()))
    .join('\n');
}

/**
 * Language of an existing listing.
 * Script evidence can correct Georgian or Russian.
 * Latin or empty text keeps a valid stored locale and ignores the owner's current UI language.
 * Returns null when the stored locale is unusable and the text gives no script evidence.
 */
export function resolveExistingCatalogSourceLocale(
  sample: string,
  storedLocale: string | null | undefined,
): Locale | null {
  const script = catalogScriptLocale(sample);
  if (script) {
    return script;
  }
  if (storedLocale && isLocale(storedLocale)) {
    return storedLocale;
  }
  return null;
}

/** A translation is current only when it is completed, not mock, and its hash matches. */
export function catalogTranslationMatchesSource(
  currentSourceHash: string | null | undefined,
  row:
    | {
        status?: string | null;
        sourceHash?: string | null;
        provider?: string | null;
      }
    | null
    | undefined,
): boolean {
  if (!row || row.status !== 'completed' || row.provider === 'mock') {
    return false;
  }
  if (!currentSourceHash?.trim() || !row.sourceHash?.trim()) {
    return false;
  }
  return currentSourceHash === row.sourceHash;
}

/**
 * Shared catalog search key.
 * Trim, collapse whitespace, Unicode NFC, lowercase, and fold ё/е.
 */
export function normalizeCatalogSearchText(value: string): string {
  return value.normalize('NFC').replace(/\s+/g, ' ').trim().toLowerCase().replace(/ё/g, 'е');
}

/** True when the query matches any stored or translated field. Empty queries match everything. */
export function catalogTextMatches(
  query: string,
  parts: readonly (string | null | undefined)[],
): boolean {
  const needle = normalizeCatalogSearchText(query);
  if (!needle) {
    return true;
  }
  return parts.some((part) => {
    if (!part) {
      return false;
    }
    return normalizeCatalogSearchText(part).includes(needle);
  });
}

export function completedTranslationSearchParts(
  translations: readonly CatalogTranslationRow[] | null | undefined,
): string[] {
  if (!translations) {
    return [];
  }
  const parts: string[] = [];
  for (const row of translations) {
    if (row.status !== 'completed') {
      continue;
    }
    for (const value of [
      row.title,
      row.description,
      row.originPlace,
      row.packaging,
      row.destinationCountry,
      row.message,
      row.history,
      row.ownershipType,
      ...(row.exportMarkets ?? []),
    ]) {
      if (value && value.trim()) {
        parts.push(value);
      }
    }
  }
  return parts;
}

/**
 * Source language of a new listing.
 * Georgian script wins, then Cyrillic. Latin text uses the creator locale once,
 * when that locale is itself a Latin catalog language, otherwise English.
 * Later updates and reconciliation must use resolveExistingCatalogSourceLocale()
 * so a later UI-language change cannot rewrite an established source language.
 */
export function detectCatalogSourceLocale(
  text: string,
  ownerLocale: string | null | undefined,
): Locale {
  const script = catalogScriptLocale(text);
  if (script) {
    return script;
  }
  if (ownerLocale && isLocale(ownerLocale) && LATIN_CATALOG_LOCALES.has(ownerLocale)) {
    return ownerLocale;
  }
  return DEFAULT_LOCALE;
}

/** Explicit query locale, then the signed-in user's locale, then English. */
export function resolveCatalogLocale(
  requested: string | null | undefined,
  viewerLocale: string | null | undefined,
): Locale {
  if (requested && isLocale(requested)) {
    return requested;
  }
  if (viewerLocale && isLocale(viewerLocale)) {
    return viewerLocale;
  }
  return DEFAULT_LOCALE;
}

function asLocale(value: string | null | undefined, fallbackText: string): Locale {
  if (value && isLocale(value)) {
    return value;
  }
  return detectCatalogSourceLocale(fallbackText, DEFAULT_LOCALE);
}

function textOrNull(value: string | null | undefined): string | null {
  if (typeof value !== 'string') {
    return null;
  }
  return value;
}

function fallbackField(translated: string | null | undefined, source: string | null): string | null {
  const value = translated?.trim();
  return value ? translated!.trim() : source;
}

export function presentCatalogText(
  product: {
    sourceLocale?: string | null;
    title: string;
    description?: string | null;
    variety?: string | null;
    originPlace?: string | null;
    currentSourceHash?: string | null;
    translations?: readonly CatalogTranslationRow[] | null;
  },
  locale: Locale,
): { source: CatalogSourceText; display: CatalogDisplayText } {
  const description = textOrNull(product.description);
  const variety = textOrNull(product.variety);
  const originPlace = textOrNull(product.originPlace);
  const sourceLocale = asLocale(
    product.sourceLocale,
    [product.title, description, variety, originPlace].filter(Boolean).join('\n'),
  );
  const source: CatalogSourceText = {
    locale: sourceLocale,
    title: product.title,
    description,
    variety,
    originPlace,
  };
  if (locale === sourceLocale) {
    return {
      source,
      display: { ...source, translationStatus: 'source' },
    };
  }
  const row = product.translations?.find((item) => item.locale === locale);
  if (
    row?.title?.trim() &&
    catalogTranslationMatchesSource(product.currentSourceHash, row)
  ) {
    return {
      source,
      display: {
        locale,
        title: row.title.trim(),
        description: fallbackField(row.description, description),
        variety,
        originPlace: fallbackField(row.originPlace, originPlace),
        translationStatus: 'completed',
      },
    };
  }
  const status: CatalogTranslationStatus = row?.status === 'failed' ? 'failed' : 'pending';
  return {
    source,
    display: {
      ...source,
      locale,
      translationStatus: status,
    },
  };
}

export function presentPurchaseRequestText(
  request: {
    sourceLocale?: string | null;
    title: string;
    variety?: string | null;
    packaging?: string | null;
    destinationCountry?: string | null;
    message?: string | null;
    translations?: readonly CatalogTranslationRow[] | null;
  },
  locale: Locale,
): { source: PurchaseRequestSourceText; display: PurchaseRequestDisplayText } {
  const variety = textOrNull(request.variety);
  const packaging = textOrNull(request.packaging);
  const destinationCountry = textOrNull(request.destinationCountry);
  const message = textOrNull(request.message);
  const sourceLocale = asLocale(
    request.sourceLocale,
    [request.title, variety, packaging, destinationCountry, message].filter(Boolean).join('\n'),
  );
  const source: PurchaseRequestSourceText = {
    locale: sourceLocale,
    title: request.title,
    variety,
    packaging,
    destinationCountry,
    message,
  };
  if (locale === sourceLocale) {
    return {
      source,
      display: { ...source, translationStatus: 'source' },
    };
  }
  const row = request.translations?.find((item) => item.locale === locale);
  if (row?.status === 'completed' && row.title?.trim()) {
    return {
      source,
      display: {
        locale,
        title: row.title.trim(),
        variety,
        packaging: fallbackField(row.packaging, packaging),
        destinationCountry: fallbackField(row.destinationCountry, destinationCountry),
        message: fallbackField(row.message, message),
        translationStatus: 'completed',
      },
    };
  }
  const status: CatalogTranslationStatus = row?.status === 'failed' ? 'failed' : 'pending';
  return {
    source,
    display: {
      ...source,
      locale,
      translationStatus: status,
    },
  };
}

export type FarmSourceText = {
  locale: Locale;
  description: string | null;
  history: string | null;
  ownershipType: string | null;
  exportMarkets: string[];
};

export type FarmDisplayText = FarmSourceText & {
  translationStatus: CatalogTranslationStatus;
};

function marketsOf(value: readonly string[] | null | undefined): string[] {
  if (!value) {
    return [];
  }
  return value.map((item) => item.trim()).filter(Boolean);
}

function fallbackMarkets(translated: readonly string[] | null | undefined, source: string[]): string[] {
  const next = marketsOf(translated);
  return next.length > 0 ? next : source;
}

/** Public farm description. The farm name is not part of this payload. */
export function presentFarmText(
  farm: {
    sourceLocale?: string | null;
    description?: string | null;
    history?: string | null;
    ownershipType?: string | null;
    exportMarkets?: readonly string[] | null;
    currentSourceHash?: string | null;
    translations?: readonly CatalogTranslationRow[] | null;
  },
  locale: Locale,
): { source: FarmSourceText; display: FarmDisplayText } {
  const description = textOrNull(farm.description);
  const history = textOrNull(farm.history);
  const ownershipType = textOrNull(farm.ownershipType);
  const exportMarkets = marketsOf(farm.exportMarkets);
  const sourceLocale = asLocale(
    farm.sourceLocale,
    [description, history, ownershipType, ...exportMarkets].filter(Boolean).join('\n'),
  );
  const source: FarmSourceText = {
    locale: sourceLocale,
    description,
    history,
    ownershipType,
    exportMarkets,
  };
  if (locale === sourceLocale) {
    return { source, display: { ...source, translationStatus: 'source' } };
  }
  const row = farm.translations?.find((item) => item.locale === locale);
  const translatedMarkets = marketsOf(row?.exportMarkets);
  const hasTranslation =
    catalogTranslationMatchesSource(farm.currentSourceHash, row) &&
    Boolean(
      row?.description?.trim() || row?.history?.trim() || translatedMarkets.length > 0,
    );
  if (hasTranslation && row) {
    return {
      source,
      display: {
        locale,
        description: fallbackField(row.description, description),
        history: fallbackField(row.history, history),
        ownershipType,
        exportMarkets: fallbackMarkets(row.exportMarkets, exportMarkets),
        translationStatus: 'completed',
      },
    };
  }
  const pendingStatus: CatalogTranslationStatus = row?.status === 'failed' ? 'failed' : 'pending';
  return {
    source,
    display: { ...source, locale, translationStatus: pendingStatus },
  };
}

/** Endonym of a catalog locale, used to label original text. */
export const LOCALE_ENDONYM: Record<Locale, string> = {
  ka: 'ქართული',
  en: 'English',
  ru: 'Русский',
  de: 'Deutsch',
  fr: 'Français',
  it: 'Italiano',
  es: 'Español',
};

/**
 * Language name in the grammatical form required by the original-language indicator.
 * The outer key is the interface language. The inner key is the source language.
 */
export const ORIGINAL_LANGUAGE_NAME: Record<Locale, Record<Locale, string>> = {
  en: {
    ka: 'Georgian',
    en: 'English',
    ru: 'Russian',
    de: 'German',
    fr: 'French',
    it: 'Italian',
    es: 'Spanish',
  },
  ka: {
    ka: 'ქართულ',
    en: 'ინგლისურ',
    ru: 'რუსულ',
    de: 'გერმანულ',
    fr: 'ფრანგულ',
    it: 'იტალიურ',
    es: 'ესპანურ',
  },
  ru: {
    ka: 'грузинском',
    en: 'английском',
    ru: 'русском',
    de: 'немецком',
    fr: 'французском',
    it: 'итальянском',
    es: 'испанском',
  },
  de: {
    ka: 'Georgisch',
    en: 'Englisch',
    ru: 'Russisch',
    de: 'Deutsch',
    fr: 'Französisch',
    it: 'Italienisch',
    es: 'Spanisch',
  },
  fr: {
    ka: 'géorgien',
    en: 'anglais',
    ru: 'russe',
    de: 'allemand',
    fr: 'français',
    it: 'italien',
    es: 'espagnol',
  },
  it: {
    ka: 'georgiano',
    en: 'inglese',
    ru: 'russo',
    de: 'tedesco',
    fr: 'francese',
    it: 'italiano',
    es: 'spagnolo',
  },
  es: {
    ka: 'georgiano',
    en: 'inglés',
    ru: 'ruso',
    de: 'alemán',
    fr: 'francés',
    it: 'italiano',
    es: 'español',
  },
};

/** Grammatical language name for the original-language indicator, or an empty string. */
export function originalLanguageName(
  interfaceLocale: string | null | undefined,
  sourceLocale: string | null | undefined,
): string {
  if (!interfaceLocale || !sourceLocale || !isLocale(interfaceLocale) || !isLocale(sourceLocale)) {
    return '';
  }
  return ORIGINAL_LANGUAGE_NAME[interfaceLocale][sourceLocale];
}
