import {
  catalogTextMatches,
  completedTranslationSearchParts,
  farmLanguageSample,
  normalizeCatalogSearchText,
  presentCatalogText,
  presentFarmText,
  presentPurchaseRequestText,
  productLanguageSample,
  publicationBlockedForMissingPhoto,
  ORIGINAL_LANGUAGE_NAME,
  originalLanguageName,
  resolveExistingCatalogSourceLocale,
} from '@agrobridge/shared';
import { farmSourceHash, productSourceHash } from './catalog-translation.service';

const grapeHash = productSourceHash({
  title: 'ყურძენი',
  description: null,
  variety: null,
  originPlace: null,
});

const grape = {
  title: 'ყურძენი',
  description: null,
  variety: null,
  originPlace: null,
  sourceLocale: 'ka',
  currentSourceHash: grapeHash,
  translations: [
    { locale: 'ru', status: 'completed', title: 'виноград', sourceHash: grapeHash },
    { locale: 'en', status: 'completed', title: 'grapes', sourceHash: grapeHash },
    { locale: 'de', status: 'completed', title: 'Trauben', sourceHash: grapeHash },
    { locale: 'fr', status: 'completed', title: 'raisin', sourceHash: grapeHash },
  ],
};

function grapeMatches(query: string): boolean {
  return catalogTextMatches(query, [
    grape.title,
    grape.description,
    grape.variety,
    grape.originPlace,
    ...completedTranslationSearchParts(grape.translations),
  ]);
}

describe('multilingual catalog text', () => {
  it('finds one product from every completed translation and the original title', () => {
    for (const query of ['виноград', 'grapes', 'Trauben', 'raisin', 'ყურძენი']) {
      expect(grapeMatches(query)).toBe(true);
    }
  });

  it('keeps the stored original title', () => {
    expect(grape.title).toBe('ყურძენი');
    expect(presentCatalogText(grape, 'ru').source.title).toBe('ყურძენი');
    expect(presentCatalogText(grape, 'ru').source.locale).toBe('ka');
  });

  it('shows the original variety and ignores a stored translation of it', () => {
    const productFields = {
      title: grape.title,
      description: grape.description,
      variety: 'Киси',
      originPlace: grape.originPlace,
    };
    const product = {
      ...grape,
      variety: 'Киси',
      currentSourceHash: productSourceHash(productFields),
      translations: [
        {
          locale: 'ru',
          status: 'completed',
          title: 'виноград',
          variety: 'Кислый хихви',
          description: 'описание',
          sourceHash: productSourceHash(productFields),
        },
      ],
    };
    const text = presentCatalogText(product, 'ru');
    expect(text.source.variety).toBe('Киси');
    expect(text.display.variety).toBe('Киси');
    expect(text.display.title).toBe('виноград');
    expect(text.display.description).toBe('описание');
    expect(product.variety).toBe('Киси');
    expect(
      catalogTextMatches('Киси', [
        product.variety,
        ...completedTranslationSearchParts(product.translations),
      ]),
    ).toBe(true);
    expect(
      catalogTextMatches('Кислый хихви', [
        product.variety,
        ...completedTranslationSearchParts(product.translations),
      ]),
    ).toBe(false);
    expect(catalogTextMatches('виноград', [...completedTranslationSearchParts(product.translations)])).toBe(
      true,
    );
  });

  it('returns the Russian display title', () => {
    const text = presentCatalogText(grape, 'ru');
    expect(text.display.locale).toBe('ru');
    expect(text.display.title).toBe('виноград');
    expect(text.display.translationStatus).toBe('completed');
  });

  it('returns the English display title', () => {
    const text = presentCatalogText(grape, 'en');
    expect(text.display.locale).toBe('en');
    expect(text.display.title).toBe('grapes');
  });

  it('falls back to the original text when a translation is missing', () => {
    const text = presentCatalogText(grape, 'it');
    expect(text.display.title).toBe('ყურძენი');
    expect(text.display.translationStatus).toBe('pending');
    expect(text.source.title).toBe('ყურძენი');
  });

  it('folds мед, мёд, МЕД, and МЁД onto the same search key', () => {
    const stored = 'Гречишный мёд';
    for (const query of ['мед', 'мёд', 'МЕД', 'МЁД']) {
      expect(normalizeCatalogSearchText(query)).toBe('мед');
      expect(catalogTextMatches(query, [stored])).toBe(true);
    }
    expect(normalizeCatalogSearchText('  МЁД  ')).toBe('мед');
  });

  it('searches purchase requests across completed translations and the original', () => {
    const request = {
      title: 'ყურძენი',
      sourceLocale: 'ka',
      variety: null,
      packaging: null,
      destinationCountry: null,
      message: null,
      translations: [
        { locale: 'ru', status: 'completed', title: 'виноград' },
        { locale: 'en', status: 'completed', title: 'grapes' },
        { locale: 'de', status: 'completed', title: 'Trauben' },
        { locale: 'fr', status: 'completed', title: 'raisin' },
      ],
    };
    for (const query of ['виноград', 'grapes', 'Trauben', 'raisin', 'ყურძენი']) {
      expect(
        catalogTextMatches(query, [
          request.title,
          request.variety,
          request.packaging,
          request.destinationCountry,
          request.message,
          ...completedTranslationSearchParts(request.translations),
        ]),
      ).toBe(true);
    }
    expect(presentPurchaseRequestText(request, 'ru').display.title).toBe('виноград');
    expect(presentPurchaseRequestText(request, 'ru').source.title).toBe('ყურძენი');
    expect(presentPurchaseRequestText(request, 'es').display.title).toBe('ყურძენი');
  });

  it('shows a completed farm description in the requested locale and keeps the source', () => {
    const farmFields = {
      description: 'საოჯახო მეურნეობა',
      history: null,
      ownershipType: null,
      exportMarkets: ['ევროპა'],
    };
    const farmHash = farmSourceHash(farmFields);
    const farm = {
      name: 'Kakheti Rosé House',
      sourceLocale: 'ka',
      ...farmFields,
      currentSourceHash: farmHash,
      translations: [
        {
          locale: 'ru',
          status: 'completed',
          description: 'Семейное хозяйство',
          history: null,
          ownershipType: null,
          exportMarkets: ['Европа'],
          sourceHash: farmHash,
        },
      ],
    };
    const presented = presentFarmText(farm, 'ru');
    expect(presented.display.description).toBe('Семейное хозяйство');
    expect(presented.display.exportMarkets).toEqual(['Европа']);
    expect(presented.source.description).toBe('საოჯახო მეურნეობა');
    expect(presented.source).not.toHaveProperty('name');
    expect(farm.description).toBe('საოჯახო მეურნეობა');
  });

  it('falls back to the original farm text when translation failed', () => {
    const farm = {
      sourceLocale: 'en',
      description: 'Family farm in Kakheti',
      history: null,
      ownershipType: null,
      exportMarkets: [],
      translations: [{ locale: 'ru', status: 'failed', description: null, exportMarkets: [] }],
    };
    const presented = presentFarmText(farm, 'ru');
    expect(presented.display.description).toBe('Family farm in Kakheti');
    expect(presented.display.translationStatus).toBe('failed');
    expect(presented.source.description).toBe('Family farm in Kakheti');
  });

  it('hides a translation toggle when the viewer locale is the source locale', () => {
    const presented = presentFarmText(
      {
        sourceLocale: 'ru',
        description: 'Семейное хозяйство',
        history: null,
        ownershipType: null,
        exportMarkets: [],
      },
      'ru',
    );
    expect(presented.display.translationStatus).toBe('source');
    expect(presented.display.description).toBe(presented.source.description);
  });

  it('requires a photo only for a new publication', () => {
    expect(
      publicationBlockedForMissingPhoto({ nextPublished: false, photoCount: 0 }),
    ).toBe(false);
    expect(
      publicationBlockedForMissingPhoto({
        nextPublished: true,
        previousPublished: false,
        photoCount: 0,
      }),
    ).toBe(true);
    expect(
      publicationBlockedForMissingPhoto({
        nextPublished: true,
        previousPublished: true,
        photoCount: 0,
      }),
    ).toBe(false);
    expect(
      publicationBlockedForMissingPhoto({
        nextPublished: true,
        previousPublished: false,
        photoCount: 1,
      }),
    ).toBe(false);
  });

  it('does not search pending translation text', () => {
    expect(
      catalogTextMatches('виноград', [
        'ყურძენი',
        ...completedTranslationSearchParts([
          { locale: 'ru', status: 'pending', title: 'виноград' },
        ]),
      ]),
    ).toBe(false);
    expect(catalogTextMatches('ყურძენი', ['ყურძენი'])).toBe(true);
  });

  it('keeps a valid Latin source locale and ignores a later owner language', () => {
    for (const stored of ['en', 'de', 'fr', 'it', 'es'] as const) {
      expect(
        resolveExistingCatalogSourceLocale(
          productLanguageSample({ title: 'Organic apples', description: 'Packed for export' }),
          stored,
        ),
      ).toBe(stored);
    }
  });

  it('corrects Georgian and Cyrillic script contradictions from primary text only', () => {
    expect(
      resolveExistingCatalogSourceLocale(
        productLanguageSample({ title: 'ყურძენი', description: 'Русское описание' }),
        'en',
      ),
    ).toBe('ka');
    expect(
      resolveExistingCatalogSourceLocale(
        productLanguageSample({ title: 'Apples', description: 'Fresh fruit' }),
        'en',
      ),
    ).toBe('en');
    expect(
      resolveExistingCatalogSourceLocale(
        productLanguageSample({ title: 'Яблоки', description: null }),
        'en',
      ),
    ).toBe('ru');
    expect(productLanguageSample({ title: 'Apples', description: 'Fresh fruit' })).not.toContain(
      'Киси',
    );
    expect(
      resolveExistingCatalogSourceLocale(
        farmLanguageSample({
          description: null,
          history: null,
          ownershipType: null,
          exportMarkets: [],
        }),
        'de',
      ),
    ).toBe('de');
  });

  it('falls back to the original product text when the translation hash is stale or missing', () => {
    const stale = presentCatalogText(
      {
        ...grape,
        translations: [
          { locale: 'ru', status: 'completed', title: 'виноград', sourceHash: 'stale' },
        ],
      },
      'ru',
    );
    expect(stale.display.title).toBe('ყურძენი');
    expect(stale.display.translationStatus).toBe('pending');

    const missingHash = presentCatalogText(
      {
        ...grape,
        translations: [{ locale: 'en', status: 'completed', title: 'grapes', sourceHash: null }],
      },
      'en',
    );
    expect(missingHash.display.title).toBe('ყურძენი');
    expect(missingHash.display.translationStatus).toBe('pending');
  });

  it('falls back to the original product text when a translation is pending or failed', () => {
    const pending = presentCatalogText(
      {
        ...grape,
        translations: [
          { locale: 'ru', status: 'pending', title: 'виноград', sourceHash: grapeHash },
        ],
      },
      'ru',
    );
    expect(pending.display.title).toBe('ყურძენი');
    expect(pending.display.translationStatus).toBe('pending');

    const failed = presentCatalogText(
      {
        ...grape,
        translations: [
          { locale: 'ru', status: 'failed', title: 'виноград', sourceHash: grapeHash },
        ],
      },
      'ru',
    );
    expect(failed.display.title).toBe('ყურძენი');
    expect(failed.display.translationStatus).toBe('failed');
  });

  it('falls back to the original farm text when the hash is stale or the translation is missing', () => {
    const fields = {
      description: 'Family orchard',
      history: null,
      ownershipType: null,
      exportMarkets: [] as string[],
    };
    const hash = farmSourceHash(fields);
    const stale = presentFarmText(
      {
        sourceLocale: 'en',
        ...fields,
        currentSourceHash: hash,
        translations: [
          {
            locale: 'de',
            status: 'completed',
            description: 'Familienobstgarten',
            history: null,
            exportMarkets: [],
            sourceHash: 'stale',
            provider: 'openai',
          },
        ],
      },
      'de',
    );
    expect(stale.display.description).toBe('Family orchard');
    expect(stale.display.translationStatus).toBe('pending');

    const missing = presentFarmText(
      { sourceLocale: 'en', ...fields, currentSourceHash: hash, translations: [] },
      'de',
    );
    expect(missing.display.description).toBe('Family orchard');
    expect(missing.display.translationStatus).toBe('pending');
  });

  it('does not present a mock translation as current farm copy', () => {
    const fields = {
      description: 'Family orchard',
      history: null,
      ownershipType: null,
      exportMarkets: [] as string[],
    };
    const hash = farmSourceHash(fields);
    const presented = presentFarmText(
      {
        sourceLocale: 'en',
        ...fields,
        currentSourceHash: hash,
        translations: [
          {
            locale: 'de',
            status: 'completed',
            description: '[en→de] Family orchard',
            history: null,
            exportMarkets: [],
            sourceHash: hash,
            provider: 'mock',
          },
        ],
      },
      'de',
    );
    expect(presented.display.description).toBe('Family orchard');
    expect(presented.display.translationStatus).toBe('pending');
  });

  it('uses a grammatical language name for every interface and source locale', () => {
    const locales = ['ka', 'en', 'ru', 'de', 'fr', 'it', 'es'] as const;
    const expected = {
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
    } as const;

    let combinations = 0;
    for (const interfaceLocale of locales) {
      for (const sourceLocale of locales) {
        expect(ORIGINAL_LANGUAGE_NAME[interfaceLocale][sourceLocale]).toBe(
          expected[interfaceLocale][sourceLocale],
        );
        expect(originalLanguageName(interfaceLocale, sourceLocale)).toBe(
          expected[interfaceLocale][sourceLocale],
        );
        combinations += 1;
      }
    }
    expect(combinations).toBe(49);
    expect(originalLanguageName('de', 'en')).toBe('Englisch');
    expect(originalLanguageName('xx', 'en')).toBe('');
  });
});
