import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { nutsCategoryQuery } from './nuts-category-query.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const locales = ['en', 'ka', 'ru', 'de', 'fr', 'it', 'es'] as const;

function read(path: string) {
  return readFileSync(join(root, path), 'utf8');
}

describe('nuts category query', () => {
  it('keeps the page on nuts and drops unsupported filter values', () => {
    const query = nutsCategoryQuery({
      q: `  ${'hazel'.repeat(40)}  `,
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
    assert.match(query.apiQuery, /(?:^|&)category=nuts(?:&|$)/);
    assert.equal(query.apiQuery.includes('category=fruits'), false);
  });

  it('keeps supported nuts filters in the page URL and the product request', () => {
    const query = nutsCategoryQuery({
      q: '  hazelnut  ',
      region: 'guria',
      harvestStatus: 'available',
      preorder: 'true',
      inSeason: 'true',
      category: ['vegetables'],
    });

    assert.equal(query.q, 'hazelnut');
    assert.equal(query.hasFilters, true);
    assert.equal(
      query.pageQuery,
      'q=hazelnut&region=guria&harvestStatus=available&preorder=true&inSeason=true',
    );
    assert.match(query.apiQuery, /(?:^|&)category=nuts(?:&|$)/);
    assert.equal(query.pageQuery.includes('category='), false);
  });

  it('accepts a growing status for nuts', () => {
    const query = nutsCategoryQuery({ harvestStatus: 'growing' });
    assert.equal(query.harvestStatus, 'growing');
  });
});

describe('nuts category page', () => {
  it('adds the nuts page without changing fruits or the generic catalog', () => {
    const page = read('app/[locale]/categories/[category]/page.tsx');
    const nuts = read('components/NutsCategoryPage.tsx');
    const fruits = read('components/FruitsCategoryPage.tsx');
    const filters = read('components/CatalogFilters.tsx');
    const catalog = read('app/[locale]/catalog/page.tsx');

    assert.match(page, /if \(category === 'nuts'\)/);
    assert.match(page, /<NutsCategoryPage /);
    assert.match(page, /if \(category === 'fruits'\)/);
    assert.match(page, /`\/catalog\?category=\$\{category\}`/);
    assert.match(page, /notFound\(\)/);

    assert.match(nuts, /<CatalogProductCard /);
    assert.match(nuts, /lockedCategory="nuts"/);
    assert.match(nuts, /resultsPath="\/categories\/nuts"/);
    assert.match(nuts, /<CategoryMediaImage category="nuts"/);
    assert.match(nuts, /href="\/requests\/new"/);
    assert.match(nuts, /\/dashboard\/products\/new/);
    assert.match(nuts, /\/register/);
    assert.match(nuts, /canTrade/);
    assert.match(nuts, /loadError \? <p className="form-error">/);
    assert.match(nuts, /!loadError && products\.length === 0/);
    assert.equal(nuts.includes('Nuts from Georgia'), false);
    assert.equal(nuts.includes('grade='), false);
    assert.equal(nuts.includes('moisture'), false);
    assert.match(nuts, /ASSORTMENT_KEYS = \['1', '2', '3', '4', '5', '6'\]/);
    assert.match(nuts, /BUYER_KEYS = \['1', '2', '3', '4', '5', '6', '7'\]/);
    assert.match(nuts, /PRODUCER_KEYS = \['1', '2', '3', '4', '5', '6', '7', '8'\]/);

    assert.match(fruits, /lockedCategory="fruits"/);
    assert.match(fruits, /resultsPath="\/categories\/fruits"/);
    assert.equal(catalog.includes('lockedCategory'), false);
    assert.match(filters, /lockedCategory \? resultsPath : '\/catalog'/);
  });

  it('localizes the nuts page in every supported locale', () => {
    const english = JSON.parse(read('../messages/en.json')).nutsCategory;
    for (const locale of locales) {
      const copy = JSON.parse(read(`../messages/${locale}.json`)).nutsCategory;
      assert.equal(Object.keys(copy).sort().join(), Object.keys(english).sort().join());
      assert.equal(Object.keys(copy.assortment).length, 6);
      assert.equal(Object.keys(copy.buyers).length, 7);
      assert.equal(Object.keys(copy.producers).length, 8);
      assert.ok(copy.intro.trim().length > 40);
      assert.ok(copy.assortmentIntro.trim().length > 40);
      if (locale !== 'en') {
        assert.notEqual(copy.title, english.title);
        assert.notEqual(copy.emptyTitle, english.emptyTitle);
        assert.notEqual(copy.assortmentNote, english.assortmentNote);
      }
    }
    assert.equal(english.title, 'Nuts from Georgia');
    assert.equal(english.assortment['1'], 'Hazelnuts');
    assert.match(english.assortmentNote, /Churchkhela/);
    assert.match(english.assortmentNote, /processed/);
    assert.match(english.buyers['5'], /Crop year/);
    assert.match(english.assortmentIntro, /not what is currently available/);
    assert.deepEqual(Object.values(english.buyers), [
      'Nut type and variety, where relevant',
      'Whether the nuts are offered in-shell or shelled',
      'Grade and other specifications stated by the seller',
      'Moisture content, if provided',
      'Crop year and current availability',
      'Quantity and minimum order, if applicable',
      'Packaging, origin and delivery arrangements',
    ]);
    assert.deepEqual(Object.values(english.producers), [
      'Nut type and variety',
      'Form: in-shell or shelled; dried or roasted, where applicable',
      'Grade and relevant quality specifications',
      'Moisture content, if measured',
      'Crop year and available quantity',
      'Price and unit',
      'Photos of the actual product',
      'Packaging and delivery details',
    ]);
    assert.match(english.assortmentNote, /processed-product categories/);
    assert.match(english.assortmentNote, /Traditional Sweets/);
    assert.doesNotMatch(JSON.stringify(english.buyers) + JSON.stringify(english.producers), /organic/i);
  });
});
