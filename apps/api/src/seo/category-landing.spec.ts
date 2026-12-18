import { readFileSync } from 'fs';
import { join } from 'path';
import { LOCALES, SELECTABLE_PRODUCT_CATEGORIES } from '@agrobridge/shared';
import {
  CATEGORY_LANDING_COPY,
  categoryLandingCopy,
  isCategoryLandingId,
} from '../../../web/src/lib/category-landing-copy';
import { isPublicIndexableSuffix } from '../../../web/src/lib/seo-html-metadata';
import { buildPublicSitemapEntries, localizedPublicUrl } from '../../../web/src/lib/seo-sitemap';

const WEB_SRC = join(__dirname, '../../../web/src');
const PRIORITY_LOCALES = ['ka', 'en', 'ru'] as const;
const INVENTED_SUPPLY =
  /\b(\d+\s*(tons?|tonnes?|hectares?)|certified organic supply|largest exporter|export volume of)\b/i;

function readWeb(path: string) {
  return readFileSync(join(WEB_SRC, path), 'utf8');
}

describe('category landing pages', () => {
  it('covers every selectable category with distinct copy in Georgian, English, and Russian', () => {
    for (const locale of PRIORITY_LOCALES) {
      const titles = new Set<string>();
      const descriptions = new Set<string>();
      const intros = new Set<string>();
      for (const category of SELECTABLE_PRODUCT_CATEGORIES) {
        const copy = categoryLandingCopy(locale, category);
        expect(copy.title).toContain('AgroBridge');
        expect(copy.description.trim().length).toBeGreaterThan(40);
        expect(copy.intro.trim().length).toBeGreaterThan(40);
        expect(copy.producers.trim().length).toBeGreaterThan(20);
        expect(copy.buyers.trim().length).toBeGreaterThan(20);
        expect(INVENTED_SUPPLY.test(`${copy.title} ${copy.description} ${copy.intro}`)).toBe(false);
        titles.add(copy.title);
        descriptions.add(copy.description);
        intros.add(copy.intro);
      }
      expect(titles.size).toBe(SELECTABLE_PRODUCT_CATEGORIES.length);
      expect(descriptions.size).toBe(SELECTABLE_PRODUCT_CATEGORIES.length);
      expect(intros.size).toBe(SELECTABLE_PRODUCT_CATEGORIES.length);
    }

    for (const category of SELECTABLE_PRODUCT_CATEGORIES) {
      const titles = PRIORITY_LOCALES.map((locale) => categoryLandingCopy(locale, category).title);
      expect(new Set(titles).size).toBe(PRIORITY_LOCALES.length);
    }

    for (const locale of LOCALES) {
      expect(categoryLandingCopy(locale, 'fruits').title).not.toBe(
        locale === 'en' ? '' : categoryLandingCopy('en', 'fruits').title,
      );
    }
  });

  it('does not treat legacy category ids as landing pages', () => {
    expect(isCategoryLandingId('fruits')).toBe(true);
    expect(isCategoryLandingId('bayLeaf')).toBe(false);
    expect(isCategoryLandingId('other')).toBe(false);
    expect(isCategoryLandingId('organic')).toBe(false);
    expect(isPublicIndexableSuffix('/categories/fruits')).toBe(true);
    expect(isPublicIndexableSuffix('/categories/bayLeaf')).toBe(false);
  });

  it('keeps category pages useful without listings and links catalog and requests', () => {
    const page = readWeb('app/[locale]/categories/[category]/page.tsx');
    expect(page).toContain('categoryLandingCopy');
    expect(page).toContain('EmptyState');
    expect(page).toContain('emptyTitle');
    expect(page).toContain('`/catalog?category=${category}`');
    expect(page).toContain('href="/requests"');
    expect(page).toContain('href="/products"');
    expect(page).toContain('notFound()');

    for (const locale of LOCALES) {
      const messages = JSON.parse(
        readFileSync(join(__dirname, `../../../web/messages/${locale}.json`), 'utf8'),
      );
      expect(messages.categoryPage.emptyTitle.trim()).not.toBe('');
      expect(messages.categoryPage.emptyBody.trim()).not.toBe('');
      expect(messages.categoryPage.catalogLink.trim()).not.toBe('');
      expect(messages.categoryPage.requestsLink.trim()).not.toBe('');
    }
  });

  it('lists every category landing in the public sitemap', () => {
    const urls = buildPublicSitemapEntries().map((entry) => entry.url);
    for (const category of SELECTABLE_PRODUCT_CATEGORIES) {
      expect(urls).toContain(localizedPublicUrl('en', `/categories/${category}`));
      expect(urls).toContain(localizedPublicUrl('ka', `/categories/${category}`));
      expect(urls).toContain(localizedPublicUrl('ru', `/categories/${category}`));
    }
  });

  it('keeps a complete copy record for every interface locale', () => {
    for (const locale of LOCALES) {
      expect(Object.keys(CATEGORY_LANDING_COPY[locale]).sort()).toEqual(
        [...SELECTABLE_PRODUCT_CATEGORIES].sort(),
      );
    }
  });
});
