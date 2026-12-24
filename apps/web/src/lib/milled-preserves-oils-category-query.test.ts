import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { milledProductCategoryQuery } from './milled-product-category-query.ts';
import { preservesCategoryQuery } from './preserve-category-query.ts';
import { vegetableOilsCategoryQuery } from './vegetable-oil-category-query.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const locales = ['en', 'ka', 'ru', 'de', 'fr', 'it', 'es'] as const;

function read(path: string) {
  return readFileSync(join(root, path), 'utf8');
}

const pages = [
  {
    id: 'milledProducts',
    query: milledProductCategoryQuery,
    sample: 'flour',
    component: 'components/MilledProductsCategoryPage.tsx',
    componentName: 'MilledProductsCategoryPage',
    namespace: 'milledProductCategory',
    assortment: 6,
    buyers: 6,
    producers: 8,
    title: 'Flour, semolina, groats and flakes from Georgia',
    keepsGrowing: false,
  },
  {
    id: 'preserves',
    query: preservesCategoryQuery,
    sample: 'jam',
    component: 'components/PreservesCategoryPage.tsx',
    componentName: 'PreservesCategoryPage',
    namespace: 'preservesCategory',
    assortment: 6,
    buyers: 6,
    producers: 8,
    title: 'Preserves, pickles and canned goods from Georgia',
    keepsGrowing: false,
  },
  {
    id: 'vegetableOils',
    query: vegetableOilsCategoryQuery,
    sample: 'sunflower',
    component: 'components/VegetableOilsCategoryPage.tsx',
    componentName: 'VegetableOilsCategoryPage',
    namespace: 'vegetableOilsCategory',
    assortment: 6,
    buyers: 6,
    producers: 8,
    title: 'Edible vegetable oils from Georgian suppliers',
    keepsGrowing: false,
  },
] as const;

describe('flour, preserves and vegetable oil category queries', () => {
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
      assert.equal(query.harvestStatus, page.keepsGrowing ? 'growing' : '');
      assert.equal(query.preorder, false);
      assert.equal(query.inSeason, false);
      assert.equal(query.pageQuery.includes('category='), false);
      assert.match(query.apiQuery, new RegExp(`(?:^|&)category=${page.id}(?:&|$)`));
      assert.equal(query.apiQuery.includes('category=fruits'), false);
    });

    it(`keeps supported ${page.id} filters and drops empty values`, () => {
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
      const empty = page.query({ q: '   ', region: '', harvestStatus: '', preorder: '', inSeason: '' });
      assert.equal(empty.hasFilters, false);
      assert.equal(empty.pageQuery, '');
      assert.equal(empty.apiQuery, `category=${page.id}`);
    });
  }
});

describe('flour, preserves and vegetable oil category pages', () => {
  it('adds the three pages without changing the other marketplace pages or the generic catalog', () => {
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
    ]) {
      assert.match(route, new RegExp(`if \\(category === '${id}'\\)`));
    }
    assert.match(route, /`\/catalog\?category=\$\{category\}`/);
    assert.match(route, /notFound\(\)/);
    assert.match(read('components/TeaCategoryPage.tsx'), /lockedCategory="tea"/);
    assert.match(read('components/DriedFruitCategoryPage.tsx'), /lockedCategory="driedFruit"/);
    assert.match(read('components/GrainsCategoryPage.tsx'), /lockedCategory="grains"/);
    assert.equal(read('app/[locale]/catalog/page.tsx').includes('lockedCategory'), false);
    assert.match(read('components/CatalogFilters.tsx'), /lockedCategory \? resultsPath : '\/catalog'/);
  });

  it('localizes flour, preserves and vegetable oils in every supported locale', () => {
    for (const page of pages) {
      const english = JSON.parse(read('../messages/en.json'))[page.namespace];
      assert.equal(english.title, page.title);
      assert.equal(Object.keys(english.assortment).length, page.assortment);
      assert.equal(Object.keys(english.buyers).length, page.buyers);
      assert.equal(Object.keys(english.producers).length, page.producers);
      for (const locale of locales) {
        const copy = JSON.parse(read(`../messages/${locale}.json`))[page.namespace];
        assert.equal(Object.keys(copy).sort().join(), Object.keys(english).sort().join());
        assert.equal(Object.keys(copy.assortment).length, page.assortment);
        assert.equal(Object.keys(copy.buyers).length, page.buyers);
        assert.equal(Object.keys(copy.producers).length, page.producers);
        assert.ok(copy.intro.trim().length > 40);
        assert.ok(copy.boundary.trim().length > 40);
        assert.ok(copy.requestBody.trim().length > 40);
        if (locale !== 'en') {
          assert.notEqual(copy.title, english.title);
          assert.notEqual(copy.emptyTitle, english.emptyTitle);
          assert.notEqual(copy.boundary, english.boundary);
        }
        const blob = JSON.stringify(copy).toLowerCase();
        assert.equal(blob.includes('certified'), false);
        assert.equal(blob.includes('export volume'), false);
        assert.equal(blob.includes('tonnes'), false);
        assert.equal(blob.includes('tons'), false);
      }
    }

    const milled = JSON.parse(read('../messages/en.json')).milledProductCategory;
    assert.equal(milled.assortment['1'], 'Wheat flour');
    assert.equal(milled.assortment['4'], 'Semolina');
    assert.equal(milled.assortment['6'], 'Oat flakes');
    assert.match(milled.boundary, /Grains/);
    assert.match(milled.boundary, /Legumes/);
    assert.match(milled.boundary, /Animal Feed & Feed Additives/);
    assert.match(milled.boundary, /Seeds & Planting Material/);

    const preserves = JSON.parse(read('../messages/en.json')).preservesCategory;
    assert.equal(preserves.assortment['1'], 'Jams and fruit preserves');
    assert.equal(preserves.assortment['3'], 'Pickled vegetables');
    assert.match(preserves.boundary, /Fruits/);
    assert.match(preserves.boundary, /Vegetables/);
    assert.match(preserves.boundary, /Dried Fruits/);
    assert.match(preserves.boundary, /Traditional Sweets/);
    assert.match(preserves.boundary, /Juices & Beverages/);
    assert.match(preserves.intro, /Tkemali/);
    assert.match(preserves.intro, /jonjoli/);

    const oils = JSON.parse(read('../messages/en.json')).vegetableOilsCategory;
    assert.equal(oils.assortment['1'], 'Sunflower oil');
    assert.equal(oils.assortment['5'], 'Pumpkin seed oil');
    assert.match(oils.boundary, /Essential Oils/);
    assert.match(oils.boundary, /Oilseeds/);
    assert.match(oils.intro, /does not mean that every oil is produced in Georgia/);
  });
});
