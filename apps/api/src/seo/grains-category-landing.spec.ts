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

describe('grains category landing page', () => {
  it('uses the English grains title, description, and heading', () => {
    const copy = categoryLandingCopy('en', 'grains');
    expect(copy.title).toBe('Cereal grain from Georgia | AgroBridge');
    expect(copy.description).toBe(
      'Explore cereal grain from Georgian producers, including wheat, maize, barley, oats, rye, and rice. Review published listings or post a purchase request on AgroBridge.',
    );
    const messages = JSON.parse(
      readFileSync(join(__dirname, '../../../web/messages/en.json'), 'utf8'),
    );
    expect(messages.grainsCategory.title).toBe('Cereal grain from Georgia');
    expect(categoryLandingCopy('en', 'fruits').title).not.toBe(copy.title);
    expect(categoryLandingCopy('en', 'nuts').title).not.toBe(copy.title);
    expect(categoryLandingCopy('en', 'vegetables').title).not.toBe(copy.title);
    expect(categoryLandingCopy('en', 'mushrooms').title).not.toBe(copy.title);
    expect(categoryLandingCopy('en', 'berries').title).not.toBe(copy.title);
  });

  it('keeps grains SEO titles distinct across locales', () => {
    const english = categoryLandingCopy('en', 'grains').title;
    for (const locale of LOCALES) {
      const copy = categoryLandingCopy(locale, 'grains');
      expect(copy.title).toContain('AgroBridge');
      expect(copy.description.length).toBeGreaterThan(40);
      if (locale !== 'en') expect(copy.title).not.toBe(english);
    }
  });

  it('keeps grains indexable with canonical path coverage and sitemap membership', () => {
    expect(isPublicIndexableSuffix('/categories/grains')).toBe(true);
    const urls = buildPublicSitemapEntries().map((entry) => entry.url);
    expect(urls).toContain(localizedPublicUrl('en', '/categories/grains'));
    expect(urls).toContain(localizedPublicUrl('ka', '/categories/grains'));
    const metadata = readWeb('lib/seo-html-metadata.ts');
    expect(metadata).toContain('alternates');
    expect(readWeb('app/[locale]/categories/[category]/page.tsx')).not.toContain('alternates:');
  });

  it('locks grains filters and leaves the other marketplace pages and the catalog unchanged', () => {
    const page = readWeb('app/[locale]/categories/[category]/page.tsx');
    const grains = readWeb('components/GrainsCategoryPage.tsx');
    expect(page).toContain("if (category === 'grains')");
    expect(page).toContain('<GrainsCategoryPage');
    expect(page).toContain("if (category === 'fruits')");
    expect(page).toContain("if (category === 'nuts')");
    expect(page).toContain("if (category === 'vegetables')");
    expect(page).toContain("if (category === 'mushrooms')");
    expect(page).toContain("if (category === 'berries')");
    expect(grains).toContain('lockedCategory="grains"');
    expect(grains).toContain('resultsPath="/categories/grains"');
    expect(grains).toContain('<CatalogProductCard');
    expect(grains).toContain('href="/requests/new"');
    expect(grains).toContain("user && canTrade(user.role) ? '/dashboard/products/new' : '/register'");
    expect(grains).toContain('loadError ? <p className="form-error">');
    expect(grains).toContain('!loadError && products.length === 0');
    expect(readWeb('components/FruitsCategoryPage.tsx')).toContain('lockedCategory="fruits"');
    expect(readWeb('components/NutsCategoryPage.tsx')).toContain('lockedCategory="nuts"');
    expect(readWeb('components/VegetablesCategoryPage.tsx')).toContain('lockedCategory="vegetables"');
    expect(readWeb('components/MushroomsCategoryPage.tsx')).toContain('lockedCategory="mushrooms"');
    expect(readWeb('components/BerriesCategoryPage.tsx')).toContain('lockedCategory="berries"');
    expect(readWeb('app/[locale]/catalog/page.tsx')).not.toContain('lockedCategory');
    expect(readWeb('components/CatalogFilters.tsx')).toContain("lockedCategory ? resultsPath : '/catalog'");
  });
});
