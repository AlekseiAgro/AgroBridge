import { readFileSync } from 'fs';
import { join } from 'path';
import { LOCALES } from '@agrobridge/shared';
import { categoryLandingCopy } from '../../../web/src/lib/category-landing-copy';
import { isPublicIndexableSuffix } from '../../../web/src/lib/seo-html-metadata';
import { buildPublicSitemapEntries, localizedPublicUrl } from '../../../web/src/lib/seo-sitemap';

const WEB_SRC = join(__dirname, '../../../web/src');

function readWeb(path: string) {
  return readFileSync(join(WEB_SRC, path), 'utf8');
}

describe('vegetables category landing page', () => {
  it('uses the English vegetables title, description, and heading', () => {
    const copy = categoryLandingCopy('en', 'vegetables');
    expect(copy.title).toBe('Fresh Vegetables from Georgia — Producers & Suppliers | AgroBridge');
    expect(copy.description).toBe(
      'Explore fresh vegetable offers from Georgian producers. Discover vegetable types, check availability and connect with suppliers on AgroBridge.',
    );
    const messages = JSON.parse(
      readFileSync(join(__dirname, '../../../web/messages/en.json'), 'utf8'),
    );
    expect(messages.vegetablesCategory.title).toBe('Fresh Vegetables from Georgia');
    expect(categoryLandingCopy('en', 'fruits').title).not.toBe(copy.title);
    expect(categoryLandingCopy('en', 'nuts').title).not.toBe(copy.title);
  });

  it('keeps vegetables SEO titles distinct across locales', () => {
    const english = categoryLandingCopy('en', 'vegetables').title;
    for (const locale of LOCALES) {
      const copy = categoryLandingCopy(locale, 'vegetables');
      expect(copy.title).toContain('AgroBridge');
      expect(copy.description.length).toBeGreaterThan(40);
      if (locale !== 'en') expect(copy.title).not.toBe(english);
    }
  });

  it('keeps vegetables indexable with canonical path coverage and sitemap membership', () => {
    expect(isPublicIndexableSuffix('/categories/vegetables')).toBe(true);
    const urls = buildPublicSitemapEntries().map((entry) => entry.url);
    expect(urls).toContain(localizedPublicUrl('en', '/categories/vegetables'));
    expect(urls).toContain(localizedPublicUrl('ka', '/categories/vegetables'));
    const metadata = readWeb('lib/seo-html-metadata.ts');
    expect(metadata).toContain('alternates');
    expect(readWeb('app/[locale]/categories/[category]/page.tsx')).not.toContain('alternates:');
  });

  it('locks vegetables filters and leaves fruits, nuts, and the catalog unchanged', () => {
    const page = readWeb('app/[locale]/categories/[category]/page.tsx');
    const vegetables = readWeb('components/VegetablesCategoryPage.tsx');
    const fruits = readWeb('components/FruitsCategoryPage.tsx');
    const nuts = readWeb('components/NutsCategoryPage.tsx');
    expect(page).toContain("if (category === 'vegetables')");
    expect(page).toContain('<VegetablesCategoryPage');
    expect(page).toContain("if (category === 'fruits')");
    expect(page).toContain("if (category === 'nuts')");
    expect(vegetables).toContain('lockedCategory="vegetables"');
    expect(vegetables).toContain('resultsPath="/categories/vegetables"');
    expect(vegetables).toContain('<CatalogProductCard');
    expect(vegetables).toContain('href="/requests/new"');
    expect(vegetables).toContain("user && canTrade(user.role) ? '/dashboard/products/new' : '/register'");
    expect(vegetables).toContain('loadError ? <p className="form-error">');
    expect(vegetables).toContain('!loadError && products.length === 0');
    expect(fruits).toContain('lockedCategory="fruits"');
    expect(nuts).toContain('lockedCategory="nuts"');
    expect(readWeb('app/[locale]/catalog/page.tsx')).not.toContain('lockedCategory');
    expect(readWeb('components/CatalogFilters.tsx')).toContain("lockedCategory ? resultsPath : '/catalog'");
  });
});
