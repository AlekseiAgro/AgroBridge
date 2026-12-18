import {
  farmIndexableLocales,
  productIndexableLocales,
  seoRecordCanonicalLocale,
  seoRecordXDefaultLocale,
} from '@agrobridge/shared';

describe('translation-aware SEO index locales', () => {
  it('indexes a Georgian source product only in completed priority translations', () => {
    expect(
      productIndexableLocales({
        sourceLocale: 'ka',
        title: 'ატამი',
        description: 'სეზონური ატამი.',
        translations: [
          {
            locale: 'en',
            status: 'completed',
            title: 'Peach',
            description: 'Seasonal peach.',
          },
          { locale: 'ru', status: 'pending', title: 'Персик', description: 'Сезонный персик.' },
          {
            locale: 'de',
            status: 'completed',
            title: 'Pfirsich',
            description: 'Saisonpfirsich.',
          },
        ],
      }),
    ).toEqual(['ka', 'en']);
  });

  it('rejects a completed product translation that drops the source description', () => {
    expect(
      productIndexableLocales({
        sourceLocale: 'ka',
        title: 'ატამი',
        description: 'სეზონური ატამი.',
        translations: [{ locale: 'en', status: 'completed', title: 'Peach', description: '' }],
      }),
    ).toEqual(['ka']);
  });

  it('rejects a stale product translation hash', () => {
    expect(
      productIndexableLocales({
        sourceLocale: 'en',
        title: 'Peach',
        description: 'Seasonal peach.',
        currentSourceHash: 'current',
        translations: [
          {
            locale: 'ru',
            status: 'completed',
            title: 'Персик',
            description: 'Сезонный персик.',
            sourceHash: 'old',
          },
        ],
      }),
    ).toEqual(['en']);
  });

  it('does not index a non-priority source language until a priority translation is complete', () => {
    expect(
      productIndexableLocales({
        sourceLocale: 'de',
        title: 'Pfirsich',
        description: 'Saisonpfirsich.',
        translations: [
          {
            locale: 'en',
            status: 'completed',
            title: 'Peach',
            description: 'Seasonal peach.',
          },
        ],
      }),
    ).toEqual(['en']);
  });

  it('indexes a farm translation only when public farm copy is complete', () => {
    expect(
      farmIndexableLocales({
        sourceLocale: 'ka',
        description: 'კახეთის ფერმა.',
        translations: [
          { locale: 'en', status: 'completed', description: 'A farm in Kakheti.' },
          { locale: 'ru', status: 'completed', history: 'С 1998 года.' },
        ],
      }),
    ).toEqual(['ka', 'en']);
  });

  it('points an untranslated locale at the source language and prefers English for x-default', () => {
    expect(seoRecordCanonicalLocale('ru', ['ka', 'en'], 'ka')).toBe('ka');
    expect(seoRecordCanonicalLocale('de', ['ka'], 'ka')).toBe('ka');
    expect(seoRecordCanonicalLocale('en', ['ka', 'en'], 'ka')).toBe('en');
    expect(seoRecordXDefaultLocale(['ka', 'en'])).toBe('en');
    expect(seoRecordXDefaultLocale(['ka'])).toBe('ka');
  });
});
