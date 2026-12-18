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

describe('mushrooms category landing page', () => {
  it('uses the English mushrooms title, description, and heading', () => {
    const copy = categoryLandingCopy('en', 'mushrooms');
    expect(copy.title).toBe('Fresh and dried mushrooms from Georgia | AgroBridge');
    expect(copy.description).toBe(
      'Explore mushroom offers from Georgian producers, including cultivated and wild mushrooms in fresh or dried form. Browse published listings or post a purchase request.',
    );
    const messages = JSON.parse(
      readFileSync(join(__dirname, '../../../web/messages/en.json'), 'utf8'),
    );
    expect(messages.mushroomsCategory.title).toBe('Fresh and dried mushrooms from Georgia');
    expect(categoryLandingCopy('en', 'fruits').title).not.toBe(copy.title);
    expect(categoryLandingCopy('en', 'nuts').title).not.toBe(copy.title);
    expect(categoryLandingCopy('en', 'vegetables').title).not.toBe(copy.title);
  });

  it('keeps mushrooms SEO titles distinct across locales', () => {
    const english = categoryLandingCopy('en', 'mushrooms').title;
    for (const locale of LOCALES) {
      const copy = categoryLandingCopy(locale, 'mushrooms');
      expect(copy.title).toContain('AgroBridge');
      expect(copy.description.length).toBeGreaterThan(40);
      if (locale !== 'en') expect(copy.title).not.toBe(english);
    }
  });

  it('keeps mushrooms indexable with canonical path coverage and sitemap membership', () => {
    expect(isPublicIndexableSuffix('/categories/mushrooms')).toBe(true);
    const urls = buildPublicSitemapEntries().map((entry) => entry.url);
    expect(urls).toContain(localizedPublicUrl('en', '/categories/mushrooms'));
    expect(urls).toContain(localizedPublicUrl('ka', '/categories/mushrooms'));
    const metadata = readWeb('lib/seo-html-metadata.ts');
    expect(metadata).toContain('alternates');
    expect(readWeb('app/[locale]/categories/[category]/page.tsx')).not.toContain('alternates:');
  });

  it('locks mushrooms filters and leaves fruits, nuts, vegetables, and the catalog unchanged', () => {
    const page = readWeb('app/[locale]/categories/[category]/page.tsx');
    const mushrooms = readWeb('components/MushroomsCategoryPage.tsx');
    const fruits = readWeb('components/FruitsCategoryPage.tsx');
    const nuts = readWeb('components/NutsCategoryPage.tsx');
    const vegetables = readWeb('components/VegetablesCategoryPage.tsx');
    expect(page).toContain("if (category === 'mushrooms')");
    expect(page).toContain('<MushroomsCategoryPage');
    expect(page).toContain("if (category === 'fruits')");
    expect(page).toContain("if (category === 'nuts')");
    expect(page).toContain("if (category === 'vegetables')");
    expect(mushrooms).toContain('lockedCategory="mushrooms"');
    expect(mushrooms).toContain('resultsPath="/categories/mushrooms"');
    expect(mushrooms).toContain('<CatalogProductCard');
    expect(mushrooms).toContain('href="/requests/new"');
    expect(mushrooms).toContain("user && canTrade(user.role) ? '/dashboard/products/new' : '/register'");
    expect(mushrooms).toContain('loadError ? <p className="form-error">');
    expect(mushrooms).toContain('!loadError && products.length === 0');
    expect(fruits).toContain('lockedCategory="fruits"');
    expect(nuts).toContain('lockedCategory="nuts"');
    expect(vegetables).toContain('lockedCategory="vegetables"');
    expect(readWeb('app/[locale]/catalog/page.tsx')).not.toContain('lockedCategory');
    expect(readWeb('components/CatalogFilters.tsx')).toContain("lockedCategory ? resultsPath : '/catalog'");
  });
});
