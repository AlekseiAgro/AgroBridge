import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { fruitsCategoryQuery } from './fruits-category-query.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const locales = ['en', 'ka', 'ru', 'de', 'fr', 'it', 'es'] as const;

function read(path: string) {
  return readFileSync(join(root, path), 'utf8');
}

describe('fruits category query', () => {
  it('keeps the page on fruits and drops unsupported filter values', () => {
    const query = fruitsCategoryQuery({
      q: `  ${'apple'.repeat(40)}  `,
      region: 'not-a-region',
      harvestStatus: 'planted',
      preorder: 'yes',
      inSeason: '1',
      category: 'wine',
    });

    assert.equal(query.q.length, 120);
    assert.equal(query.region, '');
    assert.equal(query.harvestStatus, '');
    assert.equal(query.preorder, false);
    assert.equal(query.inSeason, false);
    assert.equal(query.pageQuery.includes('category='), false);
    assert.equal(query.apiQuery.includes('category=fruits'), true);
    assert.equal(query.apiQuery.includes('wine'), false);
  });

  it('keeps supported fruits filters in the page URL and the product request', () => {
    const query = fruitsCategoryQuery({
      q: '  gala  ',
      region: 'kakheti',
      harvestStatus: 'available',
      preorder: 'true',
      inSeason: 'true',
      category: ['vegetables'],
    });

    assert.equal(query.q, 'gala');
    assert.equal(query.region, 'kakheti');
    assert.equal(query.harvestStatus, 'available');
    assert.equal(query.preorder, true);
    assert.equal(query.inSeason, true);
    assert.equal(query.hasFilters, true);
    assert.equal(
      query.pageQuery,
      'q=gala&region=kakheti&harvestStatus=available&preorder=true&inSeason=true',
    );
    assert.equal(query.apiQuery.startsWith('category=fruits&') || query.apiQuery.includes('category=fruits'), true);
    assert.match(query.apiQuery, /(?:^|&)category=fruits(?:&|$)/);
    assert.equal(query.pageQuery.includes('category='), false);
  });

  it('accepts a growing status for fruits and ignores a repeated invalid region', () => {
    const query = fruitsCategoryQuery({
      region: ['imereti', 'kakheti'],
      harvestStatus: ['growing'],
    });
    assert.equal(query.region, 'imereti');
    assert.equal(query.harvestStatus, 'growing');
  });
});

describe('fruits category page', () => {
  it('uses the redesigned page only for fruits and keeps other category pages', () => {
    const page = read('app/[locale]/categories/[category]/page.tsx');
    const fruits = read('components/FruitsCategoryPage.tsx');
    const filters = read('components/CatalogFilters.tsx');
    const catalog = read('app/[locale]/catalog/page.tsx');

    assert.match(page, /if \(category === 'fruits'\)/);
    assert.match(page, /<FruitsCategoryPage /);
    assert.match(page, /`\/catalog\?category=\$\{category\}`/);
    assert.match(page, /href="\/requests"/);
    assert.match(page, /notFound\(\)/);
    assert.match(page, /EmptyState/);

    assert.match(fruits, /<CatalogProductCard /);
    assert.match(fruits, /lockedCategory="fruits"/);
    assert.match(fruits, /resultsPath="\/categories\/fruits"/);
    assert.match(fruits, /href="\/requests\/new"/);
    assert.match(fruits, /\/dashboard\/products\/new/);
    assert.match(fruits, /\/register/);
    assert.match(fruits, /loadError \? <p className="form-error">/);
    assert.match(fruits, /!loadError && products\.length === 0/);
    assert.equal(fruits.includes('Fresh Fruits from Georgia'), false);
    assert.equal(fruits.includes('No fruit offers published yet'), false);

    assert.match(filters, /resultsPath = '\/catalog'/);
    assert.match(filters, /lockedCategory \? resultsPath : '\/catalog'/);
    assert.match(catalog, /<CatalogFilters/);
    assert.equal(catalog.includes('lockedCategory'), false);
    assert.match(catalog, /<CatalogProductCard /);
  });

  it('localizes the fruits page in every supported locale', () => {
    const english = JSON.parse(read('../messages/en.json')).fruitsCategory;
    for (const locale of locales) {
      const copy = JSON.parse(read(`../messages/${locale}.json`)).fruitsCategory;
      assert.equal(typeof copy.title, 'string');
      assert.ok(copy.title.trim().length > 0);
      assert.ok(copy.intro.trim().length > 40);
      assert.ok(copy.emptyTitle.trim().length > 0);
      assert.ok(copy.emptyBody.trim().length > 40);
      assert.ok(copy.requestTitle.trim().length > 0);
      assert.ok(copy.requestBody.trim().length > 40);
      assert.equal(Object.keys(copy.assortment).length, 7);
      assert.equal(Object.keys(copy.buyers).length, 5);
      assert.equal(Object.keys(copy.producers).length, 7);
      if (locale !== 'en') {
        assert.notEqual(copy.title, english.title);
        assert.notEqual(copy.emptyTitle, english.emptyTitle);
      }
    }
    assert.equal(english.title, 'Fresh Fruits from Georgia');
    assert.equal(english.emptyTitle, 'No fruit offers published yet');
    assert.equal(
      english.emptyBody,
      'There are currently no published offers in this category. If you are looking for a specific fruit or quantity, you can publish a purchase request on AgroBridge.',
    );
  });
});
