import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { legumesCategoryQuery } from './legumes-category-query.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const locales = ['en', 'ka', 'ru', 'de', 'fr', 'it', 'es'] as const;

function read(path: string) {
  return readFileSync(join(root, path), 'utf8');
}

describe('legumes category query', () => {
  it('keeps the page on legumes and drops unsupported filter values', () => {
    const query = legumesCategoryQuery({
      q: `  ${'pulse'.repeat(40)}  `,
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
    assert.match(query.apiQuery, /(?:^|&)category=legumes(?:&|$)/);
    assert.equal(query.apiQuery.includes('category=fruits'), false);
  });

  it('keeps supported legume filters in the page URL and the product request', () => {
    const query = legumesCategoryQuery({
      q: '  lentils  ',
      region: 'kakheti',
      harvestStatus: 'available',
      preorder: 'true',
      inSeason: 'true',
      category: ['nuts'],
    });

    assert.equal(query.q, 'lentils');
    assert.equal(query.hasFilters, true);
    assert.equal(
      query.pageQuery,
      'q=lentils&region=kakheti&harvestStatus=available&preorder=true&inSeason=true',
    );
    assert.match(query.apiQuery, /(?:^|&)category=legumes(?:&|$)/);
    assert.equal(query.pageQuery.includes('category='), false);
  });

  it('accepts a growing status for legumes', () => {
    const query = legumesCategoryQuery({ harvestStatus: 'growing' });
    assert.equal(query.harvestStatus, 'growing');
  });

  it('drops empty filter values', () => {
    const query = legumesCategoryQuery({
      q: '   ',
      region: '',
      harvestStatus: '',
      preorder: '',
      inSeason: '',
    });

    assert.equal(query.q, '');
    assert.equal(query.hasFilters, false);
    assert.equal(query.pageQuery, '');
    assert.equal(query.apiQuery, 'category=legumes');
  });
});

describe('legumes category page', () => {
  it('adds the legumes page without changing the other marketplace pages or the generic catalog', () => {
    const page = read('app/[locale]/categories/[category]/page.tsx');
    const legumes = read('components/LegumesCategoryPage.tsx');
    const fruits = read('components/FruitsCategoryPage.tsx');
    const nuts = read('components/NutsCategoryPage.tsx');
    const vegetables = read('components/VegetablesCategoryPage.tsx');
    const mushrooms = read('components/MushroomsCategoryPage.tsx');
    const berries = read('components/BerriesCategoryPage.tsx');
    const grains = read('components/GrainsCategoryPage.tsx');
    const filters = read('components/CatalogFilters.tsx');
    const catalog = read('app/[locale]/catalog/page.tsx');

    assert.match(page, /if \(category === 'legumes'\)/);
    assert.match(page, /<LegumesCategoryPage /);
    assert.match(page, /if \(category === 'fruits'\)/);
    assert.match(page, /if \(category === 'nuts'\)/);
    assert.match(page, /if \(category === 'vegetables'\)/);
    assert.match(page, /if \(category === 'mushrooms'\)/);
    assert.match(page, /if \(category === 'berries'\)/);
    assert.match(page, /if \(category === 'grains'\)/);
    assert.match(page, /`\/catalog\?category=\$\{category\}`/);
    assert.match(page, /notFound\(\)/);

    assert.match(legumes, /<CatalogProductCard /);
    assert.match(legumes, /lockedCategory="legumes"/);
    assert.match(legumes, /resultsPath="\/categories\/legumes"/);
    assert.match(legumes, /<CategoryMediaImage category="legumes"/);
    assert.match(legumes, /href="\/requests\/new"/);
    assert.match(legumes, /\/dashboard\/products\/new/);
    assert.match(legumes, /\/register/);
    assert.match(legumes, /canTrade/);
    assert.match(legumes, /loadError \? <p className="form-error">/);
    assert.match(legumes, /!loadError && products\.length === 0/);
    assert.equal(legumes.includes('Dry pulses from Georgia'), false);
    assert.equal(legumes.includes('grade='), false);
    assert.equal(legumes.includes('certified'), false);

    assert.match(fruits, /lockedCategory="fruits"/);
    assert.match(nuts, /lockedCategory="nuts"/);
    assert.match(vegetables, /lockedCategory="vegetables"/);
    assert.match(mushrooms, /lockedCategory="mushrooms"/);
    assert.match(berries, /lockedCategory="berries"/);
    assert.match(grains, /lockedCategory="grains"/);
    assert.equal(catalog.includes('lockedCategory'), false);
    assert.match(filters, /lockedCategory \? resultsPath : '\/catalog'/);
  });

  it('localizes the legumes page in every supported locale', () => {
    const english = JSON.parse(read('../messages/en.json')).legumesCategory;
    for (const locale of locales) {
      const copy = JSON.parse(read(`../messages/${locale}.json`)).legumesCategory;
      assert.equal(Object.keys(copy).sort().join(), Object.keys(english).sort().join());
      assert.equal(Object.keys(copy.assortment).length, 6);
      assert.equal(Object.keys(copy.buyers).length, 7);
      assert.equal(Object.keys(copy.producers).length, 8);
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
    assert.equal(english.title, 'Dry pulses from Georgia');
    assert.equal(
      english.intro,
      'This category covers dry edible pulses, including dry beans, lentils, chickpeas, dried peas, and mung beans. The assortment describes the category, not what is currently available on the marketplace.',
    );
    assert.equal(english.assortment['1'], 'Dry beans');
    assert.equal(english.assortment['5'], 'Mung beans');
    assert.equal(english.assortment['6'], 'Other comparable dry edible pulses');
    assert.equal(
      english.assortmentNote,
      'The assortment is a category guide and does not indicate current marketplace availability.',
    );
    assert.match(english.boundary, /Vegetables/);
    assert.match(english.boundary, /Seeds & Planting Material/);
    assert.match(english.boundary, /Flour & Groats/);
    assert.match(english.boundary, /processed-food/);
    assert.match(english.boundary, /Animal feed mixtures/);
    assert.deepEqual(Object.values(english.buyers), [
      'Pulse type and variety.',
      'Whole, split, or otherwise processed form, where relevant.',
      'Food-grade or other stated quality specification, where stated.',
      'Moisture and condition, where available.',
      'Crop year and harvest information, where available.',
      'Quantity and minimum order, where stated.',
      'Packaging, origin and delivery arrangements.',
    ]);
    assert.deepEqual(Object.values(english.producers), [
      'Pulse type and variety.',
      'Product form and condition.',
      'Quality or grade, if known.',
      'Crop year and harvest information, if known.',
      'Available quantity.',
      'Price and selling unit.',
      'Photos of the actual product.',
      'Packaging, origin and delivery details.',
    ]);
  });
});
