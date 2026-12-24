import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { berriesCategoryQuery } from './berries-category-query.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const locales = ['en', 'ka', 'ru', 'de', 'fr', 'it', 'es'] as const;

function read(path: string) {
  return readFileSync(join(root, path), 'utf8');
}

describe('berries category query', () => {
  it('keeps the page on berries and drops unsupported filter values', () => {
    const query = berriesCategoryQuery({
      q: `  ${'berry'.repeat(40)}  `,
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
    assert.match(query.apiQuery, /(?:^|&)category=berries(?:&|$)/);
    assert.equal(query.apiQuery.includes('category=fruits'), false);
  });

  it('keeps supported berry filters in the page URL and the product request', () => {
    const query = berriesCategoryQuery({
      q: '  raspberry  ',
      region: 'guria',
      harvestStatus: 'available',
      preorder: 'true',
      inSeason: 'true',
      category: ['nuts'],
    });

    assert.equal(query.q, 'raspberry');
    assert.equal(query.hasFilters, true);
    assert.equal(
      query.pageQuery,
      'q=raspberry&region=guria&harvestStatus=available&preorder=true&inSeason=true',
    );
    assert.match(query.apiQuery, /(?:^|&)category=berries(?:&|$)/);
    assert.equal(query.pageQuery.includes('category='), false);
  });

  it('accepts a growing status for berries', () => {
    const query = berriesCategoryQuery({ harvestStatus: 'growing' });
    assert.equal(query.harvestStatus, 'growing');
  });
});

describe('berries category page', () => {
  it('adds the berries page without changing fruits, nuts, vegetables, mushrooms, or the generic catalog', () => {
    const page = read('app/[locale]/categories/[category]/page.tsx');
    const berries = read('components/BerriesCategoryPage.tsx');
    const fruits = read('components/FruitsCategoryPage.tsx');
    const nuts = read('components/NutsCategoryPage.tsx');
    const vegetables = read('components/VegetablesCategoryPage.tsx');
    const mushrooms = read('components/MushroomsCategoryPage.tsx');
    const filters = read('components/CatalogFilters.tsx');
    const catalog = read('app/[locale]/catalog/page.tsx');

    assert.match(page, /if \(category === 'berries'\)/);
    assert.match(page, /<BerriesCategoryPage /);
    assert.match(page, /if \(category === 'fruits'\)/);
    assert.match(page, /if \(category === 'nuts'\)/);
    assert.match(page, /if \(category === 'vegetables'\)/);
    assert.match(page, /if \(category === 'mushrooms'\)/);
    assert.match(page, /`\/catalog\?category=\$\{category\}`/);
    assert.match(page, /notFound\(\)/);

    assert.match(berries, /<CatalogProductCard /);
    assert.match(berries, /lockedCategory="berries"/);
    assert.match(berries, /resultsPath="\/categories\/berries"/);
    assert.match(berries, /<CategoryMediaImage category="berries"/);
    assert.match(berries, /href="\/requests\/new"/);
    assert.match(berries, /\/dashboard\/products\/new/);
    assert.match(berries, /\/register/);
    assert.match(berries, /canTrade/);
    assert.match(berries, /loadError \? <p className="form-error">/);
    assert.match(berries, /!loadError && products\.length === 0/);
    assert.equal(berries.includes('Fresh and frozen berries from Georgia'), false);
    assert.equal(berries.includes('grade='), false);
    assert.equal(berries.includes('certified'), false);

    assert.match(fruits, /lockedCategory="fruits"/);
    assert.match(nuts, /lockedCategory="nuts"/);
    assert.match(vegetables, /lockedCategory="vegetables"/);
    assert.match(mushrooms, /lockedCategory="mushrooms"/);
    assert.equal(catalog.includes('lockedCategory'), false);
    assert.match(filters, /lockedCategory \? resultsPath : '\/catalog'/);
  });

  it('localizes the berries page in every supported locale', () => {
    const english = JSON.parse(read('../messages/en.json')).berriesCategory;
    for (const locale of locales) {
      const copy = JSON.parse(read(`../messages/${locale}.json`)).berriesCategory;
      assert.equal(Object.keys(copy).sort().join(), Object.keys(english).sort().join());
      assert.equal(Object.keys(copy.assortment).length, 7);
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
      const blob = JSON.stringify(copy).toLowerCase();
      assert.equal(blob.includes('certified'), false);
      assert.equal(blob.includes('export volume'), false);
      assert.equal(blob.includes('tonnes'), false);
      assert.equal(blob.includes('tons'), false);
    }
    assert.equal(english.title, 'Fresh and frozen berries from Georgia');
    assert.equal(
      english.intro,
      'This category covers fresh and frozen berries, including strawberries, raspberries, blackberries, blueberries, currants, and gooseberries. The assortment describes the category, not what is currently available on the marketplace.',
    );
    assert.equal(english.assortment['1'], 'Strawberries');
    assert.equal(english.assortment['6'], 'Gooseberries');
    assert.equal(english.assortment['7'], 'Other fresh or frozen berries');
    assert.equal(
      english.assortmentNote,
      'The assortment is a category guide and does not indicate current marketplace availability.',
    );
    assert.match(english.boundary, /Dried Fruits/);
    assert.match(english.boundary, /Preserves, Pickles & Canned Goods/);
    assert.match(english.boundary, /Juices & Beverages/);
    assert.deepEqual(Object.values(english.buyers), [
      'Berry type and variety.',
      'Product form: fresh or frozen.',
      'Grade, size and quality specifications.',
      'Harvest period and current availability, where stated.',
      'Storage or freezing details, where stated.',
      'Available quantity and minimum order.',
      'Packaging, origin and delivery arrangements.',
    ]);
    assert.deepEqual(Object.values(english.producers), [
      'Berry type and variety.',
      'Product form: fresh or frozen.',
      'Harvest period and current availability.',
      'Grade, size and condition.',
      'Freezing method or pack date, if the berries are frozen and the information is available.',
      'Available quantity.',
      'Price and selling unit.',
      'Photos of the actual product.',
      'Packaging, origin and delivery details.',
    ]);
  });
});
