import { readFileSync } from 'fs';
import { join } from 'path';

import { originalLanguageName } from '@agrobridge/shared';
import {
  renderedProductTranslationDiffers,
  translationIndicator,
  visibleTranslationText,
} from '../../../web/src/lib/product-translation';

const WEB = join(__dirname, '../../../web');
const LOCALES = ['en', 'ka', 'ru', 'de', 'fr', 'it', 'es'] as const;

const COPY = {
  en: {
    translatedAutomatically: 'Translated automatically · Show original',
    showingOriginal: 'Showing original in {language}',
    translatedMark: 'Translated',
    originalMark: 'Original',
  },
  ka: {
    translatedAutomatically: 'ავტომატურად ითარგმნა · ორიგინალის ჩვენება',
    showingOriginal: 'ნაჩვენებია ორიგინალი {language} ენაზე',
    translatedMark: 'ნათარგმნი',
    originalMark: 'ორიგინალი',
  },
  ru: {
    translatedAutomatically: 'Переведено автоматически · Показать оригинал',
    showingOriginal: 'Показан оригинал на {language} языке',
    translatedMark: 'Переведено',
    originalMark: 'Оригинал',
  },
  de: {
    translatedAutomatically: 'Automatisch übersetzt · Original anzeigen',
    showingOriginal: 'Original auf {language}',
    translatedMark: 'Übersetzt',
    originalMark: 'Original',
  },
  fr: {
    translatedAutomatically: 'Traduit automatiquement · Afficher l’original',
    showingOriginal: 'Original affiché en {language}',
    translatedMark: 'Traduit',
    originalMark: 'Original',
  },
  it: {
    translatedAutomatically: 'Tradotto automaticamente · Mostra originale',
    showingOriginal: 'Originale mostrato in {language}',
    translatedMark: 'Tradotto',
    originalMark: 'Originale',
  },
  es: {
    translatedAutomatically: 'Traducido automáticamente · Mostrar original',
    showingOriginal: 'Se muestra el original en {language}',
    translatedMark: 'Traducido',
    originalMark: 'Original',
  },
} as const;

type Nested = Record<string, unknown>;

function messages(locale: string): Nested {
  return JSON.parse(readFileSync(join(WEB, 'messages', `${locale}.json`), 'utf8')) as Nested;
}

function read(obj: Nested, path: string): string {
  const value = path.split('.').reduce<unknown>((acc, key) => {
    if (!acc || typeof acc !== 'object') return undefined;
    return (acc as Nested)[key];
  }, obj);
  if (typeof value !== 'string') {
    throw new Error(`Missing string ${path}`);
  }
  return value;
}

const translatedProduct = {
  titleDisplay: 'Сухое розе Саперави',
  titleSource: 'Dry Saperavi rosé',
  originDisplay: 'Кахетия',
  originSource: 'Kakheti district',
  descriptionDisplay: 'Светлое сухое розе.',
  descriptionSource: 'Pale dry rosé.',
  historyDisplay: 'Семейное хозяйство.',
  historySource: 'A family farm.',
  marketsDisplay: 'Германия',
  marketsSource: 'Germany',
};

describe('product detail translation UX', () => {
  const detail = readFileSync(join(WEB, 'src/app/[locale]/products/[id]/page.tsx'), 'utf8');

  it.each(LOCALES)('%s has the shared translation control and field marks', (locale) => {
    const data = messages(locale);
    expect(read(data, 'catalog.translatedAutomatically')).toBe(COPY[locale].translatedAutomatically);
    expect(read(data, 'catalog.showingOriginal')).toBe(COPY[locale].showingOriginal);
    expect(read(data, 'catalog.showingOriginalIn')).toBe(COPY[locale].showingOriginal);
    expect(read(data, 'catalog.showingOriginalIn')).not.toContain('Show translation');
    expect(read(data, 'catalog.translatedMark')).toBe(COPY[locale].translatedMark);
    expect(read(data, 'catalog.originalMark')).toBe(COPY[locale].originalMark);
  });

  it('shows the shared control and marks only for rendered translated fields', () => {
    expect(renderedProductTranslationDiffers(translatedProduct)).toBe(true);
    expect(translationIndicator(false, translatedProduct.titleDisplay, translatedProduct.titleSource)).toBe(
      'translated',
    );
    expect(translationIndicator(false, translatedProduct.originDisplay, translatedProduct.originSource)).toBe(
      'translated',
    );
    expect(
      translationIndicator(false, translatedProduct.descriptionDisplay, translatedProduct.descriptionSource),
    ).toBe('translated');
    expect(translationIndicator(false, translatedProduct.historyDisplay, translatedProduct.historySource)).toBe(
      'translated',
    );
    expect(translationIndicator(false, translatedProduct.marketsDisplay, translatedProduct.marketsSource)).toBe(
      'translated',
    );
    expect(translationIndicator(false, 'Saperavi rosé', 'Saperavi rosé')).toBeNull();
    expect(detail.match(/<TranslationMark/g)).toHaveLength(5);

    const characteristics = detail.slice(
      detail.indexOf("t('sections.attributes')"),
      detail.indexOf("t('description')"),
    );
    expect(characteristics).toContain('<dd>{varietyValue}</dd>');
    expect(characteristics).not.toContain('TranslationMark');
    expect(characteristics).not.toContain('translatedMark');
  });

  it('keeps variety as stored text and outside the translation comparison', () => {
    expect(detail).toContain('const varietyValue = product.source?.variety ?? product.variety;');
    expect(detail).toContain('<dd>{varietyValue}</dd>');
    expect(detail).not.toContain('display={product.display?.variety');
    expect(detail).not.toContain('varietyDisplay');
    expect(detail).not.toContain('farm.source.description');
    expect(detail).not.toContain('farm.display?.description');
  });

  it('does not show the control when only an unrendered farm description would differ', () => {
    expect(
      renderedProductTranslationDiffers({
        titleDisplay: 'ყურძენი',
        titleSource: 'ყურძენი',
        originDisplay: 'ახმეტა',
        originSource: 'ახმეტა',
        descriptionDisplay: null,
        descriptionSource: null,
        historyDisplay: null,
        historySource: null,
        marketsDisplay: '',
        marketsSource: '',
      }),
    ).toBe(false);
  });

  it('switches rendered fields to source and back', () => {
    expect(visibleTranslationText(false, 'Сухое розе Саперави', 'Dry Saperavi rosé')).toBe(
      'Сухое розе Саперави',
    );
    expect(translationIndicator(false, 'Сухое розе Саперави', 'Dry Saperavi rosé')).toBe('translated');
    expect(visibleTranslationText(false, 'ქისი ხიხვი', 'ქისი ხიხვი')).toBe('ქისი ხიხვი');

    expect(visibleTranslationText(true, 'Сухое розе Саперави', 'Dry Saperavi rosé')).toBe('Dry Saperavi rosé');
    expect(translationIndicator(true, 'Кахетия', 'Kakheti district')).toBe('original');
    expect(visibleTranslationText(true, 'ქისი ხიხვი', 'ქისი ხიხვი')).toBe('ქისი ხიხვი');
    expect(translationIndicator(true, 'Киси', 'Киси')).toBeNull();

    expect(visibleTranslationText(false, 'Сухое розе Саперави', 'Dry Saperavi rosé')).toBe(
      'Сухое розе Саперави',
    );
    expect(translationIndicator(false, 'Германия', 'Germany')).toBe('translated');
  });

  it('renders the original-language indicator in all 49 locale combinations', () => {
    const sentences: string[] = [];
    for (const interfaceLocale of LOCALES) {
      const template = read(messages(interfaceLocale), 'catalog.showingOriginalIn');
      expect(template).toBe(read(messages(interfaceLocale), 'catalog.showingOriginal'));
      expect(template).not.toMatch(/show translation|anzeigen|показать|ჩვენება/i);
      for (const sourceLocale of LOCALES) {
        const sentence = template.replace(
          '{language}',
          originalLanguageName(interfaceLocale, sourceLocale),
        );
        expect(sentence).not.toContain('{language}');
        sentences.push(sentence);
      }
    }
    expect(sentences).toHaveLength(49);
    expect(
      read(messages('de'), 'catalog.showingOriginalIn').replace(
        '{language}',
        originalLanguageName('de', 'en'),
      ),
    ).toBe('Original auf Englisch');
    expect(
      read(messages('ru'), 'catalog.showingOriginalIn').replace(
        '{language}',
        originalLanguageName('ru', 'en'),
      ),
    ).toBe('Показан оригинал на английском языке');
    expect(
      read(messages('ka'), 'catalog.showingOriginalIn').replace(
        '{language}',
        originalLanguageName('ka', 'en'),
      ),
    ).toBe('ნაჩვენებია ორიგინალი ინგლისურ ენაზე');
    expect(
      read(messages('fr'), 'catalog.showingOriginalIn').replace(
        '{language}',
        originalLanguageName('fr', 'de'),
      ),
    ).toBe('Original affiché en allemand');
    expect(
      read(messages('it'), 'catalog.showingOriginalIn').replace(
        '{language}',
        originalLanguageName('it', 'ka'),
      ),
    ).toBe('Originale mostrato in georgiano');
    expect(
      read(messages('es'), 'catalog.showingOriginalIn').replace(
        '{language}',
        originalLanguageName('es', 'ru'),
      ),
    ).toBe('Se muestra el original en ruso');
  });

  it('labels original text on every public product and farm surface', () => {
    const surfaces = [
      'components/CatalogProductCard.tsx',
      'app/[locale]/products/[id]/page.tsx',
      'components/FarmProfileView.tsx',
      'components/FarmPublicText.tsx',
      'app/[locale]/categories/[category]/page.tsx',
      'app/[locale]/users/[id]/page.tsx',
    ];
    for (const surface of surfaces) {
      const source = readFileSync(join(WEB, 'src', surface), 'utf8');
      expect(source).toContain('showingOriginalIn');
      expect(source).not.toContain('Show translation');
    }
    expect(detail).toContain("tc('showTranslation')");
    expect(detail).toContain('showingOriginalIn');
    expect(detail).toContain('originalLanguageName');
    expect(detail).not.toContain('LOCALE_ENDONYM');
    expect(detail).not.toContain("tc('originalLanguage'");
  });

  it('renders a complete original-language sentence on the purchase-request page', () => {
    const requestPage = readFileSync(join(WEB, 'src/app/[locale]/requests/[id]/page.tsx'), 'utf8');
    const toggle = readFileSync(join(WEB, 'src/components/OriginalToggle.tsx'), 'utf8');
    expect(requestPage).toContain("tc('showingOriginalIn'");
    expect(requestPage).toContain('originalLanguageName(locale, request.source?.locale)');
    expect(requestPage).not.toContain("tc('originalLanguage'");
    expect(toggle).toContain('<p className="product-list__meta">{originalLanguageLabel}</p>');
    expect(toggle).not.toContain('Original ·');

    const expected: Record<(typeof LOCALES)[number], Record<(typeof LOCALES)[number], string>> = {
      en: {
        ka: 'Showing original in Georgian',
        en: 'Showing original in English',
        ru: 'Showing original in Russian',
        de: 'Showing original in German',
        fr: 'Showing original in French',
        it: 'Showing original in Italian',
        es: 'Showing original in Spanish',
      },
      ka: {
        ka: 'ნაჩვენებია ორიგინალი ქართულ ენაზე',
        en: 'ნაჩვენებია ორიგინალი ინგლისურ ენაზე',
        ru: 'ნაჩვენებია ორიგინალი რუსულ ენაზე',
        de: 'ნაჩვენებია ორიგინალი გერმანულ ენაზე',
        fr: 'ნაჩვენებია ორიგინალი ფრანგულ ენაზე',
        it: 'ნაჩვენებია ორიგინალი იტალიურ ენაზე',
        es: 'ნაჩვენებია ორიგინალი ესპანურ ენაზე',
      },
      ru: {
        ka: 'Показан оригинал на грузинском языке',
        en: 'Показан оригинал на английском языке',
        ru: 'Показан оригинал на русском языке',
        de: 'Показан оригинал на немецком языке',
        fr: 'Показан оригинал на французском языке',
        it: 'Показан оригинал на итальянском языке',
        es: 'Показан оригинал на испанском языке',
      },
      de: {
        ka: 'Original auf Georgisch',
        en: 'Original auf Englisch',
        ru: 'Original auf Russisch',
        de: 'Original auf Deutsch',
        fr: 'Original auf Französisch',
        it: 'Original auf Italienisch',
        es: 'Original auf Spanisch',
      },
      fr: {
        ka: 'Original affiché en géorgien',
        en: 'Original affiché en anglais',
        ru: 'Original affiché en russe',
        de: 'Original affiché en allemand',
        fr: 'Original affiché en français',
        it: 'Original affiché en italien',
        es: 'Original affiché en espagnol',
      },
      it: {
        ka: 'Originale mostrato in georgiano',
        en: 'Originale mostrato in inglese',
        ru: 'Originale mostrato in russo',
        de: 'Originale mostrato in tedesco',
        fr: 'Originale mostrato in francese',
        it: 'Originale mostrato in italiano',
        es: 'Originale mostrato in spagnolo',
      },
      es: {
        ka: 'Se muestra el original en georgiano',
        en: 'Se muestra el original en inglés',
        ru: 'Se muestra el original en ruso',
        de: 'Se muestra el original en alemán',
        fr: 'Se muestra el original en francés',
        it: 'Se muestra el original en italiano',
        es: 'Se muestra el original en español',
      },
    };

    const rendered: string[] = [];
    for (const interfaceLocale of LOCALES) {
      const data = messages(interfaceLocale);
      expect(data.catalog && typeof data.catalog === 'object' && 'originalLanguage' in data.catalog).toBe(
        false,
      );
      const template = read(data, 'catalog.showingOriginalIn');
      for (const sourceLocale of LOCALES) {
        const label = template.replace(
          '{language}',
          originalLanguageName(interfaceLocale, sourceLocale),
        );
        expect(label).toBe(expected[interfaceLocale][sourceLocale]);
        expect(label).not.toContain('{language}');
        expect(label).not.toContain(' · ');
        rendered.push(label);
      }
    }
    expect(rendered).toHaveLength(49);
    expect(rendered).not.toContain('Оригинал · английском');
    expect(rendered).not.toContain('ორიგინალი · ინგლისურ');
  });
});
