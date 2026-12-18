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
    id: 'wine' as const,
    title: 'Red, white, sparkling and qvevri wine | AgroBridge',
    description:
      'Explore red, white, rosé, sparkling, and qvevri wine offered by producers and suppliers, including bottled and bulk supply where a seller lists it. Review published listings or post a purchase request on AgroBridge.',
    heading: 'Wine, qvevri wine and sparkling wine',
    component: 'WineCategoryPage',
    file: 'components/WineCategoryPage.tsx',
    namespace: 'wineCategory',
  },
  {
    id: 'traditionalSweets' as const,
    title: 'Churchkhela, tklapi and gozinaki | AgroBridge',
    description:
      'Explore churchkhela, tklapi, gozinaki, and other traditional sweets offered by producers and suppliers. Review published listings or post a purchase request on AgroBridge.',
    heading: 'Churchkhela, tklapi, gozinaki and traditional sweets',
    component: 'TraditionalSweetsCategoryPage',
    file: 'components/TraditionalSweetsCategoryPage.tsx',
    namespace: 'traditionalSweetsCategory',
  },
  {
    id: 'juices' as const,
    title: 'Fruit juices, nectars and soft drinks | AgroBridge',
    description:
      'Explore fruit, berry, and vegetable juices, nectars, soft drinks, syrups, and concentrates offered by producers and suppliers. Review published listings or post a purchase request on AgroBridge.',
    heading: 'Fruit and vegetable juices, nectars and soft drinks',
    component: 'JuicesCategoryPage',
    file: 'components/JuicesCategoryPage.tsx',
    namespace: 'juicesCategory',
  },
];

describe('wine, traditional sweets and juices category landing pages', () => {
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
    expect(categoryLandingCopy('en', 'spirits').title).not.toBe(copy.title);
    expect(categoryLandingCopy('en', 'mineralWater').title).not.toBe(copy.title);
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

  it('leaves tea, vegetable oils, preserves and the generic catalog in place', () => {
    expect(route).toContain("if (category === 'tea')");
    expect(route).toContain("if (category === 'vegetableOils')");
    expect(route).toContain("if (category === 'preserves')");
    expect(readWeb('components/TeaCategoryPage.tsx')).toContain('lockedCategory="tea"');
    expect(readWeb('components/VegetableOilsCategoryPage.tsx')).toContain('lockedCategory="vegetableOils"');
    expect(readWeb('components/PreservesCategoryPage.tsx')).toContain('lockedCategory="preserves"');
    expect(readWeb('app/[locale]/catalog/page.tsx')).not.toContain('lockedCategory');
  });
});
