import { readFileSync } from 'fs';
import { join } from 'path';
import { LOCALES, SELECTABLE_PRODUCT_CATEGORIES } from '@agrobridge/shared';
import { staticPublicMetadata } from '../../../web/src/lib/seo-public-metadata';
import { STATIC_PUBLIC_PATHS } from '../../../web/src/lib/seo-sitemap';

jest.mock('next-intl/server', () => {
  const { readFileSync: readMessages } = require('fs');
  const { join: joinPath } = require('path');

  function lookup(root: unknown, key: string): unknown {
    return key.split('.').reduce<unknown>((acc, part) => {
      if (!acc || typeof acc !== 'object') return undefined;
      return (acc as Record<string, unknown>)[part];
    }, root);
  }

  return {
    getTranslations: async ({ locale, namespace }: { locale: string; namespace?: string }) => {
      const messages = JSON.parse(
        readMessages(joinPath(__dirname, `../../../web/messages/${locale}.json`), 'utf8'),
      );
      const root = namespace ? lookup(messages, namespace) : messages;
      return (key: string) => {
        const found = lookup(root, key);
        return typeof found === 'string' ? found : key;
      };
    },
  };
});

const WEB_SRC = join(__dirname, '../../../web/src');

function readWeb(path: string) {
  return readFileSync(join(WEB_SRC, path), 'utf8');
}

describe('products landing page', () => {
  it('adds Products immediately after Catalog and localizes the label', () => {
    const header = readWeb('components/SiteHeader.tsx');
    const catalog = header.indexOf('href="/catalog">{t(\'catalog\')}');
    const products = header.indexOf('href="/products">{t(\'products\')}');
    const requests = header.indexOf('href="/requests">{t(\'purchaseRequests\')}');
    expect(products).toBeGreaterThan(catalog);
    expect(requests).toBeGreaterThan(products);

    for (const locale of LOCALES) {
      const messages = JSON.parse(
        readFileSync(join(__dirname, `../../../web/messages/${locale}.json`), 'utf8'),
      );
      expect(typeof messages.nav.products).toBe('string');
      expect(messages.nav.products.trim()).not.toBe('');
      expect(messages.seo.products.title).toContain('AgroBridge');
      expect(messages.seo.products.description.trim()).not.toBe('');
    }
  });

  it('links every selectable category and keeps catalog and request paths', () => {
    const page = readWeb('app/[locale]/products/page.tsx');
    expect(page).toContain('selectableCategoriesInGroup');
    expect(page).toContain('href={`/categories/${category}`}');
    expect(page).toContain('href="/catalog"');
    expect(page).toContain('href="/requests"');
    expect(page).toContain('categoryGuide.${category}.description');
    expect(SELECTABLE_PRODUCT_CATEGORIES.length).toBeGreaterThan(10);
    expect(STATIC_PUBLIC_PATHS).toContain('/products');
  });

  it('gives Georgian, English, and Russian unique products metadata', async () => {
    const titles = new Set<string>();
    for (const locale of ['ka', 'en', 'ru'] as const) {
      const metadata = await staticPublicMetadata(locale, 'products');
      expect(String(metadata.title)).toContain('AgroBridge');
      expect(String(metadata.description).length).toBeGreaterThan(40);
      titles.add(String(metadata.title));
    }
    expect(titles.size).toBe(3);
  });
});
