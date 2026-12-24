import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { dairyCategoryQuery } from './dairy-category-query.ts';
import { eggsCategoryQuery } from './eggs-category-query.ts';
import { honeyCategoryQuery } from './honey-category-query.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const locales = ['en', 'ka', 'ru', 'de', 'fr', 'it', 'es'] as const;

function read(path: string) {
  return readFileSync(join(root, path), 'utf8');
}

const pages = [
  {
    id: 'dairy',
    query: dairyCategoryQuery,
    sample: 'sulguni',
    component: 'components/DairyCategoryPage.tsx',
    componentName: 'DairyCategoryPage',
    namespace: 'dairyCategory',
    assortment: 6,
    buyers: 6,
    producers: 8,
    title: 'Dairy products from Georgia',
  },
  {
    id: 'honey',
    query: honeyCategoryQuery,
    sample: 'chestnut',
    component: 'components/HoneyCategoryPage.tsx',
    componentName: 'HoneyCategoryPage',
    namespace: 'honeyCategory',
    assortment: 7,
    buyers: 5,
    producers: 7,
    title: 'Honey and bee products from Georgia',
  },
  {
    id: 'eggs',
    query: eggsCategoryQuery,
    sample: 'quail',
    component: 'components/EggsCategoryPage.tsx',
    componentName: 'EggsCategoryPage',
    namespace: 'eggsCategory',
    assortment: 4,
    buyers: 6,
    producers: 8,
    title: 'Eggs',
  },
] as const;

describe('dairy, honey and eggs category queries', () => {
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

describe('dairy, honey and eggs category pages', () => {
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
    for (const id of ['fruits', 'nuts', 'vegetables', 'mushrooms', 'berries', 'grains', 'legumes']) {
      assert.match(route, new RegExp(`if \\(category === '${id}'\\)`));
    }
    assert.match(route, /`\/catalog\?category=\$\{category\}`/);
    assert.match(route, /notFound\(\)/);
    assert.match(read('components/GrainsCategoryPage.tsx'), /lockedCategory="grains"/);
    assert.match(read('components/LegumesCategoryPage.tsx'), /lockedCategory="legumes"/);
    assert.match(read('components/BerriesCategoryPage.tsx'), /lockedCategory="berries"/);
    assert.equal(read('app/[locale]/catalog/page.tsx').includes('lockedCategory'), false);
    assert.match(read('components/CatalogFilters.tsx'), /lockedCategory \? resultsPath : '\/catalog'/);
  });

  it('localizes dairy, honey and eggs in every supported locale', () => {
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

    const dairy = JSON.parse(read('../messages/en.json')).dairyCategory;
    assert.equal(dairy.assortment['1'], 'Milk');
    assert.equal(dairy.assortment['3'], 'Traditional Georgian cheeses');
    assert.match(dairy.boundary, /Eggs/);
    assert.match(dairy.boundary, /Honey & Bee Products/);
    assert.match(dairy.boundary, /Vegetable Oils/);

    const honey = JSON.parse(read('../messages/en.json')).honeyCategory;
    assert.equal(honey.assortment['1'], 'Honey');
    assert.equal(honey.assortment['5'], 'Propolis');
    assert.match(honey.boundary, /Beekeeping Equipment & Tools/);
    assert.match(honey.boundary, /production volume/);

    const eggs = JSON.parse(read('../messages/en.json')).eggsCategory;
    assert.equal(eggs.assortment['1'], 'Chicken eggs');
    assert.equal(eggs.assortment['2'], 'Quail eggs');
    assert.match(eggs.boundary, /Live poultry/);
    assert.match(eggs.boundary, /Animal Feed & Feed Additives/);
  });
});
