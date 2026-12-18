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

const pages = [
  {
    id: 'milledProducts' as const,
    title: 'Flour, semolina, groats and flakes from Georgia | AgroBridge',
    description:
      'Explore flour, meal, groats, semolina, and flakes from Georgian producers, including wheat flour, cornmeal, buckwheat groats, and oat flakes. Review published listings or post a purchase request on AgroBridge.',
    heading: 'Flour, semolina, groats and flakes from Georgia',
    component: 'MilledProductsCategoryPage',
    file: 'components/MilledProductsCategoryPage.tsx',
    namespace: 'milledProductCategory',
  },
  {
    id: 'preserves' as const,
    title: 'Preserves, pickles and canned goods from Georgia | AgroBridge',
    description:
      'Explore jams and fruit preserves, compotes, pickles, marinated vegetables, and canned fruit and vegetables from Georgian producers, including tkemali and jonjoli where a seller lists them. Review published listings or post a purchase request on AgroBridge.',
    heading: 'Preserves, pickles and canned goods from Georgia',
    component: 'PreservesCategoryPage',
    file: 'components/PreservesCategoryPage.tsx',
    namespace: 'preservesCategory',
  },
  {
    id: 'vegetableOils' as const,
    title: 'Edible vegetable oils from Georgian suppliers | AgroBridge',
    description:
      'Explore edible sunflower, olive, walnut, flaxseed, and pumpkin seed oil from Georgian suppliers. Review published listings or post a purchase request on AgroBridge.',
    heading: 'Edible vegetable oils from Georgian suppliers',
    component: 'VegetableOilsCategoryPage',
    file: 'components/VegetableOilsCategoryPage.tsx',
    namespace: 'vegetableOilsCategory',
  },
];

describe('flour, preserves and vegetable oil category landing pages', () => {
  const messages = JSON.parse(readFileSync(join(__dirname, '../../../web/messages/en.json'), 'utf8'));
  const route = readWeb('app/[locale]/categories/[category]/page.tsx');
  const urls = buildPublicSitemapEntries().map((entry) => entry.url);

  it.each(pages)('uses a distinct English title for $id', (page) => {
    const copy = categoryLandingCopy('en', page.id);
    expect(copy.title).toBe(page.title);
    expect(copy.description).toBe(page.description);
    expect(messages[page.namespace].title).toBe(page.heading);
    for (const other of pages) {
      if (other.id === page.id) continue;
      expect(categoryLandingCopy('en', other.id).title).not.toBe(copy.title);
    }
    expect(categoryLandingCopy('en', 'fruits').title).not.toBe(copy.title);
    expect(categoryLandingCopy('en', 'grains').title).not.toBe(copy.title);
    expect(categoryLandingCopy('en', 'driedFruit').title).not.toBe(copy.title);
  });

  it.each(pages)('keeps $id SEO titles distinct across locales', (page) => {
    const english = categoryLandingCopy('en', page.id).title;
    for (const locale of LOCALES) {
      const copy = categoryLandingCopy(locale, page.id);
      expect(copy.title).toContain('AgroBridge');
      expect(copy.description.length).toBeGreaterThan(40);
      if (locale !== 'en') expect(copy.title).not.toBe(english);
    }
  });

  it.each(pages)('keeps /$id indexable with canonical coverage and sitemap membership', (page) => {
    expect(isPublicIndexableSuffix(`/categories/${page.id}`)).toBe(true);
    expect(urls).toContain(localizedPublicUrl('en', `/categories/${page.id}`));
    expect(urls).toContain(localizedPublicUrl('ka', `/categories/${page.id}`));
  });

  it('keeps canonical and hreflang on the locale layout', () => {
    expect(readWeb('lib/seo-html-metadata.ts')).toContain('alternates');
    expect(route).not.toContain('alternates:');
  });

  it.each(pages)('locks $id filters and leaves earlier marketplace pages unchanged', (page) => {
    const source = readWeb(page.file);
    expect(route).toContain(`if (category === '${page.id}')`);
    expect(route).toContain(`<${page.component}`);
    expect(source).toContain(`lockedCategory="${page.id}"`);
    expect(source).toContain(`resultsPath="/categories/${page.id}"`);
    expect(source).toContain('<CatalogProductCard');
    expect(source).toContain('href="/requests/new"');
    expect(source).toContain("user && canTrade(user.role) ? '/dashboard/products/new' : '/register'");
    expect(source).toContain('loadError ? <p className="form-error">');
    expect(source).toContain('!loadError && products.length === 0');
  });

  it('leaves tea, dried fruit, grains and the generic catalog in place', () => {
    expect(route).toContain("if (category === 'tea')");
    expect(route).toContain("if (category === 'driedFruit')");
    expect(route).toContain("if (category === 'grains')");
    expect(readWeb('components/TeaCategoryPage.tsx')).toContain('lockedCategory="tea"');
    expect(readWeb('components/DriedFruitCategoryPage.tsx')).toContain('lockedCategory="driedFruit"');
    expect(readWeb('components/GrainsCategoryPage.tsx')).toContain('lockedCategory="grains"');
    expect(readWeb('app/[locale]/catalog/page.tsx')).not.toContain('lockedCategory');
  });
});
