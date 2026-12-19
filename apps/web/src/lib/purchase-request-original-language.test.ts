import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { originalLanguageName } from '@agrobridge/shared';

const LOCALES = ['en', 'ka', 'ru', 'de', 'fr', 'it', 'es'] as const;
const WEB = join(import.meta.dirname, '../..');

const EXPECTED: Record<(typeof LOCALES)[number], Record<(typeof LOCALES)[number], string>> = {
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

function catalogMessage(locale: string, key: string): string {
  const data = JSON.parse(readFileSync(join(WEB, 'messages', `${locale}.json`), 'utf8')) as {
    catalog: Record<string, unknown>;
  };
  const value = data.catalog[key];
  if (typeof value !== 'string') {
    throw new Error(`Missing catalog.${key} in ${locale}`);
  }
  return value;
}

describe('purchase-request original-language label', () => {
  it('builds the caption the detail page passes to the original-text toggle', () => {
    const page = readFileSync(join(WEB, 'src/app/[locale]/requests/[id]/page.tsx'), 'utf8');
    const toggle = readFileSync(join(WEB, 'src/components/OriginalToggle.tsx'), 'utf8');

    assert.match(page, /originalLanguageLabel=\{tc\('showingOriginalIn'/);
    assert.match(page, /originalLanguageName\(locale, request\.source\?\.locale\)/);
    assert.doesNotMatch(page, /tc\('originalLanguage'/);
    assert.match(toggle, /<p className="product-list__meta">\{originalLanguageLabel\}<\/p>/);
  });

  it('renders a complete sentence for every interface and source language', () => {
    const rendered: string[] = [];
    for (const interfaceLocale of LOCALES) {
      const messages = JSON.parse(
        readFileSync(join(WEB, 'messages', `${interfaceLocale}.json`), 'utf8'),
      ) as { catalog: Record<string, unknown> };
      assert.equal('originalLanguage' in messages.catalog, false);
      const template = catalogMessage(interfaceLocale, 'showingOriginalIn');
      for (const sourceLocale of LOCALES) {
        const label = template.replace(
          '{language}',
          originalLanguageName(interfaceLocale, sourceLocale),
        );
        assert.equal(label, EXPECTED[interfaceLocale][sourceLocale]);
        rendered.push(label);
      }
    }
    assert.equal(rendered.length, 49);
    assert.equal(rendered.includes('Оригинал · английском'), false);
    assert.equal(rendered.includes('ორიგინალი · ინგლისურ'), false);
  });
});
