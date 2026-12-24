import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { juicesCategoryQuery } from './juice-category-query.ts';
import { traditionalSweetsCategoryQuery } from './traditional-sweet-category-query.ts';
import { wineCategoryQuery } from './wine-category-query.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const locales = ['en', 'ka', 'ru', 'de', 'fr', 'it', 'es'] as const;

function read(path: string) {
  return readFileSync(join(root, path), 'utf8');
}

const pages = [
  {
    id: 'wine',
    query: wineCategoryQuery,
    sample: 'saperavi',
    component: 'components/WineCategoryPage.tsx',
    componentName: 'WineCategoryPage',
    namespace: 'wineCategory',
    title: 'Wine, qvevri wine and sparkling wine',
  },
  {
    id: 'traditionalSweets',
    query: traditionalSweetsCategoryQuery,
    sample: 'churchkhela',
    component: 'components/TraditionalSweetsCategoryPage.tsx',
    componentName: 'TraditionalSweetsCategoryPage',
    namespace: 'traditionalSweetsCategory',
    title: 'Churchkhela, tklapi, gozinaki and traditional sweets',
  },
  {
    id: 'juices',
    query: juicesCategoryQuery,
    sample: 'pomegranate',
    component: 'components/JuicesCategoryPage.tsx',
    componentName: 'JuicesCategoryPage',
    namespace: 'juicesCategory',
    title: 'Fruit and vegetable juices, nectars and soft drinks',
  },
] as const;

describe('wine, traditional sweets and juices category queries', () => {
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

describe('wine, traditional sweets and juices category pages', () => {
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
      'milledProducts',
      'preserves',
      'vegetableOils',
    ]) {
      assert.match(route, new RegExp(`if \\(category === '${id}'\\)`));
    }
    assert.match(route, /`\/catalog\?category=\$\{category\}`/);
    assert.match(route, /notFound\(\)/);
    assert.match(read('components/TeaCategoryPage.tsx'), /lockedCategory="tea"/);
    assert.match(read('components/VegetableOilsCategoryPage.tsx'), /lockedCategory="vegetableOils"/);
    assert.equal(read('app/[locale]/catalog/page.tsx').includes('lockedCategory'), false);
    assert.match(read('components/CatalogFilters.tsx'), /lockedCategory \? resultsPath : '\/catalog'/);
  });

  it('localizes wine, traditional sweets and juices in every supported locale', () => {
    for (const page of pages) {
      const english = JSON.parse(read('../messages/en.json'))[page.namespace];
      assert.equal(english.title, page.title);
      assert.equal(Object.keys(english.assortment).length, 6);
      assert.equal(Object.keys(english.buyers).length, 6);
      assert.equal(Object.keys(english.producers).length, 8);
      for (const locale of locales) {
        const copy = JSON.parse(read(`../messages/${locale}.json`))[page.namespace];
        assert.equal(Object.keys(copy).sort().join(), Object.keys(english).sort().join());
        assert.equal(Object.keys(copy.assortment).length, 6);
        assert.equal(Object.keys(copy.buyers).length, 6);
        assert.equal(Object.keys(copy.producers).length, 8);
        assert.ok(copy.intro.trim().length > 40);
        assert.ok(copy.boundary.trim().length > 40);
        assert.ok(copy.requestBody.trim().length > 40);
        if (locale !== 'en') {
          assert.notEqual(copy.title, english.title);
          assert.notEqual(copy.emptyTitle, english.emptyTitle);
          assert.notEqual(copy.boundary, english.boundary);
        }
        const blob = JSON.stringify(copy).toLowerCase();
        assert.equal(/\bcertified\b/.test(blob), false);
        assert.equal(blob.includes('export volume'), false);
        assert.equal(blob.includes('tonnes'), false);
        assert.equal(blob.includes('tons'), false);
      }
    }

    const wine = JSON.parse(read('../messages/en.json')).wineCategory;
    assert.equal(wine.assortment['1'], 'Red wine');
    assert.equal(wine.assortment['5'], 'Qvevri wine, when the seller lists it');
    assert.match(wine.boundary, /Spirits & Distillates/);
    assert.match(wine.boundary, /Fruits/);
    assert.match(wine.boundary, /Juices & Beverages/);
    assert.match(wine.intro, /does not mean the wine is qvevri/);

    const sweets = JSON.parse(read('../messages/en.json')).traditionalSweetsCategory;
    assert.equal(sweets.assortment['1'], 'Churchkhela');
    assert.equal(sweets.assortment['2'], 'Tklapi');
    assert.equal(sweets.assortment['3'], 'Gozinaki');
    assert.match(sweets.boundary, /Dried Fruits/);
    assert.match(sweets.boundary, /Preserves, Pickles & Canned Goods/);
    assert.match(sweets.boundary, /Nuts/);

    const juices = JSON.parse(read('../messages/en.json')).juicesCategory;
    assert.equal(juices.assortment['1'], 'Fruit juice');
    assert.equal(juices.assortment['6'], 'Syrups and juice concentrates');
    assert.match(juices.boundary, /Wine/);
    assert.match(juices.boundary, /Spirits & Distillates/);
    assert.match(juices.boundary, /Mineral Water/);
    assert.match(juices.boundary, /Preserves, Pickles & Canned Goods/);
    assert.match(
      juices.intro,
      /makes no claims about additives, extraction or pressing methods, heat treatment, or organic certification/,
    );
  });
});
