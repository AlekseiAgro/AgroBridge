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

describe('nuts category landing page', () => {
  it('uses the English nuts title, description, and heading', () => {
    const copy = categoryLandingCopy('en', 'nuts');
    expect(copy.title).toBe('Nuts from Georgia — Producers & Suppliers | AgroBridge');
    expect(copy.description).toBe(
      'Explore nut offers from Georgian producers. Compare in-shell, shelled, dried and roasted nuts and connect with suppliers on AgroBridge.',
    );
    const messages = JSON.parse(
      readFileSync(join(__dirname, '../../../web/messages/en.json'), 'utf8'),
    );
    expect(messages.nutsCategory.title).toBe('Nuts from Georgia');
    expect(categoryLandingCopy('en', 'fruits').title).not.toBe(copy.title);
  });

  it('keeps nuts SEO titles distinct across locales', () => {
    const english = categoryLandingCopy('en', 'nuts').title;
    for (const locale of LOCALES) {
      const copy = categoryLandingCopy(locale, 'nuts');
      expect(copy.title).toContain('AgroBridge');
      expect(copy.description.length).toBeGreaterThan(40);
      if (locale !== 'en') expect(copy.title).not.toBe(english);
    }
  });

  it('keeps nuts indexable with canonical path coverage and sitemap membership', () => {
    expect(isPublicIndexableSuffix('/categories/nuts')).toBe(true);
    const urls = buildPublicSitemapEntries().map((entry) => entry.url);
    expect(urls).toContain(localizedPublicUrl('en', '/categories/nuts'));
    expect(urls).toContain(localizedPublicUrl('ka', '/categories/nuts'));
    const metadata = readWeb('lib/seo-html-metadata.ts');
    expect(metadata).toContain('alternates');
    expect(readWeb('app/[locale]/categories/[category]/page.tsx')).not.toContain('alternates:');
  });

  it('locks nuts filters and leaves fruits and the catalog unchanged', () => {
    const page = readWeb('app/[locale]/categories/[category]/page.tsx');
    const nuts = readWeb('components/NutsCategoryPage.tsx');
    const fruits = readWeb('components/FruitsCategoryPage.tsx');
    expect(page).toContain("if (category === 'nuts')");
    expect(page).toContain('<NutsCategoryPage');
    expect(page).toContain("if (category === 'fruits')");
    expect(nuts).toContain('lockedCategory="nuts"');
    expect(nuts).toContain('resultsPath="/categories/nuts"');
    expect(nuts).toContain('<CatalogProductCard');
    expect(nuts).toContain('href="/requests/new"');
    expect(nuts).toContain("user && canTrade(user.role) ? '/dashboard/products/new' : '/register'");
    expect(nuts).toContain('loadError ? <p className="form-error">');
    expect(nuts).toContain('!loadError && products.length === 0');
    expect(fruits).toContain('lockedCategory="fruits"');
    expect(readWeb('app/[locale]/catalog/page.tsx')).not.toContain('lockedCategory');
    expect(readWeb('components/CatalogFilters.tsx')).toContain("lockedCategory ? resultsPath : '/catalog'");
  });
});
