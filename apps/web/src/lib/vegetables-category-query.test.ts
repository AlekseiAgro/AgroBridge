import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { vegetablesCategoryQuery } from './vegetables-category-query.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const locales = ['en', 'ka', 'ru', 'de', 'fr', 'it', 'es'] as const;

function read(path: string) {
  return readFileSync(join(root, path), 'utf8');
}

describe('vegetables category query', () => {
  it('keeps the page on vegetables and drops unsupported filter values', () => {
    const query = vegetablesCategoryQuery({
      q: `  ${'tomato'.repeat(30)}  `,
      region: 'not-a-region',
      harvestStatus: 'planted',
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
    assert.match(query.apiQuery, /(?:^|&)category=vegetables(?:&|$)/);
    assert.equal(query.apiQuery.includes('category=fruits'), false);
  });

  it('keeps supported vegetable filters in the page URL and the product request', () => {
    const query = vegetablesCategoryQuery({
      q: '  tomato  ',
      region: 'guria',
      harvestStatus: 'available',
      preorder: 'true',
      inSeason: 'true',
      category: ['nuts'],
    });

    assert.equal(query.q, 'tomato');
    assert.equal(query.hasFilters, true);
    assert.equal(
      query.pageQuery,
      'q=tomato&region=guria&harvestStatus=available&preorder=true&inSeason=true',
    );
    assert.match(query.apiQuery, /(?:^|&)category=vegetables(?:&|$)/);
    assert.equal(query.pageQuery.includes('category='), false);
  });

  it('accepts a growing status for vegetables', () => {
    const query = vegetablesCategoryQuery({ harvestStatus: 'growing' });
    assert.equal(query.harvestStatus, 'growing');
  });
});

describe('vegetables category page', () => {
  it('adds the vegetables page without changing fruits, nuts, or the generic catalog', () => {
    const page = read('app/[locale]/categories/[category]/page.tsx');
    const vegetables = read('components/VegetablesCategoryPage.tsx');
    const fruits = read('components/FruitsCategoryPage.tsx');
    const nuts = read('components/NutsCategoryPage.tsx');
    const filters = read('components/CatalogFilters.tsx');
    const catalog = read('app/[locale]/catalog/page.tsx');

    assert.match(page, /if \(category === 'vegetables'\)/);
    assert.match(page, /<VegetablesCategoryPage /);
    assert.match(page, /if \(category === 'fruits'\)/);
    assert.match(page, /if \(category === 'nuts'\)/);
    assert.match(page, /`\/catalog\?category=\$\{category\}`/);
    assert.match(page, /notFound\(\)/);

    assert.match(vegetables, /<CatalogProductCard /);
    assert.match(vegetables, /lockedCategory="vegetables"/);
    assert.match(vegetables, /resultsPath="\/categories\/vegetables"/);
    assert.match(vegetables, /<CategoryMediaImage category="vegetables"/);
    assert.match(vegetables, /href="\/requests\/new"/);
    assert.match(vegetables, /\/dashboard\/products\/new/);
    assert.match(vegetables, /\/register/);
    assert.match(vegetables, /canTrade/);
    assert.match(vegetables, /loadError \? <p className="form-error">/);
    assert.match(vegetables, /!loadError && products\.length === 0/);
    assert.equal(vegetables.includes('Fresh Vegetables from Georgia'), false);
    assert.equal(vegetables.includes('grade='), false);
    assert.equal(vegetables.includes('moisture'), false);

    assert.match(fruits, /lockedCategory="fruits"/);
    assert.match(nuts, /lockedCategory="nuts"/);
    assert.equal(catalog.includes('lockedCategory'), false);
    assert.match(filters, /lockedCategory \? resultsPath : '\/catalog'/);
  });

  it('localizes the vegetables page in every supported locale', () => {
    const english = JSON.parse(read('../messages/en.json')).vegetablesCategory;
    for (const locale of locales) {
      const copy = JSON.parse(read(`../messages/${locale}.json`)).vegetablesCategory;
      assert.equal(Object.keys(copy).sort().join(), Object.keys(english).sort().join());
      assert.equal(Object.keys(copy.assortment).length, 14);
      assert.equal(Object.keys(copy.buyers).length, 7);
      assert.equal(Object.keys(copy.producers).length, 9);
      assert.ok(copy.intro.trim().length > 40);
      assert.ok(copy.boundary.trim().length > 40);
      assert.ok(copy.requestBody.trim().length > 40);
      if (locale !== 'en') {
        assert.notEqual(copy.title, english.title);
        assert.notEqual(copy.emptyTitle, english.emptyTitle);
        assert.notEqual(copy.assortmentNote, english.assortmentNote);
        assert.notEqual(copy.boundary, english.boundary);
      }
      assert.equal(JSON.stringify(copy.assortment).toLowerCase().includes('mushroom'), false);
      assert.equal(JSON.stringify(copy.assortment).includes('სოკო'), false);
      assert.equal(JSON.stringify(copy.assortment).includes('Гриб'), false);
    }
    assert.equal(english.title, 'Fresh Vegetables from Georgia');
    assert.equal(english.assortment['1'], 'Tomatoes');
    assert.equal(english.assortment['14'], 'Other fresh vegetables');
    assert.match(english.boundary, /Herbs & Spices/);
    assert.match(english.boundary, /mushrooms/i);
    assert.match(english.boundary, /Preserves/);
    assert.match(english.assortmentNote, /not a claim that all listed products are currently available/);
    assert.equal(
      english.requestBody,
      'AgroBridge connects Georgian agricultural producers with buyers looking for fresh produce. Explore published vegetable offers, compare product details and contact producers. Buyers can also publish a purchase request to describe the vegetables, quantities and delivery requirements they are looking for.',
    );
    assert.deepEqual(Object.values(english.buyers), [
      'Vegetable type and variety',
      'Growing method, such as open-field or greenhouse cultivation, where stated',
      'Grade, size and quality specifications',
      'Whether the produce is freshly harvested or held in storage',
      'Harvest period and current availability',
      'Available quantity and minimum order',
      'Packaging, origin and delivery arrangements',
    ]);
    assert.deepEqual(Object.values(english.producers), [
      'Vegetable type and variety',
      'Growing method, where relevant',
      'Harvest period and current availability',
      'Available quantity and expected supply',
      'Grade, size and quality specifications',
      'Whether the produce is fresh or stored',
      'Price and selling unit',
      'Photos of the actual produce',
      'Packaging and delivery details',
    ]);
  });
});
