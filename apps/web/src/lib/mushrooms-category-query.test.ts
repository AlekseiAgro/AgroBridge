import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { mushroomsCategoryQuery } from './mushrooms-category-query.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const locales = ['en', 'ka', 'ru', 'de', 'fr', 'it', 'es'] as const;

function read(path: string) {
  return readFileSync(join(root, path), 'utf8');
}

describe('mushrooms category query', () => {
  it('keeps the page on mushrooms and drops unsupported filter values', () => {
    const query = mushroomsCategoryQuery({
      q: `  ${'porcini'.repeat(30)}  `,
      region: 'not-a-region',
      harvestStatus: 'planted',
      preorder: 'yes',
      inSeason: '1',
      category: 'vegetables',
    });

    assert.equal(query.q.length, 120);
    assert.equal(query.region, '');
    assert.equal(query.harvestStatus, '');
    assert.equal(query.preorder, false);
    assert.equal(query.inSeason, false);
    assert.equal(query.pageQuery.includes('category='), false);
    assert.match(query.apiQuery, /(?:^|&)category=mushrooms(?:&|$)/);
    assert.equal(query.apiQuery.includes('category=vegetables'), false);
  });

  it('keeps supported mushroom filters in the page URL and the product request', () => {
    const query = mushroomsCategoryQuery({
      q: '  chanterelle  ',
      region: 'guria',
      harvestStatus: 'available',
      preorder: 'true',
      inSeason: 'true',
      category: ['nuts'],
    });

    assert.equal(query.q, 'chanterelle');
    assert.equal(query.hasFilters, true);
    assert.equal(
      query.pageQuery,
      'q=chanterelle&region=guria&harvestStatus=available&preorder=true&inSeason=true',
    );
    assert.match(query.apiQuery, /(?:^|&)category=mushrooms(?:&|$)/);
    assert.equal(query.pageQuery.includes('category='), false);
  });

  it('accepts a growing status for mushrooms', () => {
    const query = mushroomsCategoryQuery({ harvestStatus: 'growing' });
    assert.equal(query.harvestStatus, 'growing');
  });
});

describe('mushrooms category page', () => {
  it('adds the mushrooms page without changing fruits, nuts, vegetables, or the generic catalog', () => {
    const page = read('app/[locale]/categories/[category]/page.tsx');
    const mushrooms = read('components/MushroomsCategoryPage.tsx');
    const fruits = read('components/FruitsCategoryPage.tsx');
    const nuts = read('components/NutsCategoryPage.tsx');
    const vegetables = read('components/VegetablesCategoryPage.tsx');
    const filters = read('components/CatalogFilters.tsx');
    const catalog = read('app/[locale]/catalog/page.tsx');

    assert.match(page, /if \(category === 'mushrooms'\)/);
    assert.match(page, /<MushroomsCategoryPage /);
    assert.match(page, /if \(category === 'fruits'\)/);
    assert.match(page, /if \(category === 'nuts'\)/);
    assert.match(page, /if \(category === 'vegetables'\)/);
    assert.match(page, /`\/catalog\?category=\$\{category\}`/);
    assert.match(page, /notFound\(\)/);

    assert.match(mushrooms, /<CatalogProductCard /);
    assert.match(mushrooms, /lockedCategory="mushrooms"/);
    assert.match(mushrooms, /resultsPath="\/categories\/mushrooms"/);
    assert.match(mushrooms, /<CategoryMediaImage category="mushrooms"/);
    assert.match(mushrooms, /href="\/requests\/new"/);
    assert.match(mushrooms, /\/dashboard\/products\/new/);
    assert.match(mushrooms, /\/register/);
    assert.match(mushrooms, /canTrade/);
    assert.match(mushrooms, /loadError \? <p className="form-error">/);
    assert.match(mushrooms, /!loadError && products\.length === 0/);
    assert.equal(mushrooms.includes('Fresh and dried mushrooms from Georgia'), false);
    assert.equal(mushrooms.includes('grade='), false);
    assert.equal(mushrooms.includes('certified'), false);

    assert.match(fruits, /lockedCategory="fruits"/);
    assert.match(nuts, /lockedCategory="nuts"/);
    assert.match(vegetables, /lockedCategory="vegetables"/);
    assert.equal(catalog.includes('lockedCategory'), false);
    assert.match(filters, /lockedCategory \? resultsPath : '\/catalog'/);
  });

  it('localizes the mushrooms page in every supported locale', () => {
    const english = JSON.parse(read('../messages/en.json')).mushroomsCategory;
    for (const locale of locales) {
      const copy = JSON.parse(read(`../messages/${locale}.json`)).mushroomsCategory;
      assert.equal(Object.keys(copy).sort().join(), Object.keys(english).sort().join());
      assert.equal(Object.keys(copy.assortment).length, 8);
      assert.equal(Object.keys(copy.buyers).length, 7);
      assert.equal(Object.keys(copy.producers).length, 10);
      assert.ok(copy.intro.trim().length > 40);
      assert.ok(copy.boundary.trim().length > 40);
      assert.ok(copy.requestBody.trim().length > 40);
      if (locale !== 'en') {
        assert.notEqual(copy.title, english.title);
        assert.notEqual(copy.emptyTitle, english.emptyTitle);
        assert.notEqual(copy.assortmentNote, english.assortmentNote);
        assert.notEqual(copy.boundary, english.boundary);
      }
      const blob = JSON.stringify(copy).toLowerCase();
      assert.equal(blob.includes('certified'), false);
      assert.equal(blob.includes('inspection'), false);
      assert.equal(blob.includes('food-safety'), false);
      assert.equal(blob.includes('food safety'), false);
    }
    assert.equal(english.title, 'Fresh and dried mushrooms from Georgia');
    assert.equal(
      english.intro,
      'This category covers fresh and dried edible mushrooms, including cultivated varieties such as champignons and oyster mushrooms, as well as wild mushrooms such as chanterelles and porcini. The assortment describes the category, not what is currently available on the marketplace.',
    );
    assert.equal(english.assortment['1'], 'Champignons');
    assert.equal(english.assortment['8'], 'Other edible mushrooms');
    assert.equal(
      english.assortmentNote,
      'The assortment is a category guide and does not indicate current marketplace availability.',
    );
    assert.equal(
      english.boundary,
      'This category is intended for fresh and dried edible mushrooms. Pickled, preserved and otherwise processed mushroom products belong in the relevant processed-food categories.',
    );
    assert.deepEqual(Object.values(english.buyers), [
      'Mushroom species and variety.',
      'Whether the mushrooms are cultivated or wild.',
      'Product form: fresh or dried.',
      'Harvest date or production period, where available.',
      'Product condition, grade and size.',
      'Available quantity and minimum order.',
      'Packaging, origin and delivery arrangements.',
    ]);
    assert.deepEqual(Object.values(english.producers), [
      'Mushroom species and variety.',
      'Whether the mushrooms are cultivated or wild.',
      'Product form: fresh or dried.',
      'Harvest date or production period.',
      'Quality, size and condition.',
      'Drying method and moisture content, if applicable and available.',
      'Available quantity.',
      'Price and selling unit.',
      'Photos of the actual product.',
      'Packaging, origin and delivery details.',
    ]);
  });
});
