import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { CATEGORY_GROUPS, LOCALES, PRODUCT_CATEGORIES } from '@agrobridge/shared';
import { embeddedCatalogCategoryLabels } from './catalog-category-labels.embedded';

const messagesDir = join(__dirname, '../../../../apps/web/messages');

function messages(locale: string): {
  categories: Record<string, string>;
  categoryGroups: Record<string, string>;
} {
  const file = JSON.parse(readFileSync(join(messagesDir, `${locale}.json`), 'utf8')) as {
    catalog: { categories: Record<string, string>; categoryGroups: Record<string, string> };
  };
  return file.catalog;
}

describe('embedded catalog category labels', () => {
  it('matches the category and group names in all seven message files', () => {
    expect(embeddedCatalogCategoryLabels.labels).toHaveLength(
      PRODUCT_CATEGORIES.length * LOCALES.length,
    );
    expect(embeddedCatalogCategoryLabels.groups).toHaveLength(
      CATEGORY_GROUPS.length * LOCALES.length,
    );

    for (const locale of LOCALES) {
      const catalog = messages(locale);
      for (const categoryId of PRODUCT_CATEGORIES) {
        const embedded = embeddedCatalogCategoryLabels.labels.find(
          (item) => item.locale === locale && item.categoryId === categoryId,
        );
        expect(embedded?.label).toBe(catalog.categories[categoryId]);
      }
      for (const groupId of CATEGORY_GROUPS) {
        const embedded = embeddedCatalogCategoryLabels.groups.find(
          (item) => item.locale === locale && item.groupId === groupId,
        );
        expect(embedded?.label).toBe(catalog.categoryGroups[groupId]);
      }
    }
  });

  it('does not read message files when the API handles a search', () => {
    const source = readFileSync(join(__dirname, 'catalog-category-labels.ts'), 'utf8');
    expect(source).not.toContain('readFileSync');
    expect(source).not.toContain('existsSync');
    expect(source).not.toContain('node:fs');
  });
});
