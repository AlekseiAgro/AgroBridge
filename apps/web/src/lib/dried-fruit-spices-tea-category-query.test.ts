import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { driedFruitCategoryQuery } from './dried-fruit-category-query.ts';
import { spicesCategoryQuery } from './spice-category-query.ts';
import { teaCategoryQuery } from './tea-category-query.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const locales = ['en', 'ka', 'ru', 'de', 'fr', 'it', 'es'] as const;

function read(path: string) {
  return readFileSync(join(root, path), 'utf8');
}

const pages = [
  {
    id: 'driedFruit',
    query: driedFruitCategoryQuery,
    sample: 'fig',
    component: 'components/DriedFruitCategoryPage.tsx',
    componentName: 'DriedFruitCategoryPage',
    namespace: 'driedFruitCategory',
    assortment: 6,
    buyers: 6,
    producers: 8,
    title: 'Dried fruits and berries from Georgia',
    keepsGrowing: false,
  },
  {
    id: 'spices',
    query: spicesCategoryQuery,
    sample: 'tarragon',
    component: 'components/SpicesCategoryPage.tsx',
    componentName: 'SpicesCategoryPage',
    namespace: 'spicesCategory',
    assortment: 6,
    buyers: 6,
    producers: 8,
    title: 'Culinary herbs and spices from Georgia',
    keepsGrowing: true,
  },
  {
    id: 'tea',
    query: teaCategoryQuery,
    sample: 'green',
    component: 'components/TeaCategoryPage.tsx',
    componentName: 'TeaCategoryPage',
    namespace: 'teaCategory',
    assortment: 5,
    buyers: 6,
    producers: 8,
    title: 'Tea from Georgia',
    keepsGrowing: true,
  },
] as const;

describe('dried fruit, spices and tea category queries', () => {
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

describe('dried fruit, spices and tea category pages', () => {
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
    for (const id of ['fruits', 'nuts', 'vegetables', 'mushrooms', 'berries', 'grains', 'legumes', 'dairy', 'honey', 'eggs']) {
      assert.match(route, new RegExp(`if \\(category === '${id}'\\)`));
    }
    assert.match(route, /`\/catalog\?category=\$\{category\}`/);
    assert.match(route, /notFound\(\)/);
    assert.match(read('components/DairyCategoryPage.tsx'), /lockedCategory="dairy"/);
    assert.match(read('components/EggsCategoryPage.tsx'), /lockedCategory="eggs"/);
    assert.match(read('components/GrainsCategoryPage.tsx'), /lockedCategory="grains"/);
    assert.equal(read('app/[locale]/catalog/page.tsx').includes('lockedCategory'), false);
    assert.match(read('components/CatalogFilters.tsx'), /lockedCategory \? resultsPath : '\/catalog'/);
  });

  it('localizes dried fruit, spices and tea in every supported locale', () => {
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

    const dried = JSON.parse(read('../messages/en.json')).driedFruitCategory;
    assert.equal(dried.assortment['1'], 'Dried fruits');
    assert.equal(dried.assortment['2'], 'Dried berries');
    assert.match(dried.boundary, /Fruits/);
    assert.match(dried.boundary, /Berries/);
    assert.match(dried.boundary, /Traditional Sweets/);
    assert.match(dried.boundary, /Churchkhela/);
    assert.match(dried.boundary, /tklapi/);

    const spices = JSON.parse(read('../messages/en.json')).spicesCategory;
    assert.equal(spices.assortment['1'], 'Fresh culinary herbs');
    assert.equal(spices.assortment['5'], 'Bay leaves');
    assert.match(spices.boundary, /Medicinal & Aromatic Plants/);
    assert.match(spices.boundary, /Tea/);
    assert.match(spices.boundary, /Essential Oils/);

    const tea = JSON.parse(read('../messages/en.json')).teaCategory;
    assert.equal(tea.assortment['1'], 'Black tea');
    assert.equal(tea.assortment['4'], 'Herbal tea blends');
    assert.match(tea.boundary, /Medicinal & Aromatic Plants/);
    assert.match(tea.boundary, /Herbs & Spices/);
    assert.match(tea.intro, /does not show that the seller grows or processes the tea/);
    assert.match(tea.boundary, /production volume/);
    assert.match(tea.boundary, /export readiness/);
  });
});
