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
    id: 'fertilizers' as const,
    title: 'Compost, NPK fertilizers and plant nutrition | AgroBridge',
    description:
      'Fertilizers and plant nutrition from suppliers, including compost, manure, mineral fertilizers, NPK fertilizers, urea, micronutrients, biostimulants, and humates. Review published offers or post a purchase request.',
    heading: 'Compost, mineral fertilizers and plant nutrition',
    component: 'FertilizersCategoryPage',
    file: 'components/FertilizersCategoryPage.tsx',
    namespace: 'fertilizersCategory',
  },
  {
    id: 'seeds' as const,
    title: 'Seeds, saplings and planting material | AgroBridge',
    description:
      'Seed and planting material for cultivation, including crop seed, seed potatoes, seedlings, saplings, and bulbs. Review published offers or post a purchase request.',
    heading: 'Seeds, seedlings and planting material',
    component: 'SeedsCategoryPage',
    file: 'components/SeedsCategoryPage.tsx',
    namespace: 'seedsCategory',
  },
  {
    id: 'growingSubstrates' as const,
    title: 'Peat, coco coir and potting mixes | AgroBridge',
    description:
      'Growing substrates from suppliers, including peat, coco coir, agroperlite, vermiculite, mineral wool, and potting mixes. Review published offers or post a purchase request.',
    heading: 'Peat, coco coir and potting mixes',
    component: 'GrowingSubstratesCategoryPage',
    file: 'components/GrowingSubstratesCategoryPage.tsx',
    namespace: 'growingSubstratesCategory',
  },
  {
    id: 'animalFeed' as const,
    title: 'Compound feed, hay and feed additives | AgroBridge',
    description:
      'Feed for farm animals and poultry, including compound feed, feed grain and grain mixes, hay, bran, premixes, and mineral additives. Review published offers or post a purchase request.',
    heading: 'Compound feed, hay and feed additives',
    component: 'AnimalFeedCategoryPage',
    file: 'components/AnimalFeedCategoryPage.tsx',
    namespace: 'animalFeedCategory',
  },
  {
    id: 'packaging' as const,
    title: 'Boxes, crates, jars and pallets | AgroBridge',
    description:
      'Packaging for farm and food products, including boxes, crates, bags, jars, bottles, film, and pallets. Review published offers or post a purchase request.',
    heading: 'Boxes, crates, bags and pallets',
    component: 'PackagingCategoryPage',
    file: 'components/PackagingCategoryPage.tsx',
    namespace: 'packagingCategory',
  },
  {
    id: 'agriculturalSupplies' as const,
    title: 'Mulch film, shade nets and plant supports | AgroBridge',
    description:
      'Growing consumables, including mulch film, greenhouse film sold separately, agrotextiles, hail and shade nets, twine, clips, and stakes. Review published offers or post a purchase request.',
    heading: 'Mulch film, nets and growing consumables',
    component: 'AgriculturalSuppliesCategoryPage',
    file: 'components/AgriculturalSuppliesCategoryPage.tsx',
    namespace: 'agriculturalSuppliesCategory',
  },
  {
    id: 'irrigation' as const,
    title: 'Drip tape, sprinklers and irrigation pumps | AgroBridge',
    description:
      'Irrigation equipment, including drip systems, sprinklers, pumps, filters, pipes, hoses, and controllers. Review published offers or post a purchase request.',
    heading: 'Drip irrigation, sprinklers and pumps',
    component: 'IrrigationCategoryPage',
    file: 'components/IrrigationCategoryPage.tsx',
    namespace: 'irrigationCategory',
  },
  {
    id: 'greenhouses' as const,
    title: 'Greenhouse structures and climate equipment | AgroBridge',
    description:
      'Greenhouse structures and climate equipment, including tunnels, frames, ventilation, heating, cooling, and grow lights. Review published offers or post a purchase request.',
    heading: 'Greenhouse structures and climate equipment',
    component: 'GreenhousesCategoryPage',
    file: 'components/GreenhousesCategoryPage.tsx',
    namespace: 'greenhousesCategory',
  },
  {
    id: 'agriculturalMachinery' as const,
    title: 'Tractors, implements and harvesters | AgroBridge',
    description:
      'Agricultural machinery, including tractors, tillage tools, seeders, sprayers, harvesters, and orchard or vineyard machines. Review published offers or post a purchase request.',
    heading: 'Tractors, implements and harvesters',
    component: 'AgriculturalMachineryCategoryPage',
    file: 'components/AgriculturalMachineryCategoryPage.tsx',
    namespace: 'agriculturalMachineryCategory',
  },
  {
    id: 'gardenTools' as const,
    title: 'Pruning tools, shovels and hand sprayers | AgroBridge',
    description:
      'Garden tools for plant care, including pruning shears, loppers, saws, shovels, rakes, shredders, and hand sprayers. Review published offers or post a purchase request.',
    heading: 'Pruning tools, shovels and hand sprayers',
    component: 'GardenToolsCategoryPage',
    file: 'components/GardenToolsCategoryPage.tsx',
    namespace: 'gardenToolsCategory',
  },
  {
    id: 'processingEquipment' as const,
    title: 'Presses, dryers and packing machines | AgroBridge',
    description:
      'Processing equipment for farm products, including sorting, washing, pressing, drying, filling, and packing machines. Review published offers or post a purchase request.',
    heading: 'Presses, dryers and packing machines',
    component: 'ProcessingEquipmentCategoryPage',
    file: 'components/ProcessingEquipmentCategoryPage.tsx',
    namespace: 'processingEquipmentCategory',
  },
  {
    id: 'storageEquipment' as const,
    title: 'Cold rooms, silos and storage ventilation | AgroBridge',
    description:
      'Storage equipment for crops and food, including cold rooms, refrigeration, grain storage systems, silos, and humidity control. Review published offers or post a purchase request.',
    heading: 'Cold rooms, silos and storage ventilation',
    component: 'StorageEquipmentCategoryPage',
    file: 'components/StorageEquipmentCategoryPage.tsx',
    namespace: 'storageEquipmentCategory',
  },
  {
    id: 'beekeepingEquipment' as const,
    title: 'Hives, extractors and apiary tools | AgroBridge',
    description:
      'Beekeeping equipment, including hives, frames, wax foundation sheets, honey extractors, smokers, protective clothing, and packing equipment. Review published offers or post a purchase request.',
    heading: 'Hives, extractors and apiary tools',
    component: 'BeekeepingEquipmentCategoryPage',
    file: 'components/BeekeepingEquipmentCategoryPage.tsx',
    namespace: 'beekeepingEquipmentCategory',
  },
];

describe('supply category landing pages', () => {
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
    expect(categoryLandingCopy('en', 'spirits').title).not.toBe(copy.title);
    expect(categoryLandingCopy('en', 'honey').title).not.toBe(copy.title);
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
    for (const locale of LOCALES) {
      expect(urls).toContain(localizedPublicUrl(locale, `/categories/${page.id}`));
    }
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

  it('leaves wine, tea, spirits and the generic catalog in place', () => {
    expect(route).toContain("if (category === 'wine')");
    expect(route).toContain("if (category === 'tea')");
    expect(route).toContain("if (category === 'spirits')");
    expect(readWeb('components/WineCategoryPage.tsx')).toContain('lockedCategory="wine"');
    expect(readWeb('components/TeaCategoryPage.tsx')).toContain('lockedCategory="tea"');
    expect(readWeb('components/SpiritsCategoryPage.tsx')).toContain('lockedCategory="spirits"');
    expect(readWeb('app/[locale]/catalog/page.tsx')).not.toContain('lockedCategory');
  });
});
