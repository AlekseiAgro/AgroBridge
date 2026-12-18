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
    id: 'driedFruit' as const,
    title: 'Dried fruits and berries from Georgia | AgroBridge',
    description:
      'Explore dried fruits and dried berries from Georgian producers, including dried persimmons, apricots, prunes, raisins, apples, and figs. Review published listings or post a purchase request on AgroBridge.',
    heading: 'Dried fruits and berries from Georgia',
    component: 'DriedFruitCategoryPage',
    file: 'components/DriedFruitCategoryPage.tsx',
  },
  {
    id: 'spices' as const,
    title: 'Culinary herbs and spices from Georgia | AgroBridge',
    description:
      'Explore culinary herbs and spices from Georgian producers, including fresh and dried herbs, seasonings, and spice blends. Review published listings or post a purchase request on AgroBridge.',
    heading: 'Culinary herbs and spices from Georgia',
    component: 'SpicesCategoryPage',
    file: 'components/SpicesCategoryPage.tsx',
  },
  {
    id: 'tea' as const,
    title: 'Tea from Georgia | AgroBridge',
    description:
      'Explore finished tea from Georgian producers, including black, green, white, and herbal tea blends. Review published listings or post a purchase request on AgroBridge.',
    heading: 'Tea from Georgia',
    component: 'TeaCategoryPage',
    file: 'components/TeaCategoryPage.tsx',
  },
];

describe('dried fruit, spices and tea category landing pages', () => {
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
    expect(categoryLandingCopy('en', 'fruits').title).not.toBe(copy.title);
    expect(categoryLandingCopy('en', 'berries').title).not.toBe(copy.title);
    expect(categoryLandingCopy('en', 'dairy').title).not.toBe(copy.title);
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

  it('leaves dairy, eggs, grains and the generic catalog in place', () => {
    expect(route).toContain("if (category === 'dairy')");
    expect(route).toContain("if (category === 'eggs')");
    expect(route).toContain("if (category === 'grains')");
    expect(readWeb('components/DairyCategoryPage.tsx')).toContain('lockedCategory="dairy"');
    expect(readWeb('components/EggsCategoryPage.tsx')).toContain('lockedCategory="eggs"');
    expect(readWeb('components/GrainsCategoryPage.tsx')).toContain('lockedCategory="grains"');
    expect(readWeb('app/[locale]/catalog/page.tsx')).not.toContain('lockedCategory');
  });
});
