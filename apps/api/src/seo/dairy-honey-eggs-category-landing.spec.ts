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
    id: 'dairy' as const,
    title: 'Dairy products from Georgia | AgroBridge',
    description:
      'Explore dairy products from Georgian producers, including milk, cheese, yogurt, butter, and cream. Review published listings or post a purchase request on AgroBridge.',
    heading: 'Dairy products from Georgia',
    component: 'DairyCategoryPage',
    file: 'components/DairyCategoryPage.tsx',
  },
  {
    id: 'honey' as const,
    title: 'Honey and bee products from Georgia | AgroBridge',
    description:
      'Explore honey and bee products from Georgian producers, including honey, honeycomb, beeswax, propolis, and pollen. Review published listings or post a purchase request on AgroBridge.',
    heading: 'Honey and bee products from Georgia',
    component: 'HoneyCategoryPage',
    file: 'components/HoneyCategoryPage.tsx',
  },
  {
    id: 'eggs' as const,
    title: 'Eggs for food from Georgia | AgroBridge',
    description:
      'Explore eggs for food from Georgian producers, including chicken, quail, and duck eggs. Review published listings or post a purchase request on AgroBridge.',
    heading: 'Eggs for food from Georgia',
    component: 'EggsCategoryPage',
    file: 'components/EggsCategoryPage.tsx',
  },
];

describe('dairy, honey and eggs category landing pages', () => {
  const messages = JSON.parse(readFileSync(join(__dirname, '../../../web/messages/en.json'), 'utf8'));
  const route = readWeb('app/[locale]/categories/[category]/page.tsx');
  const urls = buildPublicSitemapEntries().map((entry) => entry.url);

  it.each(pages)('uses a distinct English title for $id', (page) => {
    const copy = categoryLandingCopy('en', page.id);
    expect(copy.title).toBe(page.title);
    expect(copy.description).toBe(page.description);
    expect(messages[`${page.id}Category`].title).toBe(page.heading);
    for (const other of pages) {
      if (other.id === page.id) continue;
      expect(categoryLandingCopy('en', other.id).title).not.toBe(copy.title);
    }
    expect(categoryLandingCopy('en', 'grains').title).not.toBe(copy.title);
    expect(categoryLandingCopy('en', 'legumes').title).not.toBe(copy.title);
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

  it('leaves grains, legumes, berries and the generic catalog in place', () => {
    expect(route).toContain("if (category === 'grains')");
    expect(route).toContain("if (category === 'legumes')");
    expect(route).toContain("if (category === 'berries')");
    expect(readWeb('components/GrainsCategoryPage.tsx')).toContain('lockedCategory="grains"');
    expect(readWeb('components/LegumesCategoryPage.tsx')).toContain('lockedCategory="legumes"');
    expect(readWeb('components/BerriesCategoryPage.tsx')).toContain('lockedCategory="berries"');
    expect(readWeb('app/[locale]/catalog/page.tsx')).not.toContain('lockedCategory');
  });
});
