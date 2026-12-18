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
    id: 'mineralWater' as const,
    title: 'Bottled sparkling and still mineral water | AgroBridge',
    description:
      'Mineral water from producers and suppliers, including sparkling and still water in bottles, boxes, and other commercial packs. Review published offers or post a purchase request.',
    heading: 'Sparkling and still mineral water',
    component: 'MineralWaterCategoryPage',
    file: 'components/MineralWaterCategoryPage.tsx',
    namespace: 'mineralWaterCategory',
  },
  {
    id: 'medicinalPlants' as const,
    title: 'Chamomile, rosehip, lavender and linden | AgroBridge',
    description:
      'Medicinal and aromatic plants offered as raw botanical material, including chamomile, rose hips, lavender, and linden flowers. Review published offers or post a purchase request.',
    heading: 'Chamomile, rosehip, lavender and aromatic plants',
    component: 'MedicinalPlantsCategoryPage',
    file: 'components/MedicinalPlantsCategoryPage.tsx',
    namespace: 'medicinalPlantsCategory',
  },
  {
    id: 'essentialOils' as const,
    title: 'Lavender, rose and mint essential oils | AgroBridge',
    description:
      'Essential oils and hydrolats from producers and suppliers, including lavender, rose, and mint oils and floral waters. Review published offers or post a purchase request.',
    heading: 'Essential oils and hydrolats',
    component: 'EssentialOilsCategoryPage',
    file: 'components/EssentialOilsCategoryPage.tsx',
    namespace: 'essentialOilsCategory',
  },
  {
    id: 'flowers' as const,
    title: 'Cut flowers, potted flowers and ornamental plants | AgroBridge',
    description:
      'Flowers and ornamental plants from growers and suppliers, including cut flowers, potted flowers, and plants for gardens and landscaping. Review published offers or post a purchase request.',
    heading: 'Cut flowers and ornamental plants',
    component: 'FlowersCategoryPage',
    file: 'components/FlowersCategoryPage.tsx',
    namespace: 'flowersCategory',
  },
  {
    id: 'oilseeds' as const,
    title: 'Sunflower seed, rapeseed and other oilseeds | AgroBridge',
    description:
      'Oil-bearing crops and seeds offered as raw agricultural lots, including sunflower seed, rapeseed, flaxseed, soybeans, and sesame. Review published offers or post a purchase request.',
    heading: 'Sunflower, rapeseed and other oilseeds',
    component: 'OilseedsCategoryPage',
    file: 'components/OilseedsCategoryPage.tsx',
    namespace: 'oilseedsCategory',
  },
  {
    id: 'spirits' as const,
    title: 'Chacha, brandy and fruit distillates | AgroBridge',
    description:
      'Spirits and distillates from producers and suppliers, including chacha, grape distillates, fruit and berry distillates, brandy, and liqueurs. Review published offers or post a purchase request.',
    heading: 'Chacha, brandy and fruit distillates',
    component: 'SpiritsCategoryPage',
    file: 'components/SpiritsCategoryPage.tsx',
    namespace: 'spiritsCategory',
  },
];

describe('specialty category landing pages', () => {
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
    expect(categoryLandingCopy('en', 'wine').title).not.toBe(copy.title);
    expect(categoryLandingCopy('en', 'juices').title).not.toBe(copy.title);
    expect(categoryLandingCopy('en', 'vegetableOils').title).not.toBe(copy.title);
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

  it('leaves wine, tea, juices and the generic catalog in place', () => {
    expect(route).toContain("if (category === 'wine')");
    expect(route).toContain("if (category === 'tea')");
    expect(route).toContain("if (category === 'juices')");
    expect(readWeb('components/WineCategoryPage.tsx')).toContain('lockedCategory="wine"');
    expect(readWeb('components/TeaCategoryPage.tsx')).toContain('lockedCategory="tea"');
    expect(readWeb('components/JuicesCategoryPage.tsx')).toContain('lockedCategory="juices"');
    expect(readWeb('app/[locale]/catalog/page.tsx')).not.toContain('lockedCategory');
  });
});
