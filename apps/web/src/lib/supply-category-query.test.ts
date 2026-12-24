import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  categorySeasonality,
  harvestStatusesForCategory,
  isHarvestStatusAllowedForCategory,
} from '@agrobridge/shared';
import { agriculturalMachineryCategoryQuery } from './agricultural-machinery-category-query.ts';
import { agriculturalSuppliesCategoryQuery } from './agricultural-supply-category-query.ts';
import { animalFeedCategoryQuery } from './animal-feed-category-query.ts';
import { beekeepingEquipmentCategoryQuery } from './beekeeping-equipment-category-query.ts';
import { fertilizersCategoryQuery } from './fertilizer-category-query.ts';
import { gardenToolsCategoryQuery } from './garden-tool-category-query.ts';
import { greenhousesCategoryQuery } from './greenhouse-category-query.ts';
import { growingSubstratesCategoryQuery } from './growing-substrate-category-query.ts';
import { irrigationCategoryQuery } from './irrigation-category-query.ts';
import { packagingCategoryQuery } from './packaging-category-query.ts';
import { processingEquipmentCategoryQuery } from './processing-equipment-category-query.ts';
import { seedsCategoryQuery } from './seed-category-query.ts';
import { storageEquipmentCategoryQuery } from './storage-equipment-category-query.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const locales = ['en', 'ka', 'ru', 'de', 'fr', 'it', 'es'] as const;

function read(path: string) {
  return readFileSync(join(root, path), 'utf8');
}

const pages = [
  {
    id: 'fertilizers',
    query: fertilizersCategoryQuery,
    sample: 'compost',
    planting: false,
    component: 'components/FertilizersCategoryPage.tsx',
    componentName: 'FertilizersCategoryPage',
    namespace: 'fertilizersCategory',
    title: 'Compost, mineral fertilizers and plant nutrition',
  },
  {
    id: 'seeds',
    query: seedsCategoryQuery,
    sample: 'tomato seed',
    planting: true,
    component: 'components/SeedsCategoryPage.tsx',
    componentName: 'SeedsCategoryPage',
    namespace: 'seedsCategory',
    title: 'Seeds, seedlings and planting material',
  },
  {
    id: 'growingSubstrates',
    query: growingSubstratesCategoryQuery,
    sample: 'peat',
    planting: false,
    component: 'components/GrowingSubstratesCategoryPage.tsx',
    componentName: 'GrowingSubstratesCategoryPage',
    namespace: 'growingSubstratesCategory',
    title: 'Peat, coco coir and potting mixes',
  },
  {
    id: 'animalFeed',
    query: animalFeedCategoryQuery,
    sample: 'hay',
    planting: false,
    component: 'components/AnimalFeedCategoryPage.tsx',
    componentName: 'AnimalFeedCategoryPage',
    namespace: 'animalFeedCategory',
    title: 'Compound feed, hay and feed additives',
  },
  {
    id: 'packaging',
    query: packagingCategoryQuery,
    sample: 'crates',
    planting: false,
    component: 'components/PackagingCategoryPage.tsx',
    componentName: 'PackagingCategoryPage',
    namespace: 'packagingCategory',
    title: 'Boxes, crates, bags and pallets',
  },
  {
    id: 'agriculturalSupplies',
    query: agriculturalSuppliesCategoryQuery,
    sample: 'mulch film',
    planting: false,
    component: 'components/AgriculturalSuppliesCategoryPage.tsx',
    componentName: 'AgriculturalSuppliesCategoryPage',
    namespace: 'agriculturalSuppliesCategory',
    title: 'Mulch film, nets and growing consumables',
  },
  {
    id: 'irrigation',
    query: irrigationCategoryQuery,
    sample: 'drip tape',
    planting: false,
    component: 'components/IrrigationCategoryPage.tsx',
    componentName: 'IrrigationCategoryPage',
    namespace: 'irrigationCategory',
    title: 'Drip irrigation, sprinklers and pumps',
  },
  {
    id: 'greenhouses',
    query: greenhousesCategoryQuery,
    sample: 'tunnel',
    planting: false,
    component: 'components/GreenhousesCategoryPage.tsx',
    componentName: 'GreenhousesCategoryPage',
    namespace: 'greenhousesCategory',
    title: 'Greenhouse structures and climate equipment',
  },
  {
    id: 'agriculturalMachinery',
    query: agriculturalMachineryCategoryQuery,
    sample: 'tractor',
    planting: false,
    component: 'components/AgriculturalMachineryCategoryPage.tsx',
    componentName: 'AgriculturalMachineryCategoryPage',
    namespace: 'agriculturalMachineryCategory',
    title: 'Tractors, implements and harvesters',
  },
  {
    id: 'gardenTools',
    query: gardenToolsCategoryQuery,
    sample: 'pruner',
    planting: false,
    component: 'components/GardenToolsCategoryPage.tsx',
    componentName: 'GardenToolsCategoryPage',
    namespace: 'gardenToolsCategory',
    title: 'Pruning tools, shovels and hand sprayers',
  },
  {
    id: 'processingEquipment',
    query: processingEquipmentCategoryQuery,
    sample: 'press',
    planting: false,
    component: 'components/ProcessingEquipmentCategoryPage.tsx',
    componentName: 'ProcessingEquipmentCategoryPage',
    namespace: 'processingEquipmentCategory',
    title: 'Presses, dryers and packing machines',
  },
  {
    id: 'storageEquipment',
    query: storageEquipmentCategoryQuery,
    sample: 'silo',
    planting: false,
    component: 'components/StorageEquipmentCategoryPage.tsx',
    componentName: 'StorageEquipmentCategoryPage',
    namespace: 'storageEquipmentCategory',
    title: 'Cold rooms, silos and storage ventilation',
  },
  {
    id: 'beekeepingEquipment',
    query: beekeepingEquipmentCategoryQuery,
    sample: 'hive',
    planting: false,
    component: 'components/BeekeepingEquipmentCategoryPage.tsx',
    componentName: 'BeekeepingEquipmentCategoryPage',
    namespace: 'beekeepingEquipmentCategory',
    title: 'Hives, extractors and apiary tools',
  },
] as const;

describe('supply category queries', () => {
  for (const page of pages) {
    it(`keeps ${page.id} locked and drops unsupported values`, () => {
      const query = page.query({
        q: `  ${page.sample.repeat(40)}  `,
        region: 'not-a-region',
        harvestStatus: 'growing',
        preorder: 'yes',
        inSeason: '1',
        category: 'fruits',
      });
      assert.equal(query.q.length, 120);
      assert.equal(query.region, '');
      assert.equal(query.harvestStatus, '');
      assert.equal(query.preorder, false);
      assert.equal(query.inSeason, false);
      assert.equal(query.pageQuery.includes('category='), false);
      assert.match(query.apiQuery, new RegExp(`(?:^|&)category=${page.id}(?:&|$)`));
      assert.equal(query.apiQuery.includes('category=fruits'), false);
      assert.equal(isHarvestStatusAllowedForCategory('growing', page.id), false);
      assert.equal(harvestStatusesForCategory(page.id).includes('growing'), false);
      assert.equal(categorySeasonality(page.id), page.planting ? 'planting' : 'none');
    });

    it(`keeps a ${page.id} search and does not leak another category`, () => {
      const kept = page.query({
        q: `  ${page.sample}  `,
        region: 'kakheti',
        harvestStatus: 'available',
        preorder: 'true',
        inSeason: 'true',
        category: ['nuts'],
      });
      assert.equal(kept.q, page.sample);
      assert.equal(kept.harvestStatus, 'available');
      assert.equal(kept.inSeason, page.planting);
      assert.equal(
        kept.pageQuery,
        page.planting
          ? `q=${encodeURIComponent(page.sample).replace(/%20/g, '+')}&region=kakheti&harvestStatus=available&preorder=true&inSeason=true`
          : `q=${encodeURIComponent(page.sample).replace(/%20/g, '+')}&region=kakheti&harvestStatus=available&preorder=true`,
      );
      assert.equal(kept.pageQuery.includes('category='), false);
      assert.match(kept.apiQuery, new RegExp(`(?:^|&)category=${page.id}(?:&|$)`));
      assert.equal(kept.apiQuery.includes('category=nuts'), false);
      const empty = page.query({ q: '   ', region: '', harvestStatus: '', preorder: '', inSeason: '' });
      assert.equal(empty.hasFilters, false);
      assert.equal(empty.pageQuery, '');
      assert.equal(empty.apiQuery, `category=${page.id}`);
    });
  }

  it('does not let a neighboring category search rewrite the locked query', () => {
    const fertilizer = fertilizersCategoryQuery({ q: 'seeds', category: 'seeds' });
    const seeds = seedsCategoryQuery({ q: 'wheat', category: 'grains' });
    const feed = animalFeedCategoryQuery({ q: 'wheat', category: 'grains' });
    const greenhouse = greenhousesCategoryQuery({ q: 'film', category: 'agriculturalSupplies' });
    const tools = gardenToolsCategoryQuery({ q: 'tractor', category: 'agriculturalMachinery' });
    const bees = beekeepingEquipmentCategoryQuery({ q: 'honey', category: 'honey' });
    assert.equal(fertilizer.apiQuery, 'q=seeds&category=fertilizers');
    assert.equal(seeds.apiQuery, 'q=wheat&category=seeds');
    assert.equal(feed.apiQuery, 'q=wheat&category=animalFeed');
    assert.equal(greenhouse.apiQuery, 'q=film&category=greenhouses');
    assert.equal(tools.apiQuery, 'q=tractor&category=gardenTools');
    assert.equal(bees.apiQuery, 'q=honey&category=beekeepingEquipment');
  });

  it('keeps the planting-season filter only for seeds', () => {
    const seeds = seedsCategoryQuery({ inSeason: 'true' });
    const fertilizer = fertilizersCategoryQuery({ inSeason: 'true' });
    assert.equal(seeds.inSeason, true);
    assert.equal(seeds.pageQuery, 'inSeason=true');
    assert.equal(fertilizer.inSeason, false);
    assert.equal(fertilizer.pageQuery, '');
    assert.equal(fertilizer.apiQuery, 'category=fertilizers');
  });
});

describe('supply category pages', () => {
  it('adds the thirteen pages without changing earlier marketplace pages or the generic catalog', () => {
    const route = read('app/[locale]/categories/[category]/page.tsx');
    for (const page of pages) {
      const source = read(page.component);
      assert.match(route, new RegExp(`if \\(category === '${page.id}'\\)`));
      assert.match(route, new RegExp(`<${page.componentName} `));
      assert.match(source, /<CatalogProductCard /);
      assert.match(source, new RegExp(`lockedCategory="${page.id}"`));
      assert.match(source, new RegExp(`resultsPath="/categories/${page.id}"`));
      assert.match(source, new RegExp(`<CategoryMediaImage category="${page.id}"`));
      assert.match(source, /href="\/requests\/new"/);
      assert.match(source, /\/dashboard\/products\/new/);
      assert.match(source, /\/register/);
      assert.match(source, /canTrade/);
      assert.match(source, /loadError \? <p className="form-error">/);
      assert.match(source, /!loadError && products\.length === 0/);
      assert.match(source, /resetFilters/);
      assert.equal(source.includes(`<h1>${page.title}</h1>`), false);
      assert.match(source, /<h1>\{t\('title'\)\}<\/h1>/);
      assert.equal(source.includes('certified'), false);
    }
    for (const id of [
      'fruits',
      'nuts',
      'vegetables',
      'mushrooms',
      'berries',
      'grains',
      'legumes',
      'dairy',
      'honey',
      'eggs',
      'driedFruit',
      'spices',
      'tea',
      'milledProducts',
      'preserves',
      'vegetableOils',
      'wine',
      'traditionalSweets',
      'juices',
      'mineralWater',
      'medicinalPlants',
      'essentialOils',
      'flowers',
      'oilseeds',
      'spirits',
    ]) {
      assert.match(route, new RegExp(`if \\(category === '${id}'\\)`));
    }
    assert.match(route, /`\/catalog\?category=\$\{category\}`/);
    assert.match(route, /notFound\(\)/);
    assert.match(read('components/WineCategoryPage.tsx'), /lockedCategory="wine"/);
    assert.match(read('components/TeaCategoryPage.tsx'), /lockedCategory="tea"/);
    assert.match(read('components/SpiritsCategoryPage.tsx'), /lockedCategory="spirits"/);
    assert.equal(read('app/[locale]/catalog/page.tsx').includes('lockedCategory'), false);
    assert.match(read('components/CatalogFilters.tsx'), /lockedCategory \? resultsPath : '\/catalog'/);
    assert.match(read('components/CatalogFilters.tsx'), /filterInPlantingSeason/);
  });

  it('localizes the thirteen categories in every supported locale', () => {
    for (const page of pages) {
      const english = JSON.parse(read('../messages/en.json'))[page.namespace];
      assert.equal(english.title, page.title);
      assert.equal(Object.keys(english.assortment).length, 6);
      assert.equal(Object.keys(english.buyers).length, 6);
      assert.equal(Object.keys(english.producers).length, 8);
      for (const locale of locales) {
        const copy = JSON.parse(read(`../messages/${locale}.json`))[page.namespace];
        assert.equal(Object.keys(copy).sort().join(), Object.keys(english).sort().join());
        assert.equal(Object.keys(copy.assortment).length, 6);
        assert.equal(Object.keys(copy.buyers).length, 6);
        assert.equal(Object.keys(copy.producers).length, 8);
        assert.ok(copy.intro.trim().length > 40);
        assert.ok(copy.boundary.trim().length > 40);
        assert.ok(copy.requestBody.trim().length > 40);
        if (locale !== 'en') {
          assert.notEqual(copy.title, english.title);
          assert.notEqual(copy.emptyTitle, english.emptyTitle);
          assert.notEqual(copy.boundary, english.boundary);
        }
        const blob = JSON.stringify(copy).toLowerCase();
        assert.equal(/\bcertified\b/.test(blob), false);
        assert.equal(blob.includes('certification'), false);
        assert.equal(blob.includes('export volume'), false);
        assert.equal(blob.includes('tonnes'), false);
        assert.equal(blob.includes('tons'), false);
      }
    }

    const fertilizers = JSON.parse(read('../messages/en.json')).fertilizersCategory;
    assert.equal(fertilizers.assortment['1'], 'Organic fertilizers and compost');
    assert.match(fertilizers.boundary, /Pesticides and plant-protection products/);
    assert.match(fertilizers.boundary, /Seeds & Planting Material/);
    assert.match(fertilizers.boundary, /Growing Substrates & Components/);
    assert.match(fertilizers.intro, /does not state effectiveness, nutrient composition/);

    const seeds = JSON.parse(read('../messages/en.json')).seedsCategory;
    assert.equal(seeds.assortment['1'], 'Vegetable, fruit, and grain seed');
    assert.match(seeds.boundary, /Fruits, Vegetables, and Grains/);
    assert.match(seeds.boundary, /Oilseeds/);
    assert.match(seeds.boundary, /Flowers & Ornamental Plants/);
    assert.match(seeds.boundary, /Fertilizers & Plant Nutrition/);
    assert.match(seeds.emptyBody, /availability/);
    assert.equal(seeds.emptyBody.toLowerCase().includes('harvest'), false);
    assert.match(seeds.buyers['5'], /planting season/);
    assert.equal(seeds.intro.toLowerCase().includes('growing'), false);

    const substrates = JSON.parse(read('../messages/en.json')).growingSubstratesCategory;
    assert.match(substrates.boundary, /Fertilizers & Plant Nutrition/);
    assert.match(substrates.boundary, /Greenhouses & Greenhouse Equipment/);
    assert.match(substrates.intro, /does not state pH/);

    const feed = JSON.parse(read('../messages/en.json')).animalFeedCategory;
    assert.match(feed.boundary, /Live animals are not listed here/);
    assert.match(feed.boundary, /Grains/);
    assert.match(feed.boundary, /Agricultural Machinery & Equipment/);

    const packaging = JSON.parse(read('../messages/en.json')).packagingCategory;
    assert.match(packaging.boundary, /Agricultural Processing Equipment/);
    assert.match(packaging.boundary, /Agricultural Materials & Consumables/);

    const supplies = JSON.parse(read('../messages/en.json')).agriculturalSuppliesCategory;
    assert.match(supplies.boundary, /Greenhouses & Greenhouse Equipment/);
    assert.match(supplies.boundary, /Irrigation Systems/);

    const irrigation = JSON.parse(read('../messages/en.json')).irrigationCategory;
    assert.match(irrigation.boundary, /Agricultural Materials & Consumables/);
    assert.match(irrigation.intro, /does not state flow, pressure, coverage, or compatibility/);

    const greenhouses = JSON.parse(read('../messages/en.json')).greenhousesCategory;
    assert.match(greenhouses.boundary, /Agricultural Materials & Consumables/);
    assert.match(greenhouses.intro, /does not mean the seller installs/);

    const machinery = JSON.parse(read('../messages/en.json')).agriculturalMachineryCategory;
    assert.match(machinery.boundary, /Garden Tools & Equipment/);
    assert.match(machinery.intro, /does not mean the machine is new, used, serviced/);

    const tools = JSON.parse(read('../messages/en.json')).gardenToolsCategory;
    assert.match(tools.boundary, /Agricultural Machinery & Equipment/);
    assert.match(tools.boundary, /Irrigation Systems/);

    const processing = JSON.parse(read('../messages/en.json')).processingEquipmentCategory;
    assert.match(processing.boundary, /Agricultural Storage Equipment/);
    assert.match(processing.boundary, /Packaging & Containers/);

    const storage = JSON.parse(read('../messages/en.json')).storageEquipmentCategory;
    assert.match(storage.boundary, /Agricultural Processing Equipment/);
    assert.match(storage.boundary, /Packaging & Containers/);

    const bees = JSON.parse(read('../messages/en.json')).beekeepingEquipmentCategory;
    assert.match(bees.boundary, /Honey & Bee Products/);
    assert.match(bees.intro, /honey extractors/);

    for (const page of pages) {
      if (page.planting) continue;
      const copy = JSON.parse(read('../messages/en.json'))[page.namespace];
      assert.equal(copy.emptyBody.toLowerCase().includes('harvest'), false);
      assert.equal(copy.intro.toLowerCase().includes('harvest season'), false);
      assert.match(copy.emptyBody, /availability/);
    }
  });
});
