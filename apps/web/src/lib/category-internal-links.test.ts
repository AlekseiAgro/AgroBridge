import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  SELECTABLE_PRODUCT_CATEGORIES,
  selectableCategoriesInGroup,
} from '@agrobridge/shared';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const locales = ['en', 'ka', 'ru', 'de', 'fr', 'it', 'es'] as const;

function read(path: string) {
  return readFileSync(join(root, path), 'utf8');
}

describe('category internal links', () => {
  it('links homepage and catalog categories to the localized category routes', () => {
    const showcase = read('components/CategoryShowcase.tsx');
    const catalogLinks = read('components/CatalogCategoryLinks.tsx');
    const catalogPage = read('app/[locale]/catalog/page.tsx');

    assert.match(showcase, /href=\{`\/categories\/\$\{category\}`\}/);
    assert.match(showcase, /selectableCategoriesInGroup\('supplies'\)/);
    assert.match(showcase, /href="\/products"/);
    assert.match(showcase, /tc\('allCategories'\)/);
    assert.doesNotMatch(showcase, /categoryPage/);
    assert.doesNotMatch(showcase, /\/catalog\?category=/);

    assert.match(catalogLinks, /href=\{`\/categories\/\$\{category\}`\}/);
    assert.match(catalogLinks, /selectableCategoriesInGroup\(group\)/);
    assert.doesNotMatch(catalogLinks, /nofollow/);
    assert.match(catalogPage, /<CatalogCategoryLinks \/>/);
    assert.match(catalogPage, /<CatalogPagination/);
    assert.ok(catalogPage.indexOf('<CatalogPagination') < catalogPage.indexOf('<CatalogCategoryLinks />'));
    assert.ok(catalogPage.indexOf('product-list') < catalogPage.indexOf('<CatalogCategoryLinks />'));
    assert.match(catalogPage, /filters\.category/);
    assert.match(catalogPage, /query\.set\('category', filters\.category\)/);
    assert.doesNotMatch(catalogPage, /query\.set\('page'/);
    assert.match(catalogPage, /staticPublicMetadata\(locale, 'catalog'\)/);

    const categoryPage = read('app/[locale]/categories/[category]/page.tsx');
    const fruitsPage = read('components/FruitsCategoryPage.tsx');
    assert.match(categoryPage, /\/products\?\$\{query\.toString\(\)\}/);
    assert.match(fruitsPage, /\/products\?\$\{params\.toString\(\)\}/);
    assert.doesNotMatch(categoryPage, /pageSize|CATALOG_PAGE_SIZE/);
    assert.doesNotMatch(fruitsPage, /pageSize|CATALOG_PAGE_SIZE/);
  });

  it('keeps a localized label for every selectable category and the all-categories link', () => {
    const supplies = selectableCategoriesInGroup('supplies');
    assert.equal(supplies.length, 13);

    for (const locale of locales) {
      const messages = JSON.parse(read(`../messages/${locale}.json`)) as {
        catalog: {
          allCategories?: string;
          categories?: Record<string, string>;
          pagination?: string;
          paginationPrevious?: string;
          paginationNext?: string;
          paginationStatus?: string;
        };
      };
      assert.equal(typeof messages.catalog.allCategories, 'string');
      assert.notEqual(messages.catalog.allCategories?.trim(), '');
      for (const key of [
        'pagination',
        'paginationPrevious',
        'paginationNext',
        'paginationStatus',
      ] as const) {
        assert.equal(typeof messages.catalog[key], 'string', `${locale} ${key}`);
        assert.notEqual(messages.catalog[key]?.trim(), '', `${locale} ${key}`);
      }
      assert.match(messages.catalog.paginationStatus ?? '', /\{page\}/);
      assert.match(messages.catalog.paginationStatus ?? '', /\{total\}/);
      for (const category of SELECTABLE_PRODUCT_CATEGORIES) {
        const label = messages.catalog.categories?.[category];
        assert.equal(typeof label, 'string', `${locale} ${category}`);
        assert.notEqual(label?.trim(), '', `${locale} ${category}`);
      }
    }
  });
});
