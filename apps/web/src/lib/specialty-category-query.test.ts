import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { essentialOilsCategoryQuery } from './essential-oil-category-query.ts';
import { flowersCategoryQuery } from './flower-category-query.ts';
import { medicinalPlantsCategoryQuery } from './medicinal-plant-category-query.ts';
import { mineralWaterCategoryQuery } from './mineral-water-category-query.ts';
import { oilseedsCategoryQuery } from './oilseed-category-query.ts';
import { spiritsCategoryQuery } from './spirit-category-query.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const locales = ['en', 'ka', 'ru', 'de', 'fr', 'it', 'es'] as const;

function read(path: string) {
  return readFileSync(join(root, path), 'utf8');
}

const pages = [
  {
    id: 'mineralWater',
    query: mineralWaterCategoryQuery,
    sample: 'sparkling',
    crop: false,
    component: 'components/MineralWaterCategoryPage.tsx',
    componentName: 'MineralWaterCategoryPage',
    namespace: 'mineralWaterCategory',
    title: 'Sparkling and still mineral water',
  },
  {
    id: 'medicinalPlants',
    query: medicinalPlantsCategoryQuery,
    sample: 'chamomile',
    crop: true,
    component: 'components/MedicinalPlantsCategoryPage.tsx',
    componentName: 'MedicinalPlantsCategoryPage',
    namespace: 'medicinalPlantsCategory',
    title: 'Chamomile, rosehip, lavender and aromatic plants',
  },
  {
    id: 'essentialOils',
    query: essentialOilsCategoryQuery,
    sample: 'lavender',
    crop: false,
    component: 'components/EssentialOilsCategoryPage.tsx',
    componentName: 'EssentialOilsCategoryPage',
    namespace: 'essentialOilsCategory',
    title: 'Essential oils and hydrolats',
  },
  {
    id: 'flowers',
    query: flowersCategoryQuery,
    sample: 'roses',
    crop: true,
    component: 'components/FlowersCategoryPage.tsx',
    componentName: 'FlowersCategoryPage',
    namespace: 'flowersCategory',
    title: 'Cut flowers and ornamental plants',
  },
  {
    id: 'oilseeds',
    query: oilseedsCategoryQuery,
    sample: 'sunflower',
    crop: true,
    component: 'components/OilseedsCategoryPage.tsx',
    componentName: 'OilseedsCategoryPage',
    namespace: 'oilseedsCategory',
    title: 'Sunflower, rapeseed and other oilseeds',
  },
  {
    id: 'spirits',
    query: spiritsCategoryQuery,
    sample: 'chacha',
    crop: false,
    component: 'components/SpiritsCategoryPage.tsx',
    componentName: 'SpiritsCategoryPage',
    namespace: 'spiritsCategory',
    title: 'Chacha, brandy and fruit distillates',
  },
] as const;

describe('specialty category queries', () => {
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
      assert.equal(query.harvestStatus, page.crop ? 'growing' : '');
      assert.equal(query.preorder, false);
      assert.equal(query.inSeason, false);
      assert.equal(query.pageQuery.includes('category='), false);
      assert.match(query.apiQuery, new RegExp(`(?:^|&)category=${page.id}(?:&|$)`));
      assert.equal(query.apiQuery.includes('category=fruits'), false);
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
      assert.equal(
        kept.pageQuery,
        `q=${page.sample}&region=kakheti&harvestStatus=available&preorder=true&inSeason=true`,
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
    const water = mineralWaterCategoryQuery({ q: 'juice', category: 'juices' });
    const oil = essentialOilsCategoryQuery({ q: 'sunflower oil', category: 'vegetableOils' });
    const plants = medicinalPlantsCategoryQuery({ q: 'tea', category: 'tea' });
    const flowers = flowersCategoryQuery({ q: 'seeds', category: 'seeds' });
    const seeds = oilseedsCategoryQuery({ q: 'wheat', category: 'grains' });
    const spirits = spiritsCategoryQuery({ q: 'wine', category: 'wine' });
    assert.equal(water.apiQuery, 'q=juice&category=mineralWater');
    assert.equal(oil.apiQuery, 'q=sunflower+oil&category=essentialOils');
    assert.equal(plants.apiQuery, 'q=tea&category=medicinalPlants');
    assert.equal(flowers.apiQuery, 'q=seeds&category=flowers');
    assert.equal(seeds.apiQuery, 'q=wheat&category=oilseeds');
    assert.equal(spirits.apiQuery, 'q=wine&category=spirits');
  });
});

describe('specialty category pages', () => {
  it('adds the six pages without changing earlier marketplace pages or the generic catalog', () => {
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
    ]) {
      assert.match(route, new RegExp(`if \\(category === '${id}'\\)`));
    }
    assert.match(route, /`\/catalog\?category=\$\{category\}`/);
    assert.match(route, /notFound\(\)/);
    assert.match(read('components/WineCategoryPage.tsx'), /lockedCategory="wine"/);
    assert.match(read('components/TeaCategoryPage.tsx'), /lockedCategory="tea"/);
    assert.match(read('components/JuicesCategoryPage.tsx'), /lockedCategory="juices"/);
    assert.equal(read('app/[locale]/catalog/page.tsx').includes('lockedCategory'), false);
    assert.match(read('components/CatalogFilters.tsx'), /lockedCategory \? resultsPath : '\/catalog'/);
  });

  it('localizes the six categories in every supported locale', () => {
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

    const water = JSON.parse(read('../messages/en.json')).mineralWaterCategory;
    assert.equal(water.assortment['1'], 'Sparkling mineral water');
    assert.match(water.boundary, /Juices & Beverages/);
    assert.match(water.boundary, /Wine/);
    assert.match(water.boundary, /Spirits & Distillates/);
    assert.match(water.intro, /does not state mineral composition, source, a medical property/);

    const plants = JSON.parse(read('../messages/en.json')).medicinalPlantsCategory;
    assert.equal(plants.assortment['1'], 'Chamomile');
    assert.match(plants.boundary, /Tea/);
    assert.match(plants.boundary, /Herbs & Spices/);
    assert.match(plants.boundary, /Essential Oils/);
    assert.match(plants.boundary, /Flowers & Ornamental Plants/);
    assert.match(plants.intro, /does not state a medical effect/);

    const oils = JSON.parse(read('../messages/en.json')).essentialOilsCategory;
    assert.equal(oils.assortment['1'], 'Lavender essential oil');
    assert.match(oils.boundary, /Vegetable Oils/);
    assert.match(oils.boundary, /Medicinal & Aromatic Plants/);
    assert.match(oils.boundary, /Tea/);
    assert.match(oils.intro, /not cooking oils/);

    const flowers = JSON.parse(read('../messages/en.json')).flowersCategory;
    assert.equal(flowers.assortment['1'], 'Cut flowers');
    assert.match(flowers.boundary, /Medicinal & Aromatic Plants/);
    assert.match(flowers.boundary, /Seeds & Planting Material/);
    assert.match(flowers.boundary, /Garden Tools & Equipment/);
    assert.match(flowers.intro, /does not mean the seller operates a greenhouse/);

    const seeds = JSON.parse(read('../messages/en.json')).oilseedsCategory;
    assert.equal(seeds.assortment['1'], 'Sunflower seed');
    assert.match(seeds.boundary, /Vegetable Oils/);
    assert.match(seeds.boundary, /Grains/);
    assert.match(seeds.boundary, /Seeds & Planting Material/);
    assert.match(seeds.boundary, /Nuts/);
    assert.match(seeds.intro, /does not state oil content/);

    const spirits = JSON.parse(read('../messages/en.json')).spiritsCategory;
    assert.equal(spirits.assortment['1'], 'Chacha');
    assert.match(spirits.boundary, /Wine/);
    assert.match(spirits.boundary, /Juices & Beverages/);
    assert.match(spirits.boundary, /Fruits/);
    assert.match(spirits.intro, /does not state alcohol strength, aging, a protected name, or an award/);
  });
});
