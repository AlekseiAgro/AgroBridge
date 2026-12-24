import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { grainsCategoryQuery } from './grains-category-query.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const locales = ['en', 'ka', 'ru', 'de', 'fr', 'it', 'es'] as const;

function read(path: string) {
  return readFileSync(join(root, path), 'utf8');
}

describe('grains category query', () => {
  it('keeps the page on grains and drops unsupported filter values', () => {
    const query = grainsCategoryQuery({
      q: `  ${'grain'.repeat(40)}  `,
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
    assert.match(query.apiQuery, /(?:^|&)category=grains(?:&|$)/);
    assert.equal(query.apiQuery.includes('category=fruits'), false);
  });

  it('keeps supported grain filters in the page URL and the product request', () => {
    const query = grainsCategoryQuery({
      q: '  wheat  ',
      region: 'kakheti',
      harvestStatus: 'available',
      preorder: 'true',
      inSeason: 'true',
      category: ['nuts'],
    });

    assert.equal(query.q, 'wheat');
    assert.equal(query.hasFilters, true);
    assert.equal(
      query.pageQuery,
      'q=wheat&region=kakheti&harvestStatus=available&preorder=true&inSeason=true',
    );
    assert.match(query.apiQuery, /(?:^|&)category=grains(?:&|$)/);
    assert.equal(query.pageQuery.includes('category='), false);
  });

  it('accepts a growing status for grains', () => {
    const query = grainsCategoryQuery({ harvestStatus: 'growing' });
    assert.equal(query.harvestStatus, 'growing');
  });
});

describe('grains category page', () => {
  it('adds the grains page without changing the other marketplace pages or the generic catalog', () => {
    const page = read('app/[locale]/categories/[category]/page.tsx');
    const grains = read('components/GrainsCategoryPage.tsx');
    const fruits = read('components/FruitsCategoryPage.tsx');
    const nuts = read('components/NutsCategoryPage.tsx');
    const vegetables = read('components/VegetablesCategoryPage.tsx');
    const mushrooms = read('components/MushroomsCategoryPage.tsx');
    const berries = read('components/BerriesCategoryPage.tsx');
    const filters = read('components/CatalogFilters.tsx');
    const catalog = read('app/[locale]/catalog/page.tsx');

    assert.match(page, /if \(category === 'grains'\)/);
    assert.match(page, /<GrainsCategoryPage /);
    assert.match(page, /if \(category === 'fruits'\)/);
    assert.match(page, /if \(category === 'nuts'\)/);
    assert.match(page, /if \(category === 'vegetables'\)/);
    assert.match(page, /if \(category === 'mushrooms'\)/);
    assert.match(page, /if \(category === 'berries'\)/);
    assert.match(page, /`\/catalog\?category=\$\{category\}`/);
    assert.match(page, /notFound\(\)/);

    assert.match(grains, /<CatalogProductCard /);
    assert.match(grains, /lockedCategory="grains"/);
    assert.match(grains, /resultsPath="\/categories\/grains"/);
    assert.match(grains, /<CategoryMediaImage category="grains"/);
    assert.match(grains, /href="\/requests\/new"/);
    assert.match(grains, /\/dashboard\/products\/new/);
    assert.match(grains, /\/register/);
    assert.match(grains, /canTrade/);
    assert.match(grains, /loadError \? <p className="form-error">/);
    assert.match(grains, /!loadError && products\.length === 0/);
    assert.equal(grains.includes('Cereal grain from Georgia'), false);
    assert.equal(grains.includes('grade='), false);
    assert.equal(grains.includes('certified'), false);

    assert.match(fruits, /lockedCategory="fruits"/);
    assert.match(nuts, /lockedCategory="nuts"/);
    assert.match(vegetables, /lockedCategory="vegetables"/);
    assert.match(mushrooms, /lockedCategory="mushrooms"/);
    assert.match(berries, /lockedCategory="berries"/);
    assert.equal(catalog.includes('lockedCategory'), false);
    assert.match(filters, /lockedCategory \? resultsPath : '\/catalog'/);
  });

  it('localizes the grains page in every supported locale', () => {
    const english = JSON.parse(read('../messages/en.json')).grainsCategory;
    for (const locale of locales) {
      const copy = JSON.parse(read(`../messages/${locale}.json`)).grainsCategory;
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
    assert.equal(english.title, 'Cereal grain from Georgia');
    assert.equal(
      english.intro,
      'This category covers cereal grain as harvested or cleaned, including wheat, maize, barley, oats, rye, and rice. The assortment describes the category, not what is currently available on the marketplace.',
    );
    assert.equal(english.assortment['1'], 'Wheat');
    assert.equal(english.assortment['6'], 'Rice');
    assert.equal(english.assortment['7'], 'Other cereal grains');
    assert.equal(
      english.assortmentNote,
      'The assortment is a category guide and does not indicate current marketplace availability.',
    );
    assert.match(english.boundary, /Flour & Groats/);
    assert.match(english.boundary, /Animal Feed & Feed Additives/);
    assert.match(english.boundary, /Seeds & Planting Material/);
    assert.deepEqual(Object.values(english.buyers), [
      'Grain type and variety.',
      'Whether the grain is cleaned or uncleaned.',
      'Moisture, where stated.',
      'Crop year, where stated.',
      'Grade or quality specifications, where stated.',
      'Quantity and minimum order, where stated.',
      'Bag or bulk packaging, origin and delivery arrangements.',
    ]);
    assert.deepEqual(Object.values(english.producers), [
      'Grain type and variety.',
      'Whether the grain is cleaned or uncleaned.',
      'Moisture, if known.',
      'Crop year, if available.',
      'Grade or condition.',
      'Quantity.',
      'Price and selling unit.',
      'Photos of the actual product.',
      'Bag or bulk packaging, origin and delivery details.',
    ]);
  });
});
