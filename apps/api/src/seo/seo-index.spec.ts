import {
  LOCALES,
  SEO_INDEX_LOCALES,
  farmIndexableLocales,
  isSeoIndexLocale,
  productIndexableLocales,
  readSeoIndexLocales,
  seoRecordCanonicalLocale,
  seoRecordXDefaultLocale,
} from '@agrobridge/shared';

const HASH = 'current-source';

function productTranslation(
  locale: string,
  title: string,
  extra: { status?: string; description?: string | null; sourceHash?: string | null } = {},
) {
  return {
    locale,
    status: extra.status ?? 'completed',
    title,
    description: extra.description === undefined ? `${title} description` : extra.description,
    sourceHash: extra.sourceHash === undefined ? HASH : extra.sourceHash,
  };
}

describe('translation-aware SEO index locales', () => {
  it('uses the application locale list for every index helper', () => {
    expect(SEO_INDEX_LOCALES).toBe(LOCALES);
    expect([...SEO_INDEX_LOCALES]).toEqual(['ka', 'en', 'ru', 'de', 'fr', 'it', 'es']);
    for (const locale of LOCALES) {
      expect(isSeoIndexLocale(locale)).toBe(true);
    }
    expect(readSeoIndexLocales(['es', 'de', 'xx', 'ka'])).toEqual(['ka', 'de', 'es']);
  });

  it('indexes a Georgian source product when no translation exists', () => {
    expect(
      productIndexableLocales({
        sourceLocale: 'ka',
        title: 'გურიის მანდარინი',
        description: 'ტკბილი მანდარინი.',
        currentSourceHash: HASH,
        translations: [],
      }),
    ).toEqual(['ka']);
  });

  it('does not index a completed translation whose title was copied from the source', () => {
    expect(
      productIndexableLocales({
        sourceLocale: 'ka',
        title: 'გურიის მანდარინი',
        currentSourceHash: HASH,
        translations: [productTranslation('en', 'გურიის მანდარინი')],
      }),
    ).toEqual(['ka']);
  });

  it('does not index a farm translation that only copies the source description', () => {
    expect(
      farmIndexableLocales({
        sourceLocale: 'ka',
        description: 'კახეთის ფერმა.',
        currentSourceHash: HASH,
        translations: [
          {
            locale: 'en',
            status: 'completed',
            description: 'კახეთის ფერმა.',
            sourceHash: HASH,
          },
        ],
      }),
    ).toEqual(['ka']);
  });

  it('does not index a mock translation even when the hash matches', () => {
    expect(
      productIndexableLocales({
        sourceLocale: 'ka',
        title: 'ატამი',
        currentSourceHash: HASH,
        translations: [
          {
            locale: 'en',
            status: 'completed',
            title: '[ka→en] ატამი',
            sourceHash: HASH,
            provider: 'mock',
          },
        ],
      }),
    ).toEqual(['ka']);
  });

  it('indexes a Georgian source product with completed English, German, and French translations', () => {
    expect(
      productIndexableLocales({
        sourceLocale: 'ka',
        title: 'ატამი',
        description: 'სეზონური ატამი.',
        currentSourceHash: HASH,
        translations: [
          productTranslation('en', 'Peach'),
          productTranslation('de', 'Pfirsich'),
          productTranslation('fr', 'Pêche'),
          productTranslation('ru', 'Персик', { status: 'pending' }),
        ],
      }),
    ).toEqual(['ka', 'en', 'de', 'fr']);
  });

  it('indexes an English source product with completed Russian, Italian, and Spanish translations', () => {
    expect(
      productIndexableLocales({
        sourceLocale: 'en',
        title: 'Peach',
        description: 'Seasonal peach.',
        currentSourceHash: HASH,
        translations: [
          productTranslation('ru', 'Персик'),
          productTranslation('it', 'Pesca'),
          productTranslation('es', 'Melocotón'),
        ],
      }),
    ).toEqual(['en', 'ru', 'it', 'es']);
  });

  it('indexes a German source product and its completed English translation', () => {
    expect(
      productIndexableLocales({
        sourceLocale: 'de',
        title: 'Pfirsich',
        description: 'Saisonpfirsich.',
        currentSourceHash: HASH,
        translations: [productTranslation('en', 'Peach')],
      }),
    ).toEqual(['en', 'de']);
  });

  it('indexes a completed product title when the description falls back to the source', () => {
    expect(
      productIndexableLocales({
        sourceLocale: 'ka',
        title: 'ატამი',
        description: 'სეზონური ატამი.',
        currentSourceHash: HASH,
        translations: [productTranslation('en', 'Peach', { description: '' })],
      }),
    ).toEqual(['ka', 'en']);
  });

  it('does not index incomplete or failed product translations', () => {
    expect(
      productIndexableLocales({
        sourceLocale: 'en',
        title: 'Peach',
        description: 'Seasonal peach.',
        currentSourceHash: HASH,
        translations: [
          productTranslation('de', 'Pfirsich', { status: 'pending' }),
          productTranslation('fr', 'Pêche', { status: 'failed' }),
          productTranslation('it', '   '),
        ],
      }),
    ).toEqual(['en']);
  });

  it('rejects a stale product translation hash and a legacy row without a source hash', () => {
    expect(
      productIndexableLocales({
        sourceLocale: 'en',
        title: 'Peach',
        description: 'Seasonal peach.',
        currentSourceHash: HASH,
        translations: [
          productTranslation('ru', 'Персик', { sourceHash: 'old' }),
          productTranslation('de', 'Pfirsich', { sourceHash: null }),
          productTranslation('fr', 'Pêche'),
        ],
      }),
    ).toEqual(['en', 'fr']);
  });

  it('indexes a farm translation completed through history or export markets', () => {
    expect(
      farmIndexableLocales({
        sourceLocale: 'ka',
        description: 'კახეთის ფერმა.',
        currentSourceHash: HASH,
        translations: [
          {
            locale: 'en',
            status: 'completed',
            description: 'A farm in Kakheti.',
            sourceHash: HASH,
          },
          { locale: 'ru', status: 'completed', history: 'С 1998 года.', sourceHash: HASH },
          {
            locale: 'de',
            status: 'completed',
            exportMarkets: ['Deutschland'],
            sourceHash: HASH,
          },
          { locale: 'fr', status: 'completed', description: '', history: '', sourceHash: HASH },
          { locale: 'it', status: 'failed', history: 'Dal 1998.', sourceHash: HASH },
        ],
      }),
    ).toEqual(['ka', 'en', 'ru', 'de']);
  });

  it('rejects a stale farm translation hash and a legacy farm row without a source hash', () => {
    expect(
      farmIndexableLocales({
        sourceLocale: 'en',
        description: 'A farm in Kakheti.',
        currentSourceHash: HASH,
        translations: [
          {
            locale: 'es',
            status: 'completed',
            history: 'Desde 1998.',
            sourceHash: 'old',
          },
          {
            locale: 'it',
            status: 'completed',
            exportMarkets: ['Italia'],
            sourceHash: null,
          },
        ],
      }),
    ).toEqual(['en']);
  });

  it('points a non-indexable locale at an indexable locale and prefers English for x-default', () => {
    expect(seoRecordCanonicalLocale('ru', ['ka', 'en'], 'ka')).toBe('ka');
    expect(seoRecordCanonicalLocale('it', ['de', 'fr'], 'de')).toBe('de');
    expect(seoRecordCanonicalLocale('es', ['de', 'fr'], 'ka')).toBe('de');
    expect(seoRecordCanonicalLocale('en', ['ka', 'en'], 'ka')).toBe('en');
    expect(seoRecordXDefaultLocale(['ka', 'en', 'de'])).toBe('en');
    expect(seoRecordXDefaultLocale(['ka'])).toBe('ka');
    expect(seoRecordXDefaultLocale(['de', 'es'])).toBe('de');
  });

  it('returns no indexable locale when the source is missing or invalid and no translation qualifies', () => {
    expect(
      productIndexableLocales({
        title: 'Peach',
        description: 'Seasonal peach.',
        currentSourceHash: HASH,
        translations: [productTranslation('en', 'Peach', { status: 'pending' })],
      }),
    ).toEqual([]);
    expect(
      productIndexableLocales({
        sourceLocale: 'pt',
        title: 'Peach',
        description: 'Seasonal peach.',
        currentSourceHash: HASH,
        translations: [
          productTranslation('de', 'Pfirsich', { sourceHash: 'old' }),
          productTranslation('fr', 'Pêche', { sourceHash: null }),
          productTranslation('it', 'Pesca', { status: 'failed' }),
        ],
      }),
    ).toEqual([]);
    expect(
      farmIndexableLocales({
        sourceLocale: '',
        description: 'A farm in Kakheti.',
        currentSourceHash: HASH,
        translations: [
          { locale: 'en', status: 'completed', description: 'A farm in Kakheti.', sourceHash: 'old' },
        ],
      }),
    ).toEqual([]);
  });

  it('indexes a history-only farm locale without treating that as sitemap eligibility', () => {
    expect(
      farmIndexableLocales({
        sourceLocale: 'ka',
        history: '1990 წლიდან.',
        currentSourceHash: HASH,
        translations: [
          { locale: 'en', status: 'completed', history: 'Since 1990.', sourceHash: HASH },
        ],
      }),
    ).toEqual(['ka', 'en']);
  });

  it('still indexes a qualifying translation when the stored source locale is missing', () => {
    expect(
      productIndexableLocales({
        title: 'Peach',
        description: 'Seasonal peach.',
        currentSourceHash: HASH,
        translations: [productTranslation('es', 'Melocotón')],
      }),
    ).toEqual(['es']);
    expect(seoRecordCanonicalLocale('de', [], 'ka')).toBeNull();
    expect(seoRecordCanonicalLocale('de', ['es'], null)).toBe('es');
    expect(seoRecordXDefaultLocale([])).toBeNull();
  });
});
