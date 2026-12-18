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

describe('berries category landing page', () => {
  it('uses the English berries title, description, and heading', () => {
    const copy = categoryLandingCopy('en', 'berries');
    expect(copy.title).toBe('Fresh and frozen berries from Georgia | AgroBridge');
    expect(copy.description).toBe(
      'Explore fresh and frozen berry offers from Georgian producers. Discover berry types, check availability and connect with suppliers on AgroBridge.',
    );
    const messages = JSON.parse(
      readFileSync(join(__dirname, '../../../web/messages/en.json'), 'utf8'),
    );
    expect(messages.berriesCategory.title).toBe('Fresh and frozen berries from Georgia');
    expect(categoryLandingCopy('en', 'fruits').title).not.toBe(copy.title);
    expect(categoryLandingCopy('en', 'nuts').title).not.toBe(copy.title);
    expect(categoryLandingCopy('en', 'vegetables').title).not.toBe(copy.title);
    expect(categoryLandingCopy('en', 'mushrooms').title).not.toBe(copy.title);
  });

  it('keeps berries SEO titles distinct across locales', () => {
    const english = categoryLandingCopy('en', 'berries').title;
    for (const locale of LOCALES) {
      const copy = categoryLandingCopy(locale, 'berries');
      expect(copy.title).toContain('AgroBridge');
      expect(copy.description.length).toBeGreaterThan(40);
      if (locale !== 'en') expect(copy.title).not.toBe(english);
    }
  });

  it('keeps berries indexable with canonical path coverage and sitemap membership', () => {
    expect(isPublicIndexableSuffix('/categories/berries')).toBe(true);
    const urls = buildPublicSitemapEntries().map((entry) => entry.url);
    expect(urls).toContain(localizedPublicUrl('en', '/categories/berries'));
    expect(urls).toContain(localizedPublicUrl('ka', '/categories/berries'));
    const metadata = readWeb('lib/seo-html-metadata.ts');
    expect(metadata).toContain('alternates');
    expect(readWeb('app/[locale]/categories/[category]/page.tsx')).not.toContain('alternates:');
  });

  it('locks berries filters and leaves the other marketplace pages and the catalog unchanged', () => {
    const page = readWeb('app/[locale]/categories/[category]/page.tsx');
    const berries = readWeb('components/BerriesCategoryPage.tsx');
    expect(page).toContain("if (category === 'berries')");
    expect(page).toContain('<BerriesCategoryPage');
    expect(page).toContain("if (category === 'fruits')");
    expect(page).toContain("if (category === 'nuts')");
    expect(page).toContain("if (category === 'vegetables')");
    expect(page).toContain("if (category === 'mushrooms')");
    expect(berries).toContain('lockedCategory="berries"');
    expect(berries).toContain('resultsPath="/categories/berries"');
    expect(berries).toContain('<CatalogProductCard');
    expect(berries).toContain('href="/requests/new"');
    expect(berries).toContain("user && canTrade(user.role) ? '/dashboard/products/new' : '/register'");
    expect(berries).toContain('loadError ? <p className="form-error">');
    expect(berries).toContain('!loadError && products.length === 0');
    expect(readWeb('components/FruitsCategoryPage.tsx')).toContain('lockedCategory="fruits"');
    expect(readWeb('components/NutsCategoryPage.tsx')).toContain('lockedCategory="nuts"');
    expect(readWeb('components/VegetablesCategoryPage.tsx')).toContain('lockedCategory="vegetables"');
    expect(readWeb('components/MushroomsCategoryPage.tsx')).toContain('lockedCategory="mushrooms"');
    expect(readWeb('app/[locale]/catalog/page.tsx')).not.toContain('lockedCategory');
    expect(readWeb('components/CatalogFilters.tsx')).toContain("lockedCategory ? resultsPath : '/catalog'");
  });
});
